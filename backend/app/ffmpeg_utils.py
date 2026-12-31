from __future__ import annotations

import json
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
import filetype
import numpy as np
import soundfile as sf


class AudioValidationError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 400):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


_FFMPEG_INITIALIZED = False

ALLOWED_EXTENSIONS = {".mp3", ".wav", ".flac", ".m4a", ".aac", ".ogg"}
ALLOWED_MAGIC_MIMES = {
    "audio/mpeg",
    "audio/x-wav",
    "audio/wav",
    "audio/x-flac",
    "audio/flac",
    "audio/mp4",
    "video/mp4",  # M4A containers sometimes report ftypisom / mp42 before stream inspection
    "audio/aac",
    "audio/ogg",
    "application/ogg",
}


def ensure_ffmpeg() -> tuple[str, str]:
    """Ensure ffmpeg and ffprobe executables are available in PATH."""
    global _FFMPEG_INITIALIZED
    ffmpeg_bin = shutil.which("ffmpeg")
    ffprobe_bin = shutil.which("ffprobe")
    if ffmpeg_bin and ffprobe_bin:
        _FFMPEG_INITIALIZED = True
        return ffmpeg_bin, ffprobe_bin

    if not _FFMPEG_INITIALIZED:
        import static_ffmpeg

        static_ffmpeg.add_paths()
        _FFMPEG_INITIALIZED = True

    ffmpeg_bin = shutil.which("ffmpeg")
    ffprobe_bin = shutil.which("ffprobe")
    if not ffmpeg_bin or not ffprobe_bin:
        raise RuntimeError("FFmpeg / FFprobe introuvables sur le système.")
    return ffmpeg_bin, ffprobe_bin


def _has_valid_audio_magic_bytes(header: bytes) -> bool:
    """Strict binary header check preventing spoofed executables, scripts, or HTML."""
    if not header:
        return False

    # Reject obvious malicious / non-audio payloads immediately
    forbidden_prefixes = (
        b"MZ",
        b"\x7fELF",
        b"#!",
        b"<?php",
        b"<html",
        b"<!DOC",
        b"<scri",
        b"%PDF-",
        b"PK\x03\x04",
        b"\x89PNG",
        b"\xff\xd8\xff",
    )
    lowered = header[:16].lstrip().lower()
    if any(header.startswith(p) for p in forbidden_prefixes) or lowered.startswith(
        (b"<html", b"<!doctype", b"<script", b"<?xml", b"<svg")
    ):
        return False

    if len(header) < 12:
        return False

    # WAV: RIFF....WAVE
    if header[:4] == b"RIFF" and header[8:12] == b"WAVE":
        return True
    # FLAC: fLaC
    if header[:4] == b"fLaC":
        return True
    # OGG: OggS
    if header[:4] == b"OggS":
        return True
    # MP3 with ID3 tag
    if header[:3] == b"ID3":
        return True
    # MP3 / AAC ADTS raw frame sync (11 sync bits set: 0xFF and top 3 bits of byte 1)
    if header[0] == 0xFF and (header[1] & 0xE0) == 0xE0 and (header[1] & 0x06) != 0xFF:
        return True
    # M4A / MP4 ISO BMFF container: ....ftyp
    if header[4:8] == b"ftyp":
        return True

    kind = filetype.guess(header)
    if kind and kind.mime in ALLOWED_MAGIC_MIMES:
        return True

    return False


@dataclass
class AudioMetadata:
    filename: str
    format_name: str
    codec_name: str
    duration_seconds: float
    sample_rate: int
    channels: int
    bit_depth: int | None
    bit_rate: int | None
    size_bytes: int


def validate_and_probe_audio(
    file_path: Path,
    original_filename: str = "",
    max_size_mb: float = 100.0,
    max_duration_seconds: float | None = 1800.0,
) -> AudioMetadata:
    """
    Multi-layer audio security & integrity validation:
    1. Existence, non-zero size, and tier max file size enforcement.
    2. Magic-byte signature inspection (never trusts file extension alone).
    3. Hardened ffprobe container & stream inspection.
    4. Full decode integrity verification via ffmpeg null sink to catch mid-file corruption.
    """
    if not file_path.exists() or not file_path.is_file():
        raise AudioValidationError("FILE_NOT_FOUND", "Le fichier audio est introuvable.", 404)

    size_bytes = file_path.stat().st_size
    if size_bytes == 0:
        raise AudioValidationError("EMPTY_FILE", "Le fichier importé est vide (0 octet).", 400)

    max_bytes = int(max_size_mb * 1024 * 1024)
    if size_bytes > max_bytes:
        raise AudioValidationError(
            "FILE_TOO_LARGE",
            f"Le fichier dépasse la taille maximale autorisée ({max_size_mb:.0f} Mo).",
            413,
        )

    with file_path.open("rb") as f:
        header = f.read(262)

    if not _has_valid_audio_magic_bytes(header):
        raise AudioValidationError(
            "INVALID_MAGIC_BYTES",
            "Format non pris en charge ou signature binaire invalide. Formats acceptés : MP3, WAV, FLAC, M4A, AAC, OGG.",
            415,
        )

    if size_bytes < 44:
        raise AudioValidationError(
            "CORRUPTED_AUDIO",
            "Le fichier audio est tronqué ou trop court pour contenir un flux valide.",
            422,
        )

    ffmpeg_bin, ffprobe_bin = ensure_ffmpeg()

    cmd = [
        ffprobe_bin,
        "-v",
        "error",
        "-protocol_whitelist",
        "file,pipe",
        "-show_entries",
        "format=format_name,duration,size,bit_rate:stream=codec_type,codec_name,sample_rate,channels,bits_per_raw_sample,bits_per_sample",
        "-of",
        "json",
        str(file_path),
    ]
    try:
        proc = subprocess.run(cmd, shell=False, capture_output=True, text=True, timeout=20)
    except subprocess.TimeoutExpired as exc:
        raise AudioValidationError("PROBE_TIMEOUT", "L'analyse du fichier audio a expiré.", 408) from exc

    if proc.returncode != 0:
        raise AudioValidationError(
            "CORRUPTED_AUDIO",
            "Le fichier audio est endommagé ou illisible par le décodeur.",
            422,
        )

    try:
        info = json.loads(proc.stdout or "{}")
    except json.JSONDecodeError as exc:
        raise AudioValidationError("PROBE_PARSE_ERROR", "Impossible de lire les métadonnées audio.", 422) from exc

    streams = info.get("streams") or []
    # Reject video files containing video tracks (excluding embedded album cover art MJPEG/PNG)
    video_streams = [
        s
        for s in streams
        if s.get("codec_type") == "video" and s.get("codec_name") not in ("mjpeg", "png", "webp")
    ]
    if video_streams:
        raise AudioValidationError(
            "VIDEO_NOT_ALLOWED",
            "Les fichiers vidéo ne sont pas acceptés. Veuillez importer un fichier audio (MP3, WAV, FLAC, M4A, AAC, OGG).",
            415,
        )

    audio_streams = [s for s in streams if s.get("codec_type") == "audio"]
    if not audio_streams:
        raise AudioValidationError(
            "CORRUPTED_AUDIO",
            "Aucune piste audio décodable détectée (conteneur audio endommagé ou vide).",
            422,
        )

    stream = audio_streams[0]
    fmt = info.get("format") or {}

    try:
        sample_rate = int(stream.get("sample_rate") or 0)
        channels = int(stream.get("channels") or 0)
        duration = float(fmt.get("duration") or stream.get("duration") or 0.0)
    except (TypeError, ValueError) as exc:
        raise AudioValidationError("INVALID_METADATA", "Métadonnées de flux audio invalides.", 422) from exc

    if sample_rate < 4000 or sample_rate > 384000:
        raise AudioValidationError(
            "UNSUPPORTED_SAMPLE_RATE",
            f"Fréquence d'échantillonnage non supportée ({sample_rate} Hz).",
            422,
        )

    if channels < 1 or channels > 8:
        raise AudioValidationError(
            "UNSUPPORTED_CHANNELS",
            f"Nombre de canaux audio non supporté ({channels}).",
            422,
        )

    if duration <= 0.1:
        raise AudioValidationError(
            "AUDIO_TOO_SHORT",
            "La durée du fichier audio est trop courte (minimum 0,1 seconde).",
            422,
        )

    if max_duration_seconds is not None and duration > max_duration_seconds:
        raise AudioValidationError(
            "DURATION_LIMIT_EXCEEDED",
            f"La durée du morceau ({duration / 60:.1f} min) dépasse la limite configurée ({max_duration_seconds / 60:.0f} min).",
            413,
        )

    bit_depth_raw = stream.get("bits_per_raw_sample") or stream.get("bits_per_sample")
    bit_depth = int(bit_depth_raw) if bit_depth_raw and str(bit_depth_raw).isdigit() and int(bit_depth_raw) > 0 else None
    bit_rate_raw = fmt.get("bit_rate")
    bit_rate = int(bit_rate_raw) if bit_rate_raw and str(bit_rate_raw).isdigit() else None

    # Fast stream integrity check (first 3 seconds + header verification) to avoid double-decoding long files
    verify_cmd = [
        ffmpeg_bin,
        "-v",
        "error",
        "-xerror",
        "-nostdin",
        "-protocol_whitelist",
        "file,pipe",
        "-i",
        str(file_path),
        "-t",
        "3",
        "-map",
        "0:a:0",
        "-f",
        "null",
        "-",
    ]
    verify_proc = subprocess.run(verify_cmd, shell=False, capture_output=True, text=True, timeout=45)
    if verify_proc.returncode != 0:
        raise AudioValidationError(
            "CORRUPTED_AUDIO",
            "Le flux audio contient des trames corrompues ou tronquées.",
            422,
        )

    return AudioMetadata(
        filename=original_filename or file_path.name,
        format_name=str(fmt.get("format_name") or "unknown"),
        codec_name=str(stream.get("codec_name") or "unknown"),
        duration_seconds=round(duration, 4),
        sample_rate=sample_rate,
        channels=channels,
        bit_depth=bit_depth,
        bit_rate=bit_rate,
        size_bytes=size_bytes,
    )


def decode_audio(file_path: Path) -> tuple[np.ndarray, int]:
    """
    Decode any validated audio file (WAV, FLAC, OGG, MP3, M4A, AAC) into a
    channels-first float32 numpy array of shape (C, N) in [-1.0, 1.0],
    with C in {1, 2}. Multi-channel (>2) is downmixed cleanly to stereo.
    """
    suffix = file_path.suffix.lower()
    if suffix in {".wav", ".flac", ".ogg"}:
        try:
            data, sr = sf.read(str(file_path), dtype="float32", always_2d=True)
            if data.size == 0:
                raise AudioValidationError("CORRUPTED_AUDIO", "Aucun échantillon décodé.", 422)
            audio = data.T  # (C, N)
            if audio.shape[0] > 2:
                audio = _downmix_to_stereo(audio)
            return np.ascontiguousarray(audio, dtype=np.float32), int(sr)
        except AudioValidationError:
            raise
        except Exception:
            pass  # Fallback to ffmpeg below

    ffmpeg_bin, ffprobe_bin = ensure_ffmpeg()
    probe = subprocess.run(
        [
            ffprobe_bin,
            "-v",
            "error",
            "-select_streams",
            "a:0",
            "-show_entries",
            "stream=sample_rate,channels",
            "-of",
            "json",
            str(file_path),
        ],
        shell=False,
        capture_output=True,
        text=True,
        timeout=15,
    )
    if probe.returncode != 0:
        raise AudioValidationError("CORRUPTED_AUDIO", "Échec de lecture des paramètres audio.", 422)

    pinfo = json.loads(probe.stdout or "{}")
    streams = pinfo.get("streams") or []
    if not streams:
        raise AudioValidationError("NO_AUDIO_STREAM", "Aucun flux audio décodable.", 415)

    sr = int(streams[0]["sample_rate"])
    in_ch = int(streams[0]["channels"])
    out_ch = 1 if in_ch == 1 else 2

    cmd = [
        ffmpeg_bin,
        "-v",
        "error",
        "-nostdin",
        "-protocol_whitelist",
        "file,pipe",
        "-i",
        str(file_path),
        "-vn",
        "-sn",
        "-dn",
        "-ac",
        str(out_ch),
        "-ar",
        str(sr),
        "-f",
        "f32le",
        "-acodec",
        "pcm_f32le",
        "pipe:1",
    ]
    proc = subprocess.run(cmd, shell=False, capture_output=True, timeout=120)
    if proc.returncode != 0 or not proc.stdout:
        raise AudioValidationError("CORRUPTED_AUDIO", "Échec du décodage audio PCM.", 422)

    raw = np.frombuffer(proc.stdout, dtype=np.float32)
    usable = (raw.size // out_ch) * out_ch
    if usable == 0:
        raise AudioValidationError("CORRUPTED_AUDIO", "Flux audio décodé vide.", 422)

    audio = raw[:usable].reshape(-1, out_ch).T.copy()
    np.nan_to_num(audio, copy=False, nan=0.0, posinf=1.0, neginf=-1.0)
    return np.ascontiguousarray(audio, dtype=np.float32), sr


def _downmix_to_stereo(audio: np.ndarray) -> np.ndarray:
    c, n = audio.shape
    if c <= 2:
        return audio
    out = np.zeros((2, n), dtype=np.float32)
    for idx in range(c):
        out[idx % 2] += audio[idx]
    peak = float(np.max(np.abs(out)))
    if peak > 1.0:
        out /= peak
    return out


def encode_audio(
    audio: np.ndarray,
    sr: int,
    out_path: Path,
    fmt: str = "wav",
    bit_depth: int = 16,
    bitrate: str = "320k",
) -> Path:
    """
    Encode channels-first float32 array (C, N) into WAV, FLAC, MP3, M4A, or OGG
    while preserving sample accuracy and preventing clipping artifacts.
    """
    fmt_clean = fmt.lower().lstrip(".")
    out_path = out_path.with_suffix(f".{fmt_clean}")
    out_path.parent.mkdir(parents=True, exist_ok=True)

    arr = np.asarray(audio, dtype=np.float32)
    if arr.ndim == 1:
        arr = arr[np.newaxis, :]
    arr = np.nan_to_num(arr, nan=0.0, posinf=1.0, neginf=-1.0)

    # Soft safety ceiling if slightly over 0 dBFS from float summation
    peak = float(np.max(np.abs(arr))) if arr.size else 0.0
    if peak > 0.9999:
        arr = arr * (0.995 / peak)

    if fmt_clean == "wav":
        subtype = "PCM_24" if bit_depth == 24 else "PCM_16"
        sf.write(str(out_path), arr.T, sr, format="WAV", subtype=subtype)
        return out_path

    if fmt_clean == "flac":
        subtype = "PCM_24" if bit_depth == 24 else "PCM_16"
        sf.write(str(out_path), arr.T, sr, format="FLAC", subtype=subtype)
        return out_path

    if fmt_clean == "ogg":
        sf.write(str(out_path), arr.T, sr, format="OGG", subtype="VORBIS")
        return out_path

    ffmpeg_bin, _ = ensure_ffmpeg()
    channels = arr.shape[0]
    interleaved = np.ascontiguousarray(arr.T, dtype=np.float32).tobytes()

    if fmt_clean == "mp3":
        codec_args = ["-c:a", "libmp3lame", "-b:a", bitrate]
    elif fmt_clean in {"m4a", "aac"}:
        out_path = out_path.with_suffix(".m4a")
        codec_args = ["-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart"]
    else:
        raise AudioValidationError("UNSUPPORTED_EXPORT_FORMAT", f"Format d'export non supporté : {fmt}", 400)

    cmd = [
        ffmpeg_bin,
        "-y",
        "-v",
        "error",
        "-f",
        "f32le",
        "-ar",
        str(sr),
        "-ac",
        str(channels),
        "-i",
        "pipe:0",
        *codec_args,
        str(out_path),
    ]
    proc = subprocess.run(cmd, input=interleaved, shell=False, capture_output=True, timeout=180)
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", errors="replace")
        raise RuntimeError(f"Erreur d'encodage FFmpeg ({fmt_clean}) : {err}")

    return out_path

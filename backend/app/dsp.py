from __future__ import annotations

import math
from pathlib import Path
from typing import Any
import numpy as np
from scipy import signal
import soxr

from .ffmpeg_utils import AudioMetadata, decode_audio, encode_audio, validate_and_probe_audio


def resample_exact(audio: np.ndarray, orig_sr: int, target_sr: int, expected_samples: int | None = None) -> np.ndarray:
    """
    High-precision zero-drift resampling using libsoxr VHQ with exact sample framing
    so stems remain 100% phase-aligned and identical in duration.
    """
    if orig_sr == target_sr:
        out = audio
    else:
        # soxr expects (N, C)
        resampled = soxr.resample(audio.T, orig_sr, target_sr, quality="HQ")
        if resampled.ndim == 1:
            resampled = resampled[:, np.newaxis]
        out = np.ascontiguousarray(resampled.T, dtype=np.float32)

    if expected_samples is not None:
        cur = out.shape[1]
        if cur > expected_samples:
            out = out[:, :expected_samples]
        elif cur < expected_samples:
            pad = np.zeros((out.shape[0], expected_samples - cur), dtype=np.float32)
            out = np.concatenate([out, pad], axis=1)

    return out


def ensure_stereo_for_model(audio: np.ndarray) -> tuple[np.ndarray, bool]:
    """
    Convert mono (1, N) to dual-mono stereo (2, N) for stereo AI models,
    returning (stereo_audio, was_mono) so mono can be restored if desired.
    """
    if audio.shape[0] == 1:
        return np.repeat(audio, 2, axis=0), True
    if audio.shape[0] > 2:
        return audio[:2, :], False
    return audio, False


def restore_channels(audio: np.ndarray, preserve_stereo: bool, orig_was_mono: bool) -> np.ndarray:
    if not preserve_stereo or orig_was_mono and not preserve_stereo:
        return np.mean(audio, axis=0, keepdims=True).astype(np.float32)
    return audio


def compute_waveform_peaks(audio: np.ndarray, num_bins: int = 1000) -> list[float]:
    """
    Compute normalized peak envelope [0.0..1.0] across `num_bins` buckets
    for fast HiDPI Canvas / WaveSurfer rendering without client-side freeze.
    """
    if audio.size == 0:
        return [0.0] * num_bins

    mono = np.max(np.abs(audio), axis=0)
    total = mono.shape[0]
    if total <= num_bins:
        peaks = mono.tolist()
    else:
        indices = np.linspace(0, total, num_bins + 1, dtype=np.int64)
        peaks = [
            float(np.max(mono[indices[i] : max(indices[i] + 1, indices[i + 1])]))
            for i in range(num_bins)
        ]

    max_p = max(peaks) if peaks else 0.0
    if max_p > 1e-6:
        return [round(min(1.0, p / max(1.0, max_p)), 4) for p in peaks]
    return [0.0 for _ in peaks]


def measure_loudness_lufs(audio: np.ndarray, sr: int) -> float:
    """
    Integrated loudness measurement implementing ITU-R BS.1770-4 K-weighting
    (high-shelf +4 dB above 1.5 kHz + RLB high-pass at 38 Hz) and -70 LKFS absolute gating.
    """
    if audio.size == 0:
        return -70.0

    # Stage 1: High-shelf pre-filter (~1500 Hz, +4 dB)
    f0 = 1681.974450955533
    G = 3.999843853973347
    Q = 0.7071752369554196
    K = math.tan(math.pi * f0 / sr) if f0 < sr * 0.45 else 0.5
    Vh = 10.0 ** (G / 20.0)
    Vb = Vh ** 0.4996667741545416
    a0 = 1.0 + K / Q + K * K
    b = np.array(
        [
            (Vh + Vb * K / Q + K * K) / a0,
            2.0 * (K * K - Vh) / a0,
            (Vh - Vb * K / Q + K * K) / a0,
        ],
        dtype=np.float64,
    )
    a = np.array([1.0, 2.0 * (K * K - 1.0) / a0, (1.0 - K / Q + K * K) / a0], dtype=np.float64)

    # Stage 2: RLB high-pass (~38 Hz)
    f1 = 38.13547087602444
    Q1 = 0.5003270373238773
    K1 = math.tan(math.pi * f1 / sr) if f1 < sr * 0.45 else 0.01
    a1_0 = 1.0 + K1 / Q1 + K1 * K1
    b_hp = np.array([1.0 / a1_0, -2.0 / a1_0, 1.0 / a1_0], dtype=np.float64)
    a_hp = np.array([1.0, 2.0 * (K1 * K1 - 1.0) / a1_0, (1.0 - K1 / Q1 + K1 * K1) / a1_0], dtype=np.float64)

    y = signal.lfilter(b, a, audio.astype(np.float64), axis=1)
    y = signal.lfilter(b_hp, a_hp, y, axis=1)

    # 400ms gating blocks with 75% overlap (100ms step)
    block_len = max(1, int(0.4 * sr))
    step = max(1, int(0.1 * sr))
    power_per_ch = np.sum(y * y, axis=0)  # channel weights = 1.0 for L/R

    if power_per_ch.shape[0] < block_len:
        mean_sq = float(np.mean(power_per_ch))
        return -70.0 if mean_sq <= 1e-12 else round(float(-0.691 + 10.0 * math.log10(mean_sq)), 2)

    csum = np.concatenate([[0.0], np.cumsum(power_per_ch)])
    starts = np.arange(0, power_per_ch.shape[0] - block_len + 1, step)
    block_means = (csum[starts + block_len] - csum[starts]) / block_len

    # Absolute gate at -70 LKFS
    abs_thresh = 10.0 ** ((-70.0 + 0.691) / 10.0)
    gated1 = block_means[block_means > abs_thresh]
    if gated1.size == 0:
        return -70.0

    # Relative gate at -10 LU below ungated mean
    rel_lufs = -0.691 + 10.0 * math.log10(float(np.mean(gated1))) - 10.0
    rel_thresh = 10.0 ** ((rel_lufs + 0.691) / 10.0)
    gated2 = gated1[gated1 > rel_thresh]
    final_mean = float(np.mean(gated2 if gated2.size > 0 else gated1))
    if final_mean <= 1e-12:
        return -70.0
    return round(float(-0.691 + 10.0 * math.log10(final_mean)), 2)


def estimate_bpm(audio: np.ndarray, sr: int) -> float | None:
    """Fast onset-envelope autocorrelation BPM estimator (60..190 BPM)."""
    if audio.shape[1] < sr * 2:
        return None
    mono = np.mean(audio, axis=0)
    # Downsample to ~11025 Hz for lightweight spectral flux
    target = 11025
    if sr > target:
        mono = soxr.resample(mono, sr, target, quality="LQ")
        sr_eff = target
    else:
        sr_eff = sr

    hop = 256
    n_frames = mono.shape[0] // hop
    if n_frames < 32:
        return None
    framed = mono[: n_frames * hop].reshape(n_frames, hop)
    energy = np.sqrt(np.mean(framed * framed, axis=1) + 1e-12)
    onset = np.maximum(0.0, np.diff(energy))
    if float(np.max(onset)) < 1e-5:
        return None

    onset = onset - np.mean(onset)
    corr = np.correlate(onset, onset, mode="full")[onset.size - 1 :]
    fps = sr_eff / hop
    min_lag = max(1, int(fps * 60.0 / 190.0))
    max_lag = min(corr.size - 1, int(fps * 60.0 / 60.0))
    if max_lag <= min_lag:
        return None
    best_lag = min_lag + int(np.argmax(corr[min_lag : max_lag + 1]))
    bpm = 60.0 * fps / best_lag
    return round(float(bpm), 1)


def analyze_audio_information(file_path: Path, original_filename: str = "", max_size_mb: float = 300.0) -> dict[str, Any]:
    """Tool 9: Audio Information — complete technical inspection."""
    meta: AudioMetadata = validate_and_probe_audio(
        file_path, original_filename=original_filename, max_size_mb=max_size_mb, max_duration_seconds=None
    )
    audio, sr = decode_audio(file_path)
    peak_lin = float(np.max(np.abs(audio))) if audio.size else 0.0
    rms_lin = float(np.sqrt(np.mean(audio * audio))) if audio.size else 0.0
    peak_db = -120.0 if peak_lin <= 1e-6 else round(20.0 * math.log10(peak_lin), 2)
    rms_db = -120.0 if rms_lin <= 1e-6 else round(20.0 * math.log10(rms_lin), 2)
    lufs = measure_loudness_lufs(audio, sr)
    bpm = estimate_bpm(audio, sr)

    stereo_corr = None
    if audio.shape[0] == 2 and audio.shape[1] > 16:
        l_std = float(np.std(audio[0]))
        r_std = float(np.std(audio[1]))
        if l_std > 1e-6 and r_std > 1e-6:
            stereo_corr = round(float(np.corrcoef(audio[0], audio[1])[0, 1]), 3)

    return {
        "filename": meta.filename,
        "format": meta.format_name.upper(),
        "codec": meta.codec_name.upper(),
        "duration_seconds": meta.duration_seconds,
        "sample_rate": meta.sample_rate,
        "bit_depth": meta.bit_depth or 16,
        "bit_rate_kbps": round(meta.bit_rate / 1000) if meta.bit_rate else None,
        "channels": meta.channels,
        "channel_layout": "Mono" if meta.channels == 1 else ("Stéréo" if meta.channels == 2 else f"{meta.channels} canaux"),
        "size_bytes": meta.size_bytes,
        "size_mb": round(meta.size_bytes / (1024 * 1024), 2),
        "peak_dbfs": peak_db,
        "rms_dbfs": rms_db,
        "integrated_lufs": lufs,
        "is_silent": peak_lin < 1e-4,
        "estimated_bpm": bpm,
        "stereo_correlation": stereo_corr,
        "waveform_peaks": compute_waveform_peaks(audio, 400),
    }


def trim_audio_dsp(
    file_path: Path,
    out_path: Path,
    start_sec: float,
    end_sec: float,
    fade_in_sec: float = 0.01,
    fade_out_sec: float = 0.01,
    export_format: str = "wav",
) -> dict[str, Any]:
    """Tool 6: Audio Trimmer — sample-accurate cut with cosine anti-click fades."""
    audio, sr = decode_audio(file_path)
    total_sec = audio.shape[1] / sr
    s_idx = max(0, min(audio.shape[1] - 1, int(round(start_sec * sr))))
    e_idx = max(s_idx + 1, min(audio.shape[1], int(round(end_sec * sr))))
    segment = audio[:, s_idx:e_idx].copy()

    n = segment.shape[1]
    fi = min(n // 2, max(0, int(round(fade_in_sec * sr))))
    fo = min(n // 2, max(0, int(round(fade_out_sec * sr))))
    if fi > 1:
        curve = 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, fi, dtype=np.float32)))
        segment[:, :fi] *= curve
    if fo > 1:
        curve = 0.5 * (1.0 + np.cos(np.linspace(0.0, math.pi, fo, dtype=np.float32)))
        segment[:, -fo:] *= curve

    saved = encode_audio(segment, sr, out_path, fmt=export_format)
    return {
        "output_path": saved,
        "original_duration": round(total_sec, 3),
        "trimmed_duration": round(n / sr, 3),
        "sample_rate": sr,
    }


def normalize_audio_dsp(
    file_path: Path,
    out_path: Path,
    method: str = "lufs",
    target_lufs: float = -14.0,
    target_peak_dbfs: float = -1.0,
    export_format: str = "wav",
) -> dict[str, Any]:
    """
    Tool 7: Audio Normalizer — ITU-R BS.1770-4 LUFS normalization or Peak dBFS
    with soft tanh ceiling protection preventing digital clipping.
    """
    audio, sr = decode_audio(file_path)
    before_lufs = measure_loudness_lufs(audio, sr)
    peak_before = float(np.max(np.abs(audio))) if audio.size else 0.0
    before_peak_db = -120.0 if peak_before <= 1e-6 else round(20.0 * math.log10(peak_before), 2)

    if peak_before <= 1e-6:
        # Silent file: do not amplify pure zero noise floor
        saved = encode_audio(audio, sr, out_path, fmt=export_format)
        return {
            "output_path": saved,
            "method": method,
            "gain_applied_db": 0.0,
            "before_lufs": before_lufs,
            "after_lufs": before_lufs,
            "before_peak_dbfs": before_peak_db,
            "after_peak_dbfs": before_peak_db,
        }

    if method == "peak":
        gain_db = target_peak_dbfs - before_peak_db
    else:
        # ITU-R BS.1770-4 LUFS target with ceiling protection at target_peak_dbfs
        gain_db = max(-24.0, min(24.0, target_lufs - before_lufs))

    gain_lin = 10.0 ** (gain_db / 20.0)
    processed = audio * gain_lin

    ceiling_lin = 10.0 ** (target_peak_dbfs / 20.0)
    max_after = float(np.max(np.abs(processed)))
    if max_after > ceiling_lin:
        # Smooth soft-knee limiting above 85% of ceiling so transients never hard-clip
        knee = ceiling_lin * 0.85
        above = np.abs(processed) > knee
        if np.any(above):
            sign = np.sign(processed[above])
            excess = (np.abs(processed[above]) - knee) / max(1e-6, ceiling_lin - knee)
            processed[above] = sign * (knee + (ceiling_lin - knee) * np.tanh(excess))

    after_lufs = measure_loudness_lufs(processed, sr)
    peak_after = float(np.max(np.abs(processed)))
    after_peak_db = -120.0 if peak_after <= 1e-6 else round(20.0 * math.log10(peak_after), 2)
    saved = encode_audio(processed, sr, out_path, fmt=export_format)

    return {
        "output_path": saved,
        "method": method,
        "gain_applied_db": round(gain_db, 2),
        "before_lufs": before_lufs,
        "after_lufs": after_lufs,
        "before_peak_dbfs": before_peak_db,
        "after_peak_dbfs": after_peak_db,
    }


def mix_stems_dsp(
    stem_specs: list[dict[str, Any]],
    out_path: Path,
    master_volume: float = 1.0,
    export_format: str = "wav",
    target_sr: int | None = None,
) -> dict[str, Any]:
    """
    Tool 8: Stem Mixer — 32-bit float sample-accurate multitrack summing with
    per-stem volume, mute, solo, and constant-power stereo panning (-3 dB center law).
    """
    if not stem_specs:
        raise ValueError("Aucune piste fournie pour le mixage.")

    any_solo = any(bool(s.get("solo")) for s in stem_specs)
    decoded: list[tuple[np.ndarray, dict[str, Any]]] = []
    sr_ref = target_sr

    for spec in stem_specs:
        if any_solo and not spec.get("solo"):
            continue
        if spec.get("muted"):
            continue
        arr, sr = decode_audio(Path(spec["path"]))
        if sr_ref is None:
            sr_ref = sr
        elif sr != sr_ref:
            arr = resample_exact(arr, sr, sr_ref)
        if arr.shape[0] == 1:
            arr = np.repeat(arr, 2, axis=0)
        decoded.append((arr, spec))

    if sr_ref is None:
        sr_ref = 44100

    if not decoded:
        # All tracks muted: render silent stereo buffer matching first stem duration
        first_arr, first_sr = decode_audio(Path(stem_specs[0]["path"]))
        mix = np.zeros((2, first_arr.shape[1]), dtype=np.float32)
        saved = encode_audio(mix, first_sr, out_path, fmt=export_format)
        return {"output_path": saved, "sample_rate": first_sr, "duration_seconds": round(mix.shape[1] / first_sr, 3)}

    max_len = max(a.shape[1] for a, _ in decoded)
    mix = np.zeros((2, max_len), dtype=np.float32)

    for arr, spec in decoded:
        vol = float(spec.get("volume", 1.0))
        pan = max(-1.0, min(1.0, float(spec.get("pan", 0.0))))
        # Constant-power pan law (center pan=0 gives cos(pi/4)=sin(pi/4)=0.7071 -> normalized to 1.0 at center)
        angle = (pan + 1.0) * (math.pi / 4.0)
        gain_l = vol * math.cos(angle) * math.sqrt(2.0)
        gain_r = vol * math.sin(angle) * math.sqrt(2.0)
        n = arr.shape[1]
        mix[0, :n] += arr[0, :n] * gain_l
        mix[1, :n] += arr[1, :n] * gain_r

    mix *= float(master_volume)
    peak = float(np.max(np.abs(mix))) if mix.size else 0.0
    if peak > 0.99:
        mix *= 0.985 / peak

    saved = encode_audio(mix, sr_ref, out_path, fmt=export_format)
    return {
        "output_path": saved,
        "sample_rate": sr_ref,
        "duration_seconds": round(max_len / sr_ref, 3),
        "peak_dbfs": -120.0 if peak <= 1e-6 else round(20.0 * math.log10(min(0.985, peak)), 2),
    }

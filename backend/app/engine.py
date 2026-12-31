from __future__ import annotations

import gc
import hashlib
import json
import math
import os
import threading
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

import httpx
import numpy as np
import onnxruntime as ort
import torch

from .config import settings
from .dsp import (
    compute_waveform_peaks,
    ensure_stereo_for_model,
    resample_exact,
    restore_channels,
)
from .ffmpeg_utils import decode_audio, encode_audio


class JobCancelledError(Exception):
    """Raised when cooperative cancellation is triggered mid-inference."""


UVR_KARA2_URL = (
    "https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/UVR_MDXNET_KARA_2.onnx"
)
UVR_MODEL_DATA_URL = (
    "https://raw.githubusercontent.com/TRvlvr/application_data/main/mdx_model_data/model_data_new.json"
)


STEM_DISPLAY_META: dict[str, dict[str, str]] = {
    "vocals": {"label": "Voix", "icon": "mic", "color": "#8B5CF6"},
    "lead_vocals": {"label": "Voix principale", "icon": "mic", "color": "#8B5CF6"},
    "backing_vocals": {"label": "Chœurs & Harmonies", "icon": "users", "color": "#EC4899"},
    "instrumental": {"label": "Instrumental", "icon": "music", "color": "#14B8A6"},
    "piano": {"label": "Piano", "icon": "piano", "color": "#22D3EE"},
    "guitar": {"label": "Guitare", "icon": "guitar", "color": "#F97316"},
    "bass": {"label": "Basse", "icon": "waves", "color": "#F59E0B"},
    "drums": {"label": "Batterie", "icon": "drum", "color": "#10B981"},
    "other": {"label": "Autres instruments", "icon": "sparkles", "color": "#6366F1"},
}


MODEL_CATALOG: dict[str, dict[str, Any]] = {
    "htdemucs": {
        "id": "htdemucs",
        "name": "HTDemucs v4 (Rapide — 4 Stems + Instrumental)",
        "architecture": "Meta Hybrid Transformer Demucs v4",
        "mode": "fast",
        "native_stems": ["vocals", "drums", "bass", "other"],
        "computed_stems": ["instrumental"],
        "supports_vocal_cascade": True,
        "limitations_fr": (
            "Modèle 4 pistes haute fidélité (~9,0 dB SDR). Le piano, la guitare et les synthétiseurs "
            "sont regroupés dans « Autres instruments »."
        ),
    },
    "htdemucs_6s": {
        "id": "htdemucs_6s",
        "name": "HTDemucs v4 6-Stems (Détaillé — Piano & Guitare)",
        "architecture": "Meta Hybrid Transformer Demucs v4 (6 sources)",
        "mode": "detailed",
        "native_stems": ["vocals", "piano", "guitar", "bass", "drums", "other"],
        "computed_stems": ["instrumental"],
        "supports_vocal_cascade": True,
        "limitations_fr": (
            "Isole réellement Voix, Piano, Guitare, Basse, Batterie et Autres instruments. "
            "Conformément aux benchmarks acoustiques de Meta AI, une légère diaphonie harmonique peut subsister "
            "entre le piano, la guitare et les nappes synthétiques complexes."
        ),
    },
    "htdemucs_ft": {
        "id": "htdemucs_ft",
        "name": "HTDemucs v4 Fine-Tuned (Qualité Studio Maximale)",
        "architecture": "Ensemble de 4 modèles Hybrid Transformer Demucs affinés",
        "mode": "fast",
        "native_stems": ["vocals", "drums", "bass", "other"],
        "computed_stems": ["instrumental"],
        "supports_vocal_cascade": True,
        "recommended_hardware": "GPU recommandé (4× plus lent sur CPU)",
        "limitations_fr": (
            "Ensemble de 4 réseaux neuronaux spécialisés par piste (~9,2 dB SDR). "
            "Temps de calcul ~4× supérieur à HTDemucs standard sur processeur CPU."
        ),
    },
}


@dataclass
class SeparationRequest:
    input_path: Path
    output_dir: Path
    mode: str = "fast"  # "fast" or "detailed"
    model_name: str = "htdemucs"  # "htdemucs", "htdemucs_6s", "htdemucs_ft"
    requested_stems: list[str] | None = None
    enable_vocal_cascade: bool = False  # True -> splits vocals into lead_vocals + backing_vocals via MDX-Net ONNX
    export_format: str = "wav"  # "wav", "flac", "mp3"
    output_sample_rate: int | None = None  # None -> keep original (or 44100/48000)
    bit_depth: int = 16  # 16 or 24
    preserve_stereo: bool = True
    shifts: int = 0  # 0 for low-RAM/fast, 1 for enhanced quality


def _configure_cpu_threads() -> None:
    threads = max(1, int(settings.stemora_cpu_threads))
    torch.set_num_threads(threads)
    try:
        torch.set_num_interop_threads(1)
    except RuntimeError:
        pass


def _download_file_atomic(url: str, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 1024:
        return dest
    tmp = dest.with_suffix(dest.suffix + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": "STEMORA-Audio-Engine/1.0"})
    with urllib.request.urlopen(req, timeout=180) as resp, tmp.open("wb") as out:
        while True:
            chunk = resp.read(1024 * 256)
            if not chunk:
                break
            out.write(chunk)
    tmp.replace(dest)
    return dest


def _ensure_uvr_kara2_model() -> tuple[Path, dict[str, Any]]:
    """
    Download UVR_MDXNET_KARA_2.onnx and its official UVR5 MDX metadata
    into `storage/models/` on first use and verify parameters via MD5 hash.
    """
    cache_dir = settings.model_cache_path
    onnx_path = _download_file_atomic(UVR_KARA2_URL, cache_dir / "UVR_MDXNET_KARA_2.onnx")
    meta_json_path = cache_dir / "mdx_model_data_new.json"

    default_cfg = {
        "mdx_dim_f_set": 2048,
        "mdx_dim_t_set": 8,
        "mdx_n_fft_scale_set": 6144,
        "compensate": 1.035,
        "primary_stem": "Vocals",
    }

    try:
        if not meta_json_path.exists():
            _download_file_atomic(UVR_MODEL_DATA_URL, meta_json_path)
        all_meta = json.loads(meta_json_path.read_text(encoding="utf-8"))
        md5_hash = hashlib.md5(onnx_path.read_bytes()).hexdigest()
        if md5_hash in all_meta:
            return onnx_path, all_meta[md5_hash]
    except Exception:
        pass

    return onnx_path, default_cfg


def _run_mdx_vocal_cascade(
    vocals_44k: np.ndarray,
    progress_cb: Callable[[float, str], None] | None = None,
    cancel_event: threading.Event | None = None,
) -> tuple[np.ndarray, np.ndarray]:
    """
    Execute genuine MDX-Net ONNX neural network inference (`UVR_MDXNET_KARA_2.onnx`)
    on a 44.1 kHz stereo vocal stem to separate:
      - lead_vocals (Voix principale)
      - backing_vocals (Chœurs / Voix secondaires = phase-aligned residual)
    Memory-hardened for 4 GB RAM systems (`enable_cpu_mem_arena=False`).
    """
    onnx_path, cfg = _ensure_uvr_kara2_model()

    sess_opts = ort.SessionOptions()
    sess_opts.enable_cpu_mem_arena = False
    sess_opts.enable_mem_pattern = False
    sess_opts.intra_op_num_threads = max(1, int(settings.stemora_cpu_threads))
    sess_opts.inter_op_num_threads = 1
    sess_opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL

    providers = ["CUDAExecutionProvider", "CPUExecutionProvider"] if torch.cuda.is_available() else ["CPUExecutionProvider"]
    session = ort.InferenceSession(str(onnx_path), sess_options=sess_opts, providers=providers)

    input_meta = session.get_inputs()[0]
    input_name = input_meta.name
    in_shape = input_meta.shape  # [batch, 4, dim_f, dim_t]

    dim_f = int(in_shape[2]) if isinstance(in_shape[2], int) else int(cfg.get("mdx_dim_f_set", 2048))
    dim_t = int(in_shape[3]) if isinstance(in_shape[3], int) else (2 ** int(cfg.get("mdx_dim_t_set", 8)))
    n_fft = int(cfg.get("mdx_n_fft_scale_set", 6144))
    if n_fft // 2 + 1 < dim_f:
        n_fft = dim_f * 2
    compensate = float(cfg.get("compensate", 1.035))
    primary_stem = str(cfg.get("primary_stem", "Vocals")).lower()

    hop = 1024
    n_bins = n_fft // 2 + 1
    chunk_size = hop * (dim_t - 1)
    window = torch.hann_window(n_fft, periodic=True, dtype=torch.float32)

    orig_len = vocals_44k.shape[1]
    pad_margin = n_fft // 2
    step = int(chunk_size * 0.75)  # 25% overlap crossfade

    # Reflection/zero padding so chunk windows cover the entire signal cleanly
    tail_pad = chunk_size - ((orig_len + 2 * pad_margin - chunk_size) % step)
    padded = np.pad(vocals_44k, ((0, 0), (pad_margin, pad_margin + tail_pad)), mode="constant")
    total_padded = padded.shape[1]

    starts = list(range(0, max(1, total_padded - chunk_size + 1), step))
    acc = np.zeros((2, total_padded), dtype=np.float32)
    weight_acc = np.zeros(total_padded, dtype=np.float32)
    fade_win = np.bartlett(chunk_size).astype(np.float32)
    fade_win = np.maximum(fade_win, 1e-3)

    for idx, s in enumerate(starts):
        if cancel_event is not None and cancel_event.is_set():
            raise JobCancelledError("Séparation annulée par l'utilisateur.")

        seg = torch.from_numpy(padded[:, s : s + chunk_size])  # (2, chunk_size)
        with torch.no_grad():
            spec = torch.stft(
                seg,
                n_fft=n_fft,
                hop_length=hop,
                window=window,
                center=True,
                return_complex=True,
            )  # (2, n_bins, dim_t)
            spec_real = torch.view_as_real(spec).permute(0, 3, 1, 2)  # (2, 2, n_bins, dim_t)
            ort_in = spec_real.reshape(1, 4, n_bins, dim_t)[:, :, :dim_f, :].contiguous().numpy()

            ort_out = session.run(None, {input_name: ort_in})[0]  # (1, 4, dim_f, dim_t)

            pred = torch.from_numpy(ort_out)
            if dim_f < n_bins:
                freq_pad = torch.zeros((1, 4, n_bins - dim_f, dim_t), dtype=torch.float32)
                pred = torch.cat([pred, freq_pad], dim=2)

            pred_c = torch.view_as_complex(
                pred.reshape(2, 2, n_bins, dim_t).permute(0, 2, 3, 1).contiguous()
            )
            wav_seg = torch.istft(
                pred_c,
                n_fft=n_fft,
                hop_length=hop,
                window=window,
                center=True,
                length=chunk_size,
            ).numpy() * compensate

        acc[:, s : s + chunk_size] += wav_seg * fade_win
        weight_acc[s : s + chunk_size] += fade_win

        if progress_cb is not None:
            pct = 74.0 + 14.0 * ((idx + 1) / len(starts))
            progress_cb(pct, "Isolation Voix principale / Chœurs (MDX-Net ONNX)...")

    del session
    gc.collect()

    primary = acc[:, pad_margin : pad_margin + orig_len] / np.maximum(
        weight_acc[pad_margin : pad_margin + orig_len], 1e-6
    )
    primary = np.clip(primary, -1.0, 1.0).astype(np.float32)

    # In UVR_MDXNET_KARA_2, primary_stem is Lead Vocals ("Vocals") or "Instrumental" (No-harmony/Karaoke).
    # If primary_stem is "no vocals" / "instrumental", primary is backing; for KARA_2 primary_stem is "Vocals" (Lead).
    if "inst" in primary_stem or "no vocal" in primary_stem:
        backing = primary
        lead = (vocals_44k - backing).astype(np.float32)
    else:
        lead = primary
        backing = (vocals_44k - lead).astype(np.float32)

    return lead, backing


class LocalInferenceWorker:
    """
    Executes real PyTorch Demucs v4 (`htdemucs`, `htdemucs_6s`, `htdemucs_ft`)
    and sequential MDX-Net ONNX (`UVR_MDXNET_KARA_2.onnx`) inference locally.
    Strictly memory-bounded for 4 GB RAM CPU hosts while utilizing CUDA automatically if present.
    """

    def __init__(self) -> None:
        _configure_cpu_threads()
        self.device = "cuda" if torch.cuda.is_available() else "cpu"

    def separate(
        self,
        req: SeparationRequest,
        progress_cb: Callable[[float, str], None] | None = None,
        cancel_event: threading.Event | None = None,
    ) -> dict[str, Any]:
        from demucs.apply import apply_model
        from demucs.pretrained import get_model

        if progress_cb:
            progress_cb(4.0, "Décodage haute précision du signal audio...")

        raw_audio, orig_sr = decode_audio(req.input_path)
        orig_channels, orig_samples = raw_audio.shape
        orig_duration = orig_samples / orig_sr

        model_id = req.model_name
        if req.mode == "detailed" and model_id == "htdemucs":
            model_id = "htdemucs_6s"
        if model_id not in MODEL_CATALOG:
            model_id = "htdemucs"

        os.environ["TORCH_HOME"] = str(settings.model_cache_path)
        os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

        if progress_cb:
            progress_cb(8.0, f"Chargement du modèle neuronal {model_id}...")

        model = get_model(model_id)
        model.eval()
        model_sr = int(model.samplerate)  # 44100 Hz
        model_sources: list[str] = list(model.sources)

        stereo_in, was_mono = ensure_stereo_for_model(raw_audio)
        if orig_sr != model_sr:
            expected_44k = int(round(orig_samples * model_sr / orig_sr))
            mix_44k = resample_exact(stereo_in, orig_sr, model_sr, expected_samples=expected_44k)
        else:
            mix_44k = stereo_in

        del raw_audio, stereo_in
        gc.collect()

        # Demucs normalizes input around mean/std for optimal SDR
        ref_mono = mix_44k.mean(axis=0)
        ref_mean = float(ref_mono.mean())
        ref_std = float(ref_mono.std())
        if ref_std < 1e-6:
            ref_std = 1.0
        del ref_mono

        mix_tensor = torch.from_numpy(((mix_44k - ref_mean) / ref_std).astype(np.float32)).unsqueeze(0)

        # Compute expected chunk count for real progress telemetry
        sub_model = model.models[0] if hasattr(model, "models") else model
        num_bag_models = len(model.models) if hasattr(model, "models") else 1
        seg_sec = float(getattr(sub_model, "segment", settings.stemora_demucs_segment_seconds))
        overlap = float(settings.stemora_demucs_overlap)
        seg_samples = int(model_sr * seg_sec)
        stride = max(1, int((1.0 - overlap) * seg_samples))
        chunks_per_pass = max(1, len(range(0, mix_44k.shape[1], stride)))
        shifts_eff = max(0, int(req.shifts))
        passes = num_bag_models * max(1, shifts_eff)
        total_chunks = max(1, chunks_per_pass * passes)
        done_chunks = 0

        end_pct = 72.0 if req.enable_vocal_cascade else 86.0

        def _demucs_cb(state_dict: dict[str, Any]) -> None:
            nonlocal done_chunks
            if cancel_event is not None and cancel_event.is_set():
                raise JobCancelledError("Séparation annulée par l'utilisateur.")
            if state_dict.get("state") == "end":
                done_chunks += 1
                if progress_cb:
                    frac = min(1.0, done_chunks / total_chunks)
                    pct = 10.0 + (end_pct - 10.0) * frac
                    progress_cb(round(pct, 1), f"Inférence IA {model_id} ({done_chunks}/{total_chunks} segments)...")

        if progress_cb:
            progress_cb(10.0, f"Séparation des sources audio ({model_id} sur {self.device.upper()})...")

        with torch.inference_mode():
            estimates = apply_model(
                model,
                mix_tensor,
                shifts=shifts_eff,
                split=True,
                overlap=overlap,
                progress=False,
                device=self.device,
                num_workers=0,
                segment=None,
                callback=_demucs_cb,
            )  # (1, S, 2, N_44k)

        # Denormalize back to true physical amplitude
        stems_np: dict[str, np.ndarray] = {}
        est_np = estimates.squeeze(0).cpu().numpy()
        for idx, src_name in enumerate(model_sources):
            stems_np[src_name] = (est_np[idx] * ref_std + ref_mean).astype(np.float32)

        # Release PyTorch model & intermediate tensors BEFORE optional ONNX vocal cascade!
        del estimates, est_np, mix_tensor, model, mix_44k
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        gc.collect()

        # Phase-accurate instrumental computed in float32 from non-vocal stems
        non_vocal_keys = [k for k in model_sources if k != "vocals"]
        requested_set = set(req.requested_stems) if req.requested_stems else None

        if requested_set is None or "instrumental" in requested_set:
            inst = np.zeros_like(stems_np[non_vocal_keys[0]], dtype=np.float32)
            for k in non_vocal_keys:
                inst += stems_np[k]
            # Only emit `instrumental` if explicitly requested or in standard fast mode
            if requested_set and "instrumental" in requested_set:
                stems_np["instrumental"] = inst
            elif req.mode == "fast" and requested_set is None:
                stems_np["instrumental"] = inst

        # Optional Pass 2: MDX-Net ONNX Vocal Cascade (Lead Vocals vs Backing Vocals / Choir)
        cascade_applied = False
        if req.enable_vocal_cascade and "vocals" in stems_np:
            if progress_cb:
                progress_cb(73.0, "Démarrage de la cascade vocale MDX-Net (Voix principale / Chœurs)...")
            lead_44k, backing_44k = _run_mdx_vocal_cascade(
                stems_np["vocals"], progress_cb=progress_cb, cancel_event=cancel_event
            )
            stems_np["lead_vocals"] = lead_44k
            stems_np["backing_vocals"] = backing_44k
            cascade_applied = True
            # If user didn't specifically ask for combined "vocals" alongside lead/backing, keep stems clean
            if requested_set is None or "vocals" not in requested_set:
                del stems_np["vocals"]

        # Filter to requested stems if specified
        if requested_set is not None:
            filtered = {k: v for k, v in stems_np.items() if k in requested_set}
            if filtered:
                stems_np = filtered

        # Determine final export sample rate & exact target sample count (zero temporal drift!)
        out_sr = int(req.output_sample_rate or orig_sr)
        target_samples = orig_samples if out_sr == orig_sr else int(round(orig_samples * out_sr / orig_sr))

        req.output_dir.mkdir(parents=True, exist_ok=True)
        produced_stems: list[dict[str, Any]] = []
        stem_keys = list(stems_np.keys())

        for idx, stem_key in enumerate(stem_keys):
            if cancel_event is not None and cancel_event.is_set():
                raise JobCancelledError("Séparation annulée par l'utilisateur.")

            if progress_cb:
                pct = 88.0 + 11.0 * ((idx + 1) / max(1, len(stem_keys)))
                progress_cb(round(pct, 1), f"Encodage & calcul de forme d'onde ({stem_key})...")

            arr = stems_np.pop(stem_key)
            if out_sr != model_sr or arr.shape[1] != target_samples:
                arr = resample_exact(arr, model_sr, out_sr, expected_samples=target_samples)
            arr = restore_channels(arr, preserve_stereo=req.preserve_stereo, orig_was_mono=was_mono)

            peaks = compute_waveform_peaks(arr, num_bins=1000)
            peak_amp = float(np.max(np.abs(arr))) if arr.size else 0.0
            rms_amp = float(np.sqrt(np.mean(arr * arr))) if arr.size else 0.0
            peak_db = -120.0 if peak_amp <= 1e-6 else round(20.0 * math.log10(peak_amp), 2)
            rms_db = -120.0 if rms_amp <= 1e-6 else round(20.0 * math.log10(rms_amp), 2)

            out_file = encode_audio(
                arr,
                out_sr,
                req.output_dir / stem_key,
                fmt=req.export_format,
                bit_depth=req.bit_depth,
            )
            peaks_file = req.output_dir / f"{stem_key}.peaks.json"
            peaks_file.write_text(json.dumps(peaks), encoding="utf-8")

            meta_ui = STEM_DISPLAY_META.get(
                stem_key,
                {"label": stem_key.replace("_", " ").title(), "icon": "audio-lines", "color": "#8B5CF6"},
            )
            produced_stems.append(
                {
                    "id": stem_key,
                    "name": meta_ui["label"],
                    "icon": meta_ui["icon"],
                    "color": meta_ui["color"],
                    "filename": out_file.name,
                    "format": req.export_format.upper(),
                    "sample_rate": out_sr,
                    "channels": int(arr.shape[0]),
                    "samples": int(arr.shape[1]),
                    "duration_seconds": round(arr.shape[1] / out_sr, 4),
                    "size_bytes": out_file.stat().st_size,
                    "peak_dbfs": peak_db,
                    "rms_dbfs": rms_db,
                    "peaks": peaks,
                }
            )
            del arr
            gc.collect()

        if progress_cb:
            progress_cb(100.0, "Séparation terminée avec succès.")

        return {
            "model_used": model_id,
            "vocal_cascade_used": cascade_applied,
            "device": self.device,
            "worker_mode": "local",
            "original_sample_rate": orig_sr,
            "original_channels": orig_channels,
            "output_sample_rate": out_sr,
            "duration_seconds": round(orig_duration, 4),
            "target_samples": target_samples,
            "stems": produced_stems,
            "limitations_notice": MODEL_CATALOG[model_id]["limitations_fr"],
        }


class RemoteGPUWorker:
    """
    Plug-and-play adapter forwarding heavy inference jobs to a remote CUDA GPU worker
    (`STEMORA_WORKER_MODE=remote_gpu`), with optional automatic fallback to `LocalInferenceWorker`.
    """

    def __init__(self, local_fallback: LocalInferenceWorker) -> None:
        self.url = settings.stemora_remote_worker_url.rstrip("/")
        self.token = settings.stemora_remote_worker_token
        self.fallback = local_fallback

    def separate(
        self,
        req: SeparationRequest,
        progress_cb: Callable[[float, str], None] | None = None,
        cancel_event: threading.Event | None = None,
    ) -> dict[str, Any]:
        if not self.url:
            if settings.stemora_remote_fallback_to_local:
                return self.fallback.separate(req, progress_cb=progress_cb, cancel_event=cancel_event)
            raise RuntimeError("STEMORA_REMOTE_WORKER_URL n'est pas configuré pour le mode remote_gpu.")

        headers = {"Authorization": f"Bearer {self.token}"} if self.token else {}
        try:
            if progress_cb:
                progress_cb(5.0, "Envoi sécurisé vers le Worker GPU distant...")
            with httpx.Client(timeout=900.0) as client:
                with req.input_path.open("rb") as f:
                    resp = client.post(
                        f"{self.url}/internal/worker/separate",
                        headers=headers,
                        files={"file": (req.input_path.name, f, "application/octet-stream")},
                        data={
                            "mode": req.mode,
                            "model_name": req.model_name,
                            "enable_vocal_cascade": str(req.enable_vocal_cascade).lower(),
                            "export_format": req.export_format,
                            "requested_stems": json.dumps(req.requested_stems or []),
                        },
                    )
                    resp.raise_for_status()
                    payload = resp.json()
                    req.output_dir.mkdir(parents=True, exist_ok=True)
                    for stem in payload.get("stems", []):
                        dl = client.get(f"{self.url}{stem['download_path']}", headers=headers)
                        dl.raise_for_status()
                        (req.output_dir / stem["filename"]).write_bytes(dl.content)
                    payload["worker_mode"] = "remote_gpu"
                    if progress_cb:
                        progress_cb(100.0, "Séparation GPU distante terminée.")
                    return payload
        except Exception:
            if settings.stemora_remote_fallback_to_local:
                if progress_cb:
                    progress_cb(6.0, "Worker GPU distant indisponible — bascule sur le moteur local...")
                return self.fallback.separate(req, progress_cb=progress_cb, cancel_event=cancel_event)
            raise


class SeparationEngine:
    def __init__(self) -> None:
        self._local = LocalInferenceWorker()
        self._remote = RemoteGPUWorker(self._local)

    def run(
        self,
        req: SeparationRequest,
        progress_cb: Callable[[float, str], None] | None = None,
        cancel_event: threading.Event | None = None,
    ) -> dict[str, Any]:
        if settings.stemora_worker_mode.lower() == "remote_gpu":
            return self._remote.separate(req, progress_cb=progress_cb, cancel_event=cancel_event)
        return self._local.separate(req, progress_cb=progress_cb, cancel_event=cancel_event)


engine = SeparationEngine()

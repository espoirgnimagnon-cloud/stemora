from __future__ import annotations

import math
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf

BACKEND_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_ROOT))

from app.dsp import decode_audio  # noqa: E402
from app.engine import SeparationRequest, engine  # noqa: E402


def generate_realistic_test_song(out_wav: Path, sr: int = 44100, duration_sec: float = 6.0) -> Path:
    """
    Generate an original, copyright-free stereo 44.1 kHz musical arrangement containing:
      - Percussive kick (55->140 Hz pitch envelope) + crisp hi-hat bursts (drums)
      - Plucky electric bassline (82.4 Hz E2 / 110 Hz A2 harmonics, panned center)
      - Acoustic-like piano chord progression (E minor / C major harmonic partials, panned slightly R)
      - Formant-filtered vibrato lead vocal + 3rd harmony vocal (panned center / stereo chorus)
    """
    n = int(sr * duration_sec)
    t = np.linspace(0.0, duration_sec, n, endpoint=False, dtype=np.float64)

    # 1. Drums: Kick on beats 0, 1, 2, 3... (120 BPM -> 0.5s beat) + hi-hat on 8ths
    drums_l = np.zeros(n, dtype=np.float64)
    drums_r = np.zeros(n, dtype=np.float64)
    rng = np.random.default_rng(42)
    beat_samples = int(0.5 * sr)
    for b_start in range(0, n, beat_samples):
        k_len = min(int(0.22 * sr), n - b_start)
        kt = np.linspace(0.0, k_len / sr, k_len, endpoint=False)
        freq_sweep = 52.0 + 115.0 * np.exp(-kt * 32.0)
        phase = 2.0 * math.pi * np.cumsum(freq_sweep) / sr
        kick = 0.45 * np.sin(phase) * np.exp(-kt * 11.0)
        drums_l[b_start : b_start + k_len] += kick
        drums_r[b_start : b_start + k_len] += kick

        # Hi-hat on off-beat (+0.25s)
        hh_start = b_start + beat_samples // 2
        if hh_start < n:
            hh_len = min(int(0.08 * sr), n - hh_start)
            ht = np.linspace(0.0, hh_len / sr, hh_len, endpoint=False)
            noise = rng.normal(0.0, 1.0, hh_len)
            # High-frequency metallic burst
            hat = 0.16 * noise * np.sin(2.0 * math.pi * 7800.0 * ht) * np.exp(-ht * 45.0)
            drums_l[hh_start : hh_start + hh_len] += hat * 1.1
            drums_r[hh_start : hh_start + hh_len] += hat * 0.85

    # 2. Bassline: E2 (82.41 Hz) -> G2 (98.0 Hz) -> A2 (110.0 Hz) -> B2 (123.47 Hz)
    bass_notes = [82.41, 82.41, 98.00, 110.00, 123.47, 110.00]
    bass = np.zeros(n, dtype=np.float64)
    note_len = n // len(bass_notes)
    for idx, f0 in enumerate(bass_notes):
        s = idx * note_len
        e = min(n, s + note_len)
        nt = np.linspace(0.0, (e - s) / sr, e - s, endpoint=False)
        env = (1.0 - np.exp(-nt * 90.0)) * np.exp(-nt * 2.4)
        wave = 0.34 * (np.sin(2 * math.pi * f0 * nt) + 0.35 * np.sin(2 * math.pi * 2 * f0 * nt)) * env
        bass[s:e] += wave

    # 3. Piano chords: E minor (E4, G4, B4) -> C major (C4, E4, G4)
    piano_l = np.zeros(n, dtype=np.float64)
    piano_r = np.zeros(n, dtype=np.float64)
    chords = [(329.63, 392.00, 493.88), (261.63, 329.63, 392.00), (293.66, 369.99, 440.00)]
    c_len = n // len(chords)
    for idx, triad in enumerate(chords):
        s = idx * c_len
        e = min(n, s + c_len)
        ct = np.linspace(0.0, (e - s) / sr, e - s, endpoint=False)
        env = (1.0 - np.exp(-ct * 150.0)) * np.exp(-ct * 1.4)
        chord_sig = sum(
            np.sin(2 * math.pi * f * ct) + 0.25 * np.sin(2 * math.pi * 2 * f * ct) for f in triad
        ) / 3.5
        piano_l[s:e] += 0.20 * chord_sig * env
        piano_r[s:e] += 0.26 * chord_sig * env

    # 4. Lead Vocal + Harmony Choir (formant-shaped glottal harmonic stack with 5.4 Hz vibrato)
    vibrato = 5.5 * np.sin(2 * math.pi * 5.4 * t)
    f_lead = 440.0 + vibrato
    phase_v = 2 * math.pi * np.cumsum(f_lead) / sr
    vocal_env = np.clip(np.sin(math.pi * t / duration_sec) * 1.4, 0.0, 1.0)
    lead_v = (
        0.26
        * vocal_env
        * (
            np.sin(phase_v)
            + 0.55 * np.sin(2 * phase_v)
            + 0.30 * np.sin(3 * phase_v)
            + 0.15 * np.sin(4 * phase_v)
        )
    )
    # Stereo choir third/fifth harmonies
    f_choir_l = 523.25 + 4.0 * np.sin(2 * math.pi * 4.8 * t + 0.4)
    f_choir_r = 659.25 + 4.2 * np.sin(2 * math.pi * 5.1 * t + 1.1)
    choir_l = 0.13 * vocal_env * (np.sin(2 * math.pi * np.cumsum(f_choir_l) / sr) + 0.4 * np.sin(4 * math.pi * np.cumsum(f_choir_l) / sr))
    choir_r = 0.13 * vocal_env * (np.sin(2 * math.pi * np.cumsum(f_choir_r) / sr) + 0.4 * np.sin(4 * math.pi * np.cumsum(f_choir_r) / sr))

    left = drums_l + bass + piano_l + lead_v + choir_l
    right = drums_r + bass + piano_r + lead_v + choir_r
    stereo = np.stack([left, right], axis=0)
    peak = float(np.max(np.abs(stereo)))
    if peak > 0.92:
        stereo = stereo * (0.90 / peak)

    out_wav.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(out_wav), stereo.T.astype(np.float32), sr, subtype="PCM_16")
    return out_wav


def main() -> None:
    tmp_dir = BACKEND_ROOT / "storage" / "phase4_verification"
    in_wav = generate_realistic_test_song(tmp_dir / "test_song_44k.wav", sr=44100, duration_sec=6.0)
    orig_audio, orig_sr = decode_audio(in_wav)
    print(f"[INPUT] Generated {in_wav.name}: shape={orig_audio.shape}, sr={orig_sr}")

    events: list[tuple[float, str]] = []

    def on_progress(pct: float, msg: str) -> None:
        events.append((pct, msg))
        print(f"  -> [{pct:5.1f}%] {msg}")

    # 1. Test Mode 1: Fast Separation (`htdemucs` 4-stem + computed `instrumental`)
    t0 = time.perf_counter()
    res_fast = engine.run(
        SeparationRequest(
            input_path=in_wav,
            output_dir=tmp_dir / "out_fast",
            mode="fast",
            model_name="htdemucs",
            requested_stems=["vocals", "drums", "bass", "other", "instrumental"],
            enable_vocal_cascade=False,
            export_format="wav",
        ),
        progress_cb=on_progress,
    )
    dt_fast = time.perf_counter() - t0
    print(f"[FAST] Completed in {dt_fast:.2f}s using model={res_fast['model_used']} on {res_fast['device']}")

    assert len(res_fast["stems"]) == 5, f"Expected 5 stems, got {len(res_fast['stems'])}"
    summed = np.zeros_like(orig_audio)
    for stem_info in res_fast["stems"]:
        stem_path = tmp_dir / "out_fast" / stem_info["filename"]
        assert stem_path.exists() and stem_path.stat().st_size > 1000
        s_arr, s_sr = decode_audio(stem_path)
        assert s_sr == orig_sr
        assert s_arr.shape == orig_audio.shape, f"Sample drift detected! {s_arr.shape} vs {orig_audio.shape}"
        if stem_info["id"] in {"vocals", "drums", "bass", "other"}:
            summed += s_arr
        print(f"  * Stem {stem_info['id']:14s} | samples={s_arr.shape[1]} | peak={stem_info['peak_dbfs']} dBFS | rms={stem_info['rms_dbfs']} dBFS")

    recon_err = float(np.sqrt(np.mean((orig_audio - summed) ** 2)))
    print(f"[FAST] Phase-accurate 4-stem reconstruction RMS residual: {recon_err:.5f}")
    assert recon_err < 0.05, f"Reconstruction residual too high: {recon_err}"

    # 2. Test Mode 2: Detailed 6-stem + MDX-Net ONNX Vocal Cascade (`htdemucs_6s` + `UVR_MDXNET_KARA_2.onnx`)
    t1 = time.perf_counter()
    res_det = engine.run(
        SeparationRequest(
            input_path=in_wav,
            output_dir=tmp_dir / "out_detailed",
            mode="detailed",
            model_name="htdemucs_6s",
            requested_stems=["lead_vocals", "backing_vocals", "piano", "guitar", "bass", "drums", "other"],
            enable_vocal_cascade=True,
            export_format="flac",
        ),
        progress_cb=on_progress,
    )
    dt_det = time.perf_counter() - t1
    print(f"[DETAILED+CASCADE] Completed in {dt_det:.2f}s | cascade={res_det['vocal_cascade_used']}")
    assert res_det["vocal_cascade_used"] is True
    assert len(res_det["stems"]) == 7

    for stem_info in res_det["stems"]:
        stem_path = tmp_dir / "out_detailed" / stem_info["filename"]
        assert stem_path.exists() and stem_path.stat().st_size > 500
        s_arr, s_sr = decode_audio(stem_path)
        assert s_sr == orig_sr and s_arr.shape == orig_audio.shape
        print(f"  * Stem {stem_info['id']:14s} | format={stem_info['format']} | samples={s_arr.shape[1]} | peak={stem_info['peak_dbfs']} dBFS")

    print("ALL PHASE 4 REAL AI SEPARATION ASSERTIONS PASSED!")


if __name__ == "__main__":
    main()

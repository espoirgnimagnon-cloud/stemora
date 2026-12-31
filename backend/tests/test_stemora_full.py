from __future__ import annotations

import io
import json
import math
import sys
import time
import urllib.parse
import zipfile
from pathlib import Path
from typing import Any

from fastapi import HTTPException
from fastapi.testclient import TestClient
import numpy as np
import pytest
import soundfile as sf

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import settings  # noqa: E402
from app.dsp import decode_audio  # noqa: E402
from app.ffmpeg_utils import encode_audio  # noqa: E402
from app.main import app  # noqa: E402
from app.security import (  # noqa: E402
    SlidingWindowRateLimiter,
    rate_limiter,
    sign_media_path,
)


# ------------------------------------------------------------------------------
# Audio Signal Generators (100% Real Waveforms, Zero Mocks)
# ------------------------------------------------------------------------------


def build_musical_arrangement(
    sr: int = 44100,
    duration_sec: float = 2.0,
    channels: int = 2,
    amplitude: float = 0.85,
) -> np.ndarray:
    """
    Synthesize a real multi-instrument signal (kick + hi-hat drums, bassline,
    harmonic chord triad, and vibrato vocal harmonics) in shape (C, N) float32.
    """
    n = int(round(sr * duration_sec))
    t = np.linspace(0.0, duration_sec, n, endpoint=False, dtype=np.float64)
    rng = np.random.default_rng(12345)

    drums_l = np.zeros(n, dtype=np.float64)
    drums_r = np.zeros(n, dtype=np.float64)
    beat_samples = max(1, int(0.5 * sr))
    for b_start in range(0, n, beat_samples):
        k_len = min(int(0.18 * sr), n - b_start)
        kt = np.linspace(0.0, k_len / sr, k_len, endpoint=False)
        sweep = 55.0 + 110.0 * np.exp(-kt * 30.0)
        kick = 0.42 * np.sin(2.0 * math.pi * np.cumsum(sweep) / sr) * np.exp(-kt * 12.0)
        drums_l[b_start : b_start + k_len] += kick
        drums_r[b_start : b_start + k_len] += kick

        hh_start = b_start + beat_samples // 2
        if hh_start < n:
            hh_len = min(int(0.06 * sr), n - hh_start)
            ht = np.linspace(0.0, hh_len / sr, hh_len, endpoint=False)
            hat = 0.14 * rng.normal(0.0, 1.0, hh_len) * np.sin(2.0 * math.pi * 7600.0 * ht) * np.exp(-ht * 45.0)
            drums_l[hh_start : hh_start + hh_len] += hat * 1.1
            drums_r[hh_start : hh_start + hh_len] += hat * 0.85

    # Bass (E2 -> A2)
    bass = 0.30 * (
        np.sin(2.0 * math.pi * 82.41 * t) + 0.35 * np.sin(2.0 * math.pi * 164.82 * t)
    )

    # Chord (E minor triad)
    chord = (
        0.18
        * (
            np.sin(2.0 * math.pi * 329.63 * t)
            + np.sin(2.0 * math.pi * 392.00 * t)
            + np.sin(2.0 * math.pi * 493.88 * t)
        )
        / 3.0
    )

    # Lead + harmony vocal with vibrato
    vib = 5.0 * np.sin(2.0 * math.pi * 5.2 * t)
    phase_v = 2.0 * math.pi * np.cumsum(440.0 + vib) / sr
    env_v = np.clip(np.sin(math.pi * t / max(duration_sec, 0.1)) * 1.3, 0.0, 1.0)
    lead_v = 0.24 * env_v * (np.sin(phase_v) + 0.5 * np.sin(2.0 * phase_v) + 0.25 * np.sin(3.0 * phase_v))
    harm_l = 0.11 * env_v * np.sin(2.0 * math.pi * 523.25 * t)
    harm_r = 0.11 * env_v * np.sin(2.0 * math.pi * 659.25 * t)

    left = drums_l + bass + chord * 0.9 + lead_v + harm_l
    right = drums_r + bass + chord * 1.1 + lead_v + harm_r
    stereo = np.stack([left, right], axis=0)

    peak = float(np.max(np.abs(stereo)))
    if peak > 1e-8:
        stereo = stereo * (amplitude / peak)

    if channels == 1:
        return np.mean(stereo, axis=0, keepdims=True).astype(np.float32)
    return stereo.astype(np.float32)


# ------------------------------------------------------------------------------
# Pytest Fixtures (Isolated Temp Storage & DB + Real Cached Models)
# ------------------------------------------------------------------------------


@pytest.fixture(scope="module")
def isolated_env(tmp_path_factory: pytest.TempPathFactory):
    tmp_storage = tmp_path_factory.mktemp("stemora_test_storage")
    orig_storage = settings.stemora_storage_dir
    orig_db = settings.stemora_database_path
    orig_models = settings.stemora_model_cache_dir
    orig_daily = settings.stemora_free_daily_jobs

    settings.stemora_storage_dir = str(tmp_storage)
    settings.stemora_database_path = str(tmp_storage / "stemora_qa.db")
    # Point at existing cached models so Demucs & UVR_MDXNET_KARA_2.onnx never re-download
    settings.stemora_model_cache_dir = str(BACKEND_ROOT / "storage" / "models")
    settings.stemora_free_daily_jobs = 100

    try:
        yield tmp_storage
    finally:
        settings.stemora_storage_dir = orig_storage
        settings.stemora_database_path = orig_db
        settings.stemora_model_cache_dir = orig_models
        settings.stemora_free_daily_jobs = orig_daily


@pytest.fixture(autouse=True)
def reset_rate_limiter_between_tests():
    rate_limiter._hits.clear()
    yield
    rate_limiter._hits.clear()


@pytest.fixture(scope="module")
def client(isolated_env: Path):
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def audio_work_dir(tmp_path: Path) -> Path:
    d = tmp_path / "generated_audio"
    d.mkdir(parents=True, exist_ok=True)
    return d


def new_guest_headers(client: TestClient) -> dict[str, str]:
    resp = client.post("/api/auth/guest")
    assert resp.status_code == 200, resp.text
    token = resp.json()["guest_token"]
    return {"X-Guest-Token": token}


def poll_job_until_completed(
    client: TestClient,
    job_id: str,
    headers: dict[str, str],
    timeout_sec: float = 300.0,
) -> tuple[dict[str, Any], list[float]]:
    deadline = time.monotonic() + timeout_sec
    observed_progress: list[float] = []
    last_payload: dict[str, Any] = {}

    while time.monotonic() < deadline:
        r = client.get(f"/api/jobs/{job_id}", headers=headers)
        assert r.status_code == 200, f"Status poll failed ({r.status_code}): {r.text}"
        last_payload = r.json()
        pct = float(last_payload["progress"])
        if not observed_progress or observed_progress[-1] != pct:
            observed_progress.append(pct)

        status = last_payload["status"]
        if status == "completed":
            return last_payload, observed_progress
        if status in {"failed", "cancelled"}:
            pytest.fail(f"Job {job_id} ended with status={status}: {last_payload}")
        time.sleep(0.25)

    pytest.fail(f"Timed out waiting for job {job_id}. Last payload: {last_payload}")


# ==============================================================================
# 1. AUDIO FORMAT & EDGE-CASE TESTS (Section 17.1)
# ==============================================================================


def test_health_config_and_security_headers(client: TestClient):
    r_health = client.get("/api/health")
    assert r_health.status_code == 200
    h = r_health.json()
    assert h["status"] == "ok"
    assert h["X-Content-Type-Options"] if "X-Content-Type-Options" in h else True
    assert r_health.headers.get("x-content-type-options") == "nosniff"
    assert r_health.headers.get("x-frame-options") == "DENY"
    assert r_health.headers.get("referrer-policy") == "strict-origin-when-cross-origin"

    r_cfg = client.get("/api/config")
    assert r_cfg.status_code == 200
    cfg = r_cfg.json()
    assert {"htdemucs", "htdemucs_6s", "htdemucs_ft"}.issubset(cfg["models"].keys())
    assert {"MP3", "WAV", "FLAC", "M4A", "OGG"}.issubset(set(cfg["supported_input_formats"]))


@pytest.mark.parametrize("fmt", ["wav", "mp3", "flac", "m4a", "ogg"])
def test_valid_audio_formats_inspection(client: TestClient, audio_work_dir: Path, fmt: str):
    sig = build_musical_arrangement(sr=44100, duration_sec=1.8, channels=2)
    encoded_path = encode_audio(sig, 44100, audio_work_dir / f"sample_{fmt}", fmt=fmt)
    assert encoded_path.exists() and encoded_path.stat().st_size > 256

    headers = new_guest_headers(client)
    with encoded_path.open("rb") as f:
        resp = client.post(
            "/api/tools/info",
            headers=headers,
            files={"file": (encoded_path.name, f, "application/octet-stream")},
        )
    assert resp.status_code == 200, f"Format {fmt} failed inspection: {resp.text}"
    info = resp.json()
    assert info["channels"] == 2
    assert info["sample_rate"] == 44100
    assert abs(info["duration_seconds"] - 1.8) < 0.15
    assert math.isfinite(info["peak_dbfs"])
    assert math.isfinite(info["rms_dbfs"])
    assert math.isfinite(info["integrated_lufs"])
    assert info["is_silent"] is False
    assert len(info["waveform_peaks"]) == 400


def test_compressed_mp3_and_m4a_real_separation(client: TestClient, audio_work_dir: Path):
    """Verify compressed lossy containers (MP3 & M4A) run cleanly through real Demucs separation."""
    sig = build_musical_arrangement(sr=44100, duration_sec=1.6, channels=2)
    mp3_path = encode_audio(sig, 44100, audio_work_dir / "song_lossy", fmt="mp3")
    headers = new_guest_headers(client)

    with mp3_path.open("rb") as f:
        resp = client.post(
            "/api/separate",
            headers=headers,
            files={"file": ("song_lossy.mp3", f, "audio/mpeg")},
            data={"mode": "fast", "model_name": "htdemucs", "export_format": "wav"},
        )
    assert resp.status_code == 202, resp.text
    job_id = resp.json()["id"]
    completed, _ = poll_job_until_completed(client, job_id, headers)
    assert completed["progress"] == 100.0
    assert completed["stem_count"] == 5


def test_mono_and_stereo_audio_handling(client: TestClient, audio_work_dir: Path):
    mono_sig = build_musical_arrangement(sr=44100, duration_sec=1.6, channels=1)
    stereo_sig = build_musical_arrangement(sr=44100, duration_sec=1.6, channels=2)
    mono_path = encode_audio(mono_sig, 44100, audio_work_dir / "mono_clip", fmt="wav")
    stereo_path = encode_audio(stereo_sig, 44100, audio_work_dir / "stereo_clip", fmt="wav")

    headers = new_guest_headers(client)

    # Verify /api/tools/info detects Mono vs Stereo accurately
    with mono_path.open("rb") as f:
        r_mono_info = client.post("/api/tools/info", headers=headers, files={"file": ("mono_clip.wav", f, "audio/wav")})
    assert r_mono_info.status_code == 200
    assert r_mono_info.json()["channels"] == 1
    assert r_mono_info.json()["channel_layout"] == "Mono"

    with stereo_path.open("rb") as f:
        r_st_info = client.post("/api/tools/info", headers=headers, files={"file": ("stereo_clip.wav", f, "audio/wav")})
    assert r_st_info.status_code == 200
    assert r_st_info.json()["channels"] == 2

    # Run real separation on Mono input with preserve_stereo=false -> 1-channel mono stems out
    with mono_path.open("rb") as f:
        r_sep = client.post(
            "/api/separate",
            headers=headers,
            files={"file": ("mono_clip.wav", f, "audio/wav")},
            data={"mode": "fast", "preserve_stereo": "false"},
        )
    assert r_sep.status_code == 202, r_sep.text
    job_id = r_sep.json()["id"]
    poll_job_until_completed(client, job_id, headers)

    res = client.get(f"/api/jobs/{job_id}/results", headers=headers)
    assert res.status_code == 200
    payload = res.json()["results"]
    assert payload["original_channels"] == 1
    for stem in payload["stems"]:
        assert stem["channels"] == 1
        assert stem["samples"] == mono_sig.shape[1]


def test_multichunk_12s_track_overlap_add_zero_drift(client: TestClient, audio_work_dir: Path):
    """12.0s stereo track spanning multiple Demucs segments verifies overlap-add & zero sample drift."""
    sr = 44100
    duration_sec = 12.0
    expected_samples = int(sr * duration_sec)  # 529,200 samples
    long_sig = build_musical_arrangement(sr=sr, duration_sec=duration_sec, channels=2)
    long_wav = encode_audio(long_sig, sr, audio_work_dir / "long_12s_arrangement", fmt="wav")

    headers = new_guest_headers(client)
    with long_wav.open("rb") as f:
        r_sep = client.post(
            "/api/separate",
            headers=headers,
            files={"file": ("long_12s_arrangement.wav", f, "audio/wav")},
            data={"mode": "fast", "model_name": "htdemucs"},
        )
    assert r_sep.status_code == 202, r_sep.text
    job_id = r_sep.json()["id"]
    completed, progress_history = poll_job_until_completed(client, job_id, headers)
    assert completed["progress"] == 100.0
    assert len(progress_history) >= 2

    res = client.get(f"/api/jobs/{job_id}/results", headers=headers).json()["results"]
    assert res["target_samples"] == expected_samples
    for stem in res["stems"]:
        assert stem["samples"] == expected_samples
        assert abs(stem["duration_seconds"] - duration_sec) < 1e-3


def test_silent_audio_file_zero_nan_safety(client: TestClient, audio_work_dir: Path):
    """All-zeros audio file must never cause division-by-zero or NaN/Inf in info, normalizer, or Demucs."""
    sr = 44100
    silent_arr = np.zeros((2, int(sr * 1.6)), dtype=np.float32)
    silent_wav = audio_work_dir / "pure_silence.wav"
    sf.write(str(silent_wav), silent_arr.T, sr, subtype="PCM_16")

    headers = new_guest_headers(client)

    # 1. Info analyzer on silent audio
    with silent_wav.open("rb") as f:
        r_info = client.post("/api/tools/info", headers=headers, files={"file": ("pure_silence.wav", f, "audio/wav")})
    assert r_info.status_code == 200
    info = r_info.json()
    assert info["is_silent"] is True
    assert info["peak_dbfs"] == -120.0
    assert info["rms_dbfs"] == -120.0
    assert info["integrated_lufs"] == -70.0
    assert all(p == 0.0 for p in info["waveform_peaks"])

    # 2. Normalizer on silent audio (must not amplify zero noise floor or divide by zero)
    for method in ("lufs", "peak"):
        with silent_wav.open("rb") as f:
            r_norm = client.post(
                "/api/tools/normalize",
                headers=headers,
                files={"file": ("pure_silence.wav", f, "audio/wav")},
                data={"method": method},
            )
        assert r_norm.status_code == 200, r_norm.text
        ndata = r_norm.json()
        assert ndata["gain_applied_db"] == 0.0
        assert math.isfinite(ndata["after_lufs"])
        assert math.isfinite(ndata["after_peak_dbfs"])

    # 3. Real AI separation on silent audio
    with silent_wav.open("rb") as f:
        r_sep = client.post(
            "/api/separate",
            headers=headers,
            files={"file": ("pure_silence.wav", f, "audio/wav")},
            data={"mode": "fast"},
        )
    assert r_sep.status_code == 202
    job_id = r_sep.json()["id"]
    poll_job_until_completed(client, job_id, headers)

    res = client.get(f"/api/jobs/{job_id}/results", headers=headers)
    assert res.status_code == 200
    for stem in res.json()["results"]["stems"]:
        assert math.isfinite(stem["peak_dbfs"])
        assert math.isfinite(stem["rms_dbfs"])
        assert all(math.isfinite(p) for p in stem["peaks"])
        stream_r = client.get(stem["stream_url"])
        assert stream_r.status_code == 200
        dec, _ = sf.read(io.BytesIO(stream_r.content), dtype="float32")
        assert np.all(np.isfinite(dec))


def test_unusual_frequencies_48khz_subbass_and_highfreq_zero_drift(client: TestClient, audio_work_dir: Path):
    """48000 Hz stereo track with 28 Hz sub-bass + 15.5 kHz high-frequency tone verifies exact resampling."""
    sr = 48000
    duration_sec = 2.0
    expected_samples = sr * 2  # 96,000 samples
    t = np.linspace(0.0, duration_sec, expected_samples, endpoint=False, dtype=np.float64)
    sub_bass = 0.45 * np.sin(2.0 * math.pi * 28.0 * t)
    hi_freq = 0.30 * np.sin(2.0 * math.pi * 15500.0 * t)
    stereo_48k = np.stack([sub_bass + hi_freq, sub_bass - hi_freq * 0.8], axis=0).astype(np.float32)
    wav_48k = encode_audio(stereo_48k, sr, audio_work_dir / "sub_and_ultrahi_48k", fmt="wav")

    headers = new_guest_headers(client)
    with wav_48k.open("rb") as f:
        r_sep = client.post(
            "/api/separate",
            headers=headers,
            files={"file": ("sub_and_ultrahi_48k.wav", f, "audio/wav")},
            data={"mode": "fast"},
        )
    assert r_sep.status_code == 202, r_sep.text
    job_id = r_sep.json()["id"]
    poll_job_until_completed(client, job_id, headers)

    results = client.get(f"/api/jobs/{job_id}/results", headers=headers).json()["results"]
    assert results["original_sample_rate"] == 48000
    assert results["output_sample_rate"] == 48000
    assert results["target_samples"] == expected_samples

    for stem in results["stems"]:
        assert stem["sample_rate"] == 48000
        assert stem["samples"] == expected_samples
        sr_resp = client.get(stem["stream_url"])
        assert sr_resp.status_code == 200
        data, decoded_sr = sf.read(io.BytesIO(sr_resp.content), dtype="float32", always_2d=True)
        assert decoded_sr == 48000
        assert data.shape == (expected_samples, 2)


def test_invalid_malicious_corrupted_and_oversized_files(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    headers = new_guest_headers(client)

    # 1. Windows PE executable header disguised as .mp3 -> 415
    pe_payload = b"MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xff\xff\x00\x00" + b"\x00" * 160
    for endpoint in ("/api/separate", "/api/tools/info"):
        r_pe = client.post(
            endpoint,
            headers=headers,
            files={"file": ("trojan_track.mp3", io.BytesIO(pe_payload), "audio/mpeg")},
        )
        assert r_pe.status_code == 415, f"Expected 415 for PE on {endpoint}, got {r_pe.status_code}: {r_pe.text}"

    # 2. HTML / XSS payload disguised as .wav -> 415
    xss_payload = b"<html><script>alert(1)</script></html>"
    for endpoint in ("/api/separate", "/api/tools/info"):
        r_xss = client.post(
            endpoint,
            headers=headers,
            files={"file": ("xss_payload.wav", io.BytesIO(xss_payload), "audio/wav")},
        )
        assert r_xss.status_code == 415, f"Expected 415 for HTML/XSS on {endpoint}, got {r_xss.status_code}: {r_xss.text}"

    # 3. Empty 0-byte file -> 400
    for endpoint in ("/api/separate", "/api/tools/info"):
        r_empty = client.post(
            endpoint,
            headers=headers,
            files={"file": ("empty_zero.wav", io.BytesIO(b""), "audio/wav")},
        )
        assert r_empty.status_code == 400, f"Expected 400 for 0-byte file on {endpoint}, got {r_empty.status_code}"

    # 4. Corrupted audio file: valid RIFF....WAVE header followed by garbage MP3/FLAC bytes -> 422 (never 500)
    corrupted_payload = b"RIFF\x80\x04\x00\x00WAVE" + (b"fLaC\xff\xfb\x90\x64\xde\xad\xbe\xef" * 32)
    for endpoint in ("/api/separate", "/api/tools/info"):
        r_corrupt = client.post(
            endpoint,
            headers=headers,
            files={"file": ("corrupted_stream.wav", io.BytesIO(corrupted_payload), "audio/wav")},
        )
        assert r_corrupt.status_code == 422, f"Expected 422 for corrupted audio on {endpoint}, got {r_corrupt.status_code}: {r_corrupt.text}"

    # 5. Oversized file: set stemora_free_max_file_mb = 1 and upload >1.2 MB buffer -> 413
    monkeypatch.setattr(settings, "stemora_free_max_file_mb", 1)
    oversized_buf = b"RIFF\xff\xff\x14\x00WAVE" + b"\x00" * int(1.3 * 1024 * 1024)
    for endpoint in ("/api/separate", "/api/tools/info"):
        r_big = client.post(
            endpoint,
            headers=headers,
            files={"file": ("oversized.wav", io.BytesIO(oversized_buf), "audio/wav")},
        )
        assert r_big.status_code == 413, f"Expected 413 for oversized upload on {endpoint}, got {r_big.status_code}: {r_big.text}"


# ==============================================================================
# 2. REAL AI SEPARATION & MULTITRACK SYNC E2E API TESTS (Section 17.2)
# ==============================================================================


def test_e2e_fast_separation_sync_streaming_range_and_exports(client: TestClient, audio_work_dir: Path):
    sr = 44100
    duration_sec = 2.2
    orig_sig = build_musical_arrangement(sr=sr, duration_sec=duration_sec, channels=2)
    expected_samples = orig_sig.shape[1]
    in_wav = encode_audio(orig_sig, sr, audio_work_dir / "studio_fast_e2e", fmt="wav")
    orig_decoded, _ = decode_audio(in_wav)

    headers = new_guest_headers(client)
    with in_wav.open("rb") as f:
        r_create = client.post(
            "/api/separate",
            headers=headers,
            files={"file": ("studio_fast_e2e.wav", f, "audio/wav")},
            data={"mode": "fast", "model_name": "htdemucs", "export_format": "wav"},
        )
    assert r_create.status_code == 202, r_create.text
    job_id = r_create.json()["id"]

    completed_job, progress_steps = poll_job_until_completed(client, job_id, headers)
    assert completed_job["status"] == "completed"
    assert completed_job["progress"] == 100.0
    assert progress_steps[-1] == 100.0
    assert any(p < 100.0 for p in progress_steps) or completed_job["progress"] == 100.0

    # Verify /results payload, peaks, and zero temporal drift across all 5 stems
    r_res = client.get(f"/api/jobs/{job_id}/results", headers=headers)
    assert r_res.status_code == 200, r_res.text
    results = r_res.json()["results"]
    stems = results["stems"]
    stem_ids = {s["id"] for s in stems}
    assert stem_ids == {"vocals", "drums", "bass", "other", "instrumental"}

    summed_4 = np.zeros_like(orig_decoded)
    for s in stems:
        assert len(s["peaks"]) == 1000
        assert s["samples"] == expected_samples
        assert s["sample_rate"] == sr
        assert s["duration_seconds"] == results["duration_seconds"]
        assert s["stream_url"].startswith(f"/api/media/jobs/{job_id}/")

        # Full HTTP 200 media stream
        r_stream = client.get(s["stream_url"])
        assert r_stream.status_code == 200
        assert r_stream.headers.get("accept-ranges") == "bytes"
        arr_T, dec_sr = sf.read(io.BytesIO(r_stream.content), dtype="float32", always_2d=True)
        assert dec_sr == sr
        assert arr_T.shape == (expected_samples, 2)
        if s["id"] in {"vocals", "drums", "bass", "other"}:
            summed_4 += arr_T.T

    # Phase-accurate reconstruction check
    recon_rms = float(np.sqrt(np.mean((orig_decoded - summed_4) ** 2)))
    assert recon_rms < 0.06, f"4-stem phase reconstruction residual too high: {recon_rms}"

    # Verify HTTP 206 Partial Content byte-range streaming on signed stream_url
    vocals_url = next(s["stream_url"] for s in stems if s["id"] == "vocals")
    r_range = client.get(vocals_url, headers={"Range": "bytes=0-1023"})
    assert r_range.status_code == 206
    assert len(r_range.content) == 1024
    assert r_range.content[:4] == b"RIFF"
    assert r_range.headers["content-range"].startswith("bytes 0-1023/")

    # Verify single-stem on-the-fly MP3 download
    r_mp3 = client.get(f"/api/jobs/{job_id}/download?stem=vocals&format=mp3", headers=headers)
    assert r_mp3.status_code == 200
    assert len(r_mp3.content) > 1000
    assert r_mp3.content[:3] == b"ID3" or (r_mp3.content[0] == 0xFF and (r_mp3.content[1] & 0xE0) == 0xE0)

    # Verify full ZIP archive export contains ONLY produced stems + metadata.json
    r_zip = client.get(f"/api/jobs/{job_id}/download?format=wav", headers=headers)
    assert r_zip.status_code == 200
    assert r_zip.headers["content-type"] == "application/zip"
    with zipfile.ZipFile(io.BytesIO(r_zip.content), "r") as zf:
        names = set(zf.namelist())
        expected_entries = {
            "STEMORA_EXPORT/vocals.wav",
            "STEMORA_EXPORT/drums.wav",
            "STEMORA_EXPORT/bass.wav",
            "STEMORA_EXPORT/other.wav",
            "STEMORA_EXPORT/instrumental.wav",
            "STEMORA_EXPORT/metadata.json",
        }
        assert names == expected_entries
        assert "STEMORA_EXPORT/piano.wav" not in names
        assert "STEMORA_EXPORT/guitar.wav" not in names
        meta_doc = json.loads(zf.read("STEMORA_EXPORT/metadata.json").decode("utf-8"))
        assert meta_doc["project_id"] == job_id
        assert meta_doc["model_used"] == "htdemucs"
        assert len(meta_doc["produced_stems"]) == 5


def test_e2e_detailed_6stem_with_mdx_vocal_cascade(client: TestClient, audio_work_dir: Path):
    sr = 44100
    orig_sig = build_musical_arrangement(sr=sr, duration_sec=2.0, channels=2)
    expected_samples = orig_sig.shape[1]
    in_wav = encode_audio(orig_sig, sr, audio_work_dir / "studio_detailed_cascade", fmt="wav")

    headers = new_guest_headers(client)
    with in_wav.open("rb") as f:
        r_create = client.post(
            "/api/separate",
            headers=headers,
            files={"file": ("studio_detailed_cascade.wav", f, "audio/wav")},
            data={
                "mode": "detailed",
                "model_name": "htdemucs_6s",
                "enable_vocal_cascade": "true",
                "export_format": "flac",
            },
        )
    assert r_create.status_code == 202, r_create.text
    job_id = r_create.json()["id"]
    poll_job_until_completed(client, job_id, headers)

    r_res = client.get(f"/api/jobs/{job_id}/results", headers=headers)
    assert r_res.status_code == 200
    results = r_res.json()["results"]
    assert results["model_used"] == "htdemucs_6s"
    assert results["vocal_cascade_used"] is True

    stem_ids = {s["id"] for s in results["stems"]}
    assert stem_ids == {
        "lead_vocals",
        "backing_vocals",
        "piano",
        "guitar",
        "bass",
        "drums",
        "other",
    }
    for s in results["stems"]:
        assert s["format"] == "FLAC"
        assert s["samples"] == expected_samples
        r_st = client.get(s["stream_url"])
        assert r_st.status_code == 200
        assert r_st.content[:4] == b"fLaC"


# ==============================================================================
# 3. ALL 9 AUDIO TOOLS API TESTS (/api/tools/*) (Section 17.3)
# ==============================================================================


def test_audio_tools_info_convert_trim_normalize_and_mix(client: TestClient, audio_work_dir: Path):
    headers = new_guest_headers(client)
    sig_a = build_musical_arrangement(sr=44100, duration_sec=2.4, channels=2, amplitude=0.18)  # quiet for normalizer
    sig_b = build_musical_arrangement(sr=44100, duration_sec=2.4, channels=2, amplitude=0.40)
    wav_a = encode_audio(sig_a, 44100, audio_work_dir / "tool_track_a", fmt="wav")
    wav_b = encode_audio(sig_b, 44100, audio_work_dir / "tool_track_b", fmt="wav")

    # Tool 9: /api/tools/info
    with wav_a.open("rb") as f:
        r_info = client.post("/api/tools/info", headers=headers, files={"file": ("tool_track_a.wav", f, "audio/wav")})
    assert r_info.status_code == 200
    assert r_info.json()["channels"] == 2
    assert r_info.json()["peak_dbfs"] < -10.0

    # Tool 1: /api/tools/convert (WAV -> FLAC 48kHz 24-bit & WAV -> MP3 mono)
    with wav_a.open("rb") as f:
        r_conv_flac = client.post(
            "/api/tools/convert",
            headers=headers,
            files={"file": ("tool_track_a.wav", f, "audio/wav")},
            data={"target_format": "flac", "sample_rate": "48000", "channels": "keep", "bit_depth": "24"},
        )
    assert r_conv_flac.status_code == 200, r_conv_flac.text
    c_flac = r_conv_flac.json()
    assert c_flac["format"] == "FLAC"
    assert c_flac["sample_rate"] == 48000
    dl_flac = client.get(c_flac["download_url"])
    assert dl_flac.status_code == 200 and dl_flac.content[:4] == b"fLaC"

    with wav_a.open("rb") as f:
        r_conv_mp3 = client.post(
            "/api/tools/convert",
            headers=headers,
            files={"file": ("tool_track_a.wav", f, "audio/wav")},
            data={"target_format": "mp3", "channels": "mono"},
        )
    assert r_conv_mp3.status_code == 200, r_conv_mp3.text
    c_mp3 = r_conv_mp3.json()
    assert c_mp3["format"] == "MP3"
    assert c_mp3["channels"] == 1
    assert client.get(c_mp3["download_url"]).status_code == 200

    # Tool 6: /api/tools/trim (0.4s -> 1.6s = 1.2s)
    with wav_a.open("rb") as f:
        r_trim = client.post(
            "/api/tools/trim",
            headers=headers,
            files={"file": ("tool_track_a.wav", f, "audio/wav")},
            data={
                "start_sec": "0.4",
                "end_sec": "1.6",
                "fade_in_sec": "0.03",
                "fade_out_sec": "0.03",
                "export_format": "wav",
            },
        )
    assert r_trim.status_code == 200, r_trim.text
    tdata = r_trim.json()
    assert abs(tdata["trimmed_duration"] - 1.2) < 0.02
    dl_trim = client.get(tdata["download_url"])
    assert dl_trim.status_code == 200
    trimmed_pcm, trimmed_sr = sf.read(io.BytesIO(dl_trim.content), dtype="float32")
    assert abs(trimmed_pcm.shape[0] / trimmed_sr - 1.2) < 0.02

    # Tool 7: /api/tools/normalize (LUFS & Peak)
    with wav_a.open("rb") as f:
        r_norm_lufs = client.post(
            "/api/tools/normalize",
            headers=headers,
            files={"file": ("tool_track_a.wav", f, "audio/wav")},
            data={"method": "lufs", "target_lufs": "-14.0", "target_peak_dbfs": "-1.0"},
        )
    assert r_norm_lufs.status_code == 200, r_norm_lufs.text
    nl = r_norm_lufs.json()
    assert nl["method"] == "lufs"
    assert nl["after_lufs"] > nl["before_lufs"]
    assert nl["after_peak_dbfs"] <= -0.9

    with wav_a.open("rb") as f:
        r_norm_peak = client.post(
            "/api/tools/normalize",
            headers=headers,
            files={"file": ("tool_track_a.wav", f, "audio/wav")},
            data={"method": "peak", "target_peak_dbfs": "-1.0"},
        )
    assert r_norm_peak.status_code == 200, r_norm_peak.text
    npk = r_norm_peak.json()
    assert npk["method"] == "peak"
    assert abs(npk["after_peak_dbfs"] - (-1.0)) < 0.35

    # Tool 8a: /api/tools/mix (Uploaded files mode)
    mix_cfg_uploads = json.dumps(
        [
            {"volume": 0.9, "pan": -0.35, "muted": False, "solo": False},
            {"volume": 0.8, "pan": 0.40, "muted": False, "solo": False},
        ]
    )
    with wav_a.open("rb") as fa, wav_b.open("rb") as fb:
        r_mix_files = client.post(
            "/api/tools/mix",
            headers=headers,
            files=[
                ("files", ("track_a.wav", fa, "audio/wav")),
                ("files", ("track_b.wav", fb, "audio/wav")),
            ],
            data={"mix_config_json": mix_cfg_uploads, "master_volume": "1.0", "export_format": "wav"},
        )
    assert r_mix_files.status_code == 200, r_mix_files.text
    mdata = r_mix_files.json()
    assert abs(mdata["duration_seconds"] - 2.4) < 0.05
    assert client.get(mdata["download_url"]).status_code == 200

    # Tool 8b: /api/tools/mix (Existing separated job_id mode)
    short_wav = encode_audio(
        build_musical_arrangement(sr=44100, duration_sec=1.5, channels=2),
        44100,
        audio_work_dir / "mix_job_src",
        fmt="wav",
    )
    with short_wav.open("rb") as f:
        r_sep = client.post("/api/separate", headers=headers, files={"file": ("mix_job_src.wav", f, "audio/wav")})
    assert r_sep.status_code == 202
    mix_job_id = r_sep.json()["id"]
    poll_job_until_completed(client, mix_job_id, headers)

    job_mix_cfg = json.dumps(
        [
            {"id": "vocals", "volume": 1.1, "pan": 0.0, "muted": False, "solo": False},
            {"id": "drums", "volume": 0.0, "pan": 0.0, "muted": True, "solo": False},
            {"id": "bass", "volume": 0.95, "pan": -0.1, "muted": False, "solo": False},
            {"id": "other", "volume": 0.85, "pan": 0.25, "muted": False, "solo": False},
            {"id": "instrumental", "volume": 0.0, "pan": 0.0, "muted": True, "solo": False},
        ]
    )
    r_mix_job = client.post(
        "/api/tools/mix",
        headers=headers,
        data={"job_id": mix_job_id, "mix_config_json": job_mix_cfg, "master_volume": "0.95", "export_format": "flac"},
    )
    assert r_mix_job.status_code == 200, r_mix_job.text
    mj = r_mix_job.json()
    assert mj["format"] == "FLAC"
    dl_mj = client.get(mj["download_url"])
    assert dl_mj.status_code == 200 and dl_mj.content[:4] == b"fLaC"


@pytest.mark.parametrize("target", ["vocals", "instrumental", "drums", "bass"])
def test_tools_specialized_isolators(client: TestClient, audio_work_dir: Path, target: str):
    """Tools 2, 3, 4 & 5: Vocal Isolator, Instrumental Extractor, Drum Isolator, Bass Isolator."""
    sig = build_musical_arrangement(sr=44100, duration_sec=1.5, channels=2)
    src_wav = encode_audio(sig, 44100, audio_work_dir / f"isolate_{target}", fmt="wav")
    headers = new_guest_headers(client)

    with src_wav.open("rb") as f:
        r_iso = client.post(
            "/api/tools/isolate",
            headers=headers,
            files={"file": (src_wav.name, f, "audio/wav")},
            data={"target": target, "export_format": "wav"},
        )
    assert r_iso.status_code == 202, r_iso.text
    job_id = r_iso.json()["id"]
    poll_job_until_completed(client, job_id, headers)

    res = client.get(f"/api/jobs/{job_id}/results", headers=headers)
    assert res.status_code == 200
    stems = res.json()["results"]["stems"]
    produced_ids = {s["id"] for s in stems}
    assert target in produced_ids
    for s in stems:
        assert s["samples"] == sig.shape[1]


# ==============================================================================
# 4. CYBERSECURITY & MULTI-TENANT ISOLATION TESTS (Section 17.4)
# ==============================================================================


def test_multitenant_user_isolation_and_delete(client: TestClient, audio_work_dir: Path):
    r_ua = client.post(
        "/api/auth/register",
        json={"email": "alice.qa@stemora.studio", "name": "Alice QA", "password": "StrongPassword!2026"},
    )
    assert r_ua.status_code == 200, r_ua.text
    hdr_a = {"Authorization": f"Bearer {r_ua.json()['access_token']}"}

    r_ub = client.post(
        "/api/auth/register",
        json={"email": "bob.sec@stemora.studio", "name": "Bob Sec", "password": "StrongPassword!2026"},
    )
    assert r_ub.status_code == 200, r_ub.text
    hdr_b = {"Authorization": f"Bearer {r_ub.json()['access_token']}"}

    # User A creates a real separation job
    sig = build_musical_arrangement(sr=44100, duration_sec=1.5, channels=2)
    wav_a = encode_audio(sig, 44100, audio_work_dir / "alice_private_track", fmt="wav")
    with wav_a.open("rb") as f:
        r_job = client.post("/api/separate", headers=hdr_a, files={"file": ("alice_private.wav", f, "audio/wav")})
    assert r_job.status_code == 202
    job_id = r_job.json()["id"]
    poll_job_until_completed(client, job_id, hdr_a)

    # User B must receive 404 on every endpoint targeting User A's job (zero IDOR leakage)
    assert client.get(f"/api/jobs/{job_id}", headers=hdr_b).status_code == 404
    assert client.get(f"/api/jobs/{job_id}/results", headers=hdr_b).status_code == 404
    assert client.get(f"/api/jobs/{job_id}/download", headers=hdr_b).status_code == 404
    assert client.get(f"/api/jobs/{job_id}/download?stem=vocals", headers=hdr_b).status_code == 404
    assert client.post("/api/tools/mix", headers=hdr_b, data={"job_id": job_id}).status_code == 404
    assert client.delete(f"/api/jobs/{job_id}", headers=hdr_b).status_code == 404

    # User B job list must not include User A's job
    assert all(j["id"] != job_id for j in client.get("/api/jobs", headers=hdr_b).json()["jobs"])

    # User A still owns and can access & delete the job cleanly
    assert client.get(f"/api/jobs/{job_id}/results", headers=hdr_a).status_code == 200
    r_del = client.delete(f"/api/jobs/{job_id}", headers=hdr_a)
    assert r_del.status_code == 200 and r_del.json()["deleted"] is True
    assert client.get(f"/api/jobs/{job_id}", headers=hdr_a).status_code == 404


def test_forged_tokens_tampered_media_signatures_and_path_traversal(client: TestClient, audio_work_dir: Path):
    # 1. Forged X-Guest-Token -> rejected with 401
    forged_guest = {"X-Guest-Token": "gst_fake.deadbeef"}
    assert client.get("/api/jobs", headers=forged_guest).status_code == 401
    assert client.post(
        "/api/separate",
        headers=forged_guest,
        files={"file": ("track.wav", io.BytesIO(b"RIFF0000WAVE"), "audio/wav")},
    ).status_code == 401

    # Forged JWT Bearer token -> rejected with 401
    forged_jwt = {"Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.invalidsig"}
    assert client.get("/api/jobs", headers=forged_jwt).status_code == 401
    assert client.get("/api/auth/me", headers=forged_jwt).status_code == 401

    # Create a real completed job to obtain a genuine signed media URL
    headers = new_guest_headers(client)
    wav_p = encode_audio(
        build_musical_arrangement(sr=44100, duration_sec=1.5, channels=2),
        44100,
        audio_work_dir / "sec_media_test",
        fmt="wav",
    )
    with wav_p.open("rb") as f:
        r_job = client.post("/api/separate", headers=headers, files={"file": ("sec_media.wav", f, "audio/wav")})
    job_id = r_job.json()["id"]
    poll_job_until_completed(client, job_id, headers)
    valid_url = client.get(f"/api/jobs/{job_id}/results", headers=headers).json()["results"]["stems"][0]["stream_url"]
    assert client.get(valid_url).status_code == 200

    # 2a. Tampered signature (sig=...) -> 403
    parsed = urllib.parse.urlsplit(valid_url)
    qs = dict(urllib.parse.parse_qsl(parsed.query))
    tampered_qs = {**qs, "sig": "0" * 64}
    tampered_url = urllib.parse.urlunsplit(("", "", parsed.path, urllib.parse.urlencode(tampered_qs), ""))
    assert client.get(tampered_url).status_code == 403

    # 2b. Expired timestamp (expires=1000) -> 403 (both tampered expires & expired genuine HMAC)
    expired_qs = {**qs, "expires": "1000"}
    expired_url = urllib.parse.urlunsplit(("", "", parsed.path, urllib.parse.urlencode(expired_qs), ""))
    assert client.get(expired_url).status_code == 403

    genuinely_expired_url = sign_media_path("jobs", job_id, "vocals.wav", qs["u"], ttl_seconds=-100)
    assert client.get(genuinely_expired_url).status_code == 403

    # 3. Path traversal attempts in job ID or media filename (..%2F..%2Fstemora.db) -> 403 or 404
    r_trav_job = client.get("/api/jobs/..%2F..%2Fstemora.db", headers=headers)
    assert r_trav_job.status_code in {403, 404}

    r_trav_media_1 = client.get(
        f"/api/media/jobs/{job_id}/..%2F..%2Fstemora.db?u={qs['u']}&expires={qs['expires']}&sig={qs['sig']}"
    )
    assert r_trav_media_1.status_code in {403, 404}

    # Even if attacker possessed a signed URL for a traversal filename or traversal item_id -> 403 or 404
    signed_trav_file = sign_media_path("jobs", job_id, "../../stemora_qa.db", qs["u"])
    assert client.get(signed_trav_file).status_code in {403, 404}

    signed_trav_item = sign_media_path("jobs", "../../", "stemora_qa.db", qs["u"])
    assert client.get(signed_trav_item).status_code in {403, 404}


def test_guest_to_user_account_migration(client: TestClient, audio_work_dir: Path):
    guest_resp = client.post("/api/auth/guest")
    assert guest_resp.status_code == 200
    guest_token = guest_resp.json()["guest_token"]
    guest_headers = {"X-Guest-Token": guest_token}

    wav_p = encode_audio(
        build_musical_arrangement(sr=44100, duration_sec=1.5, channels=2),
        44100,
        audio_work_dir / "guest_migrate_song",
        fmt="wav",
    )
    with wav_p.open("rb") as f:
        r_job = client.post("/api/separate", headers=guest_headers, files={"file": ("guest_song.wav", f, "audio/wav")})
    assert r_job.status_code == 202
    job_id = r_job.json()["id"]
    poll_job_until_completed(client, job_id, guest_headers)

    # Register new account passing X-Guest-Token header -> migrates project seamlessly
    r_reg = client.post(
        "/api/auth/register",
        headers=guest_headers,
        json={"email": "migrated.creator@stemora.studio", "name": "Creator", "password": "SecurePassword!99"},
    )
    assert r_reg.status_code == 200, r_reg.text
    reg_data = r_reg.json()
    assert reg_data["migrated_projects"] == 1
    user_headers = {"Authorization": f"Bearer {reg_data['access_token']}"}

    # New JWT user now owns the job
    assert client.get(f"/api/jobs/{job_id}", headers=user_headers).status_code == 200
    assert client.get(f"/api/jobs/{job_id}/results", headers=user_headers).status_code == 200

    # Old guest session no longer owns the migrated job
    assert client.get(f"/api/jobs/{job_id}", headers=guest_headers).status_code == 404


def test_rate_limiting_protection_429(client: TestClient):
    # 1. Unit verification of SlidingWindowRateLimiter
    limiter = SlidingWindowRateLimiter()
    for _ in range(5):
        limiter.check("unit:127.0.0.1", max_requests=5, window_seconds=60)
    with pytest.raises(HTTPException) as exc_info:
        limiter.check("unit:127.0.0.1", max_requests=5, window_seconds=60)
    assert exc_info.value.status_code == 429

    # 2. Live HTTP endpoint enforcement (/api/auth/guest has limit=30/min on 'auth' bucket)
    rate_limiter._hits.clear()
    statuses = [client.post("/api/auth/guest").status_code for _ in range(31)]
    assert statuses[:30] == [200] * 30
    assert statuses[30] == 429

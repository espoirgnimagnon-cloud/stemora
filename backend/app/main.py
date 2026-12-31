from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
import io
import json
import mimetypes
import re
import shutil
import threading
import time
import uuid
import zipfile
from pathlib import Path
from typing import Any

from fastapi import (
    Depends,
    FastAPI,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
import torch

from .config import settings
from .db import (
    complete_job,
    count_recent_jobs,
    create_user,
    delete_job_record,
    delete_user_record,
    fail_job,
    get_job_by_id_internal,
    get_job_for_owner,
    get_user_by_email,
    init_db,
    insert_job,
    list_expired_jobs,
    list_jobs_for_owner,
    migrate_guest_jobs_to_user,
    update_job_progress,
    update_user_settings,
)
from .dsp import (
    analyze_audio_information,
    decode_audio,
    mix_stems_dsp,
    normalize_audio_dsp,
    resample_exact,
    trim_audio_dsp,
)
from .engine import (
    JobCancelledError,
    MODEL_CATALOG,
    STEM_DISPLAY_META,
    SeparationRequest,
    engine,
)
from .ffmpeg_utils import (
    AudioValidationError,
    encode_audio,
    ensure_ffmpeg,
    validate_and_probe_audio,
)
from .security import (
    Actor,
    create_guest_token,
    create_jwt_token,
    enforce_rate_limit,
    ensure_within_storage,
    hash_password,
    require_authenticated_user,
    resolve_actor,
    sanitize_filename,
    sign_media_path,
    verify_guest_token,
    verify_media_signature,
    verify_password,
)
from .tiers import get_tier_for_name, get_tiers_config


_job_queue: asyncio.Queue[str] | None = None
_executor: ThreadPoolExecutor | None = None
_cancel_events: dict[str, threading.Event] = {}
_cancel_lock = threading.Lock()


def _cleanup_job_files(job: dict[str, Any]) -> None:
    try:
        in_p = Path(job["input_path"])
        if in_p.exists() and in_p.resolve().is_relative_to(settings.storage_path):
            in_p.unlink(missing_ok=True)
        job_dir = settings.storage_path / "jobs" / job["id"]
        if job_dir.exists() and job_dir.resolve().is_relative_to(settings.storage_path):
            shutil.rmtree(job_dir, ignore_errors=True)
    except Exception:
        pass


def _purge_expired_storage_sync() -> int:
    purged = 0
    for job in list_expired_jobs():
        _cleanup_job_files(job)
        delete_job_record(job["id"])
        purged += 1

    # Also clean ephemeral tool artifacts older than guest retention window
    cutoff = time.time() - settings.stemora_guest_retention_hours * 3600
    for folder_name in ("tools", "exports"):
        folder = settings.storage_path / folder_name
        if not folder.exists():
            continue
        for item in folder.iterdir():
            try:
                if item.stat().st_mtime < cutoff:
                    if item.is_dir():
                        shutil.rmtree(item, ignore_errors=True)
                    else:
                        item.unlink(missing_ok=True)
            except Exception:
                pass
    return purged


def _execute_separation_sync(job_id: str, cancel_evt: threading.Event) -> None:
    job = get_job_by_id_internal(job_id)
    if not job:
        return
    if cancel_evt.is_set():
        fail_job(job_id, "CANCELLED", "Tâche annulée.", status="cancelled")
        return

    update_job_progress(job_id, "processing", 2.0, "Initialisation du pipeline audio...")
    out_dir = settings.storage_path / "jobs" / job_id

    def _on_progress(pct: float, msg: str) -> None:
        update_job_progress(job_id, "processing", pct, msg)

    try:
        req = SeparationRequest(
            input_path=Path(job["input_path"]),
            output_dir=out_dir,
            mode=job["mode"],
            model_name=job["model_name"],
            requested_stems=job["requested_stems"],
            enable_vocal_cascade=bool(job["enable_vocal_cascade"]),
            export_format=job["export_format"],
            output_sample_rate=job["output_sample_rate"],
            bit_depth=int(job["bit_depth"]),
            preserve_stereo=bool(job["preserve_stereo"]),
            shifts=0,
        )
        result = engine.run(req, progress_cb=_on_progress, cancel_event=cancel_evt)
        complete_job(job_id, result)
    except JobCancelledError:
        fail_job(job_id, "CANCELLED", "Séparation annulée par l'utilisateur.", status="cancelled")
        _cleanup_job_files(job)
    except AudioValidationError as exc:
        fail_job(job_id, exc.code, exc.message, status="failed")
    except Exception as exc:
        fail_job(job_id, "INFERENCE_ERROR", f"Erreur lors du traitement IA : {exc}", status="failed")
    finally:
        with _cancel_lock:
            _cancel_events.pop(job_id, None)


async def _worker_loop() -> None:
    assert _job_queue is not None and _executor is not None
    loop = asyncio.get_running_loop()
    while True:
        job_id = await _job_queue.get()
        try:
            with _cancel_lock:
                cancel_evt = _cancel_events.get(job_id) or threading.Event()
                _cancel_events[job_id] = cancel_evt
            await loop.run_in_executor(_executor, _execute_separation_sync, job_id, cancel_evt)
        except asyncio.CancelledError:
            break
        except Exception:
            pass
        finally:
            _job_queue.task_done()


async def _reaper_loop() -> None:
    loop = asyncio.get_running_loop()
    while True:
        try:
            await loop.run_in_executor(None, _purge_expired_storage_sync)
            await asyncio.sleep(max(30, settings.stemora_cleanup_interval_seconds))
        except asyncio.CancelledError:
            break
        except Exception:
            await asyncio.sleep(60)


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _job_queue, _executor
    settings.storage_path
    init_db()
    ensure_ffmpeg()
    _job_queue = asyncio.Queue()
    _executor = ThreadPoolExecutor(
        max_workers=max(1, int(settings.stemora_max_concurrent_local_jobs)),
        thread_name_prefix="stemora-ai",
    )
    worker_task = asyncio.create_task(_worker_loop())
    reaper_task = asyncio.create_task(_reaper_loop())
    # Pre-warm default HTDemucs INT8 model in background so the very first user request runs at 3.2x speed
    if settings.stemora_worker_mode.lower() == "local" and settings.stemora_env != "test":
        loop = asyncio.get_running_loop()
        loop.run_in_executor(_executor, engine._local._get_warm_demucs_model, "htdemucs")
    try:
        yield
    finally:
        worker_task.cancel()
        reaper_task.cancel()
        _executor.shutdown(wait=False, cancel_futures=True)


app = FastAPI(
    title="STEMORA AI Audio Source Separation API",
    version="1.0.0",
    description="Studio professionnel de séparation musicale par IA (HTDemucs v4 + MDX-Net ONNX Cascade + Suite DSP).",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "X-Guest-Token", "Content-Range", "Accept-Ranges"],
    allow_private_network=True,
)


@app.exception_handler(AudioValidationError)
async def audio_validation_exception_handler(request: Request, exc: AudioValidationError):
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": {"code": exc.code, "message": exc.message}},
    )


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response: Response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if request.headers.get("access-control-request-private-network") == "true":
        response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response


async def _save_upload_temp(upload: UploadFile, dest_dir: Path, max_mb: float) -> tuple[Path, str]:
    orig_name = sanitize_filename(upload.filename, fallback="track.wav")
    suffix = Path(orig_name).suffix.lower() or ".bin"
    dest_dir.mkdir(parents=True, exist_ok=True)
    out_path = dest_dir / f"{uuid.uuid4().hex}{suffix}"
    max_bytes = int(max_mb * 1024 * 1024)
    written = 0
    try:
        with out_path.open("wb") as f:
            while True:
                chunk = await upload.read(1024 * 512)
                if not chunk:
                    break
                written += len(chunk)
                if written > max_bytes:
                    raise AudioValidationError(
                        "FILE_TOO_LARGE",
                        f"Le fichier dépasse la taille maximale autorisée ({max_mb:.0f} Mo).",
                        413,
                    )
                f.write(chunk)
    except Exception:
        out_path.unlink(missing_ok=True)
        raise
    finally:
        await upload.close()
    return out_path, orig_name


# ------------------------------------------------------------------------------
# System & Platform Configuration Endpoints
# ------------------------------------------------------------------------------


@app.get("/api/health")
async def health_check():
    return {
        "status": "ok",
        "service": "stemora-backend",
        "version": "1.0.0",
        "worker_mode": settings.stemora_worker_mode,
        "device": "cuda" if torch.cuda.is_available() else "cpu",
        "queue_depth": _job_queue.qsize() if _job_queue else 0,
    }


@app.get("/api/config")
async def platform_config():
    return {
        "models": MODEL_CATALOG,
        "stems": STEM_DISPLAY_META,
        "tiers": get_tiers_config(),
        "supported_input_formats": ["MP3", "WAV", "FLAC", "M4A", "AAC", "OGG"],
        "supported_export_formats": ["WAV", "FLAC", "MP3"],
        "supported_sample_rates": [44100, 48000],
        "worker_mode": settings.stemora_worker_mode,
        "device": "cuda" if torch.cuda.is_available() else "cpu",
        "retention": {
            "guest_hours": settings.stemora_guest_retention_hours,
            "user_hours": settings.stemora_user_retention_hours,
        },
    }


# ------------------------------------------------------------------------------
# Authentication, Guest Sessions & User Profile
# ------------------------------------------------------------------------------


class RegisterPayload(BaseModel):
    email: str = Field(..., min_length=5, max_length=160)
    name: str = Field(..., min_length=2, max_length=80)
    password: str = Field(..., min_length=8, max_length=128)


class LoginPayload(BaseModel):
    email: str
    password: str


class SettingsUpdatePayload(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    default_export_format: str | None = None
    default_sample_rate: int | None = -1
    tier: str | None = None


_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@app.post("/api/auth/guest")
async def init_guest_session(request: Request):
    enforce_rate_limit(request, bucket="auth", limit=30)
    gid, token = create_guest_token()
    return {
        "guest_id": gid,
        "guest_token": token,
        "tier": "free",
        "retention_hours": settings.stemora_guest_retention_hours,
    }


@app.post("/api/auth/register")
async def register_account(
    payload: RegisterPayload,
    request: Request,
):
    enforce_rate_limit(request, bucket="auth", limit=20)
    email = payload.email.strip().lower()
    if not _EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Adresse e-mail invalide.")
    if get_user_by_email(email):
        raise HTTPException(status_code=409, detail="Un compte existe déjà avec cette adresse e-mail.")

    user_id = f"usr_{uuid.uuid4().hex}"
    pw_hash = hash_password(payload.password)
    user = create_user(user_id=user_id, email=email, name=payload.name, password_hash=pw_hash, tier="free")

    migrated = 0
    hdr_guest = request.headers.get("x-guest-token")
    gid = verify_guest_token(hdr_guest)
    if gid:
        migrated = migrate_guest_jobs_to_user(gid, user_id, settings.stemora_user_retention_hours)

    token = create_jwt_token(user["id"], user["email"], user["tier"])
    return {
        "access_token": token,
        "token_type": "bearer",
        "migrated_projects": migrated,
        "user": {
            "id": user["id"],
            "email": user["email"],
            "name": user["name"],
            "tier": user["tier"],
            "default_export_format": user["default_export_format"],
            "default_sample_rate": user["default_sample_rate"],
            "created_at": user["created_at"],
        },
    }


@app.post("/api/auth/login")
async def login_account(payload: LoginPayload, request: Request):
    enforce_rate_limit(request, bucket="auth", limit=20)
    user = get_user_by_email(payload.email)
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Identifiants incorrects.")

    migrated = 0
    gid = verify_guest_token(request.headers.get("x-guest-token"))
    if gid:
        migrated = migrate_guest_jobs_to_user(gid, user["id"], settings.stemora_user_retention_hours)

    token = create_jwt_token(user["id"], user["email"], user["tier"])
    return {
        "access_token": token,
        "token_type": "bearer",
        "migrated_projects": migrated,
        "user": {
            "id": user["id"],
            "email": user["email"],
            "name": user["name"],
            "tier": user["tier"],
            "default_export_format": user["default_export_format"],
            "default_sample_rate": user["default_sample_rate"],
            "created_at": user["created_at"],
        },
    }


@app.get("/api/auth/me")
async def get_current_profile(user: dict = Depends(require_authenticated_user)):
    tier_cfg = get_tier_for_name(user["tier"])
    used_today = count_recent_jobs("user", user["id"])
    return {
        "id": user["id"],
        "email": user["email"],
        "name": user["name"],
        "tier": user["tier"],
        "default_export_format": user["default_export_format"],
        "default_sample_rate": user["default_sample_rate"],
        "created_at": user["created_at"],
        "quota": {
            "used_today": used_today,
            "daily_limit": tier_cfg["daily_jobs_limit"],
            "max_file_size_mb": tier_cfg["max_file_size_mb"],
            "retention_hours": tier_cfg["retention_hours"],
        },
    }


@app.patch("/api/auth/settings")
async def patch_profile_settings(
    payload: SettingsUpdatePayload,
    user: dict = Depends(require_authenticated_user),
):
    updated = update_user_settings(
        user["id"],
        name=payload.name,
        default_export_format=payload.default_export_format,
        default_sample_rate=payload.default_sample_rate,
        tier=payload.tier if settings.stemora_env == "development" else None,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable.")
    return {
        "id": updated["id"],
        "email": updated["email"],
        "name": updated["name"],
        "tier": updated["tier"],
        "default_export_format": updated["default_export_format"],
        "default_sample_rate": updated["default_sample_rate"],
    }


@app.post("/api/auth/purge-storage")
async def purge_my_storage(user: dict = Depends(require_authenticated_user)):
    jobs = list_jobs_for_owner("user", user["id"], limit=500)
    for j in jobs:
        _cleanup_job_files(j)
        delete_job_record(j["id"])
    return {"deleted_projects": len(jobs)}


@app.delete("/api/auth/account")
async def delete_my_account(user: dict = Depends(require_authenticated_user)):
    jobs = list_jobs_for_owner("user", user["id"], limit=500)
    for j in jobs:
        _cleanup_job_files(j)
    delete_user_record(user["id"])
    return {"deleted": True}


# ------------------------------------------------------------------------------
# Source Separation Jobs API (/api/separate & /api/jobs)
# ------------------------------------------------------------------------------


def _format_job_public(job: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": job["id"],
        "title": job["title"],
        "original_filename": job["original_filename"],
        "input_meta": job["input_meta"],
        "mode": job["mode"],
        "model_name": job["model_name"],
        "enable_vocal_cascade": job["enable_vocal_cascade"],
        "requested_stems": job["requested_stems"],
        "export_format": job["export_format"],
        "output_sample_rate": job["output_sample_rate"],
        "bit_depth": job["bit_depth"],
        "preserve_stereo": job["preserve_stereo"],
        "status": job["status"],
        "progress": job["progress"],
        "stage_message": job["stage_message"],
        "error_code": job["error_code"],
        "error_message": job["error_message"],
        "created_at": job["created_at"],
        "completed_at": job["completed_at"],
        "expires_at": job["expires_at"],
        "stem_count": len(job["result"]["stems"]) if job.get("result") and job["result"].get("stems") else 0,
    }


async def _create_separation_job_impl(
    request: Request,
    response: Response,
    file: UploadFile,
    mode: str,
    model_name: str,
    requested_stems: str | None,
    enable_vocal_cascade: bool,
    export_format: str,
    output_sample_rate: int | None,
    bit_depth: int,
    preserve_stereo: bool,
    actor: Actor,
) -> dict[str, Any]:
    enforce_rate_limit(request, bucket="separate", limit=20)
    if actor.guest_token:
        response.headers["X-Guest-Token"] = actor.guest_token

    tier_cfg = get_tier_for_name(actor.tier)
    used_today = count_recent_jobs(actor.owner_type, actor.owner_id)
    if used_today >= tier_cfg["daily_jobs_limit"]:
        raise HTTPException(
            status_code=429,
            detail=f"Quota journalier atteint pour le palier {tier_cfg['name']} ({tier_cfg['daily_jobs_limit']} traitements/24h).",
        )

    mode_clean = mode.lower().strip()
    if mode_clean not in {"fast", "detailed"}:
        mode_clean = "fast"

    model_clean = model_name.lower().strip()
    if mode_clean == "detailed" and model_clean == "htdemucs":
        model_clean = "htdemucs_6s"
    if model_clean not in MODEL_CATALOG:
        raise HTTPException(status_code=400, detail=f"Modèle inconnu : {model_name}")

    fmt_clean = export_format.lower().strip()
    if fmt_clean not in {"wav", "flac", "mp3"}:
        raise HTTPException(status_code=400, detail="Format de sortie invalide (wav, flac, mp3 uniquement).")

    if output_sample_rate is not None and output_sample_rate not in {44100, 48000}:
        raise HTTPException(status_code=400, detail="Sample rate de sortie invalide (44100 ou 48000 Hz).")

    bit_depth_clean = 24 if bit_depth == 24 else 16

    parsed_stems: list[str] | None = None
    if requested_stems:
        try:
            cand = json.loads(requested_stems) if requested_stems.strip().startswith("[") else [
                s.strip() for s in requested_stems.split(",") if s.strip()
            ]
            valid_stems = [s for s in cand if s in STEM_DISPLAY_META]
            if valid_stems:
                parsed_stems = valid_stems
        except Exception:
            raise HTTPException(status_code=400, detail="Liste des pistes demandées invalide.")

    try:
        saved_path, orig_name = await _save_upload_temp(
            file, settings.storage_path / "uploads", max_mb=float(tier_cfg["max_file_size_mb"])
        )
        meta = validate_and_probe_audio(
            saved_path,
            original_filename=orig_name,
            max_size_mb=float(tier_cfg["max_file_size_mb"]),
            max_duration_seconds=float(tier_cfg["max_duration_seconds"]),
        )
    except AudioValidationError as exc:
        if "saved_path" in locals():
            saved_path.unlink(missing_ok=True)
        raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message})

    now = time.time()
    retention_hours = (
        settings.stemora_guest_retention_hours
        if actor.owner_type == "guest"
        else tier_cfg["retention_hours"]
    )
    job_id = uuid.uuid4().hex
    title = Path(orig_name).stem[:80] or "Session Audio"

    job = insert_job(
        {
            "id": job_id,
            "owner_type": actor.owner_type,
            "owner_id": actor.owner_id,
            "title": title,
            "original_filename": orig_name,
            "input_path": str(saved_path),
            "input_meta": {
                "filename": meta.filename,
                "format": meta.format_name,
                "codec": meta.codec_name,
                "duration_seconds": meta.duration_seconds,
                "sample_rate": meta.sample_rate,
                "channels": meta.channels,
                "bit_depth": meta.bit_depth,
                "size_bytes": meta.size_bytes,
            },
            "mode": mode_clean,
            "model_name": model_clean,
            "enable_vocal_cascade": enable_vocal_cascade,
            "requested_stems": parsed_stems,
            "export_format": fmt_clean,
            "output_sample_rate": output_sample_rate,
            "bit_depth": bit_depth_clean,
            "preserve_stereo": preserve_stereo,
            "created_at": now,
            "expires_at": now + retention_hours * 3600,
        }
    )

    assert _job_queue is not None
    with _cancel_lock:
        _cancel_events[job_id] = threading.Event()
    await _job_queue.put(job_id)

    out = _format_job_public(job)
    if actor.guest_token:
        out["guest_token"] = actor.guest_token
    return out


@app.post("/api/separate", status_code=202)
@app.post("/api/jobs", status_code=202)
async def create_separation_job(
    request: Request,
    response: Response,
    file: UploadFile = File(...),
    mode: str = Form(default="fast"),
    model_name: str = Form(default="htdemucs"),
    requested_stems: str | None = Form(default=None),
    enable_vocal_cascade: bool = Form(default=False),
    export_format: str = Form(default="wav"),
    output_sample_rate: int | None = Form(default=None),
    bit_depth: int = Form(default=16),
    preserve_stereo: bool = Form(default=True),
    actor: Actor = Depends(resolve_actor),
):
    return await _create_separation_job_impl(
        request=request,
        response=response,
        file=file,
        mode=mode,
        model_name=model_name,
        requested_stems=requested_stems,
        enable_vocal_cascade=enable_vocal_cascade,
        export_format=export_format,
        output_sample_rate=output_sample_rate,
        bit_depth=bit_depth,
        preserve_stereo=preserve_stereo,
        actor=actor,
    )


@app.get("/api/jobs")
async def list_my_jobs(actor: Actor = Depends(resolve_actor)):
    jobs = list_jobs_for_owner(actor.owner_type, actor.owner_id)
    return {"jobs": [_format_job_public(j) for j in jobs]}


@app.get("/api/jobs/{job_id}")
async def get_job_status(job_id: str, actor: Actor = Depends(resolve_actor)):
    job = get_job_for_owner(job_id, actor.owner_type, actor.owner_id)
    if not job:
        raise HTTPException(status_code=404, detail="Tâche introuvable ou accès non autorisé.")
    return _format_job_public(job)


@app.get("/api/jobs/{job_id}/results")
async def get_job_results(job_id: str, actor: Actor = Depends(resolve_actor)):
    job = get_job_for_owner(job_id, actor.owner_type, actor.owner_id)
    if not job:
        raise HTTPException(status_code=404, detail="Tâche introuvable ou accès non autorisé.")
    if job["status"] != "completed" or not job.get("result"):
        raise HTTPException(status_code=409, detail=f"Les résultats ne sont pas encore prêts (statut : {job['status']}).")

    res = dict(job["result"])
    stems_enriched = []
    for s in res.get("stems", []):
        sc = dict(s)
        sc["stream_url"] = sign_media_path("jobs", job_id, s["filename"], actor.owner_id)
        sc["download_url"] = f"/api/jobs/{job_id}/download?stem={s['id']}"
        stems_enriched.append(sc)
    res["stems"] = stems_enriched

    in_path = Path(job["input_path"])
    if in_path.exists():
        res["original_stream_url"] = sign_media_path("uploads", job_id, in_path.name, actor.owner_id)

    return {
        "job": _format_job_public(job),
        "results": res,
    }


@app.get("/api/jobs/{job_id}/download")
async def download_job_export(
    job_id: str,
    stem: str | None = Query(default=None, description="ID de la piste individuelle ou vide pour l'archive ZIP complète"),
    format: str | None = Query(default=None, description="Format souhaité : wav, flac ou mp3"),
    actor: Actor = Depends(resolve_actor),
):
    job = get_job_for_owner(job_id, actor.owner_type, actor.owner_id)
    if not job:
        raise HTTPException(status_code=404, detail="Projet introuvable ou accès non autorisé.")
    if job["status"] != "completed" or not job.get("result"):
        raise HTTPException(status_code=409, detail="La séparation n'est pas encore terminée.")

    job_dir = ensure_within_storage(settings.storage_path / "jobs" / job_id)
    stems: list[dict[str, Any]] = job["result"].get("stems") or []
    target_fmt = (format or job["export_format"]).lower().strip()
    if target_fmt not in {"wav", "flac", "mp3"}:
        raise HTTPException(status_code=400, detail="Format d'export non supporté.")

    def _ensure_stem_in_format(stem_obj: dict[str, Any], fmt: str) -> Path:
        base_file = ensure_within_storage(job_dir / stem_obj["filename"])
        if not base_file.exists():
            raise HTTPException(status_code=404, detail="Fichier audio expiré ou introuvable.")
        if base_file.suffix.lower().lstrip(".") == fmt:
            return base_file
        converted = ensure_within_storage(job_dir / f"{stem_obj['id']}.{fmt}")
        if not converted.exists():
            arr, sr = decode_audio(base_file)
            encode_audio(arr, sr, converted, fmt=fmt, bit_depth=int(job["bit_depth"]))
        return converted

    safe_title = sanitize_filename(job["title"], fallback="STEMORA").rsplit(".", 1)[0]

    # Single stem download
    if stem:
        match = next((s for s in stems if s["id"] == stem), None)
        if not match:
            raise HTTPException(status_code=404, detail=f"Piste '{stem}' non produite pour ce projet.")
        target_file = _ensure_stem_in_format(match, target_fmt)
        dl_name = f"{safe_title}_{match['id']}.{target_fmt}"
        media_type = mimetypes.guess_type(dl_name)[0] or "application/octet-stream"
        return FileResponse(path=str(target_file), media_type=media_type, filename=dl_name)

    # Full ZIP Archive containing ONLY produced stems + metadata.json
    buf = io.BytesIO()
    export_files: list[dict[str, Any]] = []
    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        for s in stems:
            f_path = _ensure_stem_in_format(s, target_fmt)
            arc_name = f"STEMORA_EXPORT/{s['id']}.{target_fmt}"
            zf.write(str(f_path), arcname=arc_name)
            export_files.append(
                {
                    "stem_id": s["id"],
                    "label": s["name"],
                    "filename": f"{s['id']}.{target_fmt}",
                    "format": target_fmt.upper(),
                    "sample_rate": s["sample_rate"],
                    "channels": s["channels"],
                    "duration_seconds": s["duration_seconds"],
                    "peak_dbfs": s["peak_dbfs"],
                    "rms_dbfs": s["rms_dbfs"],
                }
            )

        metadata_doc = {
            "platform": "STEMORA AI Music Source Separation Studio",
            "project_id": job["id"],
            "title": job["title"],
            "original_filename": job["original_filename"],
            "model_used": job["result"].get("model_used"),
            "vocal_cascade_used": job["result"].get("vocal_cascade_used"),
            "export_format": target_fmt.upper(),
            "sample_rate": job["result"].get("output_sample_rate"),
            "duration_seconds": job["result"].get("duration_seconds"),
            "exported_at_unix": int(time.time()),
            "produced_stems": export_files,
        }
        zf.writestr("STEMORA_EXPORT/metadata.json", json.dumps(metadata_doc, indent=2, ensure_ascii=False))

    buf.seek(0)
    zip_filename = f"STEMORA_EXPORT_{safe_title}_{target_fmt.upper()}.zip"
    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{zip_filename}"'},
    )


@app.delete("/api/jobs/{job_id}")
async def cancel_or_delete_job(job_id: str, actor: Actor = Depends(resolve_actor)):
    job = get_job_for_owner(job_id, actor.owner_type, actor.owner_id)
    if not job:
        raise HTTPException(status_code=404, detail="Tâche introuvable ou accès non autorisé.")

    with _cancel_lock:
        evt = _cancel_events.get(job_id)
        if evt:
            evt.set()

    _cleanup_job_files(job)
    delete_job_record(job_id)
    return {"deleted": True, "id": job_id}


# ------------------------------------------------------------------------------
# HMAC-Signed Expiring Media Streaming Endpoint (HTTP 206 Partial Content)
# ------------------------------------------------------------------------------


@app.get("/api/media/{scope}/{item_id}/{filename}")
async def stream_signed_media(
    scope: str,
    item_id: str,
    filename: str,
    request: Request,
    u: str = Query(...),
    expires: int = Query(...),
    sig: str = Query(...),
):
    if scope not in {"jobs", "uploads", "tools"}:
        raise HTTPException(status_code=404, detail=" Portée média invalide.")
    if not verify_media_signature(scope, item_id, filename, u, expires, sig):
        raise HTTPException(status_code=403, detail="Lien média expiré ou signature invalide.")

    safe_file = Path(filename).name
    if safe_file != filename or ".." in item_id or "/" in item_id or "\\" in item_id:
        raise HTTPException(status_code=403, detail="Chemin invalide.")

    if scope == "uploads":
        target = ensure_within_storage(settings.storage_path / "uploads" / safe_file)
    elif scope == "jobs":
        target = ensure_within_storage(settings.storage_path / "jobs" / item_id / safe_file)
    else:
        target = ensure_within_storage(settings.storage_path / "tools" / item_id / safe_file)

    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="Fichier audio expiré ou supprimé.")

    file_size = target.stat().st_size
    content_type = mimetypes.guess_type(target.name)[0] or "audio/wav"
    range_header = request.headers.get("range")

    if range_header and range_header.startswith("bytes="):
        try:
            start_s, end_s = range_header[6:].split("-", 1)
            start = int(start_s) if start_s else 0
            end = int(end_s) if end_s else file_size - 1
            start = max(0, min(start, file_size - 1))
            end = max(start, min(end, file_size - 1))
        except ValueError:
            start, end = 0, file_size - 1

        chunk_len = end - start + 1

        def _iter_range():
            with target.open("rb") as f:
                f.seek(start)
                remaining = chunk_len
                while remaining > 0:
                    data = f.read(min(65536, remaining))
                    if not data:
                        break
                    remaining -= len(data)
                    yield data

        return StreamingResponse(
            _iter_range(),
            status_code=206,
            media_type=content_type,
            headers={
                "Content-Range": f"bytes {start}-{end}/{file_size}",
                "Accept-Ranges": "bytes",
                "Content-Length": str(chunk_len),
                "Cache-Control": "private, max-age=300",
            },
        )

    return FileResponse(
        path=str(target),
        media_type=content_type,
        headers={"Accept-Ranges": "bytes", "Cache-Control": "private, max-age=300"},
    )


# ------------------------------------------------------------------------------
# Section 10 — The 9 Real Audio Tools (/api/tools/*)
# ------------------------------------------------------------------------------


@app.post("/api/tools/info")
async def tool_audio_info(
    request: Request,
    file: UploadFile = File(...),
    actor: Actor = Depends(resolve_actor),
):
    """Tool 9: Audio Information — inspect real acoustic & container metrics."""
    enforce_rate_limit(request, bucket="tools", limit=30)
    tier_cfg = get_tier_for_name(actor.tier)
    tmp_path: Path | None = None
    try:
        tmp_path, orig_name = await _save_upload_temp(
            file, settings.storage_path / "tools" / "tmp", max_mb=float(tier_cfg["max_file_size_mb"])
        )
        return analyze_audio_information(tmp_path, original_filename=orig_name, max_size_mb=float(tier_cfg["max_file_size_mb"]))
    except AudioValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message})
    finally:
        if tmp_path is not None:
            tmp_path.unlink(missing_ok=True)


@app.post("/api/tools/convert")
async def tool_audio_converter(
    request: Request,
    file: UploadFile = File(...),
    target_format: str = Form(default="wav"),
    sample_rate: int | None = Form(default=None),
    channels: str = Form(default="keep"),  # "keep", "stereo", "mono"
    bit_depth: int = Form(default=16),
    actor: Actor = Depends(resolve_actor),
):
    """Tool 1: Audio Converter — WAV, FLAC, MP3, M4A, OGG."""
    enforce_rate_limit(request, bucket="tools", limit=25)
    fmt = target_format.lower().strip()
    if fmt not in {"wav", "flac", "mp3", "m4a", "ogg"}:
        raise HTTPException(status_code=400, detail="Format cible non supporté (wav, flac, mp3, m4a, ogg).")
    if sample_rate is not None and sample_rate not in {22050, 44100, 48000}:
        raise HTTPException(status_code=400, detail="Sample rate cible non supporté (22050, 44100, 48000 Hz).")

    tier_cfg = get_tier_for_name(actor.tier)
    tool_id = uuid.uuid4().hex
    work_dir = settings.storage_path / "tools" / tool_id
    try:
        tmp_path, orig_name = await _save_upload_temp(file, work_dir, max_mb=float(tier_cfg["max_file_size_mb"]))
        validate_and_probe_audio(tmp_path, original_filename=orig_name, max_size_mb=float(tier_cfg["max_file_size_mb"]))
        arr, sr = decode_audio(tmp_path)
        out_sr = sample_rate or sr
        if out_sr != sr:
            arr = resample_exact(arr, sr, out_sr)
        if channels == "mono" and arr.shape[0] > 1:
            arr = arr.mean(axis=0, keepdims=True)
        elif channels == "stereo" and arr.shape[0] == 1:
            arr = arr.repeat(2, axis=0)

        stem_base = Path(orig_name).stem or "converted"
        out_file = encode_audio(arr, out_sr, work_dir / f"{stem_base}_converted", fmt=fmt, bit_depth=24 if bit_depth == 24 else 16)
        tmp_path.unlink(missing_ok=True)
        signed = sign_media_path("tools", tool_id, out_file.name, actor.owner_id)
        return {
            "tool": "converter",
            "filename": out_file.name,
            "format": fmt.upper(),
            "sample_rate": out_sr,
            "channels": int(arr.shape[0]),
            "size_bytes": out_file.stat().st_size,
            "duration_seconds": round(arr.shape[1] / out_sr, 3),
            "download_url": signed,
        }
    except AudioValidationError as exc:
        shutil.rmtree(work_dir, ignore_errors=True)
        raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message})


@app.post("/api/tools/trim")
async def tool_audio_trimmer(
    request: Request,
    file: UploadFile = File(...),
    start_sec: float = Form(...),
    end_sec: float = Form(...),
    fade_in_sec: float = Form(default=0.02),
    fade_out_sec: float = Form(default=0.02),
    export_format: str = Form(default="wav"),
    actor: Actor = Depends(resolve_actor),
):
    """Tool 6: Audio Trimmer — precision cut with smooth fades."""
    enforce_rate_limit(request, bucket="tools", limit=25)
    if end_sec <= start_sec or start_sec < 0:
        raise HTTPException(status_code=400, detail="Les bornes de découpe (début / fin) sont invalides.")
    fmt = export_format.lower().strip()
    if fmt not in {"wav", "flac", "mp3"}:
        fmt = "wav"

    tier_cfg = get_tier_for_name(actor.tier)
    tool_id = uuid.uuid4().hex
    work_dir = settings.storage_path / "tools" / tool_id
    try:
        tmp_path, orig_name = await _save_upload_temp(file, work_dir, max_mb=float(tier_cfg["max_file_size_mb"]))
        validate_and_probe_audio(tmp_path, original_filename=orig_name, max_size_mb=float(tier_cfg["max_file_size_mb"]))
        stem_base = Path(orig_name).stem or "trimmed"
        res = trim_audio_dsp(
            tmp_path,
            work_dir / f"{stem_base}_trimmed",
            start_sec=start_sec,
            end_sec=end_sec,
            fade_in_sec=max(0.0, min(10.0, fade_in_sec)),
            fade_out_sec=max(0.0, min(10.0, fade_out_sec)),
            export_format=fmt,
        )
        out_file: Path = res.pop("output_path")
        tmp_path.unlink(missing_ok=True)
        return {
            "tool": "trimmer",
            "filename": out_file.name,
            "format": fmt.upper(),
            "size_bytes": out_file.stat().st_size,
            "download_url": sign_media_path("tools", tool_id, out_file.name, actor.owner_id),
            **res,
        }
    except AudioValidationError as exc:
        shutil.rmtree(work_dir, ignore_errors=True)
        raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message})


@app.post("/api/tools/normalize")
async def tool_audio_normalizer(
    request: Request,
    file: UploadFile = File(...),
    method: str = Form(default="lufs"),  # "lufs" (ITU-R BS.1770-4) or "peak"
    target_lufs: float = Form(default=-14.0),
    target_peak_dbfs: float = Form(default=-1.0),
    export_format: str = Form(default="wav"),
    actor: Actor = Depends(resolve_actor),
):
    """Tool 7: Audio Normalizer — ITU-R BS.1770-4 LUFS or Peak dBFS."""
    enforce_rate_limit(request, bucket="tools", limit=25)
    method_clean = "peak" if method.lower().strip() == "peak" else "lufs"
    target_lufs = max(-30.0, min(-6.0, target_lufs))
    target_peak_dbfs = max(-12.0, min(-0.1, target_peak_dbfs))
    fmt = export_format.lower().strip() if export_format.lower().strip() in {"wav", "flac", "mp3"} else "wav"

    tier_cfg = get_tier_for_name(actor.tier)
    tool_id = uuid.uuid4().hex
    work_dir = settings.storage_path / "tools" / tool_id
    try:
        tmp_path, orig_name = await _save_upload_temp(file, work_dir, max_mb=float(tier_cfg["max_file_size_mb"]))
        validate_and_probe_audio(tmp_path, original_filename=orig_name, max_size_mb=float(tier_cfg["max_file_size_mb"]))
        stem_base = Path(orig_name).stem or "normalized"
        res = normalize_audio_dsp(
            tmp_path,
            work_dir / f"{stem_base}_normalized",
            method=method_clean,
            target_lufs=target_lufs,
            target_peak_dbfs=target_peak_dbfs,
            export_format=fmt,
        )
        out_file: Path = res.pop("output_path")
        tmp_path.unlink(missing_ok=True)
        return {
            "tool": "normalizer",
            "filename": out_file.name,
            "format": fmt.upper(),
            "size_bytes": out_file.stat().st_size,
            "download_url": sign_media_path("tools", tool_id, out_file.name, actor.owner_id),
            **res,
        }
    except AudioValidationError as exc:
        shutil.rmtree(work_dir, ignore_errors=True)
        raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message})


@app.post("/api/tools/mix")
async def tool_stem_mixer(
    request: Request,
    files: list[UploadFile] = File(default=[]),
    job_id: str | None = Form(default=None),
    mix_config_json: str = Form(default="[]"),
    master_volume: float = Form(default=1.0),
    export_format: str = Form(default="wav"),
    actor: Actor = Depends(resolve_actor),
):
    """
    Tool 8: Stem Mixer — mix either stems of an existing separated project (`job_id`)
    or 2..8 uploaded stem files with custom volume, mute, solo, and stereo pan.
    """
    enforce_rate_limit(request, bucket="tools", limit=20)
    fmt = export_format.lower().strip() if export_format.lower().strip() in {"wav", "flac", "mp3"} else "wav"
    try:
        cfg_list = json.loads(mix_config_json) if mix_config_json else []
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Configuration de mixage JSON invalide.")

    tool_id = uuid.uuid4().hex
    work_dir = settings.storage_path / "tools" / tool_id
    work_dir.mkdir(parents=True, exist_ok=True)
    tier_cfg = get_tier_for_name(actor.tier)

    stem_specs: list[dict[str, Any]] = []
    temp_uploads: list[Path] = []
    try:
        if job_id:
            job = get_job_for_owner(job_id, actor.owner_type, actor.owner_id)
            if not job or job["status"] != "completed" or not job.get("result"):
                raise HTTPException(status_code=404, detail="Projet source introuvable ou non terminé.")
            cfg_by_id = {str(c.get("id")): c for c in cfg_list if isinstance(c, dict)}
            job_dir = ensure_within_storage(settings.storage_path / "jobs" / job_id)
            for s in job["result"].get("stems", []):
                c = cfg_by_id.get(s["id"], {})
                stem_specs.append(
                    {
                        "path": str(ensure_within_storage(job_dir / s["filename"])),
                        "volume": float(c.get("volume", 1.0)),
                        "pan": float(c.get("pan", 0.0)),
                        "muted": bool(c.get("muted", False)),
                        "solo": bool(c.get("solo", False)),
                    }
                )
        else:
            if len(files) < 2 or len(files) > 8:
                raise HTTPException(status_code=400, detail="Importez entre 2 et 8 pistes audio à mélanger.")
            for idx, up in enumerate(files):
                p, orig_name = await _save_upload_temp(up, work_dir, max_mb=float(tier_cfg["max_file_size_mb"]))
                temp_uploads.append(p)
                validate_and_probe_audio(p, original_filename=orig_name, max_size_mb=float(tier_cfg["max_file_size_mb"]))
                c = cfg_list[idx] if idx < len(cfg_list) and isinstance(cfg_list[idx], dict) else {}
                stem_specs.append(
                    {
                        "path": str(p),
                        "volume": float(c.get("volume", 1.0)),
                        "pan": float(c.get("pan", 0.0)),
                        "muted": bool(c.get("muted", False)),
                        "solo": bool(c.get("solo", False)),
                    }
                )

        res = mix_stems_dsp(
            stem_specs,
            work_dir / "stemora_custom_mix",
            master_volume=max(0.0, min(2.0, master_volume)),
            export_format=fmt,
        )
        out_file: Path = res.pop("output_path")
        for tp in temp_uploads:
            tp.unlink(missing_ok=True)
        return {
            "tool": "mixer",
            "filename": out_file.name,
            "format": fmt.upper(),
            "size_bytes": out_file.stat().st_size,
            "download_url": sign_media_path("tools", tool_id, out_file.name, actor.owner_id),
            **res,
        }
    except AudioValidationError as exc:
        shutil.rmtree(work_dir, ignore_errors=True)
        raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message})


@app.post("/api/tools/isolate", status_code=202)
async def tool_specialized_isolator(
    request: Request,
    response: Response,
    file: UploadFile = File(...),
    target: str = Form(...),  # "vocals", "instrumental", "drums", "bass"
    export_format: str = Form(default="wav"),
    actor: Actor = Depends(resolve_actor),
):
    """
    Tools 2, 3, 4 & 5:
      - Vocal Isolator (`target=vocals`)
      - Instrumental Extractor (`target=instrumental`)
      - Drum Isolator (`target=drums`)
      - Bass Isolator (`target=bass`)
    Uses real HTDemucs v4 neural inference asynchronously.
    """
    t_clean = target.lower().strip()
    if t_clean not in {"vocals", "instrumental", "drums", "bass"}:
        raise HTTPException(status_code=400, detail="Cible d'isolation invalide (vocals, instrumental, drums, bass).")

    companion = {
        "vocals": ["vocals", "instrumental"],
        "instrumental": ["instrumental", "vocals"],
        "drums": ["drums", "other", "bass", "vocals"],
        "bass": ["bass", "drums", "other", "vocals"],
    }[t_clean]

    return await _create_separation_job_impl(
        request=request,
        response=response,
        file=file,
        mode="fast",
        model_name="htdemucs",
        requested_stems=json.dumps([t_clean] if t_clean in {"drums", "bass"} else companion),
        enable_vocal_cascade=False,
        export_format=export_format,
        output_sample_rate=None,
        bit_depth=16,
        preserve_stereo=True,
        actor=actor,
    )

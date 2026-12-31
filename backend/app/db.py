from __future__ import annotations

import json
import sqlite3
import time
from contextlib import contextmanager
from typing import Any, Iterator

from .config import settings


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            PRAGMA journal_mode=WAL;
            PRAGMA foreign_keys=ON;

            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                tier TEXT NOT NULL DEFAULT 'free',
                default_export_format TEXT NOT NULL DEFAULT 'wav',
                default_sample_rate INTEGER DEFAULT NULL,
                created_at REAL NOT NULL
            );

            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY,
                owner_type TEXT NOT NULL,
                owner_id TEXT NOT NULL,
                title TEXT NOT NULL,
                original_filename TEXT NOT NULL,
                input_path TEXT NOT NULL,
                input_meta_json TEXT NOT NULL,
                mode TEXT NOT NULL,
                model_name TEXT NOT NULL,
                enable_vocal_cascade INTEGER NOT NULL DEFAULT 0,
                requested_stems_json TEXT DEFAULT NULL,
                export_format TEXT NOT NULL DEFAULT 'wav',
                output_sample_rate INTEGER DEFAULT NULL,
                bit_depth INTEGER NOT NULL DEFAULT 16,
                preserve_stereo INTEGER NOT NULL DEFAULT 1,
                status TEXT NOT NULL DEFAULT 'queued',
                progress REAL NOT NULL DEFAULT 0.0,
                stage_message TEXT NOT NULL DEFAULT 'En file d''attente...',
                result_json TEXT DEFAULT NULL,
                error_code TEXT DEFAULT NULL,
                error_message TEXT DEFAULT NULL,
                created_at REAL NOT NULL,
                completed_at REAL DEFAULT NULL,
                expires_at REAL NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_jobs_owner ON jobs(owner_type, owner_id, created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_jobs_expires ON jobs(expires_at);
            """
        )


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(str(settings.db_path), timeout=30.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def row_to_job_dict(row: sqlite3.Row) -> dict[str, Any]:
    d = dict(row)
    d["input_meta"] = json.loads(d.pop("input_meta_json") or "{}")
    req_stems = d.pop("requested_stems_json")
    d["requested_stems"] = json.loads(req_stems) if req_stems else None
    res_raw = d.pop("result_json")
    d["result"] = json.loads(res_raw) if res_raw else None
    d["enable_vocal_cascade"] = bool(d["enable_vocal_cascade"])
    d["preserve_stereo"] = bool(d["preserve_stereo"])
    return d


def create_user(user_id: str, email: str, name: str, password_hash: str, tier: str = "free") -> dict[str, Any]:
    now = time.time()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO users (id, email, name, password_hash, tier, default_export_format, default_sample_rate, created_at)
            VALUES (?, ?, ?, ?, ?, 'wav', NULL, ?)
            """,
            (user_id, email.lower().strip(), name.strip(), password_hash, tier, now),
        )
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return dict(row)


def get_user_by_email(email: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE email = ?", (email.lower().strip(),)).fetchone()
        return dict(row) if row else None


def get_user_by_id(user_id: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return dict(row) if row else None


def update_user_settings(
    user_id: str,
    name: str | None = None,
    default_export_format: str | None = None,
    default_sample_rate: int | None = -1,
    tier: str | None = None,
) -> dict[str, Any] | None:
    user = get_user_by_id(user_id)
    if not user:
        return None
    new_name = name.strip() if name else user["name"]
    new_fmt = default_export_format.lower() if default_export_format in {"wav", "flac", "mp3"} else user["default_export_format"]
    new_sr = user["default_sample_rate"] if default_sample_rate == -1 else default_sample_rate
    new_tier = tier.lower() if tier in {"free", "pro", "studio"} else user["tier"]
    with get_conn() as conn:
        conn.execute(
            """
            UPDATE users
            SET name = ?, default_export_format = ?, default_sample_rate = ?, tier = ?
            WHERE id = ?
            """,
            (new_name, new_fmt, new_sr, new_tier, user_id),
        )
    return get_user_by_id(user_id)


def delete_user_record(user_id: str) -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM jobs WHERE owner_type = 'user' AND owner_id = ?", (user_id,))
        conn.execute("DELETE FROM users WHERE id = ?", (user_id,))


def migrate_guest_jobs_to_user(guest_id: str, user_id: str, new_retention_hours: int) -> int:
    new_expires = time.time() + new_retention_hours * 3600
    with get_conn() as conn:
        cur = conn.execute(
            """
            UPDATE jobs
            SET owner_type = 'user', owner_id = ?, expires_at = MAX(expires_at, ?)
            WHERE owner_type = 'guest' AND owner_id = ?
            """,
            (user_id, new_expires, guest_id),
        )
        return cur.rowcount


def insert_job(job_data: dict[str, Any]) -> dict[str, Any]:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO jobs (
                id, owner_type, owner_id, title, original_filename, input_path,
                input_meta_json, mode, model_name, enable_vocal_cascade,
                requested_stems_json, export_format, output_sample_rate,
                bit_depth, preserve_stereo, status, progress, stage_message,
                created_at, expires_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                job_data["id"],
                job_data["owner_type"],
                job_data["owner_id"],
                job_data["title"],
                job_data["original_filename"],
                job_data["input_path"],
                json.dumps(job_data["input_meta"]),
                job_data["mode"],
                job_data["model_name"],
                1 if job_data.get("enable_vocal_cascade") else 0,
                json.dumps(job_data["requested_stems"]) if job_data.get("requested_stems") else None,
                job_data.get("export_format", "wav"),
                job_data.get("output_sample_rate"),
                int(job_data.get("bit_depth", 16)),
                1 if job_data.get("preserve_stereo", True) else 0,
                "queued",
                0.0,
                "En file d'attente...",
                job_data["created_at"],
                job_data["expires_at"],
            ),
        )
        row = conn.execute("SELECT * FROM jobs WHERE id = ?", (job_data["id"],)).fetchone()
        return row_to_job_dict(row)


def update_job_progress(job_id: str, status: str, progress: float, stage_message: str) -> None:
    with get_conn() as conn:
        conn.execute(
            "UPDATE jobs SET status = ?, progress = ?, stage_message = ? WHERE id = ?",
            (status, round(float(progress), 1), stage_message, job_id),
        )


def complete_job(job_id: str, result: dict[str, Any]) -> None:
    now = time.time()
    with get_conn() as conn:
        conn.execute(
            """
            UPDATE jobs
            SET status = 'completed', progress = 100.0,
                stage_message = 'Séparation terminée avec succès.',
                result_json = ?, completed_at = ?
            WHERE id = ?
            """,
            (json.dumps(result), now, job_id),
        )


def fail_job(job_id: str, error_code: str, error_message: str, status: str = "failed") -> None:
    now = time.time()
    with get_conn() as conn:
        conn.execute(
            """
            UPDATE jobs
            SET status = ?, stage_message = ?, error_code = ?, error_message = ?, completed_at = ?
            WHERE id = ?
            """,
            (status, error_message, error_code, error_message, now, job_id),
        )


def get_job_by_id_internal(job_id: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
        return row_to_job_dict(row) if row else None


def get_job_for_owner(job_id: str, owner_type: str, owner_id: str) -> dict[str, Any] | None:
    """Strict multi-tenant isolation: never returns a job owned by another user or guest."""
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM jobs WHERE id = ? AND owner_type = ? AND owner_id = ?",
            (job_id, owner_type, owner_id),
        ).fetchone()
        return row_to_job_dict(row) if row else None


def list_jobs_for_owner(owner_type: str, owner_id: str, limit: int = 50) -> list[dict[str, Any]]:
    now = time.time()
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT * FROM jobs
            WHERE owner_type = ? AND owner_id = ? AND expires_at > ?
            ORDER BY created_at DESC
            LIMIT ?
            """,
            (owner_type, owner_id, now, limit),
        ).fetchall()
        return [row_to_job_dict(r) for r in rows]


def count_recent_jobs(owner_type: str, owner_id: str, window_seconds: int = 86400) -> int:
    since = time.time() - window_seconds
    with get_conn() as conn:
        row = conn.execute(
            "SELECT COUNT(*) AS cnt FROM jobs WHERE owner_type = ? AND owner_id = ? AND created_at >= ?",
            (owner_type, owner_id, since),
        ).fetchone()
        return int(row["cnt"]) if row else 0


def delete_job_record(job_id: str) -> None:
    with get_conn() as conn:
        conn.execute("DELETE FROM jobs WHERE id = ?", (job_id,))


def list_expired_jobs() -> list[dict[str, Any]]:
    now = time.time()
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM jobs WHERE expires_at <= ?", (now,)).fetchall()
        return [row_to_job_dict(r) for r in rows]

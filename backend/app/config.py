from __future__ import annotations

import os
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(BASE_DIR / ".env"), str(BASE_DIR.parent / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    stemora_env: str = "development"
    stemora_host: str = "0.0.0.0"
    stemora_port: int = 8000
    stemora_cors_origins: str = (
        "http://localhost:3000,http://127.0.0.1:3000,"
        "https://stemora-studio.vercel.app,https://stemora-two.vercel.app,"
        "https://stemora-dynamic-flow.vercel.app"
    )

    stemora_jwt_secret: str = "stemora-dev-jwt-secret-key-replace-in-prod-9f8e7d6c5b4a"
    stemora_media_signing_secret: str = "stemora-dev-hmac-media-secret-replace-in-prod-1a2b3c4d"
    stemora_jwt_expire_hours: int = 168
    stemora_media_url_ttl_seconds: int = 3600

    stemora_storage_dir: str = str(BASE_DIR / "storage")
    stemora_database_path: str = str(BASE_DIR / "storage" / "stemora.db")
    stemora_model_cache_dir: str = str(BASE_DIR / "storage" / "models")
    stemora_guest_retention_hours: int = 6
    stemora_user_retention_hours: int = 72
    stemora_cleanup_interval_seconds: int = 300

    stemora_worker_mode: str = "local"  # "local" or "remote_gpu"
    stemora_max_concurrent_local_jobs: int = 1
    stemora_cpu_threads: int = max(2, os.cpu_count() or 4)
    stemora_demucs_segment_seconds: float = 7.8
    stemora_demucs_overlap: float = 0.10
    stemora_cpu_quantize_linear: bool = True

    stemora_remote_worker_url: str = ""
    stemora_remote_worker_token: str = ""
    stemora_remote_fallback_to_local: bool = True

    stemora_free_max_file_mb: int = 50
    stemora_pro_max_file_mb: int = 150
    stemora_studio_max_file_mb: int = 300
    stemora_free_daily_jobs: int = 5
    stemora_pro_daily_jobs: int = 40
    stemora_studio_daily_jobs: int = 150
    stemora_rate_limit_per_minute: int = 90

    @property
    def storage_path(self) -> Path:
        p = Path(self.stemora_storage_dir).resolve()
        for sub in ("uploads", "jobs", "tools", "models", "exports"):
            (p / sub).mkdir(parents=True, exist_ok=True)
        return p

    @property
    def db_path(self) -> Path:
        p = Path(self.stemora_database_path).resolve()
        p.parent.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def model_cache_path(self) -> Path:
        p = Path(self.stemora_model_cache_dir).resolve()
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [o.strip() for o in self.stemora_cors_origins.split(",") if o.strip()]
        return origins or ["http://localhost:3000"]


settings = Settings()

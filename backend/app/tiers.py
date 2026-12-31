from __future__ import annotations

from typing import Any
from .config import settings


def get_tiers_config() -> dict[str, dict[str, Any]]:
    """
    Centralized tier configuration (Section 16).
    Never claims unlimited GPU processing or arbitrary hardcoded prices in UI code.
    All quotas, file sizes, models, and export formats can be adjusted via environment/config.
    """
    return {
        "free": {
            "id": "free",
            "name": "FREE",
            "tagline": "Découverte & pratique musicale quotidienne",
            "billing_status": "Accès immédiat inclus",
            "daily_jobs_limit": settings.stemora_free_daily_jobs,
            "max_file_size_mb": settings.stemora_free_max_file_mb,
            "max_duration_seconds": 480,  # 8 min
            "retention_hours": settings.stemora_guest_retention_hours,
            "allowed_models": ["htdemucs", "htdemucs_6s"],
            "allow_vocal_cascade": True,
            "allowed_export_formats": ["wav", "mp3", "flac"],
            "priority_queue": False,
            "features": [
                f"Jusqu'à {settings.stemora_free_daily_jobs} séparations par jour",
                f"Fichiers jusqu'à {settings.stemora_free_max_file_mb} Mo (max 8 min)",
                "Modèles HTDemucs 4 stems & 6 stems",
                "Studio multipiste synchronisé & export WAV / MP3 / FLAC",
                f"Conservation temporaire sécurisée ({settings.stemora_guest_retention_hours}h en mode invité)",
            ],
        },
        "pro": {
            "id": "pro",
            "name": "PRO",
            "tagline": "Producteurs, musiciens de scène, DJ & créateurs",
            "billing_status": "Configurable via passerelle de facturation",
            "daily_jobs_limit": settings.stemora_pro_daily_jobs,
            "max_file_size_mb": settings.stemora_pro_max_file_mb,
            "max_duration_seconds": 1200,  # 20 min
            "retention_hours": settings.stemora_user_retention_hours,
            "allowed_models": ["htdemucs", "htdemucs_6s", "htdemucs_ft"],
            "allow_vocal_cascade": True,
            "allowed_export_formats": ["wav", "flac", "mp3"],
            "priority_queue": True,
            "features": [
                f"Jusqu'à {settings.stemora_pro_daily_jobs} séparations par jour",
                f"Fichiers jusqu'à {settings.stemora_pro_max_file_mb} Mo (max 20 min)",
                "Séparation détaillée 6 stems + cascade Voix principale / Chœurs",
                f"Historique des projets conservé {settings.stemora_user_retention_hours}h",
                "File de traitement prioritaire sur worker dédié lorsqu'activé",
            ],
        },
        "studio": {
            "id": "studio",
            "name": "STUDIO",
            "tagline": "Ingénieurs du son, studios, églises & équipes",
            "billing_status": "Configurable selon l'infrastructure GPU allouée",
            "daily_jobs_limit": settings.stemora_studio_daily_jobs,
            "max_file_size_mb": settings.stemora_studio_max_file_mb,
            "max_duration_seconds": 2400,  # 40 min
            "retention_hours": settings.stemora_user_retention_hours * 2,
            "allowed_models": ["htdemucs", "htdemucs_6s", "htdemucs_ft"],
            "allow_vocal_cascade": True,
            "allowed_export_formats": ["wav", "flac", "mp3"],
            "priority_queue": True,
            "features": [
                f"Jusqu'à {settings.stemora_studio_daily_jobs} séparations par jour (selon capacité worker)",
                f"Fichiers haute résolution jusqu'à {settings.stemora_studio_max_file_mb} Mo (max 40 min)",
                "Exports WAV 24-bit / 48 kHz, FLAC sans perte & archive ZIP complète",
                "Accès complet aux 9 outils DSP & mixeur multipiste",
                "Connexion transparente aux workers GPU dédiés",
            ],
        },
    }


def get_tier_for_name(tier_name: str | None) -> dict[str, Any]:
    tiers = get_tiers_config()
    key = (tier_name or "free").lower()
    return tiers.get(key, tiers["free"])

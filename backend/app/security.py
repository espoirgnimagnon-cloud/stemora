from __future__ import annotations

import collections
import hashlib
import hmac
import re
import threading
import time
import urllib.parse
import uuid
from dataclasses import dataclass
from pathlib import Path

import bcrypt
import jwt
from fastapi import Header, HTTPException, Request

from .config import settings
from .db import get_user_by_id


_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._\- ()]+")


def sanitize_filename(filename: str | None, fallback: str = "audio.wav") -> str:
    if not filename:
        return fallback
    base = Path(filename).name.replace("\x00", "")
    cleaned = _SAFE_FILENAME_RE.sub("_", base).strip(" ._")
    if not cleaned:
        return fallback
    return cleaned[:120]


def ensure_within_storage(path: Path) -> Path:
    resolved = path.resolve()
    root = settings.storage_path
    if not resolved.is_relative_to(root):
        raise HTTPException(status_code=403, detail="Accès au chemin refusé.")
    return resolved


def hash_password(password: str) -> str:
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def create_jwt_token(user_id: str, email: str, tier: str) -> str:
    now = int(time.time())
    payload = {
        "sub": user_id,
        "email": email,
        "tier": tier,
        "iat": now,
        "exp": now + settings.stemora_jwt_expire_hours * 3600,
    }
    return jwt.encode(payload, settings.stemora_jwt_secret, algorithm="HS256")


def decode_jwt_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, settings.stemora_jwt_secret, algorithms=["HS256"])
    except Exception:
        return None


def create_guest_token(guest_id: str | None = None) -> tuple[str, str]:
    gid = guest_id or f"gst_{uuid.uuid4().hex}"
    sig = hmac.new(
        settings.stemora_jwt_secret.encode("utf-8"),
        f"guest:{gid}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return gid, f"{gid}.{sig}"


def verify_guest_token(token: str | None) -> str | None:
    if not token or "." not in token:
        return None
    gid, provided_sig = token.split(".", 1)
    if not gid.startswith("gst_") or len(gid) > 64:
        return None
    expected_sig = hmac.new(
        settings.stemora_jwt_secret.encode("utf-8"),
        f"guest:{gid}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    if hmac.compare_digest(provided_sig, expected_sig):
        return gid
    return None


@dataclass
class Actor:
    owner_type: str  # "user" or "guest"
    owner_id: str
    tier: str
    email: str | None = None
    name: str | None = None
    guest_token: str | None = None


def resolve_actor(
    authorization: str | None = Header(default=None),
    x_guest_token: str | None = Header(default=None),
) -> Actor:
    """
    Resolve authenticated JWT user first; otherwise verify HMAC-signed guest token.
    Rejects forged tokens instead of silently trusting raw UUIDs.
    """
    if authorization and authorization.lower().startswith("bearer "):
        raw_jwt = authorization[7:].strip()
        payload = decode_jwt_token(raw_jwt)
        if not payload or not payload.get("sub"):
            raise HTTPException(status_code=401, detail="Session expirée ou jeton invalide.")
        user = get_user_by_id(str(payload["sub"]))
        if not user:
            raise HTTPException(status_code=401, detail="Utilisateur introuvable.")
        return Actor(
            owner_type="user",
            owner_id=user["id"],
            tier=user["tier"],
            email=user["email"],
            name=user["name"],
        )

    if x_guest_token:
        gid = verify_guest_token(x_guest_token)
        if not gid:
            raise HTTPException(status_code=401, detail="Jeton de session invité invalide.")
        return Actor(owner_type="guest", owner_id=gid, tier="free", guest_token=x_guest_token)

    # First anonymous call without token -> require explicit guest token or issue new ephemeral actor
    gid, gtok = create_guest_token()
    return Actor(owner_type="guest", owner_id=gid, tier="free", guest_token=gtok)


def require_authenticated_user(
    authorization: str | None = Header(default=None),
) -> dict:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Authentification requise.")
    payload = decode_jwt_token(authorization[7:].strip())
    if not payload or not payload.get("sub"):
        raise HTTPException(status_code=401, detail="Jeton d'authentification invalide ou expiré.")
    user = get_user_by_id(str(payload["sub"]))
    if not user:
        raise HTTPException(status_code=401, detail="Compte utilisateur introuvable.")
    return user


def sign_media_path(scope: str, item_id: str, filename: str, owner_id: str, ttl_seconds: int | None = None) -> str:
    ttl = ttl_seconds or settings.stemora_media_url_ttl_seconds
    expires = int(time.time()) + ttl
    msg = f"{scope}:{item_id}:{filename}:{owner_id}:{expires}".encode("utf-8")
    sig = hmac.new(settings.stemora_media_signing_secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    q = urllib.parse.urlencode({"u": owner_id, "expires": expires, "sig": sig})
    safe_file = urllib.parse.quote(filename)
    return f"/api/media/{scope}/{item_id}/{safe_file}?{q}"


def verify_media_signature(scope: str, item_id: str, filename: str, owner_id: str, expires: int, sig: str) -> bool:
    if int(time.time()) > int(expires):
        return False
    msg = f"{scope}:{item_id}:{filename}:{owner_id}:{int(expires)}".encode("utf-8")
    expected = hmac.new(settings.stemora_media_signing_secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig, expected)


class SlidingWindowRateLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, collections.deque[float]] = collections.defaultdict(collections.deque)
        self._lock = threading.Lock()

    def check(self, key: str, max_requests: int, window_seconds: int = 60) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            dq = self._hits[key]
            while dq and dq[0] < cutoff:
                dq.popleft()
            if len(dq) >= max_requests:
                raise HTTPException(
                    status_code=429,
                    detail="Trop de requêtes rapprochées. Veuillez patienter quelques instants.",
                )
            dq.append(now)


rate_limiter = SlidingWindowRateLimiter()


def enforce_rate_limit(request: Request, bucket: str = "general", limit: int | None = None) -> None:
    client_ip = request.client.host if request.client else "unknown"
    max_req = limit or settings.stemora_rate_limit_per_minute
    rate_limiter.check(f"{bucket}:{client_ip}", max_requests=max_req, window_seconds=60)

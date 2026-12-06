"""Who is calling: checks the Supabase login token sent as "Authorization: Bearer <token>"."""

from typing import Any

import httpx
from fastapi import Header, HTTPException
from jose import JWTError, jwt

from app.core.config import settings


def _token_from(authorization: str | None) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Sign in required")
    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(401, "Sign in required")
    return token


def _verified_user(token: str) -> dict[str, Any]:
    """Token claims, checked with the JWT secret, or else by asking Supabase Auth."""
    secret = (settings.supabase_jwt_secret or "").strip()
    if secret:
        try:
            claims = jwt.decode(token, secret, algorithms=["HS256"], options={"verify_aud": False})
            if claims.get("sub") and claims.get("role") == "authenticated":
                return claims
        except JWTError:
            pass
    key = (settings.supabase_service_role_key or settings.supabase_key or "").strip()
    if not key or not settings.supabase_url:
        raise HTTPException(503, "Sign-in check is not configured on the server")
    try:
        res = httpx.get(
            settings.supabase_url.rstrip("/") + "/auth/v1/user",
            headers={"apikey": key, "Authorization": f"Bearer {token}"},
            timeout=15,
        )
    except httpx.HTTPError:
        raise HTTPException(401, "Session expired — sign in again")
    if res.status_code >= 400:
        raise HTTPException(401, "Session expired — sign in again")
    user = res.json()
    user["sub"] = user.get("id")
    if not user["sub"]:
        raise HTTPException(401, "Session expired — sign in again")
    return user


def require_user(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    """Any signed-in user."""
    return _verified_user(_token_from(authorization))


def is_admin(user: dict[str, Any]) -> bool:
    """Admin = app_metadata.role "admin". Only the service role can set app_metadata, so users cannot."""
    meta = user.get("app_metadata") if isinstance(user.get("app_metadata"), dict) else {}
    return meta.get("role") == "admin"


def require_admin(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    user = require_user(authorization)
    if not is_admin(user):
        raise HTTPException(403, "Super admin only")
    return user

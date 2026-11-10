"""App FastAPI de Desmoche. Con DESMOCHE_DEV=1 el WebSocket acepta además tokens
"dev:<nombre>" (solo desarrollo local; en producción esa variable no se define)."""
from __future__ import annotations

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import persistence
from .auth import decode_access_token
from .config import Settings
from .db import SessionLocal
from .games_registry import router as games_router
from .hub import Hub
from .models import User
from .routers.admin import router as admin_router
from .routers.auth import router as auth_router
from .routers.oauth import router as oauth_router
from .routers.social import router as social_router
from .routers.stats import router as stats_router
from .ws import make_ws_router

DEV = os.environ.get("DESMOCHE_DEV") == "1"


def _authenticate(token: str):
    if DEV and token.startswith("dev:") and 4 < len(token) <= 24:
        name = token[4:]
        return (f"dev-{name}", name)
    try:
        uid = int(decode_access_token(token)["sub"])
        with SessionLocal() as db:
            user = db.get(User, uid)
            return (str(user.id), user.display_name) if user else None
    except Exception:
        return None


def create_app() -> FastAPI:
    app = FastAPI(title="Desmoche", docs_url="/docs" if DEV else None, redoc_url=None, openapi_url="/openapi.json" if DEV else None)
    origins = Settings().CORS_ORIGINS
    if origins:
        app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST", "PATCH", "DELETE"],
                           allow_headers=["Authorization", "Content-Type"])
    hub = Hub(on_move=persistence.on_move, on_finish=persistence.on_finish, on_start=persistence.on_start)
    app.state.hub = hub

    @app.get("/health")
    def health() -> dict:
        return {"ok": True, "rooms": len(hub.rooms)}

    app.include_router(auth_router)
    app.include_router(oauth_router)
    app.include_router(admin_router)
    app.include_router(stats_router)
    app.include_router(games_router)
    app.include_router(social_router)
    app.include_router(make_ws_router(hub, _authenticate))
    return app


app = create_app()

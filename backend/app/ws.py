"""Endpoint WebSocket /ws. El JWT va en el primer mensaje ({"t":"auth","token":...}),
no en la URL, para que no quede en logs de proxys/Cloudflare."""
from __future__ import annotations

import asyncio
import json
from typing import Callable, Optional

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from .hub import Conn, Hub

MAX_BYTES = 8192
AUTH_TIMEOUT = 10

# authenticate(token) -> (user_id, display_name) | None
Authenticator = Callable[[str], Optional[tuple[str, str]]]


def make_ws_router(hub: Hub, authenticate: Authenticator) -> APIRouter:
    router = APIRouter()

    @router.websocket("/ws")
    async def ws_endpoint(ws: WebSocket) -> None:
        await ws.accept()
        conn: Conn | None = None
        try:
            raw = await asyncio.wait_for(ws.receive_text(), AUTH_TIMEOUT)
            first = json.loads(raw) if len(raw) <= MAX_BYTES else None
            ident = None
            if isinstance(first, dict) and first.get("t") == "auth" and isinstance(first.get("token"), str):
                ident = authenticate(first["token"])
            if not ident:
                await ws.close(code=4401)
                return
            conn = Conn(ident[0], ident[1], lambda m: ws.send_json(m))
            await hub.connect(conn)
            while True:
                raw = await ws.receive_text()
                if len(raw) > MAX_BYTES:
                    await ws.close(code=1009)
                    return
                try:
                    msg = json.loads(raw)
                except ValueError:
                    msg = None
                await hub.handle(conn, msg)
        except (WebSocketDisconnect, asyncio.TimeoutError, ValueError):
            pass
        finally:
            if conn:
                await hub.disconnect(conn)

    return router

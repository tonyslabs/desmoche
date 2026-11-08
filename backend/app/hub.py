"""Salas y partidas en vivo. Independiente del transporte: recibe mensajes dict
y envía dicts a cada conexión (`send` async). Toda la validación de reglas la
hace el motor; aquí solo se autoriza quién puede pedir qué."""
from __future__ import annotations

import asyncio
import secrets
import time
from dataclasses import dataclass, field
from typing import Awaitable, Callable

from .engine.cards import Card
from .engine.game import Game, Rules, RuleError

ROOM_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
MAX_MELDS, MAX_CARDS = 20, 52
RATE_PER_SEC = 15


class ProtocolError(Exception):
    pass


@dataclass
class Conn:
    user_id: str
    name: str
    send: Callable[[dict], Awaitable[None]]
    _stamps: list[float] = field(default_factory=list)

    def allow(self) -> bool:
        now = time.monotonic()
        self._stamps = [t for t in self._stamps if now - t < 1.0]
        if len(self._stamps) >= RATE_PER_SEC:
            return False
        self._stamps.append(now)
        return True


@dataclass
class Room:
    code: str
    host: str
    rules: Rules
    members: dict[str, str] = field(default_factory=dict)  # user_id -> nombre (orden = asientos)
    game: Game | None = None
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    seq: int = 0
    db_id: int | None = None


# hook de persistencia: (room, user_id, action, payload) / (room, winner_id)
MoveHook = Callable[[Room, str, str, dict], None]
FinishHook = Callable[[Room], None]
StartHook = Callable[[Room], None]


def _cards(ids: object) -> list[Card]:
    if not isinstance(ids, list) or len(ids) > MAX_CARDS:
        raise ProtocolError("lista de cartas inválida")
    try:
        return [Card.parse(str(i)) for i in ids]
    except (ValueError, KeyError):
        raise ProtocolError("carta inválida")


def _rules(raw: object) -> Rules:
    if raw in (None, {}):
        return Rules()
    if not isinstance(raw, dict):
        raise ProtocolError("reglas inválidas")
    base = Rules()
    for k, v in raw.items():
        if not hasattr(base, k) or isinstance(getattr(base, k), bool) != isinstance(v, bool):
            raise ProtocolError(f"regla desconocida o con tipo erróneo: {k}")
        if k == "ace" and v not in ("low", "high", "both"):
            raise ProtocolError("ace debe ser low, high o both")
        setattr(base, k, v)
    if not (3 <= base.hand_size <= 12 and 3 <= base.win_cards <= 20 and 3 <= base.min_meld <= 4):
        raise ProtocolError("reglas fuera de rango")
    return base


class Hub:
    def __init__(self, on_move: MoveHook | None = None, on_finish: FinishHook | None = None,
                 on_start: StartHook | None = None):
        self.rooms: dict[str, Room] = {}
        self.conns: dict[str, Conn] = {}  # user_id -> conexión activa
        self.user_room: dict[str, str] = {}
        self.on_move, self.on_finish, self.on_start = on_move, on_finish, on_start

    # ---------- conexión ----------
    async def connect(self, conn: Conn) -> None:
        old = self.conns.get(conn.user_id)
        self.conns[conn.user_id] = conn
        if old and old is not conn:
            try:
                await old.send({"t": "error", "msg": "sesión abierta en otro dispositivo"})
            except Exception:
                pass
        await conn.send({"t": "hello", "user": {"id": conn.user_id, "name": conn.name}})
        room = self.rooms.get(self.user_room.get(conn.user_id, ""))
        if room:
            await self._broadcast(room)

    async def disconnect(self, conn: Conn) -> None:
        if self.conns.get(conn.user_id) is conn:
            del self.conns[conn.user_id]
            room = self.rooms.get(self.user_room.get(conn.user_id, ""))
            if room:
                await self._broadcast(room)

    # ---------- mensajes ----------
    async def handle(self, conn: Conn, msg: object) -> None:
        if not conn.allow():
            return await conn.send({"t": "error", "msg": "demasiados mensajes"})
        try:
            if not isinstance(msg, dict) or not isinstance(msg.get("t"), str):
                raise ProtocolError("mensaje inválido")
            await self._dispatch(conn, msg["t"], msg)
        except (ProtocolError, RuleError) as e:
            await conn.send({"t": "error", "msg": str(e)})

    async def _dispatch(self, conn: Conn, t: str, msg: dict) -> None:
        uid = conn.user_id
        if t == "create":
            if uid in self.user_room:
                raise ProtocolError("ya estás en una sala")
            code = "".join(secrets.choice(ROOM_ALPHABET) for _ in range(5))
            while code in self.rooms:
                code = "".join(secrets.choice(ROOM_ALPHABET) for _ in range(5))
            room = Room(code, uid, _rules(msg.get("rules")), {uid: conn.name})
            self.rooms[code] = room
            self.user_room[uid] = code
            return await self._broadcast(room)
        if t == "join":
            code = str(msg.get("code", "")).upper().strip()
            room = self.rooms.get(code)
            if not room:
                raise ProtocolError("sala inexistente")
            if uid in room.members:
                return await self._broadcast(room)
            if uid in self.user_room:
                raise ProtocolError("ya estás en otra sala")
            if room.game or len(room.members) >= 4:
                raise ProtocolError("la sala está llena o ya empezó")
            room.members[uid] = conn.name
            self.user_room[uid] = code
            return await self._broadcast(room)

        room = self.rooms.get(self.user_room.get(uid, ""))
        if not room:
            raise ProtocolError("no estás en ninguna sala")
        async with room.lock:
            if t == "leave":
                return await self._leave(room, uid)
            if t == "start":
                if uid != room.host:
                    raise ProtocolError("solo el anfitrión inicia")
                if room.game and room.game.phase != "over":
                    raise ProtocolError("la partida ya empezó")
                if len(room.members) < 2:
                    raise ProtocolError("se necesitan al menos 2 jugadores")
                room.game = Game.new(list(room.members), room.rules)
                room.seq = 0
                if self.on_start:
                    self.on_start(room)
                return await self._broadcast(room)
            g = room.game
            if not g:
                raise ProtocolError("la partida no ha empezado")
            payload: dict
            if t == "draw":
                src = msg.get("source")
                if src == "stock":
                    g.draw_stock(uid)
                elif src == "discard":
                    g.draw_discard(uid)
                else:
                    raise ProtocolError("source debe ser stock o discard")
                payload = {"source": src}
            elif t == "arrange":
                melds = msg.get("melds")
                if not isinstance(melds, list) or len(melds) > MAX_MELDS:
                    raise ProtocolError("juegos inválidos")
                parsed = [_cards(m) for m in melds]
                g.arrange(uid, parsed)
                payload = {"melds": [[c.id for c in m] for m in parsed]}
            elif t == "extend":
                idx = msg.get("index")
                if not isinstance(idx, int) or not isinstance(msg.get("owner"), str):
                    raise ProtocolError("extend inválido")
                extra = _cards(msg.get("cards"))
                g.extend_other(uid, msg["owner"], idx, extra)
                payload = {"owner": msg["owner"], "index": idx, "cards": [c.id for c in extra]}
            elif t == "pass":
                g.pass_turn(uid)
                payload = {}
            elif t == "discard":
                (card,) = _cards([msg.get("card")])
                g.discard_card(uid, card)
                payload = {"card": card.id}
            else:
                raise ProtocolError("acción desconocida")
            room.seq += 1
            if self.on_move:
                self.on_move(room, uid, t, payload)
            if g.phase == "over" and self.on_finish:
                self.on_finish(room)
            await self._broadcast(room)

    async def _leave(self, room: Room, uid: str) -> None:
        if room.game and room.game.phase != "over":
            raise ProtocolError("no puedes salir en plena partida (desconéctate y vuelve)")
        room.members.pop(uid, None)
        self.user_room.pop(uid, None)
        c = self.conns.get(uid)
        if c:
            await c.send({"t": "left"})
        if not room.members:
            self.rooms.pop(room.code, None)
            return
        if room.host == uid:
            room.host = next(iter(room.members))
        await self._broadcast(room)

    # ---------- difusión ----------
    def room_info(self, room: Room) -> dict:
        return {
            "code": room.code,
            "host": room.host,
            "rules": room.rules.to_dict(),
            "started": room.game is not None,
            "members": [
                {"id": u, "name": n, "connected": u in self.conns} for u, n in room.members.items()
            ],
        }

    async def _broadcast(self, room: Room) -> None:
        for uid in list(room.members):
            c = self.conns.get(uid)
            if not c:
                continue
            msg = {"t": "state", "room": self.room_info(room),
                   "game": room.game.view_for(uid) if room.game else None}
            try:
                await c.send(msg)
            except Exception:
                self.conns.pop(uid, None)

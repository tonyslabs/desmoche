"""Salas y partidas en vivo. Independiente del transporte: recibe mensajes dict
y envía dicts a cada conexión (`send` async). Toda la validación de reglas la
hace el motor; aquí solo se autoriza quién puede pedir qué."""
from __future__ import annotations

import asyncio
import dataclasses
import random
import secrets
import time
from dataclasses import dataclass, field
from typing import Awaitable, Callable

from .engine import ai
from .engine.cards import Card
from .engine.game import Game, Rules, RuleError

ROOM_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
MAX_MELDS, MAX_CARDS = 20, 52
RATE_PER_SEC = 15
BOT_NAMES = ["Chele", "Cipote", "Maje"]  # la CPU juega con nombres bien nicas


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
    bots: list[str] = field(default_factory=list)  # ids de los jugadores CPU
    round: int = 0  # cuántas manos se han repartido en esta sala (dispara la animación)
    bot_task: "asyncio.Task | None" = None
    # Ceremonia previa: None | {"phase": "vote"|"tie"|"shuffle", "votes": {uid: cand}, "tied": [ids], "shuffler": uid|None, "shuffles": int}
    pre: dict | None = None
    last_shuffler: str | None = None  # quien barajó la mano anterior (rota en las revanchas)
    window_epoch: int = -1  # última ventana de descarte para la que ya hay temporizador
    window_deadline: float | None = None  # time.monotonic() en que cierra la ventana actual
    stake: int = 1  # valor de la próxima mano (sube a 2, 4… cuando "va doble")
    # tras una mano que acaba sin ganador por mazo agotado: {"phase": "vote"|"tie"|"done", "votes": {uid: bool}, "result": bool|None}
    double: dict | None = None
    left: set[str] = field(default_factory=set)  # abandonaron la mesa en plena partida (se quedan en members solo para mostrar su nombre)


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
    """Reglas que manda el cliente al crear sala: solo campos de `Rules`, con su tipo exacto y dentro de rango."""
    if raw in (None, {}):
        return Rules()
    if not isinstance(raw, dict):
        raise ProtocolError("reglas inválidas")
    base = Rules()
    fields = {f.name for f in dataclasses.fields(Rules)}
    for k, v in raw.items():
        if k not in fields:
            raise ProtocolError(f"regla desconocida: {k}")
        default = getattr(base, k)
        if isinstance(default, bool):
            ok = isinstance(v, bool)
        elif isinstance(default, (int, float)):
            ok = isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) != float("inf")
        else:
            ok = isinstance(v, str)
        if not ok:
            raise ProtocolError(f"regla con tipo erróneo: {k}")
        if k == "ace" and v not in ("low", "high", "both"):
            raise ProtocolError("ace debe ser low, high o both")
        setattr(base, k, v)
    if not (3 <= base.hand_size <= 12 and 3 <= base.win_cards <= 20 and 3 <= base.min_meld <= 4 and 3 <= base.max_run <= 13):
        raise ProtocolError("reglas fuera de rango")
    if not 0 <= base.window_secs <= 30:
        raise ProtocolError("window_secs debe estar entre 0 y 30")
    return base


class Hub:
    def __init__(self, on_move: MoveHook | None = None, on_finish: FinishHook | None = None,
                 on_start: StartHook | None = None, bot_delay: float = 0.9):
        self.bot_delay = bot_delay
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
            nbots = msg.get("bots", 0)
            if not isinstance(nbots, int) or isinstance(nbots, bool) or not 0 <= nbots <= 3:
                raise ProtocolError("bots debe ser un número de 0 a 3")
            room = Room(code, uid, _rules(msg.get("rules")), {uid: conn.name})
            for i in range(nbots):
                bid = f"cpu-{i + 1}"
                room.bots.append(bid)
                room.members[bid] = BOT_NAMES[i]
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
            if room.bots:
                raise ProtocolError("esa sala es contra la CPU")
            if room.game or room.pre or len(room.members) >= 4:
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
                if room.pre or (room.game and room.game.phase != "over"):
                    raise ProtocolError("la partida ya empezó")
                if room.double and room.double["result"] is None:
                    raise ProtocolError("primero decidan si la próxima mano va doble")
                room.double = None
                for gone in list(room.left):  # quien abandonó no entra a la siguiente mano
                    room.members.pop(gone, None)
                    room.left.discard(gone)
                if len(room.members) < 2:
                    raise ProtocolError("se necesitan al menos 2 jugadores")
                if room.rules.shuffle_ceremony:
                    room.game = None
                    members = list(room.members)
                    if room.last_shuffler in members:  # revancha: baraja el siguiente, sin votar otra vez
                        nxt = members[(members.index(room.last_shuffler) + 1) % len(members)]
                        room.pre = {"phase": "shuffle", "votes": {}, "tied": [], "shuffler": nxt, "shuffles": 0}
                    else:
                        room.pre = {"phase": "vote", "votes": {}, "tied": [], "shuffler": None, "shuffles": 0}
                    await self._broadcast(room)
                    return await self._kick_bots(room)
                self._deal(room, shuffler=None)
                await self._broadcast(room)
                return await self._kick_bots(room)
            if t == "abandon":
                return await self._abandon(room, uid)
            if t in ("double_vote", "double_decide"):
                return await self._double_action(room, uid, t, msg)
            if t in ("vote", "decide", "shuffle", "deal", "cancel"):
                await self._pre_action(room, uid, t, msg)
                return await self._kick_bots(room)
            await self._game_action(room, uid, t, msg)
        await self._kick_bots(room)

    async def _game_action(self, room: Room, uid: str, t: str, msg: dict) -> None:
        """Aplica una acción de juego (con el lock de la sala tomado) y difunde el estado."""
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
        elif t == "color_win":
            g.color_win(uid)
            payload = {}
        elif t == "color_play":
            g.color_play(uid)
            payload = {}
        elif t == "decline":
            g.decline_window(uid)
            payload = {}
        elif t == "keep":
            g.keep_card(uid)
            payload = {}
        elif t == "return":
            g.return_card(uid)
            payload = {}
        elif t == "give":
            (card,) = _cards([msg.get("card")])
            g.give_change(uid, card)
            payload = {"card": card.id}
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
        if g.phase == "over":
            if self.on_finish:
                self.on_finish(room)
            self._after_hand(room)
        if self._window_settled(room):
            g.close_window()
            room.window_deadline = None
        self._arm_window(room)
        await self._broadcast(room)

    # ---------- ventana del descarte ----------
    def _window_settled(self, room: Room) -> bool:
        """Con la ventana abierta y al menos un "No me sirve", se cierra antes de tiempo si todos los que podían agarrar
        la carta ya dijeron que no (la CPU que no la quiere cuenta como que dijo que no)."""
        g = room.game
        if not g or not g.window_open or not g.window_declined:
            return False
        return all(pid in g.window_declined or (pid in room.bots and not self._bot_claims(g, pid)) for pid in g.window_claimers())

    def _arm_window(self, room: Room) -> None:
        """Si se abrió una ventana nueva, arranca su cuenta regresiva en el servidor."""
        g = room.game
        if not g or not g.window_open or room.window_epoch == g.window_epoch:
            return
        room.window_epoch = g.window_epoch
        secs = g.rules.window_secs
        room.window_deadline = time.monotonic() + secs
        asyncio.create_task(self._window_timer(room, g.window_epoch, secs))

    async def _window_timer(self, room: Room, epoch: int, secs: float) -> None:
        await asyncio.sleep(secs)
        async with room.lock:
            g = room.game
            if self.rooms.get(room.code) is not room or not g or not g.window_open or g.window_epoch != epoch:
                return  # alguien agarró la carta o la mano cambió: este temporizador ya no vale
            g.close_window()
            room.window_deadline = None
            await self._broadcast(room)
        await self._kick_bots(room)

    # ---------- ceremonia previa: quién baraja ----------
    def _deal(self, room: Room, shuffler: str | None) -> None:
        """Crea la mano. Abre quien está a contra reloj (siguiente) del que barajó."""
        members = list(room.members)
        first = (members.index(shuffler) + 1) % len(members) if shuffler in members else 0
        room.game = Game.new(members, room.rules, first=first, stake=room.stake)
        room.pre, room.last_shuffler = None, shuffler
        room.seq, room.round = 0, room.round + 1
        if self.on_start:
            self.on_start(room)

    async def _pre_action(self, room: Room, uid: str, t: str, msg: dict) -> None:
        pre = room.pre
        if t == "cancel":
            if uid != room.host:
                raise ProtocolError("solo el anfitrión cancela")
            if not pre:
                raise ProtocolError("no hay nada que cancelar")
            room.pre = None
            return await self._broadcast(room)
        if not pre:
            raise ProtocolError("todavía no es momento de eso")
        humans = [u for u in room.members if u not in room.bots]
        if t == "vote":
            if pre["phase"] != "vote":
                raise ProtocolError("la votación ya cerró")
            cand = msg.get("candidate")
            if cand not in room.members:
                raise ProtocolError("ese jugador no está en la sala")
            pre["votes"][uid] = cand  # puede cambiar su voto hasta que todos hayan votado
            self._resolve_votes(room)
        elif t == "decide":
            if pre["phase"] != "tie":
                raise ProtocolError("no hay empate")
            if uid != room.host:
                raise ProtocolError("solo el anfitrión desempata")
            if msg.get("candidate") not in pre["tied"]:
                raise ProtocolError("elige a uno de los empatados")
            pre.update(phase="shuffle", shuffler=msg["candidate"])
        elif t == "shuffle":
            if pre["phase"] != "shuffle" or uid != pre["shuffler"]:
                raise ProtocolError("solo quien baraja puede barajar")
            pre["shuffles"] += 1  # ilusión: no cambia nada del mazo, solo se muestra a todos
        elif t == "deal":
            if pre["phase"] != "shuffle" or uid != pre["shuffler"]:
                raise ProtocolError("solo quien baraja puede repartir")
            if pre["shuffles"] < 1:
                raise ProtocolError("primero baraja")
            self._deal(room, shuffler=pre["shuffler"])
        await self._broadcast(room)

    def _resolve_votes(self, room: Room) -> None:
        """Si ya votaron todos los humanos: gana el más votado; si empatan, decide el anfitrión."""
        pre = room.pre
        if not pre or pre["phase"] != "vote":
            return
        humans = [u for u in room.members if u not in room.bots]
        if not all(h in pre["votes"] for h in humans):
            return
        counts: dict[str, int] = {}
        for c in pre["votes"].values():
            counts[c] = counts.get(c, 0) + 1
        top = max(counts.values())
        tied = [m for m in room.members if counts.get(m) == top]
        if len(tied) == 1:
            pre.update(phase="shuffle", shuffler=tied[0])
        else:
            pre.update(phase="tie", tied=tied)  # el anfitrión tiene la última palabra

    # ---------- ¿va doble? ----------
    def _after_hand(self, room: Room) -> None:
        """Mano terminada. Con ganador, el valor vuelve a 1. Si se acabó el mazo sin ganador, se pregunta si va doble."""
        g = room.game
        if g is None:
            return
        if g.winner:
            room.stake, room.double = 1, None
        elif g.end_reason == "stock_out":
            room.double = {"phase": "vote", "votes": {}, "result": None}
            self._resolve_double(room)  # si no queda ningún votante, no se bloquea la mesa

    def _double_voters(self, room: Room) -> list[str]:
        return [u for u in room.members if u not in room.bots and u not in room.left]

    def _resolve_double(self, room: Room) -> None:
        d = room.double
        if not d or d["phase"] != "vote":
            return
        voters = self._double_voters(room)
        if voters and not all(v in d["votes"] for v in voters):
            return
        yes = sum(1 for u in voters if d["votes"].get(u))
        no = len(voters) - yes
        if not voters or yes == no:
            if voters:
                d["phase"] = "tie"  # empate: el anfitrión tiene la última palabra
                return
            return self._set_double(room, False)
        self._set_double(room, yes > no)

    def _set_double(self, room: Room, value: bool) -> None:
        d = room.double
        assert d is not None
        d["phase"], d["result"] = "done", value
        room.stake = room.stake * 2 if value else 1

    async def _double_action(self, room: Room, uid: str, t: str, msg: dict) -> None:
        d = room.double
        if not d:
            raise ProtocolError("no hay nada que votar")
        value = msg.get("value")
        if not isinstance(value, bool):
            raise ProtocolError("value debe ser true o false")
        if t == "double_vote":
            if d["phase"] != "vote":
                raise ProtocolError("la votación ya cerró")
            if uid not in self._double_voters(room):
                raise ProtocolError("no puedes votar")
            d["votes"][uid] = value  # puede cambiar su voto hasta que todos voten
            self._resolve_double(room)
        else:
            if d["phase"] != "tie":
                raise ProtocolError("no hay empate")
            if uid != room.host:
                raise ProtocolError("solo el anfitrión desempata")
            self._set_double(room, value)
        await self._broadcast(room)

    async def _leave(self, room: Room, uid: str) -> None:
        if room.game and room.game.phase != "over":
            raise ProtocolError("en plena partida usa Abandonar la mesa")
        room.members.pop(uid, None)
        self.user_room.pop(uid, None)
        c = self.conns.get(uid)
        if c:
            await c.send({"t": "left"})
        humans = [u for u in room.members if u not in room.bots and u not in room.left]
        if not humans:  # sin humanos la sala (y sus CPU) desaparece
            self.rooms.pop(room.code, None)
            return
        if room.host == uid:
            room.host = humans[0]
        if room.double:
            room.double["votes"].pop(uid, None)
            self._resolve_double(room)
        pre = room.pre
        if pre:  # salió alguien en plena ceremonia: se limpia su voto y, si hace falta, se reinicia
            pre["votes"].pop(uid, None)
            pre["votes"] = {v: c2 for v, c2 in pre["votes"].items() if c2 != uid}
            if len(room.members) < 2:
                room.pre = None
            elif pre["shuffler"] == uid or uid in pre["tied"] or pre["phase"] == "tie":
                room.pre = {"phase": "vote", "votes": {}, "tied": [], "shuffler": None, "shuffles": 0}
            else:
                self._resolve_votes(room)
        await self._broadcast(room)

    async def _abandon(self, room: Room, uid: str) -> None:
        """Abandonar la mesa en plena partida: queda como pasado y se sale de la sala."""
        g = room.game
        if not g or g.phase == "over":
            return await self._leave(room, uid)
        g.abandon(uid)
        room.seq += 1
        if self.on_move:
            self.on_move(room, uid, "abandon", {})
        room.left.add(uid)
        self.user_room.pop(uid, None)
        c = self.conns.get(uid)
        if c:
            await c.send({"t": "left"})
        if g.phase == "over":
            if self.on_finish:
                self.on_finish(room)
            self._after_hand(room)
        humans = [u for u in room.members if u not in room.bots and u not in room.left]
        if not humans:  # nadie queda: se cierra la sala
            self.rooms.pop(room.code, None)
            return
        if room.host == uid:
            room.host = humans[0]
        await self._broadcast(room)
        await self._kick_bots(room)

    # ---------- CPU ----------
    def _bots_pending(self, room: Room) -> bool:
        if room.pre:
            return room.pre["phase"] == "shuffle" and room.pre["shuffler"] in room.bots
        g = room.game
        if not room.bots or not g or g.phase == "over":
            return False
        if g.phase == "swap":
            return any(b not in g.given for b in room.bots)
        if g.phase == "color":
            return any(b in g.color_pending for b in room.bots)
        if g.window_open:  # con la ventana abierta solo se mueve la CPU que quiera agarrar la carta
            return any(self._bot_claims(g, b) for b in room.bots)
        return g.current.id in room.bots

    @staticmethod
    def _bot_claims(g: Game, bid: str) -> bool:
        return g.phase == "draw" and ai.wants_claim(g, g._player(bid))

    async def _kick_bots(self, room: Room) -> None:
        if self._bots_pending(room) and not (room.bot_task and not room.bot_task.done()):
            room.bot_task = asyncio.create_task(self._bot_loop(room))

    async def wait_bots(self, room: Room) -> None:
        """Espera a que las CPU terminen sus jugadas pendientes (útil en tests)."""
        while room.bot_task and not room.bot_task.done():
            await asyncio.sleep(0)

    async def _bot_loop(self, room: Room) -> None:
        while self.rooms.get(room.code) is room and self._bots_pending(room):
            # agarrar fuera de turno se hace con reflejos humanos (2 a 5 veces la pausa normal); sin tomar el lock
            react = random.uniform(2.0, 5.0) if (room.game and room.game.window_open) else 1.0
            await asyncio.sleep(self.bot_delay * react)
            async with room.lock:
                if not self._bots_pending(room):
                    break
                try:
                    await self._bot_step(room)
                except (RuleError, ProtocolError):
                    await self._bot_fallback(room)

    async def _bot_step(self, room: Room) -> None:
        if room.pre:  # la CPU baraja un par de veces y reparte
            pre = room.pre
            if pre["shuffles"] < 2:
                return await self._pre_action(room, pre["shuffler"], "shuffle", {})
            return await self._pre_action(room, pre["shuffler"], "deal", {})
        g = room.game
        assert g is not None
        if g.phase == "color":  # la CPU con mano de un solo color siempre canta "Ganar"
            bid = next(b for b in room.bots if b in g.color_pending)
            return await self._game_action(room, bid, "color_win", {})
        if g.window_open:
            bid = next(b for b in room.bots if self._bot_claims(g, b))
            return await self._game_action(room, bid, "draw", {"source": "discard"})
        if g.phase == "swap":
            bid = next(b for b in room.bots if b not in g.given)
            card = ai.choose_discard(g._player(bid))
            return await self._game_action(room, bid, "give", {"card": card.id})
        p = g.current
        if g.phase == "draw":
            if ai.should_give_up(g) and not g.drawn:
                return await self._game_action(room, p.id, "pass", {})
            return await self._game_action(room, p.id, "draw", {"source": ai.choose_draw(g, p)})
        if g.phase == "decide":  # sacó del mazo: ¿le sirve?
            return await self._game_action(room, p.id, "keep" if ai.keep_pending(g, p) else "return", {})
        melds = ai.choose_play(g, p)
        if g.phase == "meld":  # tiene que bajar un juego con la carta levantada, o regresarla
            if melds is None:
                return await self._game_action(room, p.id, "return", {})
            return await self._game_action(room, p.id, "arrange", {"melds": [[c.id for c in m] for m in melds]})
        if melds is not None:
            await self._game_action(room, p.id, "arrange", {"melds": [[c.id for c in m] for m in melds]})
        else:
            await self._game_action(room, p.id, "discard", {"card": ai.choose_discard(p).id})

    async def _bot_fallback(self, room: Room) -> None:
        """Si una jugada de la CPU falla (p. ej. mazo vacío), pasa o descarta para no trabar la mesa."""
        g = room.game
        if room.pre or g is None or g.phase == "over":
            return
        try:
            if g.window_open:  # un agarre falló: se cierra la ventana para no trabar la mesa
                g.close_window()
            elif g.phase == "color":
                bid = next(b for b in room.bots if b in g.color_pending)
                await self._game_action(room, bid, "color_play", {})
            elif g.phase == "draw":
                await self._game_action(room, g.current.id, "pass", {})
            elif g.phase in ("decide", "meld"):
                await self._game_action(room, g.current.id, "return", {})
            elif g.phase == "play":
                await self._game_action(room, g.current.id, "discard", {"card": ai.choose_discard(g.current).id})
        except (RuleError, ProtocolError):
            pass

    # ---------- difusión ----------
    def room_info(self, room: Room) -> dict:
        return {
            "code": room.code,
            "host": room.host,
            "rules": room.rules.to_dict(),
            "started": room.game is not None,
            "round": room.round,
            "stake": room.stake,
            "double": None if not room.double else {
                "phase": room.double["phase"],
                "result": room.double["result"],
                "votes": room.double["votes"],
                "voters": self._double_voters(room),
            },
            "pre": None if not room.pre else {
                "phase": room.pre["phase"],
                "voted": list(room.pre["votes"]),
                "votes": room.pre["votes"],
                "tied": room.pre["tied"],
                "shuffler": room.pre["shuffler"],
                "shuffles": room.pre["shuffles"],
            },
            "fresh": room.game is not None and room.seq == 0,  # recién repartida, sin jugadas
            "members": [
                {"id": u, "name": n, "connected": u in room.bots or u in self.conns, "bot": u in room.bots, "left": u in room.left}
                for u, n in room.members.items()
            ],
        }

    async def _broadcast(self, room: Room) -> None:
        for uid in list(room.members):
            c = self.conns.get(uid)
            if not c or uid in room.left:
                continue
            game = room.game.view_for(uid) if room.game else None
            if game is not None:  # milisegundos que quedan de la ventana (el reloj del cliente arranca de aquí)
                game["window_ms"] = (max(0, int((room.window_deadline - time.monotonic()) * 1000))
                                     if room.game.window_open and room.window_deadline else None)
            msg = {"t": "state", "room": self.room_info(room), "game": game}
            try:
                await c.send(msg)
            except Exception:
                self.conns.pop(uid, None)

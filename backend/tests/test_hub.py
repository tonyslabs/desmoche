import asyncio

from app.engine.cards import cards
from app.hub import Conn, Hub


class Fake:
    def __init__(self, uid):
        self.msgs = []
        self.conn = Conn(uid, uid.upper(), self.send)

    async def send(self, m):
        self.msgs.append(m)

    def last(self, t="state"):
        return [m for m in self.msgs if m["t"] == t][-1]


def run(coro):
    return asyncio.run(coro)


async def setup_game(rules=None):
    hub = Hub(on_move=lambda *a: moves.append(a[2]), on_finish=lambda r: finished.append(r.code))
    a, b = Fake("a"), Fake("b")
    for f in (a, b):
        await hub.connect(f.conn)
    await hub.handle(a.conn, {"t": "create", "rules": {"dar_cambio": False, **(rules or {})}})
    code = a.last()["room"]["code"]
    await hub.handle(b.conn, {"t": "join", "code": code.lower()})
    await hub.handle(a.conn, {"t": "start"})
    return hub, a, b


moves: list = []
finished: list = []


def test_full_game_to_win():
    async def go():
        moves.clear(); finished.clear()
        hub, a, b = await setup_game()
        room = next(iter(hub.rooms.values()))
        g = room.game
        assert a.last()["game"]["players"][1]["hand"] is None  # no ve la mano ajena
        first = g.current.id
        p = g.current
        p.hand = cards("7S", "7H", "7D", "4S", "5S", "6S", "8H", "9H", "10H")
        g.stock = cards("JH")
        who = a if first == "a" else b
        other = b if who is a else a
        await hub.handle(other.conn, {"t": "draw", "source": "stock"})
        assert other.last("error")["msg"] == "no es tu turno"
        await hub.handle(who.conn, {"t": "draw", "source": "stock"})
        await hub.handle(who.conn, {"t": "arrange", "melds": [["7S", "7H", "7D"], ["4S", "5S", "6S"], ["8H", "9H", "10H", "JH"]]})
        st = other.last()["game"]
        assert st["phase"] == "over" and st["winner"] == first
        assert moves == ["draw", "arrange"] and len(finished) == 1
    run(go())


def test_protocol_validation():
    async def go():
        hub, a, b = await setup_game()
        for bad in [None, [], {"x": 1}, {"t": "arrange", "melds": "no"}, {"t": "discard", "card": "ZZ"},
                    {"t": "draw", "source": "x"}, {"t": "boom"}, {"t": "arrange", "melds": [["1"]]}]:
            n = len([m for m in a.msgs if m["t"] == "error"])
            await hub.handle(a.conn, bad)
            assert len([m for m in a.msgs if m["t"] == "error"]) == n + 1, bad
    run(go())


def test_non_host_cannot_start_and_bad_rules():
    async def go():
        hub = Hub()
        a, b = Fake("a"), Fake("b")
        await hub.connect(a.conn); await hub.connect(b.conn)
        await hub.handle(a.conn, {"t": "create", "rules": {"hand_size": 99}})
        assert a.last("error")
        await hub.handle(a.conn, {"t": "create", "rules": {"ace": "low", "extend_others": False}})
        code = a.last()["room"]["code"]
        await hub.handle(b.conn, {"t": "join", "code": code})
        await hub.handle(b.conn, {"t": "start"})
        assert b.last("error")["msg"] == "solo el anfitrión inicia"
    run(go())


def test_reconnect_resends_state_and_rate_limit():
    async def go():
        hub, a, b = await setup_game()
        await hub.disconnect(a.conn)
        a2 = Fake("a")
        await hub.connect(a2.conn)
        assert a2.last()["game"] is not None
        for _ in range(40):
            await hub.handle(a2.conn, {"t": "boom"})
        assert any(m["msg"] == "demasiados mensajes" for m in a2.msgs if m["t"] == "error")
    run(go())


def test_pass_over_ws_and_nobody_wins():
    async def go():
        moves.clear(); finished.clear()
        hub, a, b = await setup_game()
        g = next(iter(hub.rooms.values())).game
        first, second = (a, b) if g.current.id == "a" else (b, a)
        await hub.handle(second.conn, {"t": "pass"})
        assert second.last("error")["msg"] == "no es tu turno"
        await hub.handle(first.conn, {"t": "pass"})
        st = second.last()["game"]
        assert st["players"][0 if first is a else 1]["passed"] is True and st["turn"] == second.conn.user_id
        await hub.handle(first.conn, {"t": "draw", "source": "stock"})
        assert "ya pasaste" in first.last("error")["msg"]
        await hub.handle(second.conn, {"t": "pass"})
        st = first.last()["game"]
        assert st["phase"] == "over" and st["winner"] is None
        assert moves == ["pass", "pass"] and len(finished) == 1
    run(go())


# ---------- CPU y Dar Cambio por WS ----------
def test_vs_cpu_plays_a_full_game_and_never_persists():
    async def go():
        moves.clear(); finished.clear()
        hub = Hub(on_move=lambda *a: moves.append(a[2]), on_finish=lambda r: finished.append(r.code), bot_delay=0)
        a = Fake("a"); await hub.connect(a.conn)
        await hub.handle(a.conn, {"t": "create", "bots": 2, "rules": {"dar_cambio": False}})
        info = a.last()["room"]
        assert [m["name"] for m in info["members"]] == ["A", "Chele", "Cipote"] and info["members"][1]["bot"]
        await hub.handle(a.conn, {"t": "start"})
        room = next(iter(hub.rooms.values()))
        # el humano pasa siempre; las CPU juegan solas hasta que gane una o se acabe
        for _ in range(600):
            await hub.wait_bots(room)
            g = room.game
            if g.phase == "over":
                break
            await hub.handle(a.conn, {"t": "pass"}) if g.current.id == "a" and g.phase == "draw" else None
            await asyncio.sleep(0)
        await hub.wait_bots(room)
        g = room.game
        assert g.phase == "over"
        assert sum(len(p.hand) + p.table_count() for p in g.players) + len(g.stock) + len(g.discard) == 52
    run(go())


def test_cpu_gives_change_and_room_rules():
    async def go():
        hub = Hub(bot_delay=0)
        a = Fake("a"); await hub.connect(a.conn)
        await hub.handle(a.conn, {"t": "create", "bots": 1})
        await hub.handle(a.conn, {"t": "start"})
        room = next(iter(hub.rooms.values()))
        await hub.wait_bots(room)
        st = a.last()["game"]
        assert st["phase"] == "swap" and room.game.given.keys() == {"cpu-1"}  # la CPU ya dio, el humano no
        assert st["players"][0]["incoming"] is True and st["swap_to"] == "cpu-1"
        mine = st["players"][0]["hand"]
        await hub.handle(a.conn, {"t": "give", "card": mine[0]})
        st = a.last()["game"]
        assert st["phase"] == "draw" and len(st["players"][0]["hand"]) == 9 and st["received"]
        # nadie más puede entrar a una sala contra CPU
        b = Fake("b"); await hub.connect(b.conn)
        await hub.handle(b.conn, {"t": "join", "code": a.last()["room"]["code"]})
        assert b.last("error")["msg"] == "esa sala es contra la CPU"
        for bad in (4, -1, "2", True):
            c = Fake("c" + str(bad)); await hub.connect(c.conn)
            await hub.handle(c.conn, {"t": "create", "bots": bad})
            assert c.last("error")
    run(go())

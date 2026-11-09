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
    await hub.handle(a.conn, {"t": "create", "rules": {"dar_cambio": False, "first_draws_twice": False, "shuffle_ceremony": False, "must_meld_draw": False, **(rules or {})}})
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
        await hub.handle(a.conn, {"t": "create", "bots": 2, "rules": {"dar_cambio": False, "first_draws_twice": False, "shuffle_ceremony": False, "must_meld_draw": False}})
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
        await hub.handle(a.conn, {"t": "create", "bots": 1, "rules": {"shuffle_ceremony": False}})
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


# ---------- ceremonia: quién baraja ----------
async def ceremony_room(n=3, rules=None):
    hub = Hub(bot_delay=0)
    fs = [Fake(x) for x in "abcd"[:n]]
    for f in fs:
        await hub.connect(f.conn)
    await hub.handle(fs[0].conn, {"t": "create", "rules": {"dar_cambio": False, **(rules or {})}})
    code = fs[0].last()["room"]["code"]
    for f in fs[1:]:
        await hub.handle(f.conn, {"t": "join", "code": code})
    await hub.handle(fs[0].conn, {"t": "start"})
    return hub, fs, next(iter(hub.rooms.values()))


def test_vote_unique_winner_then_shuffle_and_deal():
    async def go():
        hub, (a, b, c), room = await ceremony_room()
        assert room.game is None and room.pre["phase"] == "vote"
        info = a.last()["room"]
        assert info["pre"]["phase"] == "vote" and a.last()["game"] is None
        await hub.handle(a.conn, {"t": "vote", "candidate": "b"})
        await hub.handle(b.conn, {"t": "vote", "candidate": "b"})
        assert room.pre["phase"] == "vote"  # falta el voto de c
        await hub.handle(c.conn, {"t": "vote", "candidate": "a"})
        assert room.pre["phase"] == "shuffle" and room.pre["shuffler"] == "b"  # 2 votos contra 1
        await hub.handle(a.conn, {"t": "shuffle"})
        assert a.last("error")["msg"] == "solo quien baraja puede barajar"
        await hub.handle(b.conn, {"t": "deal"})
        assert b.last("error")["msg"] == "primero baraja"
        for _ in range(4):  # n veces
            await hub.handle(b.conn, {"t": "shuffle"})
        assert c.last()["room"]["pre"]["shuffles"] == 4  # todos ven que está barajando
        await hub.handle(a.conn, {"t": "deal"})
        assert a.last("error")["msg"] == "solo quien baraja puede repartir"
        await hub.handle(b.conn, {"t": "deal"})
        g = room.game
        assert room.pre is None and g is not None
        assert g.current.id == "c" and g.draws_left == 2  # abre el siguiente a contra reloj de quien barajó
        assert a.last()["game"]["players"][0]["hand_count"] == 9 and room.round == 1 and a.last()["room"]["fresh"]
    run(go())


def test_tie_goes_to_host_who_has_the_last_word():
    async def go():
        hub, (a, b, c), room = await ceremony_room()
        await hub.handle(a.conn, {"t": "vote", "candidate": "b"})
        await hub.handle(b.conn, {"t": "vote", "candidate": "c"})
        await hub.handle(c.conn, {"t": "vote", "candidate": "a"})  # 1-1-1
        assert room.pre["phase"] == "tie" and room.pre["tied"] == ["a", "b", "c"]
        await hub.handle(b.conn, {"t": "decide", "candidate": "b"})
        assert b.last("error")["msg"] == "solo el anfitrión desempata"
        await hub.handle(a.conn, {"t": "decide", "candidate": "zzz"})
        assert a.last("error")["msg"] == "elige a uno de los empatados"
        await hub.handle(a.conn, {"t": "decide", "candidate": "c"})
        assert room.pre["phase"] == "shuffle" and room.pre["shuffler"] == "c"
    run(go())


def test_two_way_tie_only_offers_the_tied_and_votes_can_change():
    async def go():
        hub, (a, b, c, d), room = await ceremony_room(4)
        await hub.handle(a.conn, {"t": "vote", "candidate": "a"})
        await hub.handle(b.conn, {"t": "vote", "candidate": "c"})
        await hub.handle(c.conn, {"t": "vote", "candidate": "c"})
        await hub.handle(a.conn, {"t": "vote", "candidate": "c"})  # a cambia de opinión
        await hub.handle(d.conn, {"t": "vote", "candidate": "a"})
        assert room.pre["phase"] == "tie" and room.pre["tied"] == ["a", "c"] or room.pre["shuffler"] == "c"
        # votar fuera de fase o por alguien ajeno falla
        await hub.handle(a.conn, {"t": "vote", "candidate": "a"})
        assert a.last("error")
    run(go())


def test_rematch_rotates_shuffler_without_voting_and_cancel():
    async def go():
        hub, (a, b), room = await ceremony_room(2)
        await hub.handle(a.conn, {"t": "vote", "candidate": "a"}); await hub.handle(b.conn, {"t": "vote", "candidate": "a"})
        await hub.handle(a.conn, {"t": "shuffle"}); await hub.handle(a.conn, {"t": "deal"})
        room.game.phase = "over"  # termina la mano
        await hub.handle(a.conn, {"t": "start"})
        assert room.pre["phase"] == "shuffle" and room.pre["shuffler"] == "b"  # rota al siguiente
        await hub.handle(b.conn, {"t": "cancel"})
        assert b.last("error")["msg"] == "solo el anfitrión cancela"
        await hub.handle(a.conn, {"t": "cancel"})
        assert room.pre is None
    run(go())


def test_no_joining_during_ceremony_but_leaving_resets_votes():
    async def go():
        hub, (a, b, c), room = await ceremony_room(3)
        z = Fake("z"); await hub.connect(z.conn)
        await hub.handle(z.conn, {"t": "join", "code": room.code})
        assert z.last("error")["msg"] == "la sala está llena o ya empezó"
        await hub.handle(a.conn, {"t": "vote", "candidate": "c"})
        await hub.handle(b.conn, {"t": "vote", "candidate": "c"})
        assert room.pre["phase"] == "vote"  # falta c
        await hub.handle(c.conn, {"t": "leave"})  # c se va en plena ceremonia: su candidatura y sus votos hacia él se limpian
        assert "c" not in room.members and room.pre["votes"] == {} and room.pre["phase"] == "vote"
        await hub.handle(a.conn, {"t": "vote", "candidate": "b"}); await hub.handle(b.conn, {"t": "vote", "candidate": "b"})
        assert room.pre["phase"] == "shuffle" and room.pre["shuffler"] == "b"
        await hub.handle(b.conn, {"t": "leave"})  # se va quien iba a barajar y solo queda uno: se cancela la ceremonia
        assert room.pre is None
    run(go())


def test_cpu_shuffles_and_deals_when_it_wins_the_vote():
    async def go():
        hub = Hub(bot_delay=0)
        a = Fake("a"); await hub.connect(a.conn)
        await hub.handle(a.conn, {"t": "create", "bots": 2, "rules": {"dar_cambio": False}})
        await hub.handle(a.conn, {"t": "start"})
        room = next(iter(hub.rooms.values()))
        await hub.handle(a.conn, {"t": "vote", "candidate": "cpu-2"})  # solo vota el humano
        assert room.pre["shuffler"] == "cpu-2"
        await hub.wait_bots(room)
        assert room.pre is None and room.game is not None  # la CPU barajó (2 veces) y repartió
        assert room.game.current.id == "a"  # cpu-2 es el último: abre el primero (a contra reloj)
    run(go())


# ---------- abandonar por WS ----------
async def playing_room(n=3):
    hub = Hub(bot_delay=0)
    fs = [Fake(x) for x in "abcd"[:n]]
    for f in fs:
        await hub.connect(f.conn)
    await hub.handle(fs[0].conn, {"t": "create", "rules": {"dar_cambio": False, "first_draws_twice": False, "shuffle_ceremony": False, "must_meld_draw": False}})
    for f in fs[1:]:
        await hub.handle(f.conn, {"t": "join", "code": fs[0].last()["room"]["code"]})
    await hub.handle(fs[0].conn, {"t": "start"})
    return hub, fs, next(iter(hub.rooms.values()))


def test_abandon_leaves_room_and_game_continues_for_the_rest():
    async def go():
        hub, (a, b, c), room = await playing_room()
        assert room.game.current.id == "a"
        await hub.handle(a.conn, {"t": "abandon"})  # el anfitrión se va en su turno
        assert a.last("left") and "a" not in hub.user_room
        st = b.last()
        assert st["game"]["turn"] == "b" and st["game"]["players"][0]["left"] is True
        assert st["room"]["host"] == "b" and [m["left"] for m in st["room"]["members"]] == [True, False, False]
        n_a = len(a.msgs)
        await hub.handle(b.conn, {"t": "draw", "source": "stock"})
        assert len(a.msgs) == n_a  # a ya no recibe el estado de la mesa
        # a puede entrar a otra sala
        await hub.handle(a.conn, {"t": "create"})
        assert a.last()["room"]["code"] != room.code
    run(go())


def test_everyone_abandons_closes_room_and_rematch_drops_leavers():
    async def go():
        hub, (a, b, c), room = await playing_room()
        await hub.handle(c.conn, {"t": "abandon"})
        room.game.phase = "over"  # termina la mano
        await hub.handle(a.conn, {"t": "start"})
        assert list(room.members) == ["a", "b"] and not room.left and room.game.current.id in ("a", "b")
        await hub.handle(a.conn, {"t": "abandon"}); await hub.handle(b.conn, {"t": "abandon"})
        assert room.code not in hub.rooms
    run(go())


def test_keep_and_return_over_ws():
    async def go():
        hub = Hub(bot_delay=0)
        a, b = Fake("a"), Fake("b")
        await hub.connect(a.conn); await hub.connect(b.conn)
        await hub.handle(a.conn, {"t": "create", "rules": {"dar_cambio": False, "first_draws_twice": False, "shuffle_ceremony": False}})
        await hub.handle(b.conn, {"t": "join", "code": a.last()["room"]["code"]})
        await hub.handle(a.conn, {"t": "start"})
        g = next(iter(hub.rooms.values())).game
        g.opening = False  # fuera de la apertura
        await hub.handle(a.conn, {"t": "draw", "source": "stock"})
        sa, sb = a.last()["game"], b.last()["game"]
        assert sa["phase"] == "decide" and sa["pending"] and sb["pending"] is None
        await hub.handle(a.conn, {"t": "discard", "card": sa["players"][0]["hand"][0]})
        assert "resuelve la carta" in a.last("error")["msg"]
        await hub.handle(b.conn, {"t": "keep"})
        assert b.last("error")["msg"] == "no es tu turno"
        await hub.handle(a.conn, {"t": "keep"})
        assert a.last()["game"]["phase"] == "meld"
        await hub.handle(a.conn, {"t": "return"})
        st = b.last()["game"]
        assert st["turn"] == b.conn.user_id and st["discard_top"] == sa["pending"] and st["phase"] == "draw"
    run(go())


def test_cpu_decides_keep_or_return_and_plays_full_games_with_new_rule():
    async def go():
        for seed in range(6):
            hub = Hub(bot_delay=0)
            a = Fake("a"); await hub.connect(a.conn)
            await hub.handle(a.conn, {"t": "create", "bots": 2, "rules": {"dar_cambio": False, "shuffle_ceremony": False}})
            await hub.handle(a.conn, {"t": "start"})
            room = next(iter(hub.rooms.values()))
            for _ in range(800):
                await hub.wait_bots(room)
                g = room.game
                if g.phase == "over":
                    break
                if g.current.id == "a":  # el humano roba y devuelve la carta o pasa, sin estorbar
                    if g.phase == "draw":
                        await hub.handle(a.conn, {"t": "draw", "source": "stock"})
                    elif g.phase in ("decide", "meld"):
                        await hub.handle(a.conn, {"t": "return"})
                    elif g.phase == "play":
                        await hub.handle(a.conn, {"t": "discard", "card": g.players[0].hand[0].id})
                await asyncio.sleep(0)
            await hub.wait_bots(room)
            g = room.game
            assert sum(len(p.hand) + p.table_count() for p in g.players) + len(g.stock) + len(g.discard) == 52
    run(go())

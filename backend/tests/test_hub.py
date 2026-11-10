import asyncio

from app.engine.cards import cards
from app.hub import BOT_NAMES, Conn, Hub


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
    await hub.handle(a.conn, {"t": "create", "rules": {"dar_cambio": False, "first_draws_twice": False, "shuffle_ceremony": False, "must_meld_draw": False, "window_secs": 0, "color_win": False, **(rules or {})}})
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
        p.hand = cards("7H", "7S", "7D", "4S", "5S", "6S", "8H", "9H", "10H")
        g.stock = cards("JH")
        who = a if first == "a" else b
        other = b if who is a else a
        await hub.handle(other.conn, {"t": "draw", "source": "stock"})
        assert other.last("error")["msg"] == "no es tu turno"
        await hub.handle(who.conn, {"t": "draw", "source": "stock"})
        await hub.handle(who.conn, {"t": "arrange", "melds": [["7H", "7S", "7D"], ["4S", "5S", "6S"], ["8H", "9H", "10H", "JH"]]})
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
        await hub.handle(a.conn, {"t": "create", "bots": 2, "rules": {"dar_cambio": False, "first_draws_twice": False, "shuffle_ceremony": False, "must_meld_draw": False, "window_secs": 0, "color_win": False}})
        info = a.last()["room"]
        names = [m["name"] for m in info["members"]]
        assert names[0] == "A" and len(names) == 3 and info["members"][1]["bot"]
        assert len(set(names[1:])) == 2 and all(n in BOT_NAMES for n in names[1:])  # apodos de la lista, sin repetir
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
    await hub.handle(fs[0].conn, {"t": "create", "rules": {"dar_cambio": False, "first_draws_twice": False, "shuffle_ceremony": False, "must_meld_draw": False, "window_secs": 0, "color_win": False}})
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
        await hub.handle(a.conn, {"t": "create", "rules": {"dar_cambio": False, "first_draws_twice": False, "shuffle_ceremony": False, "window_secs": 0, "color_win": False}})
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


# ---------- ¿va doble? ----------
FLAGS = {"dar_cambio": False, "first_draws_twice": False, "shuffle_ceremony": False, "must_meld_draw": False, "window_secs": 0, "color_win": False}


async def stock_out_room(n=3, bots=0):
    hub = Hub(bot_delay=0)
    fs = [Fake(x) for x in "abc"[:n]]
    for f in fs:
        await hub.connect(f.conn)
    await hub.handle(fs[0].conn, {"t": "create", "bots": bots, "rules": FLAGS})
    for f in fs[1:]:
        await hub.handle(f.conn, {"t": "join", "code": fs[0].last()["room"]["code"]})
    await hub.handle(fs[0].conn, {"t": "start"})
    return hub, fs, next(iter(hub.rooms.values()))


async def run_out_the_stock(hub, fs, room):
    """El mazo queda con una carta: quien tiene el turno la roba, descarta y la mano termina sin ganador."""
    g = room.game
    g.stock = cards("5C")
    who = next(f for f in fs if f.conn.user_id == g.current.id)
    await hub.handle(who.conn, {"t": "draw", "source": "stock"})
    await hub.handle(who.conn, {"t": "discard", "card": g.current.hand[0].id})
    assert g.phase == "over" and g.end_reason == "stock_out"


def test_stock_out_asks_if_it_goes_double_and_majority_wins():
    async def go():
        hub, (a, b, c), room = await stock_out_room()
        await run_out_the_stock(hub, (a, b, c), room)
        d = a.last()["room"]["double"]
        assert d["phase"] == "vote" and d["result"] is None and sorted(d["voters"]) == ["a", "b", "c"] and a.last()["room"]["stake"] == 1
        await hub.handle(a.conn, {"t": "start"})
        assert a.last("error")["msg"] == "primero decidan si la próxima mano va doble"
        await hub.handle(a.conn, {"t": "double_vote", "value": "si"})
        assert a.last("error")["msg"] == "value debe ser true o false"
        await hub.handle(a.conn, {"t": "double_vote", "value": True}); await hub.handle(b.conn, {"t": "double_vote", "value": True})
        assert room.double["phase"] == "vote"  # falta c
        await hub.handle(c.conn, {"t": "double_vote", "value": False})
        info = a.last()["room"]
        assert info["double"]["phase"] == "done" and info["double"]["result"] is True and info["stake"] == 2  # 2 a 1: va doble
        await hub.handle(a.conn, {"t": "double_vote", "value": False})
        assert a.last("error")["msg"] == "la votación ya cerró"
        await hub.handle(a.conn, {"t": "start"})
        assert room.game.stake == 2 and a.last()["game"]["stake"] == 2 and room.double is None
    run(go())


def test_double_tie_goes_to_host_and_no_resets_stake():
    async def go():
        hub, (a, b), room = await stock_out_room(2)
        await run_out_the_stock(hub, (a, b), room)
        await hub.handle(a.conn, {"t": "double_vote", "value": True}); await hub.handle(b.conn, {"t": "double_vote", "value": False})
        assert room.double["phase"] == "tie" and room.stake == 1
        await hub.handle(b.conn, {"t": "double_decide", "value": True})
        assert b.last("error")["msg"] == "solo el anfitrión desempata"
        await hub.handle(a.conn, {"t": "double_decide", "value": True})
        assert room.stake == 2 and room.double["result"] is True
        await hub.handle(a.conn, {"t": "start"})
        await run_out_the_stock(hub, (a, b), room)  # otra vez sin ganador: vuelve a preguntar
        await hub.handle(a.conn, {"t": "double_vote", "value": True}); await hub.handle(b.conn, {"t": "double_vote", "value": True})
        assert room.stake == 4  # doble del doble
        await hub.handle(a.conn, {"t": "start"})
        await run_out_the_stock(hub, (a, b), room)
        await hub.handle(a.conn, {"t": "double_vote", "value": False}); await hub.handle(b.conn, {"t": "double_vote", "value": False})
        assert room.stake == 1 and room.double["result"] is False  # "no": el valor vuelve a 1
    run(go())


def test_winner_resets_the_stake_and_no_winner_other_than_stock_out_does_not_ask():
    async def go():
        hub, (a, b), room = await stock_out_room(2)
        room.stake = 4
        g = room.game
        who = next(f for f in (a, b) if f.conn.user_id == g.current.id)
        g.current.hand = cards("7H", "7S", "7D", "4S", "5S", "6S", "8H", "9H", "10H"); g.stock = cards("2C", "JH")
        await hub.handle(who.conn, {"t": "draw", "source": "stock"})
        await hub.handle(who.conn, {"t": "arrange", "melds": [["7H", "7S", "7D"], ["4S", "5S", "6S"], ["8H", "9H", "10H", "JH"]]})
        assert g.winner == who.conn.user_id and room.stake == 1 and room.double is None
        # todos pasan: sin ganador pero sin preguntar por el doble
        await hub.handle(who.conn, {"t": "start"}) if who is a else await hub.handle(a.conn, {"t": "start"})
        g2 = room.game
        for _ in range(2):
            cur = next(f for f in (a, b) if f.conn.user_id == g2.current.id)
            await hub.handle(cur.conn, {"t": "pass"})
        assert g2.end_reason == "all_passed" and room.double is None
    run(go())


def test_cpu_rooms_only_humans_vote_and_leaving_voter_unblocks():
    async def go():
        hub, (a,), room = await stock_out_room(1, bots=2)
        await run_out_the_stock(hub, (a,), room)
        assert room.double["phase"] == "vote" and a.last()["room"]["double"]["voters"] == ["a"]  # las CPU no votan
        await hub.handle(a.conn, {"t": "double_vote", "value": True})
        assert room.stake == 2 and room.double["result"] is True  # el humano decide solo
        hub2, (x, y), room2 = await stock_out_room(2)
        await run_out_the_stock(hub2, (x, y), room2)
        await hub2.handle(x.conn, {"t": "double_vote", "value": True})
        assert room2.double["phase"] == "vote"
        await hub2.handle(y.conn, {"t": "leave"})  # el que faltaba por votar se va: se resuelve con lo que hay
        assert room2.double["phase"] == "done" and room2.stake == 2
    run(go())


# ---------- ventana del descarte, agarres y mano de un solo color ----------
WFLAGS = {"dar_cambio": False, "first_draws_twice": False, "shuffle_ceremony": False, "color_win": False}


async def window_room(n=3, bots=0, secs=0.05, flags=None):
    hub = Hub(bot_delay=0)
    fs = [Fake(x) for x in "abc"[:n]]
    for f in fs:
        await hub.connect(f.conn)
    await hub.handle(fs[0].conn, {"t": "create", "bots": bots, "rules": {**WFLAGS, "window_secs": secs, **(flags or {})}})
    for f in fs[1:]:
        await hub.handle(f.conn, {"t": "join", "code": fs[0].last()["room"]["code"]})
    await hub.handle(fs[0].conn, {"t": "start"})
    return hub, fs, next(iter(hub.rooms.values()))


def test_window_has_no_clock_it_stays_open_until_everyone_says_no():
    async def go():
        hub, (a, b), room = await window_room(2, secs=0.15)
        g = room.game
        await hub.handle(a.conn, {"t": "draw", "source": "stock"})
        await hub.handle(a.conn, {"t": "return"})  # no me sirve: cae al descarte y se abre la ventana
        st = b.last()["game"]
        assert st["window_open"] is True and "window_ms" not in st and st["last_discarder"] == "a" and st["turn"] == "b"
        await hub.handle(b.conn, {"t": "draw", "source": "stock"})
        assert "espera" in b.last("error")["msg"]
        await asyncio.sleep(0.3)  # sin reloj: por mucho que pase el tiempo la ventana sigue abierta
        assert g.window_open
        await hub.handle(b.conn, {"t": "draw", "source": "stock"})
        assert "espera" in b.last("error")["msg"]
        await hub.handle(b.conn, {"t": "decline"})  # todos dijeron que no: se libera el mazo
        assert not g.window_open and b.last()["game"]["window_open"] is False
        await hub.handle(b.conn, {"t": "draw", "source": "stock"})
        assert b.last()["game"]["phase"] == "decide"
    run(go())


def test_out_of_turn_claim_over_ws_first_click_wins():
    async def go():
        hub, (a, b, c), room = await window_room(3, secs=5)
        g = room.game
        await hub.handle(a.conn, {"t": "draw", "source": "stock"})
        await hub.handle(a.conn, {"t": "return"})
        await hub.handle(c.conn, {"t": "draw", "source": "discard"})  # c agarra fuera de turno (le toca a b)
        st = a.last()["game"]
        assert st["turn"] == "c" and st["phase"] == "meld" and st["window_open"] is False
        await hub.handle(b.conn, {"t": "draw", "source": "discard"})  # el que llega segundo ya no tiene carta ni ventana
        assert b.last("error")
        await hub.handle(a.conn, {"t": "draw", "source": "discard"})
        assert a.last("error")
        await hub.handle(c.conn, {"t": "return"})  # c no puede usarla: la regresa y se reabre la ventana
        st = b.last()["game"]
        assert st["window_open"] is True and st["last_discarder"] == "c" and st["turn"] == "c"  # c conserva el turno
    run(go())


def test_cpu_claims_a_discard_that_completes_its_game_and_ignores_useless_ones():
    async def go():
        hub, (a,), room = await window_room(1, bots=1, secs=5, flags={"must_meld_draw": True})
        g = room.game
        cpu = g.players[1]
        cpu.hand = cards("4S", "6S", "9H", "KC", "2D", "3C", "8D", "QH", "JD")
        g.stock = cards("3D", "5S")  # a roba el 5S (arriba)
        await hub.handle(a.conn, {"t": "draw", "source": "stock"})
        await hub.handle(a.conn, {"t": "return"})  # a suelta el 5S, que le sirve justo a la CPU
        await hub.wait_bots(room)
        assert any(Card_ids(m) == ["4S", "5S", "6S"] for m in cpu.melds)  # la CPU lo agarró fuera de turno y bajó la escalera
        g2_hub, (b,), room2 = await window_room(1, bots=1, secs=5, flags={"must_meld_draw": True})
        g2 = room2.game
        g2.players[1].hand = cards("4C", "9H", "KC", "2D", "3C", "8D", "QH", "JD", "AS")
        g2.stock = cards("3D", "5S")
        await g2_hub.handle(b.conn, {"t": "draw", "source": "stock"})
        await g2_hub.handle(b.conn, {"t": "return"})
        await g2_hub.wait_bots(room2)
        assert not g2.window_open and g2.players[1].melds == [] and cards("5S")[0] not in g2.players[1].hand  # no le sirve: no la agarra y la ventana no traba la mesa
    run(go())


def Card_ids(meld):
    return sorted(c.id for c in meld)


def test_color_hand_win_or_play_over_ws_and_cpu_always_wins():
    async def go():
        hub, (a, b), room = await window_room(2, secs=0, flags={"color_win": True})
        g = room.game
        g.players[0].hand = cards("2H", "5H", "9H", "KH", "3D", "6D", "9D", "QD", "AD")
        g.phase, g.color_pending = "color", {"a"}
        await hub.handle(b.conn, {"t": "color_win"})
        assert "un solo color" in b.last("error")["msg"]
        await hub.handle(b.conn, {"t": "draw", "source": "stock"})
        assert "un solo color" in b.last("error")["msg"]
        await hub.handle(a.conn, {"t": "color_win"})
        st = b.last()["game"]
        assert st["phase"] == "over" and st["winner"] == "a" and st["end_reason"] == "color"
        # "Jugarla": renuncia y se juega normal
        hub2, (x, y), room2 = await window_room(2, secs=0, flags={"color_win": True})
        g2 = room2.game
        g2.players[0].hand = cards("2H", "5H", "9H", "KH", "3D", "6D", "9D", "QD", "AD")
        g2.phase, g2.color_pending = "color", {"a"}
        await hub2.handle(x.conn, {"t": "color_play"})
        assert x.last()["game"]["phase"] == "draw" and x.last()["game"]["color_eligible"] is False
        # la CPU con mano de un solo color canta Ganar sola
        hub3, (z,), room3 = await window_room(1, bots=1, secs=0, flags={"color_win": True})
        g3 = room3.game
        g3.players[1].hand = cards("2S", "5S", "9S", "KS", "3C", "6C", "9C", "QC", "AC")
        g3.phase, g3.color_pending = "color", {"cpu-1"}
        await hub3._kick_bots(room3); await hub3.wait_bots(room3)
        assert g3.phase == "over" and g3.winner == "cpu-1" and g3.end_reason == "color"
    run(go())


def test_room_rules_are_strictly_validated():
    async def go():
        hub = Hub(bot_delay=0)
        a = Fake("a"); await hub.connect(a.conn)
        bad = [{"hand_size": "9"}, {"hand_size": True}, {"hand_size": None}, {"window_secs": "9"}, {"window_secs": 31}, {"window_secs": -1},
               {"window_secs": float("inf")}, {"window_secs": float("nan")}, {"to_dict": 1}, {"__class__": 1}, {"nope": 1}, {"dar_cambio": 1},
               {"ace": 5}, {"ace": "x"}, {"max_run": 99}, "texto", [1]]
        for rules in bad:
            a.conn._stamps.clear()  # que el límite de mensajes por segundo no tape el error que se busca
            n = len([m for m in a.msgs if m["t"] == "error"])
            await hub.handle(a.conn, {"t": "create", "rules": rules})
            errs = [m["msg"] for m in a.msgs if m["t"] == "error"]
            assert len(errs) == n + 1 and "demasiados" not in errs[-1], rules
            assert not hub.rooms
        a.conn._stamps.clear()
        await hub.handle(a.conn, {"t": "create", "rules": {"window_secs": 5, "dar_cambio": False, "hand_size": 9}})
        assert a.last()["room"]["rules"]["window_secs"] == 5
    run(go())


def test_no_me_sirve_from_everyone_closes_the_window_and_unlocks_the_stock():
    async def go():
        hub, (a, b, c), room = await window_room(3, secs=30)
        g = room.game
        await hub.handle(a.conn, {"t": "draw", "source": "stock"})
        await hub.handle(a.conn, {"t": "return"})  # cae al descarte: pueden agarrarla b y c
        await hub.handle(b.conn, {"t": "decline"})
        assert g.window_open and b.last()["game"]["window_declined"] == ["b"]  # falta c
        await hub.handle(c.conn, {"t": "decline"})
        assert not g.window_open  # todos dijeron que no: se libera el mazo
        await hub.handle(b.conn, {"t": "draw", "source": "stock"})
        assert b.last()["game"]["phase"] == "decide"
    run(go())


def test_decline_by_the_human_closes_the_window_the_cpu_opened():
    async def go():
        hub, (a,), room = await window_room(1, bots=1, secs=30, flags={"must_meld_draw": True})
        g = room.game
        g.players[0].hand, g.players[1].hand = cards("KS", "QD", "2H"), cards("9C", "KD", "3H")
        g.stock, g.discard = cards("3C", "4D", "5S"), []
        g.turn, g.phase = 1, "draw"
        g.current.hand.append(cards("AC")[0])
        g._put_on_discard(g.current.hand.pop(), "cpu-1")  # la CPU suelta una carta: el humano puede agarrarla
        assert g.window_open and g.window_claimers() == [a.conn.user_id]
        g.turn = 0
        await hub.handle(a.conn, {"t": "decline"})  # "No me sirve": nadie más puede agarrarla, se libera el mazo
        assert not g.window_open
        await hub.handle(a.conn, {"t": "draw", "source": "stock"})
        assert a.last()["game"]["phase"] == "decide"
    run(go())


def test_window_does_not_hang_when_only_cpus_could_grab_it_and_none_wants_it():
    async def go():
        hub, (a,), room = await window_room(1, bots=1, secs=5, flags={"must_meld_draw": True})
        g = room.game
        g.players[1].hand = cards("2S", "9H", "KC", "4D", "8D", "QH", "JD", "3C", "6H")
        g.stock = cards("AD", "7C")  # a roba el 7C (arriba), que a la CPU no le sirve
        await hub.handle(a.conn, {"t": "draw", "source": "stock"})
        await hub.handle(a.conn, {"t": "return"})
        st = a.last()["game"]
        assert st["window_open"] is False and st["discard_n"] == 1  # sin nadie que la quiera, el mazo se libera al instante
    run(go())


def test_hand_only_meld_is_legal_before_drawing_and_keeps_the_turn_phase():
    async def go():
        hub, (a, b), room = await window_room(2, secs=0)
        g = room.game
        g.current.hand = cards("7S", "7H", "7C", "2D", "4D", "9C", "KH", "QS", "JD")
        await hub.handle(a.conn, {"t": "arrange", "melds": [["7S", "7H", "7C"]]})
        assert g.phase == "draw" and len(g.current.melds) == 1 and len(g.current.hand) == 6  # antes de robar, sin gastar el robo
        await hub.handle(a.conn, {"t": "draw", "source": "stock"})
        assert a.last()["game"]["phase"] == "decide"
    run(go())


def test_chat_presets_reach_the_whole_table_and_nothing_else_does():
    async def go():
        hub, (a, b), room = await window_room(2, secs=0)
        chats = lambda f: [m for m in f.msgs if m["t"] == "chat"]
        await hub.handle(a.conn, {"t": "chat", "k": 2})
        assert chats(b)[-1]["text"] == "Movetee" and chats(b)[-1]["from"] == "a" and chats(a)  # le llega a todos, también a quien lo mandó
        n = len(chats(b))
        await hub.handle(a.conn, {"t": "chat", "k": 0})  # dentro del enfriamiento: se ignora
        assert len(chats(b)) == n
        for bad in (3, -1, "0", True, None):
            await hub.handle(b.conn, {"t": "chat", "k": bad})
            assert b.last("error")
    run(go())


def test_free_text_chat_is_cleaned_limited_and_rate_limited():
    async def go():
        hub, (a, b), room = await window_room(2, secs=0)
        chats = lambda f: [m for m in f.msgs if m["t"] == "chat"]
        await hub.handle(a.conn, {"t": "chat", "text": "  qué   buena\n jugada  "})
        assert chats(b)[-1]["text"] == "qué buena jugada" and chats(b)[-1]["from"] == "a"
        n = len(chats(b))
        await hub.handle(a.conn, {"t": "chat", "text": "otra"})  # dentro del enfriamiento: se ignora
        assert len(chats(b)) == n
        for bad in ("", "   ", "x" * 81, "hola\x00", 5, None, ["hola"]):
            await hub.handle(b.conn, {"t": "chat", "text": bad})
            assert b.last("error")
    run(go())

import pytest

from app.engine.cards import Card, cards, is_run, is_set, is_valid_meld, new_deck
from app.engine.game import Game, Rules, RuleError


def test_deck_52_unique():
    d = new_deck()
    assert len(d) == 52 and len(set(d)) == 52


def test_sets():
    assert is_set(cards("7H", "7S", "7D"))
    assert is_set(cards("7H", "7S", "7D", "7C"))
    assert not is_set(cards("7S", "7H"))
    assert not is_set(cards("7S", "7S", "7D"))  # palo repetido
    assert not is_set(cards("7S", "7H", "8D"))


def test_runs():
    assert is_run(cards("4H", "5H", "6H"))
    assert is_run(cards("AH", "2H", "3H"))  # as bajo
    assert is_run(cards("QH", "KH", "AH"))  # as alto
    assert not is_run(cards("KH", "AH", "2H"))  # no da la vuelta
    assert not is_run(cards("4H", "5H", "7H"))
    assert not is_run(cards("4H", "5S", "6H"))
    assert not is_run(cards("AH", "2H", "3H"), ace="high")
    assert not is_run(cards("QH", "KH", "AH"), ace="low")
    assert is_run(cards(*[f"{r}H" for r in range(1, 11)]))  # 10 cartas
    assert not is_run(cards(*[f"{r}H" for r in range(1, 12)]))  # 11 > max


def mk(hands, top="2S", stock=("3C", "4C", "5C"), rules=None):
    g = Game.new(["a", "b"], rules or Rules(window_secs=0, color_win=False, must_meld_draw=False, first_draws_twice=False, dar_cambio=False), seed=1)
    for p, h in zip(g.players, hands):
        p.hand = cards(*h)
    g.stock = cards(*stock)
    g.discard = cards(top)
    return g


def test_turn_flow_and_discard():
    g = mk([["9S"] * 0 + ["KS", "QD", "2H"], ["3S"]])
    with pytest.raises(RuleError):
        g.draw_stock("b")  # no es su turno
    g.draw_stock("a")
    with pytest.raises(RuleError):
        g.draw_stock("a")  # ya robó
    g.discard_card("a", Card.parse("KS"))
    assert g.current.id == "b" and g.discard[-1] == Card.parse("KS")


def test_win_by_ten_on_table():
    # 9 en mano + roba 10ª: 777 + 456 de picas + 8H9H10H JH(4) = 3+3+4 = 10
    hand = ["7H", "7S", "7D", "4S", "5S", "6S", "8H", "9H", "10H"]
    g = mk([hand, ["3S"]], stock=("JH",))
    g.draw_stock("a")
    g.arrange("a", [cards("7H", "7S", "7D"), cards("4S", "5S", "6S"), cards("8H", "9H", "10H", "JH")])
    assert g.phase == "over" and g.winner == "a"


def test_no_win_with_nine():
    g = mk([["7H", "7S", "7D", "4S", "5S", "6S", "8H", "9H", "10H"], ["3S"]], stock=("KC",))
    g.draw_stock("a")
    g.arrange("a", [cards("7H", "7S", "7D"), cards("4S", "5S", "6S"), cards("8H", "9H", "10H")])
    assert g.phase == "play" and g.winner is None
    g.discard_card("a", Card.parse("KC"))


def test_desmoche_valid_and_invalid():
    # mesa: escalera 4-5-6-7 de picas y trío de 7. Desmoche: el 7S pasa al trío -> 4-5-6 + 7S7H7D7C
    g = mk([["7C", "KD", "2D"], ["3S"]], stock=("9C",))
    g.players[0].melds = [cards("4S", "5S", "6S", "7S"), cards("7H", "7C", "7D")]
    g.players[0].hand = cards("KD", "2D", "AC")
    g.draw_stock("a")
    # inválido: dejar la escalera en 4-5 (2 cartas)
    with pytest.raises(RuleError):
        g.arrange("a", [cards("4S", "5S"), cards("6S", "7H", "7S", "7D", "7C")])
    # inválido: quitar cartas de la mesa
    with pytest.raises(RuleError):
        g.arrange("a", [cards("4S", "5S", "6S")])
    # válido: 4-5-6 de picas y 7S + trío de 7 pasa a cuarteto
    g.arrange("a", [cards("4S", "5S", "6S"), cards("7H", "7S", "7D", "7C")])
    assert len(g.players[0].melds) == 2


def test_arrange_requires_cards_in_hand():
    g = mk([["KD", "2D", "AC"], ["3S"]], stock=("9C",))
    g.draw_stock("a")
    with pytest.raises(RuleError):
        g.arrange("a", [cards("7H", "7S", "7D")])


def test_extend_other():
    g = mk([["KD", "2D", "AC"], ["3S"]], stock=("4H",))
    g.players[1].melds = [cards("7H", "7S", "7D")]
    g.players[0].hand = cards("7C", "2D", "AC")
    g.draw_stock("a")
    with pytest.raises(RuleError):
        g.extend_other("a", "b", 0, cards("2D"))
    g.extend_other("a", "b", 0, cards("7C"))
    assert len(g.players[1].melds[0]) == 4
    g2 = mk([["7C"], ["3S"]], stock=("4H",), rules=Rules(extend_others=False, dar_cambio=False))
    g2.players[1].melds = [cards("7H", "7S", "7D")]
    g2.draw_stock("a")
    with pytest.raises(RuleError):
        g2.extend_other("a", "b", 0, cards("7C"))


def test_view_hides_other_hands():
    g = Game.new(["a", "b"], Rules(window_secs=0, color_win=False, must_meld_draw=False, first_draws_twice=False, dar_cambio=False), seed=3)
    v = g.view_for("a")
    assert v["players"][0]["hand"] is not None and v["players"][1]["hand"] is None
    assert v["players"][1]["hand_count"] == 9


def test_stock_reshuffle():
    g = mk([["KD"], ["3S"]], stock=(), rules=Rules(window_secs=0, color_win=False, must_meld_draw=False, first_draws_twice=False, dar_cambio=False, reshuffle_discard=True))
    g.discard = cards("2S", "3S", "4S")
    c = g.draw_stock("a")
    assert g.discard == cards("4S") and c in cards("2S", "3S")


def test_full_random_games_stay_consistent():
    import random

    for seed in range(200):
        g = Game.new(["a", "b", "c"], Rules(window_secs=0, color_win=False, must_meld_draw=False, first_draws_twice=False, dar_cambio=False), seed=seed)
        rng = random.Random(seed)
        for _ in range(300):
            if g.phase == "over":
                break
            pid = g.current.id
            g.draw_stock(pid) if rng.random() < 0.5 or not g.discard else g.draw_discard(pid)
            g.discard_card(pid, rng.choice(g.current.hand))
        total = sum(len(p.hand) + p.table_count() for p in g.players) + len(g.stock) + len(g.discard)
        assert total == 52


# ---------- Pasar ----------
def mk3(top="2S"):
    g = Game.new(["a", "b", "c"], Rules(window_secs=0, color_win=False, must_meld_draw=False, first_draws_twice=False, dar_cambio=False), seed=1)
    for p in g.players:
        p.hand = cards("KS", "QD", "2H")
    g.stock = cards("3C", "4C", "5C", "6C", "7C")
    g.discard = cards(top)
    return g


def test_pass_skips_player_and_freezes_hand():
    g = mk3()
    g.pass_turn("a")  # a pasa al inicio de su turno
    assert g.players[0].passed and g.current.id == "b" and g.phase == "draw"
    g.draw_stock("b"); g.discard_card("b", Card.parse("KS"))
    g.draw_stock("c"); g.discard_card("c", Card.parse("KS"))
    assert g.current.id == "b"  # a se salta
    with pytest.raises(RuleError, match="ya pasaste"):
        g.draw_stock("a")
    with pytest.raises(RuleError, match="ya pasaste"):
        g.draw_discard("a")
    with pytest.raises(RuleError, match="ya pasaste"):
        g.pass_turn("a")
    assert len(g.players[0].hand) == 3  # mano congelada


def test_cannot_pass_after_drawing_or_out_of_turn():
    g = mk3()
    with pytest.raises(RuleError):
        g.pass_turn("b")  # no es su turno
    g.draw_stock("a")
    with pytest.raises(RuleError):
        g.pass_turn("a")  # ya robó: debe descartar


def test_everyone_passes_ends_without_winner():
    g = mk3()
    g.pass_turn("a"); g.pass_turn("b")
    assert g.phase == "draw" and g.current.id == "c"  # c sigue solo
    g.pass_turn("c")
    assert g.phase == "over" and g.winner is None
    with pytest.raises(RuleError):
        g.draw_stock("c")


def test_last_active_player_can_still_win_after_others_pass():
    g = mk3()
    g.players[2].hand = cards("7H", "7S", "7D", "4S", "5S", "6S", "8H", "9H", "10H")
    g.stock = cards("JH")
    g.pass_turn("a"); g.pass_turn("b")
    g.draw_stock("c")
    g.arrange("c", [cards("7H", "7S", "7D"), cards("4S", "5S", "6S"), cards("8H", "9H", "10H", "JH")])
    assert g.phase == "over" and g.winner == "c"
    assert g.players[0].passed and g.players[1].passed  # quienes pasaron simplemente no ganaron


def test_passed_players_melds_can_still_be_extended_by_others():
    g = mk3()
    g.players[0].melds = cards("7H", "7S", "7D")[:3] and [cards("7H", "7S", "7D")]
    g.pass_turn("a")
    g.players[1].hand = cards("7C", "2D", "AC")
    g.draw_stock("b")
    g.extend_other("b", "a", 0, cards("7C"))
    assert len(g.players[0].melds[0]) == 4


def test_view_exposes_passed():
    g = mk3(); g.pass_turn("a")
    assert [p["passed"] for p in g.view_for("b")["players"]] == [True, False, False]


# ---------- Dar Cambio ----------
def test_dar_cambio_flow_three_players():
    g = Game.new(["a", "b", "c"], seed=5)
    assert g.phase == "swap"
    hands = {p.id: list(p.hand) for p in g.players}
    with pytest.raises(RuleError, match="dar cambio"):
        g.draw_stock("a")  # no se puede jugar antes del cambio
    give_a = hands["a"][0]
    g.give_change("a", give_a)
    assert len(g.players[0].hand) == 8 and give_a not in g.players[0].hand
    # b ya tiene una carta en camino (de a), pero NO la levanta hasta dar la suya
    v = g.view_for("b")
    assert v["players"][1]["incoming"] is True and v["received"] is None
    assert give_a not in g.players[1].hand
    with pytest.raises(RuleError, match="ya diste"):
        g.give_change("a", hands["a"][1])
    give_b = hands["b"][0]
    g.give_change("b", give_b)
    assert give_a in g.players[1].hand and len(g.players[1].hand) == 9  # ahora sí la recibe
    assert g.view_for("b")["received"] == give_a.id
    assert g.phase == "swap"
    g.give_change("c", hands["c"][0])
    # todos recibieron: a <- c, b <- a, c <- b ; empieza el juego
    assert g.phase == "draw" and g.current.id == "a"
    assert hands["c"][0] in g.players[0].hand and give_b in g.players[2].hand
    assert all(len(p.hand) == 9 for p in g.players)


def test_dar_cambio_validations_and_two_players():
    g = Game.new(["a", "b"], seed=2)
    with pytest.raises(RuleError, match="no está en tu mano"):
        g.give_change("a", g.players[1].hand[0])
    ca, cb = g.players[0].hand[0], g.players[1].hand[0]
    g.give_change("b", cb); g.give_change("a", ca)
    assert cb in g.players[0].hand and ca in g.players[1].hand and g.phase == "draw"
    with pytest.raises(RuleError, match="ya no es momento"):
        g.give_change("a", g.players[0].hand[0])


def test_dar_cambio_can_be_disabled():
    assert Game.new(["a", "b"], Rules(window_secs=0, color_win=False, must_meld_draw=False, first_draws_twice=False, dar_cambio=False)).phase == "draw"


def test_cannot_pass_during_swap():
    g = Game.new(["a", "b"], seed=2)
    with pytest.raises(RuleError):
        g.pass_turn("a")


# ---------- quien abre la mano ----------
def test_first_player_is_next_after_shuffler_and_has_two_cycles():
    g = Game.new(["a", "b", "c"], Rules(dar_cambio=False, window_secs=0, color_win=False), first=2)  # c abre
    assert g.current.id == "c" and g.phase == "draw" and g.cycles_left == 2 and g.draws_left == 2
    assert g.discard == []  # la mesa arranca SIN descarte
    with pytest.raises(RuleError, match="no hay descarte"):
        g.draw_discard("c")
    g.stock = cards("3C", "4C", "5C", "6C")
    g.draw_stock("c")
    assert g.phase == "decide"  # el robo de apertura también pregunta si sirve
    g.return_card("c")  # no me sirve: es el primer descarte de la mesa
    assert g.discard == cards("6C") and g.current.id == "c" and g.phase == "draw" and g.cycles_left == 1  # aún le toca el segundo robo
    g.draw_stock("c")
    assert g.phase == "decide"
    g.return_card("c")  # no sirve: ahora sí pasa a la vuelta normal
    assert g.current.id == "a" and g.cycles_left == 1 and g.discard == cards("6C", "5C")


def test_table_starts_with_full_stock_and_no_discard():
    g = Game.new(["a", "b", "c"], Rules(window_secs=0, color_win=False, must_meld_draw=False, dar_cambio=False), seed=1)
    assert len(g.stock) == 52 - 27 and g.discard == [] and g.view_for("a")["discard_top"] is None


def test_first_draws_twice_can_be_disabled_and_first_wraps():
    g = Game.new(["a", "b"], Rules(window_secs=0, color_win=False, must_meld_draw=False, dar_cambio=False, first_draws_twice=False), first=5)
    assert g.current.id == "b" and g.draws_left == 1


def test_first_turn_after_dar_cambio():
    g = Game.new(["a", "b", "c"], Rules(), seed=3, first=1)
    for p in list(g.players):
        g.give_change(p.id, p.hand[0])
    assert g.phase == "draw" and g.current.id == "b" and g.draws_left == 2


# ---------- abandonar la mesa ----------
def test_abandon_on_my_turn_passes_turn_and_keeps_melds():
    g = mk3()
    g.players[0].melds = [cards("7H", "7S", "7D")]
    g.abandon("a")  # le tocaba a a
    p = g.players[0]
    assert p.left and p.passed and p.melds == [cards("7H", "7S", "7D")]  # sus juegos se quedan en la mesa
    assert g.current.id == "b" and g.phase == "draw"
    with pytest.raises(RuleError):
        g.draw_stock("a")
    with pytest.raises(RuleError, match="ya abandonaste"):
        g.abandon("a")
    assert g.view_for("b")["players"][0]["left"] is True


def test_abandon_when_not_my_turn_does_not_change_turn():
    g = mk3()
    g.abandon("c")
    assert g.current.id == "a" and g.players[2].passed


def test_everyone_gone_ends_without_winner_and_last_one_can_still_win():
    g = mk3()
    g.abandon("a"); g.abandon("b")
    assert g.phase == "draw" and g.current.id == "c"  # c sigue solo
    g.abandon("c")
    assert g.phase == "over" and g.winner is None


def test_abandon_during_dar_cambio_does_not_block_the_swap():
    g = Game.new(["a", "b", "c"], Rules(first_draws_twice=False), seed=4, first=0)
    g.give_change("b", g.players[1].hand[0])
    g.abandon("a")  # a se va sin haber dado: se le da una carta al azar para no trabar a nadie
    assert "a" in g.given and g.phase == "swap"
    g.give_change("c", g.players[2].hand[0])
    assert g.phase == "draw" and g.current.id == "b"  # a debía abrir pero se fue: abre el siguiente activo
    assert all(len(p.hand) == 9 for p in g.players)


def test_abandoner_still_counts_as_loser_when_someone_wins():
    g = mk3()
    g.players[2].hand = cards("7H", "7S", "7D", "4S", "5S", "6S", "8H", "9H", "10H")
    g.stock = cards("JH")
    g.abandon("a"); g.pass_turn("b")
    g.draw_stock("c")
    g.arrange("c", [cards("7H", "7S", "7D"), cards("4S", "5S", "6S"), cards("8H", "9H", "10H", "JH")])
    assert g.winner == "c" and g.players[0].left


# ---------- la carta levantada hay que usarla ----------
def mkp(hand_a, stock, discard=(), hand_b=("KS", "QD", "2H")):
    g = Game.new(["a", "b"], Rules(dar_cambio=False, first_draws_twice=False), seed=1)
    g.opening = False  # fuera del turno de apertura, donde el robo es libre
    g.players[0].hand, g.players[1].hand = cards(*hand_a), cards(*hand_b)
    g.stock, g.discard = cards(*stock), cards(*discard)
    return g


def test_stock_draw_asks_if_it_serves_and_no_goes_to_discard():
    g = mkp(["KS", "QD", "2H"], ["3C", "4C", "5C"])
    g.draw_stock("a")
    assert g.phase == "decide" and g.pending == Card.parse("5C")
    assert g.view_for("a")["pending"] == "5C" and g.view_for("b")["pending"] is None  # solo tú ves la carta pendiente
    with pytest.raises(RuleError, match="resuelve la carta"):
        g.discard_card("a", Card.parse("KS"))  # no se puede pagar sin resolver la carta
    with pytest.raises(RuleError):
        g.pass_turn("a")
    g.return_card("a")  # no me sirve
    assert g.discard == cards("5C") and len(g.players[0].hand) == 3 and g.pending is None
    assert g.current.id == "b" and g.phase == "draw"


def test_keep_allows_other_melds_before_placing_pending_then_pay():
    g = mkp(["4C", "6C", "KD", "7H", "7S", "7D"], ["3C", "4D", "5C"])
    g.draw_stock("a"); g.keep_card("a")
    assert g.phase == "meld"
    g.arrange("a", [cards("7H", "7S", "7D")])
    assert g.players[0].melds == [cards("7H", "7S", "7D")]
    assert g.phase == "meld" and g.pending == Card.parse("5C")
    assert Card.parse("5C") in g.players[0].hand
    with pytest.raises(RuleError, match="resuelve la carta"):
        g.discard_card("a", Card.parse("KD"))
    g.arrange("a", [cards("7H", "7S", "7D"), cards("4C", "5C", "6C")])
    assert g.phase == "play" and g.pending is None  # ya bajó: ahora le toca pagar
    g.discard_card("a", Card.parse("KD"))  # pagar
    assert g.current.id == "b" and g.discard == cards("KD") and g.players[0].table_count() == 6


def test_keep_but_no_meld_possible_can_return_it():
    g = mkp(["KS", "QD", "2H"], ["3C", "4C", "5C"])
    g.draw_stock("a"); g.keep_card("a")
    with pytest.raises(RuleError):
        g.arrange("a", [cards("5C", "KS", "QD")])  # no es un juego válido
    g.return_card("a")  # al final no tenía juego: la regresa al descarte
    assert g.discard == cards("5C") and len(g.players[0].hand) == 3 and g.current.id == "b"


def test_discard_draw_commits_to_a_meld_or_returns_it():
    g = mkp(["4C", "6C", "KD", "7H", "7S", "7D"], ["3D"], ["5C"])
    g.draw_discard("a")
    assert g.phase == "meld" and g.pending == Card.parse("5C")  # del descarte no se pregunta: ya está comprometido
    with pytest.raises(RuleError):
        g.keep_card("a")
    g.arrange("a", [cards("7H", "7S", "7D")])
    assert g.players[0].melds == [cards("7H", "7S", "7D")]
    assert g.phase == "meld" and g.pending == Card.parse("5C")
    assert Card.parse("5C") in g.players[0].hand
    g.arrange("a", [cards("4C", "5C", "6C"), cards("7H", "7S", "7D")])
    assert g.phase == "play" and g.discard == []
    # y regresar la carta tomada del descarte la deja otra vez arriba, sin ganar nada
    g2 = mkp(["KS", "QD", "2H"], ["3D"], ["5C"])
    g2.claim_blocked, g2.last_discarder = {"b"}, "b"  # el descarte lo soltó b
    g2.draw_discard("a"); g2.return_card("a")
    # regresarla NO gasta el turno: con solo dos jugadores nadie más la puede querer, así que "a" sigue y roba del mazo
    assert g2.discard == cards("5C") and g2.current.id == "a" and g2.phase == "draw" and not g2.window_open and len(g2.players[0].hand) == 3
    with pytest.raises(RuleError, match="roba del mazo"):
        g2.draw_discard("a")  # tampoco puede retomar la misma carta que acaba de rechazar
    g2.draw_stock("a")
    assert g2.phase == "decide"



def test_pending_card_can_be_pasted_on_someone_elses_meld():
    g = mkp(["3C", "2D", "AC"], ["3D", "4D", "7C"])
    g.players[1].melds = [cards("7H", "7S", "7D"), cards("4C", "5C", "6C")]
    g.draw_stock("a"); g.keep_card("a")
    g.extend_other("a", "b", 1, cards("3C"), at="start")
    assert g.players[1].melds[1] == cards("3C", "4C", "5C", "6C")
    assert Card.parse("3C") not in g.players[0].hand
    assert g.phase == "meld" and g.pending == Card.parse("7C")
    assert Card.parse("7C") in g.players[0].hand
    g.extend_other("a", "b", 0, cards("7C"))
    assert g.phase == "play" and len(g.players[1].melds[0]) == 4


def test_flag_off_restores_plain_draw_and_botar_ends_the_cycle():
    g2 = mkp(["KS", "QD", "2H"], ["3C", "4C", "5C"])
    g2.rules.must_meld_draw = False
    g2.draw_stock("a")
    assert g2.phase == "play" and g2.pending is None
    g2.discard_card("a", Card.parse("KS"))  # botar
    assert g2.current.id == "b" and g2.discard == cards("KS")


def test_winning_with_the_card_you_just_took():
    g = mkp(["7H", "7S", "7D", "4S", "5S", "6S", "8H", "9H", "10H"], ["JH"])
    g.draw_stock("a"); g.keep_card("a")
    g.arrange("a", [cards("7H", "7S", "7D"), cards("4S", "5S", "6S"), cards("8H", "9H", "10H", "JH")])
    assert g.phase == "over" and g.winner == "a"  # 10 abajo: se gana sin pagar


def test_abandon_while_deciding_clears_pending_and_moves_on():
    g = mkp(["KS", "QD", "2H"], ["3C", "4C", "5C"])
    g.draw_stock("a")
    g.abandon("a")
    assert g.pending is None and g.current.id == "b" and g.phase == "draw" and g.players[0].left


# ---------- se acaba el mazo ----------
def test_hand_ends_without_winner_when_stock_runs_out():
    g = mkp(["KS", "QD", "2H"], ["5C"])
    g.rules.must_meld_draw = False
    g.draw_stock("a")  # se lleva la última carta del mazo
    assert g.stock == [] and g.phase == "play"  # su turno se completa con normalidad
    g.discard_card("a", Card.parse("KS"))
    assert g.phase == "over" and g.winner is None and g.end_reason == "stock_out"
    assert g.view_for("a")["end_reason"] == "stock_out"
    with pytest.raises(RuleError):
        g.draw_stock("b")


def test_last_card_can_still_win_the_hand():
    g = mkp(["7H", "7S", "7D", "4S", "5S", "6S", "8H", "9H", "10H"], ["JH"])
    g.draw_stock("a"); g.keep_card("a")
    g.arrange("a", [cards("7H", "7S", "7D"), cards("4S", "5S", "6S"), cards("8H", "9H", "10H", "JH")])
    assert g.winner == "a" and g.end_reason == "win"


def test_reshuffle_flag_keeps_the_old_behavior_and_other_end_reasons():
    g = mkp(["KS", "QD", "2H"], ["5C"])
    g.rules.must_meld_draw = False; g.rules.reshuffle_discard = True
    g.draw_stock("a"); g.discard_card("a", Card.parse("KS"))
    assert g.phase == "draw" and g.end_reason is None  # el descarte se rebaraja y se sigue
    g2 = mk3()
    g2.pass_turn("a"); g2.pass_turn("b"); g2.pass_turn("c")
    assert g2.end_reason == "all_passed"
    g3 = mk3(); g3.abandon("a"); g3.abandon("b"); g3.abandon("c")
    assert g3.end_reason == "all_passed" and g3.winner is None


def test_stake_travels_with_the_game():
    g = Game.new(["a", "b"], Rules(dar_cambio=False), stake=4)
    assert g.stake == 4 and g.view_for("a")["stake"] == 4


# ---------- ventana de 9 s tras cada carta al descarte ----------
def mkw(hands, stock, discard=(), first=0, **kw):
    n = len(hands)
    g = Game.new([f"p{i}" for i in range(n)], Rules(dar_cambio=False, first_draws_twice=False, color_win=False, **kw), seed=1, first=first)
    for p, h in zip(g.players, hands):
        p.hand = cards(*h)
    g.stock, g.discard = cards(*stock), cards(*discard)
    return g


def test_discarding_opens_window_that_blocks_stock_but_not_the_discard_claim():
    g = mkw([["KS", "QD", "2H"], ["4C", "6C", "KD"], ["3S", "9H", "JD"]], ["3C", "4D", "AC"], window_secs=9)
    g.draw_stock("p0"); g.return_card("p0")  # no me sirve
    assert g.window_open and g.discard == cards("AC") and g.last_discarder == "p0" and g.current.id == "p1"
    with pytest.raises(RuleError, match="espera"):
        g.draw_stock("p1")  # ni a quien le toca le dejan robar mientras corre la ventana
    with pytest.raises(RuleError, match="soltaste"):
        g.draw_discard("p0")  # quien la soltó no la recoge
    g.close_window()
    assert not g.window_open
    g.draw_stock("p1")  # pasada la ventana, el turno sigue normal
    assert g.phase == "decide" and g.current.id == "p1"


def test_anyone_can_claim_out_of_turn_first_wins_and_turn_jumps():
    g = mkw([["KS", "QD", "2H"], ["4C", "6C", "KD"], ["4S", "6S", "9H"]], ["3C", "4D", "5S"], window_secs=9)
    g.draw_stock("p0"); g.return_card("p0")  # cae el 5S
    assert g.current.id == "p1"
    g.draw_discard("p2")  # p2 (no le toca) agarra el 5S: es la carta que le faltaba para 4S-5S-6S
    assert g.current.id == "p2" and g.phase == "meld" and g.pending == Card.parse("5S") and not g.window_open
    with pytest.raises(RuleError):
        g.draw_discard("p1")  # el segundo en tocar llega tarde: la carta ya no está
    g.arrange("p2", [cards("4S", "5S", "6S")])
    assert g.phase == "play"
    g.discard_card("p2", Card.parse("9H"))  # botar
    assert g.window_open and g.last_discarder == "p2"
    assert g.current.id == "p0"  # sigue la vuelta DESPUÉS de quien agarró (p2 -> p0)


def test_claim_then_return_reopens_the_window_and_passes_to_next_after_claimer():
    g = mkw([["KS", "QD", "2H"], ["4C", "6C", "KD"], ["3S", "9H", "JD"]], ["3C", "4D", "AC"], window_secs=9)
    g.draw_stock("p0"); g.return_card("p0")
    g.draw_discard("p2")  # p2 agarra la carta (AC) fuera de turno
    g.return_card("p2")  # y no le sirve: la regresa -> la ventana empieza de nuevo para los que aún pueden agarrarla
    assert g.window_open and g.discard == cards("AC") and g.last_discarder == "p2" and g.current.id == "p2" and g.phase == "draw"
    assert g.window_claimers() == ["p1"]  # p0 la soltó, p2 la rechazó
    with pytest.raises(RuleError, match="soltaste"):
        g.draw_discard("p2")  # no la puede volver a agarrar él mismo
    g.draw_discard("p1")  # otro sí puede
    assert g.current.id == "p1" and g.phase == "meld"


def test_claim_cancels_the_openers_second_cycle_and_passed_players_cannot_claim():
    g = mkw([["KS", "QD", "2H"], ["4C", "6C", "KD"], ["3S", "9H", "JD"]], ["3C", "4D", "AC"], window_secs=9, first=0)
    g.cycles_left = 2  # p0 abre con dos ciclos
    g.draw_stock("p0"); g.return_card("p0")
    assert g.current.id == "p0" and g.cycles_left == 1 and g.window_open  # le falta el segundo robo, pero hay ventana
    g.players[2].passed = True
    with pytest.raises(RuleError, match="ya pasaste"):
        g.draw_discard("p2")
    g.draw_discard("p1")  # p1 agarra: el segundo robo de p0 se pierde
    assert g.current.id == "p1" and g.cycles_left == 1
    g.return_card("p1")
    assert g.current.id == "p0" and g.phase == "draw"  # al que abrió le toca su segundo saque (nadie quiso la carta)


def test_window_disabled_and_closed_on_game_over():
    g = mkw([["KS", "QD", "2H"], ["4C", "6C", "KD"]], ["3C", "4D", "AC"], window_secs=0)
    g.draw_stock("p0"); g.return_card("p0")
    assert not g.window_open and g.current.id == "p1"
    g.draw_stock("p1")  # sin ventana se roba de inmediato
    g2 = mkw([["KS", "QD", "2H"], ["4C", "6C", "KD"]], ["AC"], window_secs=9)
    g2.draw_stock("p0"); g2.return_card("p0")  # se acaba el mazo: la mano termina y no queda ventana abierta
    assert g2.phase == "over" and g2.end_reason == "stock_out" and not g2.window_open


def test_view_exposes_window_and_cycles():
    g = mkw([["KS", "QD", "2H"], ["4C", "6C", "KD"]], ["3C", "4D", "AC"], window_secs=9)
    g.draw_stock("p0"); g.return_card("p0")
    v = g.view_for("p1")
    assert v["window_open"] is True and v["last_discarder"] == "p0" and v["cycles_left"] == 1


# ---------- mano de un solo color ----------
RED = ["2H", "5H", "9H", "KH", "3D", "6D", "9D", "QD", "AD"]
BLACK = ["2S", "5S", "9S", "KS", "3C", "6C", "9C", "QC", "AC"]
MIXED = ["2H", "5S", "9H", "KS", "3D", "6C", "9D", "QC", "AD"]


def test_one_color_hand_offers_win_or_play_after_the_swap():
    g = Game.new(["a", "b"], Rules(dar_cambio=False, window_secs=0), seed=1)
    assert Game._one_color(cards(*RED)) and Game._one_color(cards(*BLACK)) and not Game._one_color(cards(*MIXED))
    g2 = Game.new(["a", "b"], Rules(dar_cambio=False, window_secs=0), seed=2)
    g2.players[0].hand = cards(*RED); g2.players[1].hand = cards(*MIXED)
    g2._start_play()
    assert g2.phase == "color" and g2.color_pending == {"a"} and g2.view_for("a")["color_eligible"] and not g2.view_for("b")["color_eligible"]
    with pytest.raises(RuleError, match="un solo color"):
        g2.draw_stock("a")  # no se juega hasta decidir
    with pytest.raises(RuleError):
        g2.color_win("b")  # el otro no tiene derecho
    g2.color_win("a")  # Ganar: gane directo
    assert g2.phase == "over" and g2.winner == "a" and g2.end_reason == "color"


def test_play_it_continues_normally_and_first_to_win_takes_it_when_both_eligible():
    g = Game.new(["a", "b"], Rules(dar_cambio=False, window_secs=0), seed=2, first=1)
    g.players[0].hand = cards(*RED); g.players[1].hand = cards(*BLACK)
    g._start_play()
    assert g.color_pending == {"a", "b"}
    g.color_play("a")  # a renuncia y la juega
    assert g.phase == "color" and g.color_pending == {"b"}
    g.color_play("b")
    assert g.phase == "draw" and g.current.id == "b" and g.cycles_left == 2  # abre b, como estaba previsto
    h = Game.new(["a", "b"], Rules(dar_cambio=False, window_secs=0), seed=2)
    h.players[0].hand = cards(*RED); h.players[1].hand = cards(*BLACK)
    h._start_play()
    h.color_win("b")  # el primero que lo pide gana; el otro llega tarde
    assert h.winner == "b"
    with pytest.raises(RuleError):
        h.color_win("a")


def test_color_check_runs_after_dar_cambio_and_can_be_disabled():
    g = Game.new(["a", "b"], Rules(window_secs=0), seed=3, first=0)
    g.players[0].hand = cards(*RED)
    g.players[1].hand = cards("2S", "5S", "9S", "KS", "3C", "6C", "9C", "QC", "AH")
    g.give_change("a", Card.parse("2H"))  # a da una roja
    assert g.phase == "swap"  # el chequeo es DESPUÉS del cambio, no antes
    g.give_change("b", Card.parse("AH"))  # b da su única roja y recibe la 2H de a
    # a recibió la AH (roja): sigue toda roja -> tiene derecho; b quedó mezclada
    assert g.phase == "color" and g.color_pending == {"a"}
    g.color_play("a")
    assert g.phase == "draw" and g.current.id == "a"
    h = Game.new(["a", "b"], Rules(dar_cambio=False, window_secs=0, color_win=False), seed=3)
    h.players[0].hand = cards(*RED)
    h._start_play()
    assert h.phase == "draw"  # con la regla apagada no se ofrece nada


def test_abandoning_during_color_decision_unblocks_the_table():
    g = Game.new(["a", "b", "c"], Rules(dar_cambio=False, window_secs=0), seed=2)
    g.players[0].hand = cards(*RED)
    g._start_play()
    assert g.phase == "color"
    g.abandon("a")  # el único con derecho se va: la mesa no se queda esperando
    assert g.phase == "draw" and g.current.id in ("b", "c") and g.players[0].left and not g.color_pending


# ---------- el segundo saque solo se hace si a nadie le sirvió el primero ----------
def opener_game(hands, stock):
    g = Game.new([f"p{i}" for i in range(len(hands))], Rules(dar_cambio=False, color_win=False, window_secs=9), seed=1, first=0)
    for p, h in zip(g.players, hands):
        p.hand = cards(*h)
    g.stock, g.discard = cards(*stock), []
    return g


JUNK = ["KS", "QD", "2H"]


def test_first_card_serves_someone_else_who_botas_then_normal_circle_no_second_draw():
    g = opener_game([JUNK, ["4S", "6S", "9H"], ["3C", "8D", "JD"]], ["3C", "4D", "5S"])
    g.draw_stock("p0"); g.return_card("p0")  # a p0 no le sirve el 5S
    assert g.current.id == "p0" and g.cycles_left == 1 and g.owed == "p0"  # en principio le debe su segundo saque
    g.draw_discard("p1")  # pero a p1 sí le sirve: la agarra
    assert g.owed == "p0" and g.current.id == "p1" and g.phase == "meld"
    g.arrange("p1", [cards("4S", "5S", "6S")])
    assert g.owed is None  # le sirvió a alguien: el segundo saque se pierde
    g.discard_card("p1", Card.parse("9H"))  # botar
    assert g.current.id == "p2" and g.cycles_left == 1 and g.window_open  # sigue el círculo normal, después de p1
    g.close_window(); g.draw_stock("p2"); g.return_card("p2")
    assert g.current.id == "p0" and g.cycles_left == 1 and g.owed is None  # p0 vuelve a jugar normal: un solo saque


def test_grabber_returns_it_and_nobody_else_wants_it_so_opener_gets_the_second_draw():
    g = opener_game([JUNK, ["4S", "6S", "9H"], ["3C", "8D", "JD"]], ["3C", "4D", "5S"])
    g.draw_stock("p0"); g.return_card("p0")
    g.draw_discard("p1"); g.return_card("p1")  # p1 la agarró pero al final no la pudo usar
    assert g.current.id == "p0" and g.phase == "draw" and g.cycles_left == 1 and g.owed == "p0"
    assert g.window_open and g.discard == cards("5S") and g.claim_blocked == {"p0", "p1"}
    with pytest.raises(RuleError, match="espera"):
        g.draw_stock("p0")  # primero corre la ventana otra vez
    with pytest.raises(RuleError, match="soltaste"):
        g.draw_discard("p0")  # y quien ya la rechazó no la recoge
    g.close_window()  # nadie la quiso: ahora sí
    g.draw_stock("p0")
    assert g.owed is None and g.phase == "decide"
    g.return_card("p0")
    assert g.current.id == "p1" and g.cycles_left == 1  # terminó su segundo saque: sigue el círculo


def test_after_a_returned_grab_a_third_player_can_still_take_it_and_cancel_the_second_draw():
    g = opener_game([JUNK, ["3C", "8D", "JD"], ["4S", "6S", "9H"]], ["3C", "4D", "5S"])
    g.draw_stock("p0"); g.return_card("p0")
    g.draw_discard("p1"); g.return_card("p1")  # p1 la regresa
    assert g.current.id == "p0" and g.owed == "p0"
    g.draw_discard("p2")  # p2 sí la quiere (aún sin cerrar la ventana)
    assert g.current.id == "p2" and g.owed == "p0"
    g.arrange("p2", [cards("4S", "5S", "6S")])
    assert g.owed is None
    g.discard_card("p2", Card.parse("9H"))
    assert g.current.id == "p0" and g.cycles_left == 1 and g.owed is None  # círculo normal después de p2 (a p0 le toca uno solo)


def test_second_draw_is_forfeited_when_the_opener_leaves_or_passed():
    g = opener_game([JUNK, ["4S", "6S", "9H"], ["3C", "8D", "JD"]], ["3C", "4D", "5S"])
    g.draw_stock("p0"); g.return_card("p0")
    g.draw_discard("p1")
    g.abandon("p0")  # el que abrió se va mientras p1 resuelve
    assert g.owed is None
    g.return_card("p1")  # p1 no la usa: ya no hay segundo saque que cumplir, sigue el círculo
    assert g.current.id == "p1" and g.phase == "draw" and g.players[0].left  # p1 conserva su turno: roba del mazo
    h = opener_game([JUNK, ["4S", "6S", "9H"], ["3C", "8D", "JD"]], ["3C", "4D", "5S"])
    h.draw_stock("p0"); h.return_card("p0")
    h.close_window()
    h.pass_turn("p0")  # puede pasar en lugar de su segundo saque
    assert h.owed is None and h.current.id == "p1" and h.players[0].passed


def test_view_exposes_who_cannot_claim():
    g = opener_game([JUNK, ["4S", "6S", "9H"], ["3C", "8D", "JD"]], ["3C", "4D", "5S"])
    g.draw_stock("p0"); g.return_card("p0")
    assert g.view_for("p1")["claim_blocked"] == ["p0"]
    g.draw_discard("p1"); g.return_card("p1")
    assert g.view_for("p2")["claim_blocked"] == ["p0", "p1"]


# ---------- regresar el descarte no gasta el turno; "No me sirve" en la ventana ----------
def test_returning_a_grabbed_discard_with_two_players_unlocks_the_stock_at_once():
    g = mkw([["KS", "QD", "2H"], ["4C", "6C", "KD"]], ["3C", "4D", "AC"], window_secs=5)
    g.draw_stock("p0"); g.return_card("p0")  # p0 saca del mazo y lo rechaza: AC al descarte
    g.draw_discard("p1")  # p1 la toma pero no le sirve
    g.return_card("p1")
    assert not g.window_open and g.current.id == "p1" and g.phase == "draw"  # nadie más puede querer la carta: mazo libre
    g.draw_stock("p1")
    assert g.phase == "decide" and g.current.id == "p1"


def test_returning_a_grabbed_discard_with_more_players_reopens_the_window_then_stock():
    g = mkw([["KS", "QD", "2H"], ["4C", "6C", "KD"], ["3S", "9H", "JD"]], ["3C", "4D", "AC"], window_secs=5)
    g.draw_stock("p0"); g.return_card("p0")
    g.draw_discard("p1"); g.return_card("p1")
    assert g.window_open and g.current.id == "p1" and g.window_claimers() == ["p2"]
    with pytest.raises(RuleError, match="espera"):
        g.draw_stock("p1")  # mientras p2 valida, el mazo sigue bloqueado
    g.close_window()  # a p2 no le sirvió
    g.draw_stock("p1")
    assert g.phase == "decide"


def test_decline_marks_the_player_and_resets_with_each_window():
    g = mkw([["KS", "QD", "2H"], ["4C", "6C", "KD"], ["3S", "9H", "JD"]], ["3C", "4D", "AC"], window_secs=5)
    g.draw_stock("p0"); g.return_card("p0")
    g.decline_window("p0")  # quien la soltó no tiene nada que decidir
    assert g.window_declined == set()
    g.decline_window("p2")
    assert g.window_declined == {"p2"} and g.view_for("p1")["window_declined"] == ["p2"]
    g.close_window()
    g.decline_window("p1")  # ya no hay ventana: se ignora
    assert g.window_declined == set()


@pytest.mark.parametrize("group", [("7S", "7H", "7D"), ("7S", "7C", "7H", "7D")])
def test_set_requires_alternating_colors(group):
    g = mk([list(group), ["3S"]])
    g.draw_stock("a")
    hand = list(g.players[0].hand)
    with pytest.raises(RuleError, match="intercalados"):
        g.arrange("a", [cards(*group)])
    assert g.players[0].hand == hand and g.players[0].melds == []


@pytest.mark.parametrize("base,extra,at,expected", [
    (("7S", "7H", "7C"), "7D", "start", ("7D", "7S", "7H", "7C")),
    (("7S", "7H", "7C"), "7D", "end", ("7H", "7S", "7D", "7C")),
    (("7H", "7S", "7D"), "7C", "start", ("7H", "7C", "7D", "7S")),
    (("7H", "7S", "7D"), "7C", "end", ("7H", "7S", "7D", "7C")),
])
def test_extend_other_set_at_either_end(base, extra, at, expected):
    g = mk([[extra, "KD"], ["3S"]])
    g.players[1].melds = [cards(*base)]
    g.draw_stock("a")
    g.extend_other("a", "b", 0, cards(extra), at=at)
    assert g.players[1].melds == [cards(*expected)]
    assert is_set(g.players[1].melds[0])
    assert Card.parse(extra) not in g.players[0].hand


@pytest.mark.parametrize("unordered,expected", [
    (("AH", "KH", "QH"), ("QH", "KH", "AH")),
    (("3H", "AH", "2H"), ("AH", "2H", "3H")),
])
def test_arrange_normalizes_runs_ascending(unordered, expected):
    g = mk([list(unordered), ["3S"]])
    g.draw_stock("a")
    g.arrange("a", [cards(*unordered)])
    assert g.players[0].melds == [cards(*expected)]


@pytest.mark.parametrize("action", ["arrange", "extend"])
def test_return_pending_after_placing_other_hand_cards(action):
    g = mkp(["7H", "7S", "7D", "3C", "KD"], ["4D", "5C"])
    g.players[1].melds = [cards("4C", "5C", "6C")]
    g.draw_stock("a"); g.keep_card("a")
    if action == "arrange":
        g.arrange("a", [cards("7H", "7S", "7D")])
    else:
        g.extend_other("a", "b", 0, cards("3C"), at="start")
    assert g.phase == "meld" and g.pending == Card.parse("5C")
    g.return_card("a")
    assert g.pending is None and g.phase == "draw" and g.current.id == "b"
    assert g.discard == cards("5C") and Card.parse("5C") not in g.players[0].hand
    if action == "arrange":
        assert g.players[0].melds == [cards("7H", "7S", "7D")]
    else:
        assert g.players[1].melds == [cards("3C", "4C", "5C", "6C")]

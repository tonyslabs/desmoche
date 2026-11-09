from app.engine import ai
from app.engine.cards import cards
from app.engine.game import Game, Rules


def game(**kw):
    g = Game.new(["a", "b"], Rules(first_draws_twice=False, dar_cambio=False, **kw), seed=1)
    g.stock, g.discard = cards("3C", "4C", "5C"), cards("2S")
    return g


def test_best_arrangement_finds_desmoche():
    # mesa: 4-5-6-7 de picas y 7H 7D 7C ; mano: 8S. La mejor jugada pasa el 7S al trío y baja 8S? (no hay 8S-run sin 7S)
    table = cards("4S", "5S", "6S", "7S", "7H", "7D", "7C")
    res = ai.best_arrangement(table, cards("8S", "KD"), Rules())
    melds, total = res
    assert total == 8  # 4-5-6-7-8 de picas + 7H 7D 7C
    assert sorted(c.id for m in melds for c in m) == sorted(c.id for c in cards("4S", "5S", "6S", "7S", "8S", "7H", "7D", "7C"))


def test_best_arrangement_requires_table_cards_to_stay():
    res = ai.best_arrangement(cards("4S", "5S", "6S"), cards("KD", "2C"), Rules())
    assert res[1] == 3 and [len(m) for m in res[0]] == [3]


def test_choose_play_wins_when_ten_on_table():
    g = game()
    g.phase = "play"
    g.players[0].hand = cards("7S", "7H", "7D", "4S", "5S", "6S", "8H", "9H", "10H", "JH")
    melds = ai.choose_play(g, g.players[0])
    assert sum(len(m) for m in melds) == 10
    g.arrange("a", melds)
    assert g.winner == "a"


def test_choose_play_none_when_nothing_to_improve():
    g = game(); g.phase = "play"
    g.players[0].hand = cards("2S", "5H", "9D", "KC", "3H")
    assert ai.choose_play(g, g.players[0]) is None


def test_choose_draw_takes_useful_discard_and_rebarajar_regression():
    g = game()
    g.players[0].hand = cards("7S", "7H", "KD", "2C")
    g.discard = cards("7D")
    assert ai.choose_draw(g, g.players[0]) == "discard"  # completa un trío
    # regresión: mazo vacío pero con descarte reciclable -> debe pedir "stock" (se rebaraja), no quedarse en bucle
    g.stock, g.discard = [], cards("9S", "9H", "3D", "AC")
    g.players[0].hand = cards("KD", "2C", "5H")
    assert ai.choose_draw(g, g.players[0]) == "stock"


def test_worst_card_is_the_loneliest_highest():
    hand = cards("7S", "7H", "8S", "KD", "2C")
    assert ai.worst_card(hand).id in ("KD", "2C") and ai.worst_card(hand).id == "KD"

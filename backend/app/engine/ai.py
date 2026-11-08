"""CPU de Desmoche. Decide con la misma información que tendría un humano
(su mano, su mesa, el descarte visible). No hace trampa: nunca mira manos ajenas.

Idea central: con las cartas de su mesa + su mano busca el mejor reacomodo
(desmoche incluido) que cubra TODAS las cartas ya bajadas y sume la mayor cantidad
de cartas de la mano en juegos válidos.
"""
from __future__ import annotations

from itertools import combinations
from functools import lru_cache

from .cards import Card, is_valid_meld
from .game import Game, Player, Rules


def candidate_melds(pool: list[Card], rules: Rules) -> list[tuple[int, ...]]:
    """Todos los juegos válidos posibles con `pool`, como tuplas de índices."""
    out: list[tuple[int, ...]] = []
    by_rank: dict[int, list[int]] = {}
    by_suit: dict[str, list[int]] = {}
    for i, c in enumerate(pool):
        by_rank.setdefault(c.rank, []).append(i)
        by_suit.setdefault(c.suit, []).append(i)
    for idxs in by_rank.values():  # tríos y cuartetos
        for size in (3, 4):
            if size >= rules.min_meld:
                for combo in combinations(idxs, size):
                    if is_valid_meld([pool[i] for i in combo], rules.min_meld, rules.max_run, rules.ace):
                        out.append(combo)
    for idxs in by_suit.values():  # escaleras: toda subsecuencia consecutiva posible
        idxs = sorted(idxs, key=lambda i: pool[i].rank)
        for size in range(max(3, rules.min_meld), min(len(idxs), rules.max_run) + 1):
            for combo in combinations(idxs, size):
                if is_valid_meld([pool[i] for i in combo], rules.min_meld, rules.max_run, rules.ace):
                    out.append(combo)
    return out


def best_arrangement(table: list[Card], hand: list[Card], rules: Rules) -> tuple[list[list[Card]], int] | None:
    """Mejor arreglo de juegos que cubra todas las cartas de `table`.

    Devuelve (juegos, total de cartas bajadas) o None si las de la mesa no pueden
    quedar todas válidas (no debería ocurrir con una mesa legal)."""
    pool = table + hand
    n_table = len(table)
    cands = candidate_melds(pool, rules)
    starting: dict[int, list[tuple[int, ...]]] = {}
    for m in cands:
        starting.setdefault(min(m), []).append(m)

    @lru_cache(maxsize=None)
    def solve(i: int, used: int) -> tuple[int, tuple[tuple[int, ...], ...]] | None:
        if i == len(pool):
            return (0, ())
        if used >> i & 1:
            return solve(i + 1, used)
        best = None
        if i >= n_table:  # carta de la mano: puede quedarse sin bajar
            best = solve(i + 1, used)
        for m in starting.get(i, ()):
            mask = sum(1 << j for j in m)
            if used & mask:
                continue
            sub = solve(i + 1, used | mask)
            if sub is None:
                continue
            cand = (sub[0] + len(m), (m,) + sub[1])
            if best is None or cand[0] > best[0]:
                best = cand
        return best

    res = solve(0, 0)
    if res is None:
        return None
    return [[pool[j] for j in m] for m in res[1]], res[0]


def _table_cards(p: Player) -> list[Card]:
    return [c for m in p.melds for c in m]


def table_potential(p: Player, extra: list[Card], rules: Rules) -> int:
    res = best_arrangement(_table_cards(p), p.hand + extra, rules)
    return res[1] if res else p.table_count()


def _partners(card: Card, others: list[Card]) -> int:
    n = 0
    for o in others:
        if o == card:
            continue
        if o.rank == card.rank:
            n += 2
        elif o.suit == card.suit and 0 < abs(o.rank - card.rank) <= 2:
            n += 3 - abs(o.rank - card.rank)  # contiguas valen más que con hueco
    return n


def worst_card(hand: list[Card]) -> Card:
    """La carta que menos sirve: pocos compañeros y, de empate, la más alta."""
    return min(hand, key=lambda c: (_partners(c, hand), -c.rank))


def choose_draw(g: Game, p: Player) -> str:
    top = g.discard[-1] if g.discard else None
    can_reshuffle = g.rules.reshuffle_discard and len(g.discard) > 1
    if not g.stock and not can_reshuffle and top is not None:
        return "discard"  # mazo realmente agotado
    if not g.stock and can_reshuffle:
        return "stock"  # robar del mazo rebaraja el descarte
    if top is None:
        return "stock"
    if table_potential(p, [top], g.rules) > table_potential(p, [], g.rules):
        return "discard"
    if _partners(top, p.hand) >= 3 and _partners(top, p.hand) > 0:
        return "discard"
    return "stock"


def choose_play(g: Game, p: Player) -> list[list[Card]] | None:
    """Nuevo arreglo de mesa si mejora lo que ya hay bajado; si no, None."""
    res = best_arrangement(_table_cards(p), p.hand, g.rules)
    if res and res[1] > p.table_count():
        return res[0]
    return None


def choose_discard(p: Player) -> Card:
    return worst_card(p.hand)

"""Cartas, mazo y validación de juegos (melds) de Desmoche."""
from __future__ import annotations

import random
from dataclasses import dataclass
from typing import Iterable, Sequence

SUITS = ("S", "H", "D", "C")  # picas, corazones, diamantes, tréboles
RANK_LABELS = {1: "A", 11: "J", 12: "Q", 13: "K"}


@dataclass(frozen=True, order=True)
class Card:
    rank: int  # 1..13 (1 = As)
    suit: str  # S H D C

    @property
    def id(self) -> str:
        return f"{RANK_LABELS.get(self.rank, str(self.rank))}{self.suit}"

    @staticmethod
    def parse(text: str) -> "Card":
        suit = text[-1].upper()
        label = text[:-1].upper()
        inv = {v: k for k, v in RANK_LABELS.items()}
        rank = inv[label] if label in inv else int(label)
        if suit not in SUITS or not 1 <= rank <= 13:
            raise ValueError(f"carta inválida: {text!r}")
        return Card(rank, suit)

    def __str__(self) -> str:
        return self.id


def cards(*texts: str) -> list[Card]:
    return [Card.parse(t) for t in texts]


def new_deck(rng: random.Random | None = None) -> list[Card]:
    deck = [Card(r, s) for s in SUITS for r in range(1, 14)]
    (rng or random.Random()).shuffle(deck)
    return deck


RED = ("H", "D")


def is_red(c: Card) -> bool:
    return c.suit in RED


def alternates(group: Sequence[Card]) -> bool:
    """Colores intercalados: no hay dos cartas contiguas del mismo color."""
    return all(is_red(a) != is_red(b) for a, b in zip(group, group[1:]))


def order_set(group: Sequence[Card]) -> list[Card]:
    """Acomoda un trío/cuarteto con los colores intercalados (el color mayoritario va primero).
    Si no se puede intercalar devuelve el grupo tal cual."""
    red = [c for c in group if is_red(c)]
    black = [c for c in group if not is_red(c)]
    if abs(len(red) - len(black)) > 1:
        return list(group)
    a, b = (red, black) if len(red) >= len(black) else (black, red)
    out: list[Card] = []
    for i in range(len(group)):
        out.append((a if i % 2 == 0 else b)[i // 2])
    return out


def is_set(group: Sequence[Card], min_size: int = 3, ordered: bool = True) -> bool:
    """Trío/cuarteto: mismo valor, palos distintos y colores intercalados.

    ordered=True exige que el orden dado ya intercale colores (rojo-negro-rojo…);
    ordered=False solo pregunta si SE PUEDE intercalar (lo usa la CPU al armar juegos)."""
    if not min_size <= len(group) <= 4:
        return False
    if not (len({c.rank for c in group}) == 1 and len({c.suit for c in group}) == len(group)):
        return False
    return alternates(group) if ordered else alternates(order_set(group))


def order_run(group: Sequence[Card], ace: str = "both") -> list[Card]:
    """Escalera en orden de valores; el As va al final si la escalera es Q-K-A."""
    low = sorted(group, key=lambda c: c.rank)
    if ace in ("high", "both") and low and low[0].rank == 1:
        high = sorted(group, key=lambda c: 14 if c.rank == 1 else c.rank)
        if high[-1].rank == 1 and (14 if high[-1].rank == 1 else 0) - high[0].rank == len(high) - 1:
            return high
        if ace == "high":
            return high
    return low


def tidy(group: Sequence[Card], ace: str = "both") -> list[Card]:
    """Orden canónico de un juego válido: escaleras ascendentes, sets intercalados."""
    g = list(group)
    if len({c.suit for c in g}) == 1 and len({c.rank for c in g}) == len(g) > 1:
        return order_run(g, ace)
    return order_set(g) if len({c.rank for c in g}) == 1 else g


def is_run(group: Sequence[Card], min_size: int = 3, max_size: int = 10, ace: str = "both") -> bool:
    """Escalera: mismo palo, valores consecutivos.

    ace: "low" (A-2-3), "high" (Q-K-A) o "both" (ambos, sin dar la vuelta K-A-2).
    """
    if not min_size <= len(group) <= max_size:
        return False
    if len({c.suit for c in group}) != 1:
        return False
    ranks = sorted(c.rank for c in group)
    if len(set(ranks)) != len(ranks):
        return False
    if ranks[-1] - ranks[0] == len(ranks) - 1 and (ace != "high" or ranks[0] != 1):
        return True
    if ace in ("high", "both") and ranks[0] == 1:
        high = sorted([r if r != 1 else 14 for r in ranks])
        return high[-1] - high[0] == len(high) - 1
    return False


def is_valid_meld(group: Sequence[Card], min_size: int = 3, max_run: int = 10, ace: str = "both", ordered: bool = True) -> bool:
    return is_set(group, min_size, ordered) or is_run(group, min_size, max_run, ace)


def card_ids(group: Iterable[Card]) -> list[str]:
    return [c.id for c in group]

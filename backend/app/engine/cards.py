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


def is_set(group: Sequence[Card], min_size: int = 3) -> bool:
    """Trío/cuarteto: mismo valor, palos distintos."""
    if not min_size <= len(group) <= 4:
        return False
    return len({c.rank for c in group}) == 1 and len({c.suit for c in group}) == len(group)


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


def is_valid_meld(group: Sequence[Card], min_size: int = 3, max_run: int = 10, ace: str = "both") -> bool:
    return is_set(group, min_size) or is_run(group, min_size, max_run, ace)


def card_ids(group: Iterable[Card]) -> list[str]:
    return [c.id for c in group]

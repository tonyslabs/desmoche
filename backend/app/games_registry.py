"""Registro estático de juegos de la plataforma. Agregar un juego nuevo = una entrada más."""
from __future__ import annotations

from fastapi import APIRouter

DEFAULT_GAME = 'desmoche'

GAMES: list[dict] = [
    {'id': 'desmoche', 'name': 'Desmoche', 'tagline': 'El clásico de cartas: arma tus juegos y desmocha.',
     'min_players': 2, 'max_players': 4, 'status': 'live'},
]

router = APIRouter()


def game_ids() -> set[str]:
    return {g['id'] for g in GAMES}


@router.get('/games')
def list_games():
    return GAMES

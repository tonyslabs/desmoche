"""Guarda partidas, jugadas y resultados. Los usuarios 'dev-*' (modo desarrollo)
no se persisten. Un fallo de BD nunca debe tumbar la partida en curso."""
from __future__ import annotations

import logging

from .db import SessionLocal
from .hub import Room
from .models import Game, GamePlayer, Move, utcnow

log = logging.getLogger("desmoche.persistence")


def _real(room: Room) -> bool:
    return all(u.isdigit() for u in room.members)


def on_start(room: Room) -> None:
    room.db_id = None
    if not _real(room):
        return
    try:
        with SessionLocal() as db:
            g = Game(code=room.code, status="playing", rules_json=room.rules.to_dict(), stake=room.stake)
            db.add(g)
            db.flush()
            for seat, uid in enumerate(room.members):
                db.add(GamePlayer(game_id=g.id, user_id=int(uid), seat=seat))
            db.commit()
            room.db_id = g.id
    except Exception:
        log.exception("no se pudo guardar el inicio de la partida")


def on_move(room: Room, uid: str, action: str, payload: dict) -> None:
    if room.db_id is None:
        return
    try:
        with SessionLocal() as db:
            db.add(Move(game_id=room.db_id, seq=room.seq, user_id=int(uid), action=action, payload_json=payload))
            db.commit()
    except Exception:
        log.exception("no se pudo guardar la jugada")


def on_finish(room: Room) -> None:
    if room.db_id is None or room.game is None:
        return
    try:
        with SessionLocal() as db:
            g = db.get(Game, room.db_id)
            # sin ganador (todos pasaron) = "no_winner": no cuenta en el ranking ni para nadie
            g.status = "finished" if room.game.winner else "no_winner"
            g.finished_at = utcnow()
            g.winner_id = int(room.game.winner) if room.game.winner else None
            for p in room.game.players:
                gp = db.get(GamePlayer, (room.db_id, int(p.id)))
                gp.score = p.table_count()
            db.commit()
    except Exception:
        log.exception("no se pudo guardar el resultado")

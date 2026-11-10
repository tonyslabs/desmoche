from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..db import get_db
from ..games_registry import DEFAULT_GAME, game_ids
from ..models import Friendship, Game, GamePlayer, User

router = APIRouter()

# Ligas por puntos (puntos = suma del valor de las manos ganadas)
LEAGUES = [('bronce', 'Bronce', 0), ('plata', 'Plata', 10), ('oro', 'Oro', 40),
           ('diamante', 'Diamante', 100), ('leyenda', 'Leyenda', 250)]


def league_of(points: int) -> dict:
    idx = max(i for i, (_, _, lo) in enumerate(LEAGUES) if points >= lo)
    key, name, lo = LEAGUES[idx]
    nxt = LEAGUES[idx + 1][2] if idx + 1 < len(LEAGUES) else None
    return {'key': key, 'name': name, 'min_points': lo, 'next_min_points': nxt}


def friend_ids(db: Session, user_id: int) -> list[int]:
    """Ids de los amigos aceptados de un usuario (en cualquier dirección)."""
    rows = db.execute(select(Friendship.user_id, Friendship.friend_id).where(
        Friendship.status == 'accepted', or_(Friendship.user_id == user_id, Friendship.friend_id == user_id))).all()
    return [b if a == user_id else a for a, b in rows]


def _board(game_id: str, ids: list[int] | None):
    """Consulta base del ranking: una fila por usuario con sus totales (solo partidas 'finished')."""
    won = Game.winner_id == GamePlayer.user_id
    agg = (select(GamePlayer.user_id.label('uid'), func.count().label('played'),
                  func.sum(case((won, 1), else_=0)).label('wins'),
                  func.sum(case((won, Game.stake), else_=0)).label('points'),
                  func.max(case((won, Game.stake), else_=0)).label('best_stake'))
           .join(Game, Game.id == GamePlayer.game_id)
           .where(Game.status == 'finished', Game.game_id == game_id)
           .group_by(GamePlayer.user_id).subquery())
    q = (select(User.id.label('id'), User.display_name.label('name'), User.avatar.label('avatar'),
                func.coalesce(agg.c.played, 0).label('played'), func.coalesce(agg.c.wins, 0).label('wins'),
                func.coalesce(agg.c.points, 0).label('points'), func.coalesce(agg.c.best_stake, 0).label('best_stake'),
                func.lower(User.display_name).label('lname'))
         .select_from(User).outerjoin(agg, agg.c.uid == User.id))
    q = q.where(User.id.in_(ids)) if ids is not None else q.where(agg.c.played > 0)
    return q.subquery()


def _row(r, rank: int | None) -> dict:
    played, wins, points = int(r.played), int(r.wins), int(r.points)
    return {'rank': rank, 'id': r.id, 'name': r.name, 'avatar': r.avatar, 'points': points, 'wins': wins,
            'played': played, 'win_rate': round(wins / played, 4) if played else 0.0,
            'league_key': league_of(points)['key']}


def _rank_of(db: Session, b, r) -> int:
    better = or_(b.c.points > r.points,
                 and_(b.c.points == r.points, b.c.wins > r.wins),
                 and_(b.c.points == r.points, b.c.wins == r.wins, b.c.lname < r.lname),
                 and_(b.c.points == r.points, b.c.wins == r.wins, b.c.lname == r.lname, b.c.id < r.id))
    return db.scalar(select(func.count()).select_from(b).where(better)) + 1


def rank_users(db: Session, game_id: str, ids: list[int] | None, me_id: int | None, limit: int = 50) -> dict:
    """Ranking de un juego: `ids=None` = mundial (solo quien ha jugado); lista = solo esos usuarios."""
    b = _board(game_id, ids)
    order = (b.c.points.desc(), b.c.wins.desc(), b.c.lname, b.c.id)
    top = db.execute(select(b).order_by(*order).limit(limit)).all()
    total = db.scalar(select(func.count()).select_from(b))
    rows = [_row(r, i + 1) for i, r in enumerate(top)]
    me = None
    if me_id is not None:
        mine = db.execute(select(b).where(b.c.id == me_id)).first()
        if mine is not None:
            me = _row(mine, _rank_of(db, b, mine))
        elif ids is None:
            u = db.get(User, me_id)
            if u is not None:  # aún no juega: aparece sin posición
                me = {'rank': None, 'id': u.id, 'name': u.display_name, 'avatar': u.avatar, 'points': 0, 'wins': 0,
                      'played': 0, 'win_rate': 0.0, 'league_key': league_of(0)['key']}
    return {'rows': rows, 'me': me, 'total': total}


def user_stats(db: Session, user_id: int, game_id: str = DEFAULT_GAME) -> dict:
    """Estadísticas de un usuario + rank mundial + liga (misma fuente que el ranking)."""
    b = _board(game_id, [user_id])
    r = db.execute(select(b)).first()
    played, wins, points, best = (int(r.played), int(r.wins), int(r.points), int(r.best_stake)) if r else (0, 0, 0, 0)
    rank_world = None
    if played:
        w = _board(game_id, None)
        mine = db.execute(select(w).where(w.c.id == user_id)).first()
        rank_world = _rank_of(db, w, mine) if mine is not None else None
    return {'played': played, 'wins': wins, 'points': points, 'win_rate': round(wins / played, 4) if played else 0.0,
            'best_stake': best, 'rank_world': rank_world, 'league': league_of(points)}


@router.get('/ranking')
def ranking(user: Annotated[User, Depends(get_current_user)], db: Annotated[Session, Depends(get_db)],
            game: Annotated[str, Query(max_length=32)] = DEFAULT_GAME,
            scope: Annotated[str, Query(pattern='^(world|friends)$')] = 'world',
            limit: Annotated[int, Query(ge=1, le=100)] = 50):
    if game not in game_ids():
        raise HTTPException(404, 'Juego desconocido')
    me_id = user.id if user is not None else None
    ids = None
    if scope == 'friends':
        ids = [me_id, *friend_ids(db, me_id)] if me_id is not None else []
    return rank_users(db, game, ids, me_id, limit)

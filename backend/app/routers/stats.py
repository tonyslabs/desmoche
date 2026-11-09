from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..db import get_db
from ..models import Game, GamePlayer, User

router = APIRouter()


@router.get("/ranking")
def ranking(_: Annotated[User, Depends(get_current_user)], db: Annotated[Session, Depends(get_db)]):
    """Victorias y partidas jugadas de cada amigo (solo partidas terminadas)."""
    played = (select(GamePlayer.user_id, func.count().label("played"))
              .join(Game, Game.id == GamePlayer.game_id).where(Game.status == "finished")
              .group_by(GamePlayer.user_id).subquery())
    wins = (select(Game.winner_id.label("uid"), func.count().label("wins"), func.sum(Game.stake).label("points"))
            .where(Game.status == "finished", Game.winner_id.is_not(None))
            .group_by(Game.winner_id).subquery())
    rows = db.execute(
        select(User.id, User.display_name, func.coalesce(wins.c.wins, 0), func.coalesce(played.c.played, 0),
               func.coalesce(wins.c.points, 0))
        .join(played, played.c.user_id == User.id, isouter=True)
        .join(wins, wins.c.uid == User.id, isouter=True)
        .order_by(func.coalesce(wins.c.points, 0).desc(), func.coalesce(wins.c.wins, 0).desc(), User.display_name)).all()
    return [{"id": r[0], "name": r[1], "wins": r[2], "played": r[3], "points": int(r[4])} for r in rows]

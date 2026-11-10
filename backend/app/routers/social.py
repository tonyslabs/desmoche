"""Perfil, amigos, búsqueda y actividad. Ninguna respuesta incluye email ni hashes: solo UserCard/ProfileOut."""
import re
import unicodedata
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..auth import LoginLimiter, get_current_user
from ..db import get_db
from ..games_registry import DEFAULT_GAME, game_ids
from ..models import Friendship, Game, GamePlayer, User
from .stats import friend_ids, user_stats

router = APIRouter()
Db = Annotated[Session, Depends(get_db)]
Me = Annotated[User, Depends(get_current_user)]

# Límites de ritmo por usuario (ventana deslizante en memoria; cada intento cuenta)
search_limiter = LoginLimiter(limit=30, window=60)
friend_limiter = LoginLimiter(limit=30, window=3600)


def _throttle(limiter: LoginLimiter, user_id: int):
    limiter.check(user_id)
    limiter.fail(user_id)


def clean_text(value: str) -> str:
    """Quita caracteres de control (incluye saltos de línea) y colapsa espacios."""
    value = ''.join(' ' if unicodedata.category(c).startswith('C') else c for c in value)
    return ' '.join(value.split())


class ProfilePatch(BaseModel):
    model_config = ConfigDict(extra='forbid')
    display_name: str | None = Field(default=None, max_length=80)
    bio: str | None = Field(default=None, max_length=400)
    avatar: int | None = Field(default=None, ge=0, le=7)

    @field_validator('display_name')
    @classmethod
    def _name(cls, v):
        if v is None:
            return v
        v = clean_text(v)
        if not 1 <= len(v) <= 40:
            raise ValueError('el nombre debe tener entre 1 y 40 caracteres')
        return v

    @field_validator('bio')
    @classmethod
    def _bio(cls, v):
        if v is None:
            return v
        v = clean_text(v)
        if len(v) > 200:
            raise ValueError('la bio admite máximo 200 caracteres')
        return v


def friendship_map(db: Session, viewer_id: int, ids) -> dict[int, str]:
    """Estado de amistad del que mira con cada id: self|friends|pending_out|pending_in|none."""
    ids = set(ids)
    out = {i: 'none' for i in ids}
    if ids:
        rows = db.scalars(select(Friendship).where(
            or_((Friendship.user_id == viewer_id) & Friendship.friend_id.in_(ids),
                (Friendship.friend_id == viewer_id) & Friendship.user_id.in_(ids)))).all()
        for f in rows:
            other = f.friend_id if f.user_id == viewer_id else f.user_id
            if other in out:
                out[other] = 'friends' if f.status == 'accepted' else (
                    'pending_out' if f.user_id == viewer_id else 'pending_in')
    if viewer_id in out:
        out[viewer_id] = 'self'
    return out


def cards(db: Session, viewer_id: int, users: list[User]) -> list[dict]:
    fm = friendship_map(db, viewer_id, [u.id for u in users])
    return [{'id': u.id, 'name': u.display_name, 'username': u.username, 'avatar': u.avatar,
             'friendship': fm[u.id]} for u in users]


def _users(db: Session, ids) -> dict[int, User]:
    ids = list(set(ids))
    return {u.id: u for u in db.scalars(select(User).where(User.id.in_(ids)))} if ids else {}


def _at(g: Game) -> str:
    return (g.finished_at or g.created_at).isoformat() + 'Z'


def _game_items(db: Session, viewer_id: int, games: list[Game], winner_card: bool) -> list[dict]:
    gids = [g.id for g in games]
    players: dict[int, list[int]] = {}
    if gids:
        for gid, uid in db.execute(select(GamePlayer.game_id, GamePlayer.user_id).where(
                GamePlayer.game_id.in_(gids)).order_by(GamePlayer.game_id, GamePlayer.seat)):
            players.setdefault(gid, []).append(uid)
    users = _users(db, [u for v in players.values() for u in v] + [g.winner_id for g in games if g.winner_id])
    card = {c['id']: c for c in cards(db, viewer_id, list(users.values()))}
    return [{'game': g, 'players': [card[u] for u in players.get(g.id, []) if u in card], 'card': card} for g in games]


def profile_out(db: Session, viewer: User, user: User) -> dict:
    fid = friend_ids(db, user.id)
    recent_games = db.scalars(select(Game).join(GamePlayer, GamePlayer.game_id == Game.id).where(
        GamePlayer.user_id == user.id, Game.status == 'finished')
        .order_by(func.coalesce(Game.finished_at, Game.created_at).desc(), Game.id.desc()).limit(10)).all()
    recent = [{'game_id': i['game'].game_id, 'at': _at(i['game']), 'stake': i['game'].stake,
               'won': i['game'].winner_id == user.id, 'players': i['players']}
              for i in _game_items(db, viewer.id, list(recent_games), False)]
    return {'id': user.id, 'name': user.display_name, 'username': user.username, 'bio': user.bio,
            'avatar': user.avatar, 'created_at': user.created_at.isoformat() + 'Z', 'friends_count': len(fid),
            'friendship': friendship_map(db, viewer.id, [user.id])[user.id],
            'stats': user_stats(db, user.id), 'recent': recent}


@router.get('/me/profile')
def my_profile(user: Me, db: Db):
    return profile_out(db, user, user)


@router.patch('/me/profile')
def update_profile(body: ProfilePatch, user: Me, db: Db):
    if body.display_name is not None:
        user.display_name = body.display_name
    if body.bio is not None:
        user.bio = body.bio
    if body.avatar is not None:
        user.avatar = body.avatar
    db.add(user)
    db.commit()
    return profile_out(db, user, user)


@router.get('/profiles/{user_id}')
def get_profile(user_id: int, user: Me, db: Db):
    target = db.get(User, user_id) if 0 < user_id < 2**31 else None
    if target is None:
        raise HTTPException(404, 'Perfil no encontrado')
    return profile_out(db, user, target)


@router.get('/users/search')
def search_users(user: Me, db: Db, q: Annotated[str, Query(max_length=64)] = ''):
    q = clean_text(q)
    if len(q) < 2:
        raise HTTPException(422, 'Escribe al menos 2 caracteres')
    _throttle(search_limiter, user.id)
    like = '%' + re.sub(r'([\\%_])', r'\\\1', q.lower()) + '%'
    found = db.scalars(select(User).where(
        User.id != user.id,
        or_(func.lower(User.username).like(like, escape='\\'), func.lower(User.display_name).like(like, escape='\\')))
        .order_by(func.lower(User.display_name), User.id).limit(20)).all()
    return cards(db, user.id, list(found))


def _target(db: Session, user_id: int) -> User:
    t = db.get(User, user_id) if 0 < user_id < 2**31 else None
    if t is None:
        raise HTTPException(404, 'Usuario no encontrado')
    return t


@router.get('/friends')
def list_friends(user: Me, db: Db):
    rows = db.scalars(select(Friendship).where(
        or_(Friendship.user_id == user.id, Friendship.friend_id == user.id)).order_by(Friendship.created_at.desc())
        .limit(1000)).all()
    users = _users(db, [f.friend_id if f.user_id == user.id else f.user_id for f in rows])

    def pick(pred):
        return [users[f.friend_id if f.user_id == user.id else f.user_id] for f in rows
                if pred(f) and (f.friend_id if f.user_id == user.id else f.user_id) in users]
    out = {'friends': pick(lambda f: f.status == 'accepted'),
           'incoming': pick(lambda f: f.status == 'pending' and f.friend_id == user.id),
           'outgoing': pick(lambda f: f.status == 'pending' and f.user_id == user.id)}
    out['friends'].sort(key=lambda u: (u.display_name.lower(), u.id))
    return {k: cards(db, user.id, v) for k, v in out.items()}


@router.post('/friends/{user_id}')
def request_friend(user_id: int, user: Me, db: Db):
    if user_id == user.id:
        raise HTTPException(400, 'No puedes agregarte a ti mismo')
    target = _target(db, user_id)
    _throttle(friend_limiter, user.id)
    mine = db.get(Friendship, (user.id, target.id))
    theirs = db.get(Friendship, (target.id, user.id))
    if mine is not None:
        raise HTTPException(409, 'Ya son amigos' if mine.status == 'accepted' else 'Ya enviaste una solicitud')
    if theirs is not None:
        if theirs.status == 'accepted':
            raise HTTPException(409, 'Ya son amigos')
        theirs.status = 'accepted'  # solicitud cruzada: se acepta sola
        db.commit()
        return {'friendship': 'friends'}
    db.add(Friendship(user_id=user.id, friend_id=target.id, status='pending'))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, 'Ya enviaste una solicitud') from None
    return {'friendship': 'pending_out'}


@router.post('/friends/{user_id}/accept')
def accept_friend(user_id: int, user: Me, db: Db):
    """Solo el destinatario de la solicitud puede aceptarla."""
    f = db.get(Friendship, (user_id, user.id))
    if f is None or f.status != 'pending':
        raise HTTPException(404, 'No hay solicitud pendiente de esa persona')
    f.status = 'accepted'
    db.commit()
    return {'friendship': 'friends'}


@router.delete('/friends/{user_id}', status_code=204)
def remove_friend(user_id: int, user: Me, db: Db):
    """Quitar amigo, rechazar o cancelar una solicitud: solo toca filas en las que participas."""
    rows = [f for f in (db.get(Friendship, (user.id, user_id)), db.get(Friendship, (user_id, user.id))) if f]
    if not rows:
        raise HTTPException(404, 'No hay relación con esa persona')
    for f in rows:
        db.delete(f)
    db.commit()
    return Response(status_code=204)


@router.get('/feed')
def feed(user: Me, db: Db, game: Annotated[str, Query(max_length=32)] = DEFAULT_GAME,
         limit: Annotated[int, Query(ge=1, le=100)] = 30):
    if game not in game_ids():
        raise HTTPException(404, 'Juego desconocido')
    ids = [user.id, *friend_ids(db, user.id)]
    games = db.scalars(select(Game).where(
        Game.status == 'finished', Game.game_id == game, Game.winner_id.in_(ids))
        .order_by(func.coalesce(Game.finished_at, Game.created_at).desc(), Game.id.desc()).limit(limit)).all()
    return [{'id': i['game'].id, 'game_id': i['game'].game_id, 'at': _at(i['game']), 'stake': i['game'].stake,
             'winner': i['card'][i['game'].winner_id], 'players': i['players']}
            for i in _game_items(db, user.id, list(games), True)]

import random
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import JSON, Boolean, CheckConstraint, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def random_avatar() -> int:
    """Avatar inicial (0-7): se sortea una vez al crear la cuenta y queda guardado."""
    return random.randrange(8)


class User(Base):
    __tablename__ = 'users'
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True)
    display_name: Mapped[str] = mapped_column(String(100))
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)  # None = solo entra por Google
    email: Mapped[str | None] = mapped_column(String(255), unique=True, nullable=True)
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False)
    bio: Mapped[str] = mapped_column(String(200), default='', server_default='')
    avatar: Mapped[int] = mapped_column(Integer, default=random_avatar, server_default='0')  # 0-7
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Friendship(Base):
    """Solicitud/amistad. user_id = quien solicita; al aceptarse pasa a 'accepted' (una sola fila por pareja)."""
    __tablename__ = 'friendships'
    __table_args__ = (CheckConstraint('user_id <> friend_id', name='ck_friendships_not_self'),)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), primary_key=True)
    friend_id: Mapped[int] = mapped_column(ForeignKey('users.id'), primary_key=True, index=True)
    status: Mapped[str] = mapped_column(String(16), default='pending')  # pending | accepted
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class OAuthIdentity(Base):
    """Cuenta de Google enlazada a un usuario."""
    __tablename__ = 'oauth_identities'
    __table_args__ = (UniqueConstraint('provider', 'subject', name='uq_oauth_provider_subject'),)
    id: Mapped[int] = mapped_column(primary_key=True)
    provider: Mapped[str] = mapped_column(String(16))
    subject: Mapped[str] = mapped_column(String(128))
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class AllowedEmail(Base):
    """Lista de correos de amigos autorizados a crear cuenta (la mesa es cerrada)."""
    __tablename__ = 'allowed_emails'
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class LoginCode(Base):
    """Código de un solo uso con el que la app canjea el login social por sus tokens."""
    __tablename__ = 'login_codes'
    id: Mapped[int] = mapped_column(primary_key=True)
    code_hash: Mapped[str] = mapped_column(String(64), unique=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    used: Mapped[bool] = mapped_column(Boolean, default=False)


class RefreshToken(Base):
    __tablename__ = 'refresh_tokens'
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)


class Game(Base):
    __tablename__ = 'games'
    id: Mapped[int] = mapped_column(primary_key=True)
    game_id: Mapped[str] = mapped_column(String(32), default='desmoche', server_default='desmoche', index=True)
    code: Mapped[str] = mapped_column(String(10), index=True)
    status: Mapped[str] = mapped_column(String(24), default='waiting', index=True)
    rules_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    stake: Mapped[int] = mapped_column(Integer, default=1, server_default='1')  # 1, o 2/4/… si "iba doble"
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime)
    winner_id: Mapped[int | None] = mapped_column(ForeignKey('users.id'))


class GamePlayer(Base):
    __tablename__ = 'game_players'
    __table_args__ = (UniqueConstraint('game_id', 'seat', name='uq_game_players_seat'),)
    game_id: Mapped[int] = mapped_column(ForeignKey('games.id'), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), primary_key=True, index=True)
    seat: Mapped[int] = mapped_column(Integer)
    score: Mapped[int] = mapped_column(Integer, default=0)


class Move(Base):
    __tablename__ = 'moves'
    __table_args__ = (UniqueConstraint('game_id', 'seq', name='uq_moves_game_seq'),)
    id: Mapped[int] = mapped_column(primary_key=True)
    game_id: Mapped[int] = mapped_column(ForeignKey('games.id'))
    seq: Mapped[int] = mapped_column(Integer)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), index=True)
    action: Mapped[str] = mapped_column(String(64))
    payload_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

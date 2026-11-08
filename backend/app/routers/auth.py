import secrets
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..auth import (get_current_user, hash_refresh, issue_tokens, login_limiter,
                    password_hasher, unauthorized, verify_password)
from ..config import Settings
from ..db import get_db
from ..models import Invite, RefreshToken, User, utcnow

router = APIRouter()
Db = Annotated[Session, Depends(get_db)]


class LoginBody(BaseModel):
    username: str = Field(min_length=1, max_length=64, pattern=r'^[a-zA-Z0-9_]+$')
    password: str = Field(min_length=1, max_length=1024)

    @field_validator('username')
    @classmethod
    def normalize_username(cls, value):
        return value.lower()


class RegisterBody(LoginBody):
    invite_code: str = Field(min_length=10, max_length=10)
    display_name: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=8, max_length=1024)


class RefreshBody(BaseModel):
    refresh_token: str = Field(min_length=1, max_length=256)


class PublicUser(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: str
    display_name: str
    is_admin: bool


@router.post('/auth/register', response_model=PublicUser, status_code=201)
def register(body: RegisterBody, db: Db):
    invite = db.scalar(select(Invite).where(Invite.code == body.invite_code,
                                           Invite.used_by.is_(None), Invite.expires_at > utcnow()))
    if invite is None:
        raise HTTPException(400, 'Invitación inválida o vencida')
    user = User(username=body.username, display_name=body.display_name,
                password_hash=password_hasher.hash(body.password))
    try:
        db.add(user)
        db.flush()
        claimed = db.execute(update(Invite).where(
            Invite.id == invite.id, Invite.used_by.is_(None), Invite.expires_at > utcnow()
        ).values(used_by=user.id))
        if claimed.rowcount != 1:
            db.rollback()
            raise HTTPException(400, 'Invitación inválida o vencida')
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, 'Usuario no disponible') from None
    return user


@router.post('/auth/login')
def login(body: LoginBody, request: Request, db: Db):
    key = (request.client.host if request.client else 'unknown', body.username)
    login_limiter.check(key)
    user = db.scalar(select(User).where(User.username == body.username))
    if not verify_password(body.password, user.password_hash if user else None):
        login_limiter.fail(key)
        raise unauthorized()
    login_limiter.clear(key)
    tokens = issue_tokens(db, user)
    db.commit()
    return tokens


@router.post('/auth/refresh')
def refresh(body: RefreshBody, db: Db):
    token = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_refresh(body.refresh_token)))
    if token is None:
        raise unauthorized()
    claimed = db.execute(update(RefreshToken).where(
        RefreshToken.id == token.id, RefreshToken.revoked.is_(False),
        RefreshToken.expires_at > utcnow()).values(revoked=True))
    if claimed.rowcount != 1:
        db.rollback()
        raise unauthorized()
    user = db.get(User, token.user_id)
    if user is None:
        db.rollback()
        raise unauthorized()
    tokens = issue_tokens(db, user)
    db.commit()
    return tokens


@router.post('/auth/logout', status_code=204)
def logout(body: RefreshBody, db: Db):
    db.execute(update(RefreshToken).where(
        RefreshToken.token_hash == hash_refresh(body.refresh_token)).values(revoked=True))
    db.commit()
    return Response(status_code=204)


@router.get('/auth/me', response_model=PublicUser)
def me(user: Annotated[User, Depends(get_current_user)]):
    return user


@router.post('/admin/invites', status_code=201)
def create_invite(db: Db, x_admin_token: Annotated[str | None, Header()] = None):
    if not secrets.compare_digest((x_admin_token or '').encode(), Settings().ADMIN_TOKEN.encode()):
        raise HTTPException(403, 'Acceso denegado')
    for _ in range(5):
        code = ''.join(secrets.choice('ABCDEFGHJKMNPQRSTUVWXYZ23456789') for _ in range(10))
        invite = Invite(code=code, expires_at=utcnow() + timedelta(days=7))
        db.add(invite)
        try:
            db.commit()
            return {'code': code, 'expires_at': invite.expires_at}
        except IntegrityError:
            db.rollback()
    raise HTTPException(503, 'No se pudo crear la invitación')

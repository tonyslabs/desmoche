from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from ..auth import get_current_user, hash_refresh, issue_tokens, login_limiter, unauthorized, verify_password
from ..db import get_db
from ..models import RefreshToken, User, utcnow

router = APIRouter()
Db = Annotated[Session, Depends(get_db)]


class LoginBody(BaseModel):
    username: str = Field(min_length=1, max_length=64, pattern=r'^[a-zA-Z0-9_]+$')
    password: str = Field(min_length=1, max_length=1024)

    @field_validator('username')
    @classmethod
    def normalize_username(cls, value):
        return value.lower()


class RefreshBody(BaseModel):
    refresh_token: str = Field(min_length=1, max_length=256)


class PublicUser(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: str
    display_name: str
    is_admin: bool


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

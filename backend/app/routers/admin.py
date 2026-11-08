"""Administración mínima: quién puede crear cuenta. Protegido con el token de admin."""
import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import Settings
from ..db import get_db
from ..models import AllowedEmail

router = APIRouter(prefix='/admin')
Db = Annotated[Session, Depends(get_db)]


def require_admin(x_admin_token: Annotated[str | None, Header()] = None) -> None:
    if not secrets.compare_digest((x_admin_token or '').encode(), Settings().ADMIN_TOKEN.encode()):
        raise HTTPException(403, 'Acceso denegado')


class EmailBody(BaseModel):
    email: str = Field(min_length=3, max_length=255, pattern=r'^[^@\s]+@[^@\s]+\.[^@\s]+$')


@router.post('/allowed-emails', status_code=201, dependencies=[Depends(require_admin)])
def allow_email(body: EmailBody, db: Db):
    email = body.email.strip().lower()
    db.add(AllowedEmail(email=email))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()  # ya estaba: idempotente
    return {'email': email}


@router.get('/allowed-emails', dependencies=[Depends(require_admin)])
def list_allowed(db: Db):
    return [r.email for r in db.scalars(select(AllowedEmail).order_by(AllowedEmail.email))]


@router.delete('/allowed-emails/{email}', status_code=204, dependencies=[Depends(require_admin)])
def disallow_email(email: str, db: Db):
    db.execute(delete(AllowedEmail).where(AllowedEmail.email == email.strip().lower()))
    db.commit()

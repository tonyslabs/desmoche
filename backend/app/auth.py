import hashlib
import secrets
import time
from collections import deque
from datetime import datetime, timedelta, timezone
from threading import Lock

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import Settings
from .db import get_db
from .models import RefreshToken, User, utcnow

password_hasher = PasswordHasher()
_dummy_hash = password_hasher.hash(secrets.token_urlsafe(32))
bearer = HTTPBearer(auto_error=False)


def unauthorized():
    return HTTPException(401, 'Credenciales inválidas', headers={'WWW-Authenticate': 'Bearer'})


def hash_refresh(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def verify_password(password: str, password_hash: str | None) -> bool:
    try:
        valid = password_hasher.verify(password_hash or _dummy_hash, password)
        return valid and password_hash is not None
    except (VerificationError, InvalidHashError):
        return False


def decode_access_token(token: str) -> dict:
    try:
        payload = jwt.decode(token, Settings().JWT_SECRET, algorithms=['HS256'],
                             options={'require': ['sub', 'exp', 'iat', 'type']})
        if payload['type'] != 'access' or not isinstance(payload['sub'], str) or not payload['sub'].isdigit():
            raise ValueError('Invalid subject or token type')
        return payload
    except (jwt.InvalidTokenError, ValueError):
        raise unauthorized() from None


def get_current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
                     db: Session = Depends(get_db)) -> User:
    if credentials is None:
        raise unauthorized()
    user = db.get(User, int(decode_access_token(credentials.credentials)['sub']))
    if user is None:
        raise unauthorized()
    return user


def issue_tokens(db: Session, user: User) -> dict:
    settings = Settings()
    now = datetime.now(timezone.utc)
    access = jwt.encode({'sub': str(user.id), 'type': 'access', 'iat': now,
                         'exp': now + timedelta(minutes=settings.ACCESS_TTL_MIN)},
                        settings.JWT_SECRET, algorithm='HS256')
    refresh = secrets.token_urlsafe(48)
    db.add(RefreshToken(user_id=user.id, token_hash=hash_refresh(refresh),
                        expires_at=utcnow() + timedelta(days=settings.REFRESH_TTL_DAYS)))
    return {'access_token': access, 'refresh_token': refresh, 'token_type': 'bearer',
            'expires_in': settings.ACCESS_TTL_MIN * 60}


def client_ip(request) -> str:
    """IP del cliente; detrás de Cloudflare solo se confía en las cabeceras si TRUST_PROXY_HEADERS está activo."""
    if Settings().TRUST_PROXY_HEADERS:
        for header in ('cf-connecting-ip', 'x-forwarded-for'):
            value = request.headers.get(header)
            if value:
                return value.split(',')[0].strip()
    return request.client.host if request.client else 'unknown'


class LoginLimiter:
    """Ventana deslizante en memoria: `limit` eventos por `window` segundos y clave."""

    def __init__(self, limit: int = 5, window: int = 300):
        self.limit, self.window = limit, window
        self.failures = {}
        self.lock = Lock()

    def check(self, key):
        now = time.monotonic()
        with self.lock:
            for old_key in list(self.failures):
                stamps = self.failures[old_key]
                while stamps and stamps[0] <= now - self.window:
                    stamps.popleft()
                if not stamps:
                    del self.failures[old_key]
            if len(self.failures.get(key, ())) >= self.limit:
                raise HTTPException(429, 'Demasiados intentos', headers={'Retry-After': str(self.window)})

    def fail(self, key):
        with self.lock:
            self.failures.setdefault(key, deque()).append(time.monotonic())

    def clear(self, key):
        with self.lock:
            self.failures.pop(key, None)


login_limiter = LoginLimiter()
register_limiter = LoginLimiter(limit=5, window=3600)  # 5 cuentas nuevas por hora y por IP

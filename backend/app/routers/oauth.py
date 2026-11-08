"""Login con Google y Facebook (flujo de código en el servidor).

1. La app abre  GET /auth/{provider}/start?redirect=<url de la app>  (navegador / pestaña del sistema).
2. El proveedor devuelve al usuario a  /auth/{provider}/callback  con un `code`.
3. El servidor canjea el code con su client secret, lee el perfil, crea o encuentra al usuario
   (solo si su correo está en la lista de amigos) y redirige a la app con un código de un solo uso.
4. La app canjea ese código en  POST /auth/exchange  por sus tokens.

Así el client secret nunca sale del servidor y el mismo flujo vale para web, Android y escritorio.
"""
import hashlib
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated
from urllib.parse import urlencode

import httpx
import jwt
from fastapi import APIRouter, Cookie, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..auth import issue_tokens, unauthorized
from ..config import Settings
from ..db import get_db
from ..models import AllowedEmail, LoginCode, OAuthIdentity, User, utcnow

router = APIRouter()
Db = Annotated[Session, Depends(get_db)]

PROVIDERS = {
    'google': {
        'authorize': 'https://accounts.google.com/o/oauth2/v2/auth',
        'token': 'https://oauth2.googleapis.com/token',
        'userinfo': 'https://openidconnect.googleapis.com/v1/userinfo',
        'scope': 'openid email profile',
    },
    'facebook': {  # sin número de versión: Graph usa la versión por defecto de la app
        'authorize': 'https://www.facebook.com/dialog/oauth',
        'token': 'https://graph.facebook.com/oauth/access_token',
        'userinfo': 'https://graph.facebook.com/me',
        'scope': 'public_profile,email',
    },
}
NONCE_COOKIE = 'desmoche_oauth_nonce'
STATE_TTL = 600
CODE_TTL = 60


def http_client() -> httpx.Client:
    return httpx.Client(timeout=10)


def _creds(provider: str) -> tuple[str, str]:
    s = Settings()
    cid, secret = (s.GOOGLE_CLIENT_ID, s.GOOGLE_CLIENT_SECRET) if provider == 'google' else (s.FACEBOOK_APP_ID, s.FACEBOOK_APP_SECRET)
    if not cid or not secret:
        raise HTTPException(501, f'{provider} no está configurado')
    return cid, secret


def _redirect_uri(provider: str) -> str:
    return f"{Settings().PUBLIC_API_URL.rstrip('/')}/auth/{provider}/callback"


def _check_provider(provider: str) -> None:
    if provider not in PROVIDERS:
        raise HTTPException(404, 'proveedor desconocido')


def _back(redirect: str, **params: str) -> RedirectResponse:
    sep = '&' if '?' in redirect else '?'
    resp = RedirectResponse(redirect + sep + urlencode(params), status_code=302)
    resp.delete_cookie(NONCE_COOKIE)
    return resp


@router.get('/auth/providers')
def providers():
    s = Settings()
    return {'google': bool(s.GOOGLE_CLIENT_ID and s.GOOGLE_CLIENT_SECRET),
            'facebook': bool(s.FACEBOOK_APP_ID and s.FACEBOOK_APP_SECRET)}


@router.get('/auth/{provider}/start')
def start(provider: str, redirect: str, request: Request):
    _check_provider(provider)
    cid, _ = _creds(provider)
    if redirect not in Settings().APP_REDIRECTS:
        raise HTTPException(400, 'redirect no permitido')
    nonce = secrets.token_urlsafe(16)
    now = datetime.now(timezone.utc)
    state = jwt.encode({'typ': 'oauth_state', 'p': provider, 'r': redirect, 'n': nonce,
                        'iat': now, 'exp': now + timedelta(seconds=STATE_TTL)},
                       Settings().JWT_SECRET, algorithm='HS256')
    cfg = PROVIDERS[provider]
    params = {'client_id': cid, 'redirect_uri': _redirect_uri(provider), 'response_type': 'code',
              'scope': cfg['scope'], 'state': state}
    if provider == 'google':
        params['prompt'] = 'select_account'
    resp = RedirectResponse(cfg['authorize'] + '?' + urlencode(params), status_code=302)
    # la cookie liga el inicio y el final del flujo al mismo navegador (evita login CSRF)
    resp.set_cookie(NONCE_COOKIE, nonce, max_age=STATE_TTL, httponly=True, samesite='lax',
                    secure=Settings().PUBLIC_API_URL.startswith('https'))
    return resp


def _profile(provider: str, code: str) -> dict:
    """Canjea el code y devuelve {subject, name, email, verified}."""
    cid, secret = _creds(provider)
    cfg = PROVIDERS[provider]
    with http_client() as c:
        if provider == 'google':
            tok = c.post(cfg['token'], data={'grant_type': 'authorization_code', 'code': code, 'client_id': cid,
                                             'client_secret': secret, 'redirect_uri': _redirect_uri(provider)})
        else:
            tok = c.get(cfg['token'], params={'client_id': cid, 'client_secret': secret, 'code': code,
                                              'redirect_uri': _redirect_uri(provider)})
        tok.raise_for_status()
        access = tok.json()['access_token']
        if provider == 'google':
            info = c.get(cfg['userinfo'], headers={'Authorization': f'Bearer {access}'})
        else:
            info = c.get(cfg['userinfo'], params={'fields': 'id,name,email', 'access_token': access})
        info.raise_for_status()
        d = info.json()
    if provider == 'google':
        return {'subject': str(d['sub']), 'name': d.get('name') or '', 'email': (d.get('email') or '').lower(),
                'verified': bool(d.get('email_verified'))}
    return {'subject': str(d['id']), 'name': d.get('name') or '', 'email': (d.get('email') or '').lower(),
            'verified': bool(d.get('email'))}  # Facebook solo devuelve correos ya verificados


def _username_for(db: Session, email: str, name: str) -> str:
    base = re.sub(r'[^a-z0-9_]', '', (email.split('@')[0] if email else name).lower())[:24] or 'amigo'
    candidate = base
    while db.scalar(select(User.id).where(User.username == candidate)) is not None:
        candidate = f'{base}{secrets.randbelow(9000) + 1000}'
    return candidate


def _resolve_user(db: Session, provider: str, prof: dict) -> User:
    """Identidad conocida -> su usuario. Si no: solo se crea cuenta si el correo está autorizado."""
    ident = db.scalar(select(OAuthIdentity).where(OAuthIdentity.provider == provider,
                                                   OAuthIdentity.subject == prof['subject']))
    if ident:
        return db.get(User, ident.user_id)
    email = prof['email']
    if not email or not prof['verified']:
        raise PermissionError('sin_correo')
    if db.scalar(select(AllowedEmail.id).where(AllowedEmail.email == email)) is None:
        raise PermissionError('no_autorizado')
    user = db.scalar(select(User).where(User.email == email))  # mismo amigo entrando con el otro proveedor
    if user is None:
        user = User(username=_username_for(db, email, prof['name']), display_name=(prof['name'] or email.split('@')[0])[:100],
                    email=email, password_hash=None)
        db.add(user)
        db.flush()
    db.add(OAuthIdentity(provider=provider, subject=prof['subject'], user_id=user.id))
    return user


@router.get('/auth/{provider}/callback')
def callback(provider: str, db: Db, request: Request, state: str = '', code: str = '', error: str = '',
             nonce: Annotated[str | None, Cookie(alias=NONCE_COOKIE)] = None):
    _check_provider(provider)
    try:
        st = jwt.decode(state, Settings().JWT_SECRET, algorithms=['HS256'], options={'require': ['exp', 'typ', 'p', 'r', 'n']})
    except jwt.InvalidTokenError:
        raise HTTPException(400, 'estado inválido o vencido') from None
    if st['typ'] != 'oauth_state' or st['p'] != provider or st['r'] not in Settings().APP_REDIRECTS:
        raise HTTPException(400, 'estado inválido')
    redirect = st['r']
    if not nonce or not secrets.compare_digest(nonce, st['n']):
        return _back(redirect, error='sesion')  # inicio y final en navegadores distintos
    if error or not code:
        return _back(redirect, error='cancelado')
    try:
        prof = _profile(provider, code)
        user = _resolve_user(db, provider, prof)
    except PermissionError as e:
        db.rollback()
        return _back(redirect, error=str(e))
    except (httpx.HTTPError, KeyError, ValueError):
        db.rollback()
        return _back(redirect, error='proveedor')
    except IntegrityError:  # dos logins simultáneos creando el mismo usuario
        db.rollback()
        return _back(redirect, error='reintenta')
    raw = secrets.token_urlsafe(32)
    db.add(LoginCode(code_hash=hashlib.sha256(raw.encode()).hexdigest(), user_id=user.id,
                     expires_at=utcnow() + timedelta(seconds=CODE_TTL)))
    db.commit()
    return _back(redirect, code=raw)


class ExchangeBody(BaseModel):
    code: str = Field(min_length=20, max_length=128)


@router.post('/auth/exchange')
def exchange(body: ExchangeBody, db: Db):
    h = hashlib.sha256(body.code.encode()).hexdigest()
    row = db.scalar(select(LoginCode).where(LoginCode.code_hash == h))
    if row is None:
        raise unauthorized()
    claimed = db.execute(update(LoginCode).where(LoginCode.id == row.id, LoginCode.used.is_(False),
                                                 LoginCode.expires_at > utcnow()).values(used=True))
    if claimed.rowcount != 1:
        db.rollback()
        raise unauthorized()
    user = db.get(User, row.user_id)
    if user is None:
        db.rollback()
        raise unauthorized()
    tokens = issue_tokens(db, user)
    db.commit()
    return tokens

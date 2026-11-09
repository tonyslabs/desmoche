import os
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

TEST_ENV = {
    'DATABASE_URL': 'sqlite://',
    'JWT_SECRET': 'test-jwt-secret-independent-32-characters',
    'ADMIN_TOKEN': 'test-admin-secret-independent-32-characters',
    'GOOGLE_CLIENT_ID': 'gid', 'GOOGLE_CLIENT_SECRET': 'gsecret',
    'PUBLIC_API_URL': 'https://api.example.test',
    'APP_REDIRECTS': '["http://localhost:8081/", "desmoche://auth"]',
}
with patch.dict(os.environ, TEST_ENV):
    from app.auth import decode_access_token
    from app.db import Base, get_db
    from app.models import AllowedEmail, LoginCode, OAuthIdentity, User, utcnow
    from app.routers import oauth
    from app.routers.auth import router as auth_router

WEB = 'http://localhost:8081/'
PROFILE = {'google': {'sub': 'g-123', 'name': 'Ana Pérez', 'email': 'Ana@Gmail.com', 'email_verified': True}}


@pytest.fixture
def client(monkeypatch):
    for k, v in TEST_ENV.items():
        monkeypatch.setenv(k, v)
    engine = create_engine('sqlite://', connect_args={'check_same_thread': False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine, expire_on_commit=False)
    app = FastAPI()
    app.include_router(oauth.router); app.include_router(auth_router)

    def override_db():
        with sessions() as db:
            yield db
    app.dependency_overrides[get_db] = override_db
    seen = {}

    def provider_handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        seen.setdefault('calls', []).append(url)
        if request.url.path in ('/token', '/oauth/access_token'):  # canje del code
            return httpx.Response(200, json={'access_token': 'tok'})
        return httpx.Response(200, json=seen.get('profile') or PROFILE['google'])

    monkeypatch.setattr(oauth, 'http_client', lambda: httpx.Client(transport=httpx.MockTransport(provider_handler)))
    with TestClient(app, base_url='https://testserver', follow_redirects=False) as c:
        c.sessions, c.seen = sessions, seen
        yield c


def allow(client, *emails):
    with client.sessions() as db:
        db.add_all(AllowedEmail(email=e) for e in emails); db.commit()


def begin(client, provider='google', redirect=WEB):
    r = client.get(f'/auth/{provider}/start', params={'redirect': redirect})
    assert r.status_code == 302
    q = parse_qs(urlparse(r.headers['location']).query)
    return r, q


def finish(client, provider, state, code='abc'):
    return client.get(f'/auth/{provider}/callback', params={'code': code, 'state': state})


def result(resp):
    return {k: v[0] for k, v in parse_qs(urlparse(resp.headers['location']).query).items()}


def test_providers_flags(client, monkeypatch):
    assert client.get('/auth/providers').json() == {'google': True}
    monkeypatch.setenv('GOOGLE_CLIENT_SECRET', '')
    assert client.get('/auth/providers').json() == {'google': False}


def test_start_builds_provider_url_and_rejects_bad_redirect(client):
    r, q = begin(client)
    assert r.headers['location'].startswith('https://accounts.google.com/o/oauth2/v2/auth?')
    assert q['client_id'] == ['gid'] and q['redirect_uri'] == ['https://api.example.test/auth/google/callback']
    assert 'openid' in q['scope'][0] and 'desmoche_oauth_nonce' in r.headers['set-cookie']
    assert client.get('/auth/google/start', params={'redirect': 'https://evil.test/'}).status_code == 400
    assert client.get('/auth/google/start', params={'redirect': 'http://localhost:8081/x'}).status_code == 400
    assert client.get('/auth/facebook/start', params={'redirect': WEB}).status_code == 404  # descartado
    assert client.get('/auth/twitter/start', params={'redirect': WEB}).status_code == 404


def test_unconfigured_provider_is_501(client, monkeypatch):
    monkeypatch.setenv('GOOGLE_CLIENT_ID', '')
    assert client.get('/auth/google/start', params={'redirect': WEB}).status_code == 501


def test_full_login_creates_user_and_exchange(client):
    provider, email = 'google', 'ana@gmail.com'
    allow(client, email)
    _, q = begin(client, provider)
    resp = finish(client, provider, q['state'][0])
    out = result(resp)
    assert resp.headers['location'].startswith(WEB + '?') and 'code' in out and 'error' not in out
    tokens = client.post('/auth/exchange', json={'code': out['code']})
    assert tokens.status_code == 200
    me = client.get('/auth/me', headers={'Authorization': 'Bearer ' + tokens.json()['access_token']}).json()
    assert me['display_name'] == 'Ana Pérez' and me['username'] == 'ana'
    with client.sessions() as db:
        u = db.scalar(select(User))
        assert u.email == email and u.password_hash is None
        assert db.scalar(select(OAuthIdentity)).provider == provider
    # el código es de un solo uso
    assert client.post('/auth/exchange', json={'code': out['code']}).status_code == 401


def test_open_registration_accepts_any_google_account(client):
    _, q = begin(client)  # OPEN_REGISTRATION=true por defecto: no hace falta estar en ninguna lista
    out = result(finish(client, 'google', q['state'][0]))
    assert 'code' in out and 'error' not in out
    with client.sessions() as db:
        assert db.scalar(select(User)).email == 'ana@gmail.com'


def test_closed_registration_requires_allowlist(client, monkeypatch):
    monkeypatch.setenv('OPEN_REGISTRATION', 'false')
    _, q = begin(client)
    out = result(finish(client, 'google', q['state'][0]))
    assert out == {'error': 'no_autorizado'}
    with client.sessions() as db:
        assert db.scalar(select(User)) is None and db.scalar(select(LoginCode)) is None


def test_unverified_or_missing_email_is_rejected(client):
    allow(client, 'ana@gmail.com')
    client.seen['profile'] = {'sub': 'g-1', 'name': 'X', 'email': 'ana@gmail.com', 'email_verified': False}
    _, q = begin(client)
    assert result(finish(client, 'google', q['state'][0])) == {'error': 'sin_correo'}
    client.seen['profile'] = {'sub': 'g-9', 'name': 'Sin correo'}
    _, q = begin(client)
    assert result(finish(client, 'google', q['state'][0])) == {'error': 'sin_correo'}


def test_returning_user_does_not_duplicate_and_links_existing_email(client):
    allow(client, 'ana@gmail.com')
    _, q = begin(client); finish(client, 'google', q['state'][0])
    _, q = begin(client); assert 'code' in result(finish(client, 'google', q['state'][0]))  # vuelve a entrar
    # cuenta preexistente con ese correo (p. ej. creada antes con contraseña): se enlaza, no se duplica
    with client.sessions() as db:
        db.query(OAuthIdentity).delete(); db.commit()
    _, q = begin(client); assert 'code' in result(finish(client, 'google', q['state'][0]))
    with client.sessions() as db:
        assert len(db.scalars(select(User)).all()) == 1 and len(db.scalars(select(OAuthIdentity)).all()) == 1


def test_known_identity_survives_allowlist_removal(client):
    allow(client, 'ana@gmail.com')
    _, q = begin(client); finish(client, 'google', q['state'][0])
    with client.sessions() as db:
        db.query(AllowedEmail).delete(); db.commit()
    _, q = begin(client)
    assert 'code' in result(finish(client, 'google', q['state'][0]))  # ya es amigo con cuenta


def test_state_nonce_and_cancel_checks(client):
    allow(client, 'ana@gmail.com')
    _, q = begin(client)
    state = q['state'][0]
    assert client.get('/auth/google/callback', params={'code': 'x', 'state': 'basura'}).status_code == 400
    assert client.get('/auth/facebook/callback', params={'code': 'x', 'state': state}).status_code == 404  # proveedor descartado
    client.cookies.clear()  # otro navegador: sin cookie de nonce
    assert result(finish(client, 'google', state)) == {'error': 'sesion'}
    _, q = begin(client)
    cancel = client.get('/auth/google/callback', params={'error': 'access_denied', 'state': q['state'][0]})
    assert result(cancel) == {'error': 'cancelado'}


def test_provider_failure_is_reported(client, monkeypatch):
    allow(client, 'ana@gmail.com')
    monkeypatch.setattr(oauth, 'http_client', lambda: httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(500))))
    _, q = begin(client)
    assert result(finish(client, 'google', q['state'][0])) == {'error': 'proveedor'}


def test_native_redirect_and_exchange_expiry(client):
    allow(client, 'ana@gmail.com')
    _, q = begin(client, redirect='desmoche://auth')
    resp = finish(client, 'google', q['state'][0])
    assert resp.headers['location'].startswith('desmoche://auth?code=')
    code = result(resp)['code']
    with client.sessions() as db:
        row = db.scalar(select(LoginCode)); row.expires_at = utcnow().replace(year=2000); db.commit()
    assert client.post('/auth/exchange', json={'code': code}).status_code == 401
    assert client.post('/auth/exchange', json={'code': 'x' * 30}).status_code == 401

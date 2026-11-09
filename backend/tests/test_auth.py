import os
from unittest.mock import patch
from datetime import timedelta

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
}

# Import app.db with SQLite even if the developer's .env points to MariaDB.
with patch.dict(os.environ, TEST_ENV):
    from app.auth import decode_access_token, hash_refresh, login_limiter, register_limiter
    from app.db import Base, get_db
    from app.auth import password_hasher
    from app.models import RefreshToken, User, utcnow
    from app.routers.admin import router as admin_router
    from app.routers.auth import router


@pytest.fixture
def client(monkeypatch):
    for name, value in TEST_ENV.items():
        monkeypatch.setenv(name, value)
    engine = create_engine('sqlite://', connect_args={'check_same_thread': False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine, expire_on_commit=False)
    app = FastAPI()
    app.include_router(router)
    app.include_router(admin_router)

    def override_db():
        with sessions() as db:
            yield db

    app.dependency_overrides[get_db] = override_db
    login_limiter.failures.clear(); register_limiter.failures.clear()
    with TestClient(app) as test_client:
        test_client.sessions = sessions
        yield test_client
    engine.dispose()
    login_limiter.failures.clear(); register_limiter.failures.clear()


def register(client, username='amigo'):
    """Crea un usuario con contraseña directo en la BD (el registro ahora es solo por Google)."""
    with client.sessions() as db:
        db.add(User(username=username, display_name='Amigo', password_hash=password_hasher.hash('clave-segura')))
        db.commit()


def login(client, **overrides):
    return client.post('/auth/login', json={'username': 'amigo', 'password': 'clave-segura', **overrides})


def test_login_me_and_bad_credentials(client):
    register(client)
    tokens = login(client).json()
    assert tokens['token_type'] == 'bearer'
    assert decode_access_token(tokens['access_token'])['sub'].isdigit()
    response = client.get('/auth/me', headers={'Authorization': 'Bearer ' + tokens['access_token']})
    assert response.status_code == 200 and response.json()['username'] == 'amigo'
    wrong = login(client, password='mala')
    missing = login(client, username='inexistente')
    assert wrong.status_code == missing.status_code == 401
    assert wrong.json() == missing.json()
    assert client.get('/auth/me').status_code == 401
    assert client.get('/auth/me', headers={'Authorization': 'Bearer invalid'}).status_code == 401
    assert client.get('/auth/me', headers={'Authorization': 'Bearer ' + tokens['refresh_token']}).status_code == 401


def test_refresh_rotation_and_logout(client):
    register(client)
    first = login(client).json()['refresh_token']
    response = client.post('/auth/refresh', json={'refresh_token': first})
    assert response.status_code == 200
    second = response.json()['refresh_token']
    assert first != second
    assert client.post('/auth/refresh', json={'refresh_token': first}).status_code == 401
    with client.sessions() as db:
        old = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_refresh(first)))
        assert old.revoked
        assert db.scalar(select(RefreshToken).where(RefreshToken.token_hash == second)) is None
    assert client.post('/auth/logout', json={'refresh_token': second}).status_code == 204
    assert client.post('/auth/refresh', json={'refresh_token': second}).status_code == 401
    assert client.post('/auth/refresh', json={'refresh_token': 'unknown'}).status_code == 401


def test_refresh_expired(client):
    register(client)
    token = login(client).json()['refresh_token']
    with client.sessions() as db:
        row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_refresh(token)))
        row.expires_at = utcnow() - timedelta(seconds=1)
        db.commit()
    assert client.post('/auth/refresh', json={'refresh_token': token}).status_code == 401


def test_rate_limit_and_expiry(client, monkeypatch):
    register(client)
    for _ in range(5):
        assert login(client, password='mala').status_code == 401
    assert login(client).status_code == 429
    assert login(client, username='otro').status_code == 401
    import app.auth as auth
    now = auth.time.monotonic()
    monkeypatch.setattr(auth.time, 'monotonic', lambda: now + 301)
    assert login(client).status_code == 200


def test_admin_requires_token_and_manages_allowlist(client):
    assert client.post('/admin/allowed-emails', json={'email': 'a@b.com'}).status_code == 403
    assert client.post('/admin/allowed-emails', headers={'X-Admin-Token': 'bad'}, json={'email': 'a@b.com'}).status_code == 403
    h = {'X-Admin-Token': os.environ['ADMIN_TOKEN']}
    assert client.post('/admin/allowed-emails', headers=h, json={'email': 'Amigo@Gmail.com'}).json() == {'email': 'amigo@gmail.com'}
    assert client.post('/admin/allowed-emails', headers=h, json={'email': 'amigo@gmail.com'}).status_code == 201  # idempotente
    assert client.post('/admin/allowed-emails', headers=h, json={'email': 'no-es-correo'}).status_code == 422
    assert client.get('/admin/allowed-emails', headers=h).json() == ['amigo@gmail.com']
    assert client.delete('/admin/allowed-emails/AMIGO@gmail.com', headers=h).status_code == 204
    assert client.get('/admin/allowed-emails', headers=h).json() == []


def signup(client, **overrides):
    body = {'username': 'Nuevo_Amigo', 'display_name': '  Nuevo   Amigo ', 'password': 'una-clave-larga', **overrides}
    return client.post('/auth/register', json=body)


def test_open_registration_creates_account_and_logs_in(client):
    r = signup(client)
    assert r.status_code == 201
    tokens = r.json()
    me = client.get('/auth/me', headers={'Authorization': 'Bearer ' + tokens['access_token']}).json()
    assert me['username'] == 'nuevo_amigo' and me['display_name'] == 'Nuevo Amigo'  # usuario en minúsculas, nombre normalizado
    with client.sessions() as db:
        u = db.scalar(select(User))
        assert u.email is None and u.password_hash.startswith('$argon2id$')  # sin correo: nada que suplantar
    assert login(client, username='nuevo_amigo', password='una-clave-larga').status_code == 200
    assert 'password' not in str(tokens)


def test_registration_validation_and_duplicates(client):
    assert signup(client).status_code == 201
    assert signup(client, username='NUEVO_AMIGO').status_code == 409  # mismo usuario, otra capitalización
    assert signup(client, username='ab').status_code == 422  # muy corto
    assert signup(client, username='con espacio').status_code == 422
    assert signup(client, username='x' * 25).status_code == 422
    assert signup(client, username='otro', password='corta').status_code == 422
    assert signup(client, username='otro', password='x' * 129).status_code == 422
    assert signup(client, username='otro', display_name='   ').status_code == 422
    assert signup(client, username='otro').status_code == 201


def test_registration_is_rate_limited_per_ip(client):
    for i in range(5):
        assert signup(client, username=f'amigo{i}').status_code == 201
    assert signup(client, username='amigo99').status_code == 429
    assert login(client, username='amigo0', password='una-clave-larga').status_code == 200  # el login sigue funcionando


def test_proxy_headers_only_trusted_when_enabled(client, monkeypatch):
    for i in range(5):
        signup(client, username=f'amigo{i}')
    h = {'CF-Connecting-IP': '203.0.113.9'}
    # sin confiar en el proxy se ignora la cabecera: sigue siendo la misma IP y ya está limitada
    assert client.post('/auth/register', headers=h, json={'username': 'otro', 'display_name': 'x', 'password': 'una-clave-larga'}).status_code == 429
    monkeypatch.setenv('TRUST_PROXY_HEADERS', 'true')
    assert client.post('/auth/register', headers=h, json={'username': 'otro', 'display_name': 'x', 'password': 'una-clave-larga'}).status_code == 201
    assert client.post('/auth/register', headers={'CF-Connecting-IP': '198.51.100.7, 10.0.0.1'},
                       json={'username': 'otro2', 'display_name': 'x', 'password': 'una-clave-larga'}).status_code == 201

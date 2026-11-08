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
    from app.auth import decode_access_token, hash_refresh, login_limiter
    from app.db import Base, get_db
    from app.models import Invite, RefreshToken, User, utcnow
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

    def override_db():
        with sessions() as db:
            yield db

    app.dependency_overrides[get_db] = override_db
    login_limiter.failures.clear()
    with TestClient(app) as test_client:
        test_client.sessions = sessions
        yield test_client
    engine.dispose()
    login_limiter.failures.clear()


def invitation(client):
    response = client.post('/admin/invites', headers={'X-Admin-Token': os.environ['ADMIN_TOKEN']})
    assert response.status_code == 201
    code = response.json()['code']
    assert len(code) == 10 and set(code) <= set('ABCDEFGHJKMNPQRSTUVWXYZ23456789')
    return code


def register(client, code=None, username='amigo'):
    return client.post('/auth/register', json={
        'invite_code': code or invitation(client), 'username': username,
        'display_name': 'Amigo', 'password': 'clave-segura',
    })


def login(client, **overrides):
    return client.post('/auth/login', json={'username': 'amigo', 'password': 'clave-segura', **overrides})


def test_register_and_reused_invitation(client):
    code = invitation(client)
    result = register(client, code)
    assert result.status_code == 201
    assert 'password_hash' not in result.json()
    assert register(client, code, 'otro').status_code == 400
    with client.sessions() as db:
        invite = db.scalar(select(Invite).where(Invite.code == code))
        assert invite.used_by == result.json()['id']
        assert db.get(User, invite.used_by).password_hash.startswith('$argon2id$')


def test_invalid_expired_and_duplicate_registration(client):
    assert register(client, 'AAAAAAAAAA').status_code == 400
    code = invitation(client)
    with client.sessions() as db:
        invite = db.scalar(select(Invite).where(Invite.code == code))
        invite.expires_at = utcnow() - timedelta(seconds=1)
        db.commit()
    assert register(client, code).status_code == 400
    assert register(client).status_code == 201
    other = invitation(client)
    assert register(client, other).status_code == 409
    assert register(client, other, 'otro').status_code == 201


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


def test_admin_requires_token(client):
    assert client.post('/admin/invites').status_code == 403
    assert client.post('/admin/invites', headers={'X-Admin-Token': 'bad'}).status_code == 403

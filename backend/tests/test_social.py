import os
from datetime import timedelta
from unittest.mock import patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

TEST_ENV = {
    'DATABASE_URL': 'sqlite://',
    'JWT_SECRET': 'test-jwt-secret-independent-32-characters',
    'ADMIN_TOKEN': 'test-admin-secret-independent-32-characters',
}

with patch.dict(os.environ, TEST_ENV):
    from app.auth import issue_tokens
    from app.db import Base, get_db
    from app.games_registry import router as games_router
    from app.models import Friendship, Game, GamePlayer, User, utcnow
    from app.routers.social import friend_limiter, search_limiter
    from app.routers.social import router as social_router
    from app.routers.stats import league_of
    from app.routers.stats import router as stats_router


@pytest.fixture
def client(monkeypatch):
    for k, v in TEST_ENV.items():
        monkeypatch.setenv(k, v)
    engine = create_engine('sqlite://', connect_args={'check_same_thread': False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine, expire_on_commit=False)
    app = FastAPI()
    for r in (social_router, stats_router, games_router):
        app.include_router(r)

    def override_db():
        with sessions() as db:
            yield db

    app.dependency_overrides[get_db] = override_db
    search_limiter.failures.clear(); friend_limiter.failures.clear()
    with TestClient(app) as c:
        c.sessions = sessions
        yield c
    engine.dispose()
    search_limiter.failures.clear(); friend_limiter.failures.clear()


def make_user(client, username, name=None, email=None):
    with client.sessions() as db:
        u = User(username=username, display_name=name or username.title(), password_hash='SECRETHASH', email=email)
        db.add(u)
        db.flush()
        token = issue_tokens(db, u)['access_token']
        db.commit()
        return u.id, {'Authorization': 'Bearer ' + token}


def add_game(client, winner, players, stake=1, status='finished', game_id='desmoche', ago=0):
    with client.sessions() as db:
        g = Game(code='X', status=status, stake=stake, winner_id=winner, game_id=game_id,
                 finished_at=utcnow() - timedelta(minutes=ago))
        db.add(g)
        db.flush()
        for seat, uid in enumerate(players):
            db.add(GamePlayer(game_id=g.id, user_id=uid, seat=seat))
        db.commit()


def befriend(client, a, b):
    with client.sessions() as db:
        db.add(Friendship(user_id=a, friend_id=b, status='accepted'))
        db.commit()


def test_friend_request_then_accept(client):
    a, ha = make_user(client, 'ana')
    b, hb = make_user(client, 'beto')
    assert client.post(f'/friends/{b}', headers=ha).json() == {'friendship': 'pending_out'}
    assert client.get(f'/profiles/{b}', headers=ha).json()['friendship'] == 'pending_out'
    assert client.get(f'/profiles/{a}', headers=hb).json()['friendship'] == 'pending_in'
    fl = client.get('/friends', headers=hb).json()
    assert [u['id'] for u in fl['incoming']] == [a] and fl['friends'] == []
    assert [u['id'] for u in client.get('/friends', headers=ha).json()['outgoing']] == [b]
    # quien solicita no puede aceptarse a sí mismo
    assert client.post(f'/friends/{b}/accept', headers=ha).status_code == 404
    assert client.post(f'/friends/{a}/accept', headers=hb).json() == {'friendship': 'friends'}
    for h, other in ((ha, b), (hb, a)):
        fl = client.get('/friends', headers=h).json()
        assert [u['id'] for u in fl['friends']] == [other] and fl['incoming'] == fl['outgoing'] == []
    assert client.get(f'/profiles/{b}', headers=ha).json()['friends_count'] == 1


def test_crossed_request_auto_accepts(client):
    a, ha = make_user(client, 'ana')
    b, hb = make_user(client, 'beto')
    client.post(f'/friends/{b}', headers=ha)
    assert client.post(f'/friends/{a}', headers=hb).json() == {'friendship': 'friends'}
    assert [u['id'] for u in client.get('/friends', headers=ha).json()['friends']] == [b]


def test_cannot_add_self_nor_duplicate_nor_unknown(client):
    a, ha = make_user(client, 'ana')
    b, hb = make_user(client, 'beto')
    assert client.post(f'/friends/{a}', headers=ha).status_code == 400
    assert client.post('/friends/9999', headers=ha).status_code == 404
    assert client.post(f'/friends/{b}', headers=ha).status_code == 200
    assert client.post(f'/friends/{b}', headers=ha).status_code == 409
    client.post(f'/friends/{a}/accept', headers=hb)
    assert client.post(f'/friends/{b}', headers=ha).status_code == 409
    assert client.post(f'/friends/{a}', headers=hb).status_code == 409


def test_reject_cancel_and_remove(client):
    a, ha = make_user(client, 'ana')
    b, hb = make_user(client, 'beto')
    c, hc = make_user(client, 'carla')
    client.post(f'/friends/{b}', headers=ha)
    assert client.delete(f'/friends/{a}', headers=hb).status_code == 204  # rechazar
    assert client.get('/friends', headers=hb).json()['incoming'] == []
    client.post(f'/friends/{b}', headers=ha)
    assert client.delete(f'/friends/{b}', headers=ha).status_code == 204  # cancelar
    assert client.get('/friends', headers=ha).json()['outgoing'] == []
    client.post(f'/friends/{b}', headers=ha); client.post(f'/friends/{a}/accept', headers=hb)
    assert client.delete(f'/friends/{a}', headers=hb).status_code == 204  # quitar amigo
    assert client.get('/friends', headers=ha).json()['friends'] == []
    assert client.delete(f'/friends/{b}', headers=ha).status_code == 404
    # un tercero no puede tocar la relación ajena
    client.post(f'/friends/{b}', headers=ha)
    assert client.delete(f'/friends/{a}', headers=hc).status_code == 404
    assert client.delete(f'/friends/{b}', headers=hc).status_code == 404
    assert [u['id'] for u in client.get('/friends', headers=ha).json()['outgoing']] == [b]


def test_search(client):
    me, h = make_user(client, 'mario', 'Mario Lopez')
    make_user(client, 'marta', 'Marta Ruiz')
    make_user(client, 'a_b', 'Guion')
    make_user(client, 'axb', 'Otro')
    make_user(client, 'p100', '100% nica')
    make_user(client, 'xx', 'Otra', email='secreto@correo.com')
    assert client.get('/users/search?q=m', headers=h).status_code == 422
    assert client.get('/users/search?q=%20m%20', headers=h).status_code == 422
    assert client.get('/users/search', headers=h).status_code == 422
    r = client.get('/users/search?q=mar', headers=h).json()
    assert [u['username'] for u in r] == ['marta']  # sin yo
    assert [u['username'] for u in client.get('/users/search?q=a_', headers=h).json()] == ['a_b']  # _ literal
    assert [u['username'] for u in client.get('/users/search?q=%25%25', headers=h).json()] == []
    assert [u['username'] for u in client.get('/users/search?q=0%25', headers=h).json()] == ['p100']
    assert client.get('/users/search?q=secreto', headers=h).json() == []  # el email no se busca
    assert client.get('/users/search?q=correo.com', headers=h).json() == []
    assert client.get('/users/search?q=' + 'a' * 65, headers=h).status_code == 422
    for i in range(25):
        make_user(client, f'zeta{i:02d}')
    assert len(client.get('/users/search?q=zeta', headers=h).json()) == 20
    assert client.get('/users/search?q=zeta').status_code == 401


def test_rate_limits(client):
    a, ha = make_user(client, 'ana')
    for _ in range(30):
        assert client.get('/users/search?q=ab', headers=ha).status_code == 200
    assert client.get('/users/search?q=ab', headers=ha).status_code == 429
    ids = [make_user(client, f'u{i}')[0] for i in range(31)]
    codes = [client.post(f'/friends/{i}', headers=ha).status_code for i in ids]
    assert codes[:30] == [200] * 30 and codes[30] == 429


def test_patch_profile(client):
    a, ha = make_user(client, 'ana', 'Ana')
    b, hb = make_user(client, 'beto')
    r = client.patch('/me/profile', headers=ha, json={'display_name': '  Ana   María ', 'bio': 'hola\nmundo\x00', 'avatar': 5})
    assert r.status_code == 200
    body = r.json()
    assert body['name'] == 'Ana María' and body['bio'] == 'hola mundo' and body['avatar'] == 5
    # parcial: no toca lo demás
    assert client.patch('/me/profile', headers=ha, json={'bio': 'x'}).json()['avatar'] == 5
    for bad in ({'bio': 'a' * 201}, {'avatar': 8}, {'avatar': -1}, {'display_name': ''}, {'display_name': '   '},
                {'display_name': 'x' * 41}, {'username': 'otro'}, {'is_admin': True}, {'avatar': 'x'}):
        assert client.patch('/me/profile', headers=ha, json=bad).status_code == 422, bad
    assert client.patch('/me/profile', json={'bio': 'x'}).status_code == 401
    assert client.patch('/me/profile', headers=ha, json={'bio': 'a' * 200}).status_code == 200
    # el perfil de otro no cambió
    assert client.get(f'/profiles/{b}', headers=ha).json()['name'] == 'Beto'
    assert client.get('/profiles/99999', headers=ha).status_code == 404


def test_ranking_world_vs_friends_and_me_outside_top(client):
    me, hm = make_user(client, 'yo', 'Yo')
    f, _ = make_user(client, 'amigo', 'Amigo')
    others = [make_user(client, f'o{i}', f'Otro{i:02d}')[0] for i in range(4)]
    befriend(client, me, f)
    add_game(client, f, [me, f], stake=2)
    add_game(client, f, [me, f], stake=1)
    for o in others:
        for _ in range(2):
            add_game(client, o, [o, f], stake=4)
    add_game(client, me, [me, f], stake=1)
    add_game(client, me, [me, f], stake=9, status='no_winner')  # no cuenta
    add_game(client, me, [me, f], stake=9, status='playing')  # no cuenta
    w = client.get('/ranking?limit=3', headers=hm).json()
    assert len(w['rows']) == 3 and w['total'] == 6
    assert [r['rank'] for r in w['rows']] == [1, 2, 3]
    assert w['me']['id'] == me and w['me']['rank'] == 6 and w['me']['points'] == 1  # fuera del top, igual sale
    assert all(r['id'] != me for r in w['rows'])
    fr = client.get('/ranking?scope=friends', headers=hm).json()
    assert [r['id'] for r in fr['rows']] == [f, me] and fr['total'] == 2
    assert fr['rows'][0]['points'] == 3 and fr['rows'][0]['wins'] == 2 and fr['rows'][0]['played'] == 11
    assert fr['rows'][0]['win_rate'] == round(2 / 11, 4) and fr['rows'][0]['league_key'] == 'bronce'
    assert fr['me']['rank'] == 2
    assert client.get('/ranking', headers=hm).json()['rows'] == client.get('/ranking?scope=world', headers=hm).json()['rows']
    assert client.get('/ranking?scope=otro', headers=hm).status_code == 422
    assert client.get('/ranking?game=nada', headers=hm).status_code == 404
    assert client.get('/ranking?limit=0', headers=hm).status_code == 422
    assert client.get('/ranking').status_code == 401


def test_ranking_tiebreak_and_new_user(client):
    a, ha = make_user(client, 'a', 'Zeta')
    b, hb = make_user(client, 'b', 'Alfa')
    c, hc = make_user(client, 'c', 'Beta')
    n, hn = make_user(client, 'n', 'Nuevo')
    add_game(client, a, [a, b], stake=2)
    add_game(client, b, [a, b], stake=1)
    add_game(client, b, [a, b], stake=1)  # b: 2 victorias / 2 puntos; a: 1 victoria / 2 puntos
    add_game(client, c, [c, a], stake=2)  # c y a: 2 puntos, 1 victoria; empate -> nombre (Beta < Zeta)
    rows = client.get('/ranking', headers=ha).json()['rows']
    assert [r['name'] for r in rows] == ['Alfa', 'Beta', 'Zeta']
    n_me = client.get('/ranking', headers=hn).json()['me']
    assert n_me['rank'] is None and n_me['played'] == 0
    assert client.get('/profiles/%d' % n, headers=hn).json()['stats']['rank_world'] is None


def test_ranking_is_per_game(client):
    a, ha = make_user(client, 'a')
    b, _ = make_user(client, 'b')
    add_game(client, a, [a, b], game_id='otro')
    assert client.get('/ranking', headers=ha).json()['total'] == 0


@pytest.mark.parametrize('points,key,nxt', [(0, 'bronce', 10), (9, 'bronce', 10), (10, 'plata', 40), (39, 'plata', 40),
                                            (40, 'oro', 100), (99, 'oro', 100), (100, 'diamante', 250),
                                            (249, 'diamante', 250), (250, 'leyenda', None), (9999, 'leyenda', None)])
def test_league_thresholds(points, key, nxt):
    lg = league_of(points)
    assert lg['key'] == key and lg['next_min_points'] == nxt


def test_league_in_profile_and_ranking(client):
    a, ha = make_user(client, 'a')
    b, _ = make_user(client, 'b')
    add_game(client, a, [a, b], stake=9)
    p = client.get('/me/profile', headers=ha).json()
    assert p['stats']['league']['key'] == 'bronce' and p['stats']['points'] == 9
    add_game(client, a, [a, b], stake=1)
    p = client.get('/me/profile', headers=ha).json()
    assert p['stats']['league'] == {'key': 'plata', 'name': 'Plata', 'min_points': 10, 'next_min_points': 40}
    assert p['stats']['best_stake'] == 9 and p['stats']['rank_world'] == 1 and p['stats']['played'] == 2
    assert p['friendship'] == 'self'
    assert client.get('/ranking', headers=ha).json()['me']['league_key'] == 'plata'
    assert len(p['recent']) == 2 and p['recent'][0]['won'] is True


def test_feed_only_me_and_friends(client):
    me, hm = make_user(client, 'yo')
    f, _ = make_user(client, 'amigo')
    x, _ = make_user(client, 'extrano')
    befriend(client, f, me)
    add_game(client, me, [me, x], stake=1, ago=3)
    add_game(client, f, [f, x], stake=2, ago=2)
    add_game(client, x, [x, me], stake=4, ago=1)  # gana un extraño: fuera
    add_game(client, f, [f, x], stake=8, status='no_winner')
    add_game(client, f, [f, x], stake=8, game_id='otro')
    feed = client.get('/feed', headers=hm).json()
    assert [i['stake'] for i in feed] == [2, 1]  # más reciente primero
    assert feed[0]['winner']['id'] == f and feed[0]['winner']['friendship'] == 'friends'
    assert feed[1]['winner']['friendship'] == 'self' and len(feed[0]['players']) == 2
    assert len(client.get('/feed?limit=1', headers=hm).json()) == 1
    assert client.get('/feed?limit=0', headers=hm).status_code == 422
    assert client.get('/feed').status_code == 401


def test_games_registry_is_public(client):
    r = client.get('/games')
    assert r.status_code == 200
    g = r.json()[0]
    assert g['id'] == 'desmoche' and g['status'] == 'live' and g['min_players'] == 2 and g['max_players'] == 4


def test_no_private_data_leaks(client):
    a, ha = make_user(client, 'ana', email='ana-privado@correo.com')
    b, hb = make_user(client, 'beto', email='beto-privado@correo.com')
    client.post(f'/friends/{b}', headers=ha)
    add_game(client, a, [a, b])
    add_game(client, b, [a, b])
    calls = [client.get(u, headers=ha) for u in ('/me/profile', f'/profiles/{b}', '/users/search?q=be', '/friends',
                                                '/ranking', '/ranking?scope=friends', '/feed', '/games')]
    calls.append(client.patch('/me/profile', headers=ha, json={'bio': 'x'}))
    for r in calls:
        assert r.status_code == 200
        text = r.text.lower()
        for secret in ('privado', 'correo.com', 'secrethash', 'password', 'email', 'is_admin'):
            assert secret not in text, (r.request.url, secret)

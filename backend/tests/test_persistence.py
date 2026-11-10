import os
os.environ.setdefault("JWT_SECRET", "x" * 40); os.environ.setdefault("ADMIN_TOKEN", "y" * 40)

import asyncio
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import db as dbmod, persistence
from app.engine.cards import cards
from app.hub import Conn, Hub
from app.models import Game, GamePlayer, Move, User


def test_win_is_persisted(monkeypatch):
    eng = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    dbmod.Base.metadata.create_all(eng)
    Session = sessionmaker(bind=eng, expire_on_commit=False)
    monkeypatch.setattr(persistence, "SessionLocal", Session)
    with Session() as s:
        s.add_all([User(id=1, username="a", display_name="Ana", password_hash="x"),
                   User(id=2, username="b", display_name="Beto", password_hash="x")]); s.commit()

    async def go():
        hub = Hub(persistence.on_move, persistence.on_finish, persistence.on_start)
        out = {}
        async def mk(uid):
            async def send(m): out.setdefault(uid, []).append(m)
            c = Conn(uid, uid, send); await hub.connect(c); return c
        a, b = await mk("1"), await mk("2")
        await hub.handle(a, {"t": "create", "rules": {"dar_cambio": False, "first_draws_twice": False, "shuffle_ceremony": False, "must_meld_draw": False, "window_secs": 0, "color_win": False}})
        code = out["1"][-1]["room"]["code"]
        await hub.handle(b, {"t": "join", "code": code}); await hub.handle(a, {"t": "start"})
        g = next(iter(hub.rooms.values())).game
        w = {"1": a, "2": b}[g.current.id]
        g.current.hand = cards("7H", "7S", "7D", "4S", "5S", "6S", "8H", "9H", "10H"); g.stock = cards("JH")
        await hub.handle(w, {"t": "draw", "source": "stock"})
        await hub.handle(w, {"t": "arrange", "melds": [["7H", "7S", "7D"], ["4S", "5S", "6S"], ["8H", "9H", "10H", "JH"]]})
        return g.winner
    winner = asyncio.run(go())
    with Session() as s:
        game = s.scalars(select(Game)).one()
        assert game.status == "finished" and game.winner_id == int(winner) and game.finished_at
        assert [m.action for m in s.scalars(select(Move).order_by(Move.seq))] == ["draw", "arrange"]
        assert max(p.score for p in s.scalars(select(GamePlayer))) == 10


def test_nobody_wins_is_not_counted(monkeypatch):
    eng = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    dbmod.Base.metadata.create_all(eng)
    Session = sessionmaker(bind=eng, expire_on_commit=False)
    monkeypatch.setattr(persistence, "SessionLocal", Session)
    with Session() as s:
        s.add_all([User(id=1, username="a", display_name="Ana", password_hash="x"),
                   User(id=2, username="b", display_name="Beto", password_hash="x")]); s.commit()

    async def go():
        hub = Hub(persistence.on_move, persistence.on_finish, persistence.on_start)
        out = {}
        async def mk(uid):
            async def send(m): out.setdefault(uid, []).append(m)
            c = Conn(uid, uid, send); await hub.connect(c); return c
        a, b = await mk("1"), await mk("2")
        await hub.handle(a, {"t": "create", "rules": {"dar_cambio": False, "first_draws_twice": False, "shuffle_ceremony": False, "must_meld_draw": False, "window_secs": 0, "color_win": False}})
        await hub.handle(b, {"t": "join", "code": out["1"][-1]["room"]["code"]}); await hub.handle(a, {"t": "start"})
        g = next(iter(hub.rooms.values())).game
        for _ in range(2):
            await hub.handle({"1": a, "2": b}[g.current.id], {"t": "pass"})
    asyncio.run(go())
    with Session() as s:
        game = s.scalars(select(Game)).one()
        assert game.status == "no_winner" and game.winner_id is None


def test_stake_is_stored_and_ranking_counts_points(monkeypatch):
    eng = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    dbmod.Base.metadata.create_all(eng)
    Session = sessionmaker(bind=eng, expire_on_commit=False)
    with Session() as s:
        s.add_all([User(id=1, username="a", display_name="Ana", password_hash="x"),
                   User(id=2, username="b", display_name="Beto", password_hash="x")])
        s.add_all([Game(code="G1", status="finished", winner_id=1, stake=1), Game(code="G2", status="finished", winner_id=1, stake=4),
                   Game(code="G3", status="finished", winner_id=2, stake=2), Game(code="G4", status="no_winner", stake=2)])
        s.flush()
        for g in s.scalars(select(Game)):
            s.add_all([GamePlayer(game_id=g.id, user_id=1, seat=0), GamePlayer(game_id=g.id, user_id=2, seat=1)])
        s.commit()
        from app.routers.stats import ranking
        rows = ranking(None, s, "desmoche", "world", 50)["rows"]
    assert [(r["name"], r["wins"], r["points"], r["played"]) for r in rows] == [("Ana", 2, 5, 3), ("Beto", 1, 2, 3)]  # el no_winner no cuenta

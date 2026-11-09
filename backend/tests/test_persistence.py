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
        await hub.handle(a, {"t": "create", "rules": {"dar_cambio": False, "first_draws_twice": False, "shuffle_ceremony": False, "must_meld_draw": False}})
        code = out["1"][-1]["room"]["code"]
        await hub.handle(b, {"t": "join", "code": code}); await hub.handle(a, {"t": "start"})
        g = next(iter(hub.rooms.values())).game
        w = {"1": a, "2": b}[g.current.id]
        g.current.hand = cards("7S", "7H", "7D", "4S", "5S", "6S", "8H", "9H", "10H"); g.stock = cards("JH")
        await hub.handle(w, {"t": "draw", "source": "stock"})
        await hub.handle(w, {"t": "arrange", "melds": [["7S", "7H", "7D"], ["4S", "5S", "6S"], ["8H", "9H", "10H", "JH"]]})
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
        await hub.handle(a, {"t": "create", "rules": {"dar_cambio": False, "first_draws_twice": False, "shuffle_ceremony": False, "must_meld_draw": False}})
        await hub.handle(b, {"t": "join", "code": out["1"][-1]["room"]["code"]}); await hub.handle(a, {"t": "start"})
        g = next(iter(hub.rooms.values())).game
        for _ in range(2):
            await hub.handle({"1": a, "2": b}[g.current.id], {"t": "pass"})
    asyncio.run(go())
    with Session() as s:
        game = s.scalars(select(Game)).one()
        assert game.status == "no_winner" and game.winner_id is None

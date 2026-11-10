"""Datos demo para desarrollo local (idempotente). Usa la BD de DATABASE_URL (por defecto sqlite local).

    cd backend && .venv/bin/python -m scripts.seed_dev

Usuarios: ana, beto, carla, dani, eli, fran, gus (contraseña demo1234). No usar contra producción.
"""
import os
import random
import sys
from datetime import timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault('JWT_SECRET', 'dev-only-seed-secret-0123456789abcdef')  # Settings los exige; el seed no los usa
os.environ.setdefault('ADMIN_TOKEN', 'dev-only-seed-admin-0123456789abcdef')

from sqlalchemy import select  # noqa: E402

from app.auth import password_hasher  # noqa: E402
from app.db import Base, SessionLocal, engine  # noqa: E402
from app.models import Friendship, Game, GamePlayer, User, utcnow  # noqa: E402

USERS = [('ana', 'Ana Lucía', 0), ('beto', 'Beto Chamorro', 1), ('carla', 'Carla Mendoza', 2), ('dani', 'Daniel Zeledón', 3),
         ('eli', 'Elisa Gutiérrez', 4), ('fran', 'Francisco Sandino', 5), ('gus', 'Gustavo Pérez', 6)]
BIOS = {'ana': 'Desmocho con estilo.', 'beto': 'Iba doble o nada.', 'carla': 'Me gusta la mesa de a cuatro.'}
FRIENDS = [('ana', 'beto'), ('ana', 'carla'), ('ana', 'dani'), ('beto', 'carla'), ('beto', 'eli'), ('carla', 'fran'),
           ('dani', 'eli')]
PENDING = [('gus', 'ana'), ('fran', 'beto')]  # (quien solicita, destinatario)
N_GAMES = 60
STAKES = [1, 1, 1, 1, 2, 2, 4, 8]


def main() -> None:
    Base.metadata.create_all(engine)  # no-op si ya migraste con alembic
    rng = random.Random(2026)
    with SessionLocal() as db:
        users = {}
        for username, name, avatar in USERS:
            u = db.scalar(select(User).where(User.username == username))
            if u is None:
                u = User(username=username, display_name=name, avatar=avatar, bio=BIOS.get(username, ''),
                         password_hash=password_hasher.hash('demo1234'))
                db.add(u)
                db.flush()
            users[username] = u
        for a, b in FRIENDS + PENDING:
            ia, ib = users[a].id, users[b].id
            if db.get(Friendship, (ia, ib)) is None and db.get(Friendship, (ib, ia)) is None:
                db.add(Friendship(user_id=ia, friend_id=ib, status='accepted' if (a, b) in FRIENDS else 'pending'))
        now = utcnow()
        created = 0
        names = list(users)
        for i in range(N_GAMES):  # el generador es determinista: el juego i siempre es el mismo
            code = f'SEED{i:04d}'
            seats = rng.sample(names, rng.choice([2, 2, 3, 4]))
            winner = rng.choice(seats)
            stake = rng.choice(STAKES)
            when = now - timedelta(days=rng.randint(0, 27), hours=rng.randint(0, 23), minutes=rng.randint(0, 59))
            if db.scalar(select(Game.id).where(Game.code == code)) is not None:
                continue
            g = Game(code=code, status='finished', stake=stake, winner_id=users[winner].id, game_id='desmoche',
                     created_at=when - timedelta(minutes=12), finished_at=when)
            db.add(g)
            db.flush()
            for seat, name in enumerate(seats):
                db.add(GamePlayer(game_id=g.id, user_id=users[name].id, seat=seat, score=5 if name == winner else 0))
            created += 1
        db.commit()
    print(f'Seed listo: {len(USERS)} usuarios, {created} partidas nuevas (login demo1234).')


if __name__ == '__main__':
    main()

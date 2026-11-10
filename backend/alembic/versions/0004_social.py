"""plataforma social: users.bio/avatar, friendships, games.game_id

Revision ID: 0004
Revises: 0003
"""
import sqlalchemy as sa
from alembic import op

revision = '0004'
down_revision = '0003'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('users') as b:
        b.add_column(sa.Column('bio', sa.String(200), nullable=False, server_default=''))
        b.add_column(sa.Column('avatar', sa.Integer(), nullable=False, server_default='0'))
    op.execute('UPDATE users SET avatar = id % 8')
    with op.batch_alter_table('games') as b:
        b.add_column(sa.Column('game_id', sa.String(32), nullable=False, server_default='desmoche'))
    op.create_index('ix_games_game_id', 'games', ['game_id'])
    op.create_table(
        'friendships',
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), primary_key=True),
        sa.Column('friend_id', sa.Integer(), sa.ForeignKey('users.id'), primary_key=True),
        sa.Column('status', sa.String(16), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.CheckConstraint('user_id <> friend_id', name='ck_friendships_not_self'),
    )
    op.create_index('ix_friendships_friend_id', 'friendships', ['friend_id'])


def downgrade() -> None:
    op.drop_index('ix_friendships_friend_id', table_name='friendships')
    op.drop_table('friendships')
    op.drop_index('ix_games_game_id', table_name='games')
    with op.batch_alter_table('games') as b:
        b.drop_column('game_id')
    with op.batch_alter_table('users') as b:
        b.drop_column('avatar')
        b.drop_column('bio')

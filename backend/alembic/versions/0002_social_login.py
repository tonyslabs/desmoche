"""login social: email en users, identidades OAuth, lista de correos permitidos, códigos de canje; fuera invitaciones

Revision ID: 0002
Revises: 0001
"""
import sqlalchemy as sa
from alembic import op

revision = '0002'
down_revision = '0001'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_table('invites')
    with op.batch_alter_table('users') as b:
        b.add_column(sa.Column('email', sa.String(255), nullable=True))
        b.alter_column('password_hash', existing_type=sa.String(255), nullable=True)
        b.create_unique_constraint('uq_users_email', ['email'])
    op.create_table(
        'oauth_identities',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('provider', sa.String(16), nullable=False),
        sa.Column('subject', sa.String(128), nullable=False),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.UniqueConstraint('provider', 'subject', name='uq_oauth_provider_subject'),
    )
    op.create_index('ix_oauth_identities_user_id', 'oauth_identities', ['user_id'])
    op.create_table(
        'allowed_emails',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('email', sa.String(255), nullable=False, unique=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
    )
    op.create_table(
        'login_codes',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('code_hash', sa.String(64), nullable=False, unique=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('expires_at', sa.DateTime(), nullable=False),
        sa.Column('used', sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_index('ix_login_codes_user_id', 'login_codes', ['user_id'])
    op.create_index('ix_login_codes_expires_at', 'login_codes', ['expires_at'])


def downgrade() -> None:
    op.drop_table('login_codes')
    op.drop_table('allowed_emails')
    op.drop_table('oauth_identities')
    with op.batch_alter_table('users') as b:
        b.drop_constraint('uq_users_email', type_='unique')
        b.drop_column('email')
        b.alter_column('password_hash', existing_type=sa.String(255), nullable=False)
    op.create_table(
        'invites',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('code', sa.String(10), nullable=False, unique=True),
        sa.Column('created_by', sa.Integer(), sa.ForeignKey('users.id'), nullable=True),
        sa.Column('used_by', sa.Integer(), sa.ForeignKey('users.id'), nullable=True, unique=True),
        sa.Column('expires_at', sa.DateTime(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
    )

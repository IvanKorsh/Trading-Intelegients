"""add_daily_trading_notes

Revision ID: b8_daily_trading_notes_001
Revises: b7_execution_exit_attachment_001
Create Date: 2026-10-26 18:55:00

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'b8_daily_trading_notes_001'
down_revision: Union[str, Sequence[str], None] = 'b7_execution_exit_attachment_001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'daily_trading_notes' not in tables:
        op.create_table(
            'daily_trading_notes',
            sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
            sa.Column('note_date', sa.Date(), nullable=False),
            sa.Column('content', sa.Text(), nullable=False, server_default=''),
            sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
        op.create_index(
            'ix_daily_trading_notes_note_date',
            'daily_trading_notes',
            ['note_date'],
            unique=True
        )
        op.create_index(
            'ix_daily_trading_notes_id',
            'daily_trading_notes',
            ['id'],
            unique=False
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'daily_trading_notes' in tables:
        op.drop_index('ix_daily_trading_notes_id', table_name='daily_trading_notes')
        op.drop_index('ix_daily_trading_notes_note_date', table_name='daily_trading_notes')
        op.drop_table('daily_trading_notes')

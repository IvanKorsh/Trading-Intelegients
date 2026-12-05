"""add_execution_exit_date_source

Revision ID: b8_2_execution_exit_date_source_001
Revises: b8_daily_trading_notes_001
Create Date: 2026-10-27 13:55:00

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'b8_2_execution_exit_date_source_001'
down_revision: Union[str, Sequence[str], None] = 'b8_daily_trading_notes_001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_columns = {c['name'] for c in inspector.get_columns('executions')}

    if 'exit_date_source' not in existing_columns:
        with op.batch_alter_table('executions') as batch_op:
            batch_op.add_column(
                sa.Column('exit_date_source', sa.String(length=50), nullable=True)
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_columns = {c['name'] for c in inspector.get_columns('executions')}

    if 'exit_date_source' in existing_columns:
        with op.batch_alter_table('executions') as batch_op:
            batch_op.drop_column('exit_date_source')

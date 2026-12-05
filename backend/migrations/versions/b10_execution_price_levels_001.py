"""add_execution_price_levels_and_audit

Revision ID: b10_execution_price_levels_001
Revises: b9_post_exit_reviews_001
Create Date: 2026-11-15 17:50:00

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'b10_execution_price_levels_001'
down_revision: Union[str, Sequence[str], None] = 'b9_post_exit_reviews_001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = [c['name'] for c in inspector.get_columns('executions')]

    if 'entry_price' not in columns:
        op.add_column('executions', sa.Column('entry_price', sa.Float(), nullable=True))
    if 'sl_price' not in columns:
        op.add_column('executions', sa.Column('sl_price', sa.Float(), nullable=True))
    if 'tp_price' not in columns:
        op.add_column('executions', sa.Column('tp_price', sa.Float(), nullable=True))
    if 'post_exit_audit_json' not in columns:
        op.add_column('executions', sa.Column('post_exit_audit_json', sa.Text(), nullable=True))


def downgrade() -> None:
    pass

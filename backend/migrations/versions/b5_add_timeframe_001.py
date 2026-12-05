"""add_timeframe_to_description_blocks

Revision ID: b5_add_timeframe_001
Revises: b4_challenge_rules_001
Create Date: 2026-10-14 13:50:00

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'b5_add_timeframe_001'
down_revision: Union[str, Sequence[str], None] = 'b4_challenge_rules_001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add nullable timeframe column to description_blocks table."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_columns = {c['name'] for c in inspector.get_columns('description_blocks')}

    if 'timeframe' not in existing_columns:
        # SQLite natively supports adding nullable columns without table recreation
        op.add_column(
            'description_blocks',
            sa.Column('timeframe', sa.String(), nullable=True)
        )


def downgrade() -> None:
    """Drop timeframe column if supported."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_columns = {c['name'] for c in inspector.get_columns('description_blocks')}

    if 'timeframe' in existing_columns:
        with op.batch_alter_table('description_blocks') as batch_op:
            batch_op.drop_column('timeframe')

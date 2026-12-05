"""add_asset_and_timeframe_to_description_blocks

Revision ID: b8_4_description_blocks_asset_001
Revises: b8_3_trading_idea_post_exit_note_001
Create Date: 2026-11-02 23:00:00

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'b8_4_description_blocks_asset_001'
down_revision: Union[str, Sequence[str], None] = 'b8_3_trading_idea_post_exit_note_001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add nullable asset and timeframe columns to description_blocks table."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_columns = {c['name'] for c in inspector.get_columns('description_blocks')}

    with op.batch_alter_table('description_blocks') as batch_op:
        if 'asset' not in existing_columns:
            batch_op.add_column(
                sa.Column('asset', sa.String(length=50), nullable=True)
            )
        if 'timeframe' not in existing_columns:
            batch_op.add_column(
                sa.Column('timeframe', sa.String(length=20), nullable=True)
            )


def downgrade() -> None:
    """Drop asset and timeframe columns if needed."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_columns = {c['name'] for c in inspector.get_columns('description_blocks')}

    with op.batch_alter_table('description_blocks') as batch_op:
        if 'asset' in existing_columns:
            batch_op.drop_column('asset')

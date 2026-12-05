"""add_workspace_models_fields

Revision ID: b6_workspace_models_001
Revises: b5_add_timeframe_001
Create Date: 2026-10-16 14:00:00

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'b6_workspace_models_001'
down_revision: Union[str, Sequence[str], None] = 'b5_add_timeframe_001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    # 1. Strategies table extensions
    existing_strategy_cols = {c['name'] for c in inspector.get_columns('strategies')}
    if 'target_markets' not in existing_strategy_cols:
        op.add_column('strategies', sa.Column('target_markets', sa.String(255), nullable=True))
    if 'target_sessions' not in existing_strategy_cols:
        op.add_column('strategies', sa.Column('target_sessions', sa.String(255), nullable=True))
    if 'timeframes' not in existing_strategy_cols:
        op.add_column('strategies', sa.Column('timeframes', sa.String(100), nullable=True))
    if 'rules_notes' not in existing_strategy_cols:
        op.add_column('strategies', sa.Column('rules_notes', sa.Text(), nullable=True))
    if 'updated_at' not in existing_strategy_cols:
        op.add_column(
            'strategies',
            sa.Column('updated_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False)
        )

    # 2. Instruments table extensions
    existing_instrument_cols = {c['name'] for c in inspector.get_columns('instruments')}
    if 'display_name' not in existing_instrument_cols:
        op.add_column('instruments', sa.Column('display_name', sa.String(100), nullable=True))
    if 'is_active' not in existing_instrument_cols:
        op.add_column(
            'instruments',
            sa.Column('is_active', sa.Boolean(), server_default=sa.text('1'), nullable=False)
        )
    if 'description' not in existing_instrument_cols:
        op.add_column('instruments', sa.Column('description', sa.String(255), nullable=True))

    # 3. Trading Ideas strategy snapshot
    existing_idea_cols = {c['name'] for c in inspector.get_columns('trading_ideas')}
    if 'strategy_name_snapshot' not in existing_idea_cols:
        op.add_column('trading_ideas', sa.Column('strategy_name_snapshot', sa.String(100), nullable=True))


def downgrade() -> None:
    # Downgrade with batch_alter_table for SQLite compatibility
    with op.batch_alter_table('trading_ideas') as batch_op:
        batch_op.drop_column('strategy_name_snapshot')

    with op.batch_alter_table('instruments') as batch_op:
        batch_op.drop_column('description')
        batch_op.drop_column('is_active')
        batch_op.drop_column('display_name')

    with op.batch_alter_table('strategies') as batch_op:
        batch_op.drop_column('updated_at')
        batch_op.drop_column('rules_notes')
        batch_op.drop_column('timeframes')
        batch_op.drop_column('target_sessions')
        batch_op.drop_column('target_markets')

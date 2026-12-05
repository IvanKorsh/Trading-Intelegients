"""phase_2_1_journal_data_capture

Revision ID: 2491b5553533
Revises: 200c4051a4f5
Create Date: 2026-10-12 12:38:31.992828

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '2491b5553533'
down_revision: Union[str, Sequence[str], None] = '200c4051a4f5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema for Phase 2.1 Catalogs and Journal Data Capture."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    # 1. Create Catalog Tables
    if 'instruments' not in existing_tables:
        op.create_table(
            'instruments',
            sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
            sa.Column('symbol', sa.String(), nullable=False),
            sa.Column('category', sa.String(), nullable=False),
            sa.Column('is_favorite', sa.Boolean(), nullable=False, server_default=sa.text('0')),
            sa.Column('last_used_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
            sa.PrimaryKeyConstraint('id')
        )
        op.create_index(op.f('ix_instruments_id'), 'instruments', ['id'], unique=False)
        op.create_index(op.f('ix_instruments_symbol'), 'instruments', ['symbol'], unique=True)

    if 'strategies' not in existing_tables:
        op.create_table(
            'strategies',
            sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
            sa.Column('name', sa.String(), nullable=False),
            sa.Column('description', sa.String(), nullable=True, server_default=''),
            sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.text('1')),
            sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
            sa.PrimaryKeyConstraint('id')
        )
        op.create_index(op.f('ix_strategies_id'), 'strategies', ['id'], unique=False)
        op.create_index(op.f('ix_strategies_name'), 'strategies', ['name'], unique=True)

    if 'setup_factors' not in existing_tables:
        op.create_table(
            'setup_factors',
            sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
            sa.Column('name', sa.String(), nullable=False),
            sa.Column('category', sa.String(), nullable=False, server_default='General'),
            sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.text('1')),
            sa.Column('created_at', sa.DateTime(), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
            sa.PrimaryKeyConstraint('id')
        )
        op.create_index(op.f('ix_setup_factors_id'), 'setup_factors', ['id'], unique=False)
        op.create_index(op.f('ix_setup_factors_name'), 'setup_factors', ['name'], unique=True)

    if 'idea_factors' not in existing_tables:
        op.create_table(
            'idea_factors',
            sa.Column('idea_id', sa.Integer(), nullable=False),
            sa.Column('factor_id', sa.Integer(), nullable=False),
            sa.ForeignKeyConstraint(['factor_id'], ['setup_factors.id'], ondelete='CASCADE'),
            sa.ForeignKeyConstraint(['idea_id'], ['trading_ideas.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('idea_id', 'factor_id')
        )

    # 2. Add columns to trading_ideas and executions using batch_alter_table for SQLite compatibility
    trading_ideas_cols = {col['name'] for col in inspector.get_columns('trading_ideas')}
    with op.batch_alter_table('trading_ideas', schema=None) as batch_op:
        if 'strategy_id' not in trading_ideas_cols:
            batch_op.add_column(sa.Column('strategy_id', sa.Integer(), nullable=True))
            batch_op.create_foreign_key('fk_trading_ideas_strategy_id', 'strategies', ['strategy_id'], ['id'], ondelete='SET NULL')
            batch_op.create_index(batch_op.f('ix_trading_ideas_strategy_id'), ['strategy_id'], unique=False)
        else:
            # Column exists: ensure index exists
            existing_indices = {idx['name'] for idx in inspector.get_indexes('trading_ideas')}
            if 'ix_trading_ideas_strategy_id' not in existing_indices:
                batch_op.create_index(batch_op.f('ix_trading_ideas_strategy_id'), ['strategy_id'], unique=False)

    executions_cols = {col['name'] for col in inspector.get_columns('executions')}
    with op.batch_alter_table('executions', schema=None) as batch_op:
        if 'exit_date' not in executions_cols:
            batch_op.add_column(sa.Column('exit_date', sa.Date(), nullable=True))
            batch_op.create_index(batch_op.f('ix_executions_exit_date'), ['exit_date'], unique=False)
        else:
            existing_indices = {idx['name'] for idx in inspector.get_indexes('executions')}
            if 'ix_executions_exit_date' not in existing_indices:
                batch_op.create_index(batch_op.f('ix_executions_exit_date'), ['exit_date'], unique=False)

        if 'entry_time_source' not in executions_cols:
            batch_op.add_column(sa.Column('entry_time_source', sa.String(), nullable=False, server_default='legacy_unverified'))

        if 'discipline_entry' not in executions_cols:
            batch_op.add_column(sa.Column('discipline_entry', sa.String(), nullable=False, server_default='unrated'))

        if 'discipline_management' not in executions_cols:
            batch_op.add_column(sa.Column('discipline_management', sa.String(), nullable=False, server_default='unrated'))

        if 'discipline_exit' not in executions_cols:
            batch_op.add_column(sa.Column('discipline_exit', sa.String(), nullable=False, server_default='unrated'))

        if 'management_tags' not in executions_cols:
            batch_op.add_column(sa.Column('management_tags', sa.Text(), nullable=False, server_default='[]'))


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('executions', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_executions_exit_date'))
        batch_op.drop_column('management_tags')
        batch_op.drop_column('discipline_exit')
        batch_op.drop_column('discipline_management')
        batch_op.drop_column('discipline_entry')
        batch_op.drop_column('entry_time_source')
        batch_op.drop_column('exit_date')

    with op.batch_alter_table('trading_ideas', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_trading_ideas_strategy_id'))
        batch_op.drop_constraint('fk_trading_ideas_strategy_id', type_='foreignkey')
        batch_op.drop_column('strategy_id')

    op.drop_table('idea_factors')
    op.drop_index(op.f('ix_setup_factors_name'), table_name='setup_factors')
    op.drop_index(op.f('ix_setup_factors_id'), table_name='setup_factors')
    op.drop_table('setup_factors')
    op.drop_index(op.f('ix_strategies_name'), table_name='strategies')
    op.drop_index(op.f('ix_strategies_id'), table_name='strategies')
    op.drop_table('strategies')
    op.drop_index(op.f('ix_instruments_symbol'), table_name='instruments')
    op.drop_index(op.f('ix_instruments_id'), table_name='instruments')
    op.drop_table('instruments')

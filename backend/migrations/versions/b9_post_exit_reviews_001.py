"""add_post_exit_reviews

Revision ID: b9_post_exit_reviews_001
Revises: b8_daily_trading_notes_001
Create Date: 2026-10-26 19:40:00

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'b9_post_exit_reviews_001'
down_revision: Union[str, Sequence[str], None] = 'b8_4_description_blocks_asset_001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'post_exit_reviews' not in tables:
        op.create_table(
            'post_exit_reviews',
            sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
            sa.Column('execution_id', sa.Integer(), sa.ForeignKey('executions.id', ondelete='CASCADE'), unique=True, nullable=False),
            sa.Column('symbol', sa.String(length=30), nullable=False, server_default='BTCUSDT'),
            sa.Column('direction', sa.String(length=10), nullable=False),
            sa.Column('entry_price', sa.Float(), nullable=True),
            sa.Column('initial_sl', sa.Float(), nullable=True),
            sa.Column('planned_tp', sa.Float(), nullable=True),
            sa.Column('actual_exit_price', sa.Float(), nullable=True),
            sa.Column('exit_time_utc', sa.DateTime(), nullable=True),
            sa.Column('window_end_utc', sa.DateTime(), nullable=True),
            sa.Column('provider', sa.String(length=50), nullable=False, server_default='binance_spot'),
            sa.Column('provider_symbol', sa.String(length=50), nullable=False, server_default='BTCUSDT'),
            sa.Column('timeframe', sa.String(length=10), nullable=False, server_default='1m'),
            sa.Column('status', sa.String(length=30), nullable=False, server_default='pending'),
            sa.Column('status_reason', sa.String(length=255), nullable=True),
            sa.Column('best_r_from_entry', sa.Float(), nullable=True),
            sa.Column('worst_r_from_entry', sa.Float(), nullable=True),
            sa.Column('r_at_4h_from_entry', sa.Float(), nullable=True),
            sa.Column('r_at_4h_timestamp_utc', sa.DateTime(), nullable=True),
            sa.Column('post_exit_mfe_r', sa.Float(), nullable=True),
            sa.Column('post_exit_mae_r', sa.Float(), nullable=True),
            sa.Column('post_exit_change_at_4h_r', sa.Float(), nullable=True),
            sa.Column('r_after_4h', sa.Float(), nullable=True),
            sa.Column('coverage_candles_count', sa.Integer(), nullable=True),
            sa.Column('coverage_start_utc', sa.DateTime(), nullable=True),
            sa.Column('coverage_end_utc', sa.DateTime(), nullable=True),
            sa.Column('tp_reached', sa.Boolean(), nullable=True),
            sa.Column('sl_reached', sa.Boolean(), nullable=True),
            sa.Column('return_to_entry', sa.Boolean(), nullable=True),
            sa.Column('tp_reached_time_utc', sa.DateTime(), nullable=True),
            sa.Column('sl_reached_time_utc', sa.DateTime(), nullable=True),
            sa.Column('return_to_entry_time_utc', sa.DateTime(), nullable=True),
            sa.Column('order_ambiguous', sa.Boolean(), nullable=False, server_default='0'),
            sa.Column('candles_json', sa.Text(), nullable=True),
            sa.Column('summary_uk', sa.Text(), nullable=True),
            sa.Column('summary_en', sa.Text(), nullable=True),
            sa.Column('calculation_version', sa.Integer(), nullable=False, server_default='1'),
            sa.Column('last_analyzed_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
        op.create_index(
            'ix_post_exit_reviews_execution_id',
            'post_exit_reviews',
            ['execution_id'],
            unique=True
        )
        op.create_index(
            'ix_post_exit_reviews_id',
            'post_exit_reviews',
            ['id'],
            unique=False
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'post_exit_reviews' in tables:
        op.drop_index('ix_post_exit_reviews_id', table_name='post_exit_reviews')
        op.drop_index('ix_post_exit_reviews_execution_id', table_name='post_exit_reviews')
        op.drop_table('post_exit_reviews')

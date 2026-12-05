"""create_historical_import_tables

Revision ID: w7_historical_import_001
Revises: w5_delayed_review_001
Create Date: 2026-10-18 17:50:00

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'w7_historical_import_001'
down_revision: Union[str, Sequence[str], None] = 'w5_delayed_review_001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    # 1. import_batches table
    if 'import_batches' not in existing_tables:
        op.create_table(
            'import_batches',
            sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
            sa.Column('filename', sa.String(length=255), nullable=False),
            sa.Column('file_format', sa.String(length=20), nullable=False),
            sa.Column('file_size', sa.Integer(), nullable=False),
            sa.Column('file_hash', sa.String(length=64), nullable=False),
            sa.Column('status', sa.String(length=30), server_default='uploaded', nullable=False),
            sa.Column('total_rows', sa.Integer(), server_default='0', nullable=False),
            sa.Column('imported_ideas_count', sa.Integer(), server_default='0', nullable=False),
            sa.Column('imported_executions_count', sa.Integer(), server_default='0', nullable=False),
            sa.Column('skipped_count', sa.Integer(), server_default='0', nullable=False),
            sa.Column('mapping_config', sa.Text(), nullable=True),
            sa.Column('pre_backup_path', sa.String(length=255), nullable=True),
            sa.Column('error_message', sa.Text(), nullable=True),
            sa.Column('created_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.Column('updated_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.PrimaryKeyConstraint('id')
        )
        op.create_index('ix_import_batches_id', 'import_batches', ['id'])
        op.create_index('ix_import_batches_status', 'import_batches', ['status'])
        op.create_index('ix_import_batches_created_at', 'import_batches', ['created_at'])

    # 2. import_records table
    if 'import_records' not in existing_tables:
        op.create_table(
            'import_records',
            sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
            sa.Column('batch_id', sa.Integer(), nullable=False),
            sa.Column('row_index', sa.Integer(), nullable=False),
            sa.Column('source_id', sa.String(length=100), nullable=True),
            sa.Column('raw_data', sa.Text(), nullable=False),
            sa.Column('normalized_data', sa.Text(), nullable=True),
            sa.Column('status', sa.String(length=20), server_default='pending', nullable=False),
            sa.Column('warning_messages', sa.Text(), nullable=True),
            sa.Column('created_idea_id', sa.Integer(), nullable=True),
            sa.Column('created_execution_id', sa.Integer(), nullable=True),
            sa.Column('created_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.ForeignKeyConstraint(['batch_id'], ['import_batches.id'], ondelete='CASCADE'),
            sa.ForeignKeyConstraint(['created_idea_id'], ['trading_ideas.id'], ondelete='SET NULL'),
            sa.ForeignKeyConstraint(['created_execution_id'], ['executions.id'], ondelete='SET NULL'),
            sa.PrimaryKeyConstraint('id')
        )
        op.create_index('ix_import_records_id', 'import_records', ['id'])
        op.create_index('ix_import_records_batch_id', 'import_records', ['batch_id'])
        op.create_index('ix_import_records_source_id', 'import_records', ['source_id'])
        op.create_index('ix_import_records_status', 'import_records', ['status'])


def downgrade() -> None:
    op.drop_index('ix_import_records_status', table_name='import_records')
    op.drop_index('ix_import_records_source_id', table_name='import_records')
    op.drop_index('ix_import_records_batch_id', table_name='import_records')
    op.drop_index('ix_import_records_id', table_name='import_records')
    op.drop_table('import_records')

    op.drop_index('ix_import_batches_created_at', table_name='import_batches')
    op.drop_index('ix_import_batches_status', table_name='import_batches')
    op.drop_index('ix_import_batches_id', table_name='import_batches')
    op.drop_table('import_batches')

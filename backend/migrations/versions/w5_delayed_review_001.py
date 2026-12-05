"""create_delayed_reviews_table

Revision ID: w5_delayed_review_001
Revises: w4_playbook_examples_001
Create Date: 2026-10-18 16:30:00

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'w5_delayed_review_001'
down_revision: Union[str, Sequence[str], None] = 'w4_playbook_examples_001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if 'delayed_reviews' not in existing_tables:
        op.create_table(
            'delayed_reviews',
            sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
            sa.Column('execution_id', sa.Integer(), nullable=False),
            sa.Column('status', sa.String(length=20), server_default='completed', nullable=False),
            sa.Column('blind_mode_used', sa.Boolean(), server_default=sa.text('0'), nullable=False),
            sa.Column('entry_rating', sa.Integer(), nullable=True),
            sa.Column('discipline_rating', sa.Integer(), nullable=True),
            sa.Column('management_rating', sa.Integer(), nullable=True),
            sa.Column('psychology_rating', sa.Integer(), nullable=True),
            sa.Column('exit_rating', sa.Integer(), nullable=True),
            sa.Column('answers', sa.Text(), nullable=True),
            sa.Column('key_takeaway', sa.Text(), nullable=True),
            sa.Column('action_items', sa.Text(), nullable=True),
            sa.Column('form_version', sa.Integer(), server_default='1', nullable=False),
            sa.Column('created_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.Column('updated_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.ForeignKeyConstraint(['execution_id'], ['executions.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id'),
            sa.UniqueConstraint('execution_id', name='uq_delayed_reviews_execution_id')
        )
        op.create_index('ix_delayed_reviews_id', 'delayed_reviews', ['id'])
        op.create_index('ix_delayed_reviews_execution_id', 'delayed_reviews', ['execution_id'])
        op.create_index('ix_delayed_reviews_created_at', 'delayed_reviews', ['created_at'])


def downgrade() -> None:
    op.drop_index('ix_delayed_reviews_created_at', table_name='delayed_reviews')
    op.drop_index('ix_delayed_reviews_execution_id', table_name='delayed_reviews')
    op.drop_index('ix_delayed_reviews_id', table_name='delayed_reviews')
    op.drop_table('delayed_reviews')

"""add_executions_exit_reason

Revision ID: b1_exit_reason_001
Revises: 2491b5553533
Create Date: 2026-10-13 11:16:00

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'b1_exit_reason_001'
down_revision: Union[str, Sequence[str], None] = '2491b5553533'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add nullable exit_reason column to executions table via direct ALTER TABLE."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_columns = {c['name'] for c in inspector.get_columns('executions')}

    if 'exit_reason' not in existing_columns:
        # SQLite natively supports adding nullable columns without table recreation
        op.add_column(
            'executions',
            sa.Column('exit_reason', sa.String(), nullable=True)
        )


def downgrade() -> None:
    """Drop exit_reason column if supported."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_columns = {c['name'] for c in inspector.get_columns('executions')}

    if 'exit_reason' in existing_columns:
        # SQLite 3.35.0+ supports ALTER TABLE DROP COLUMN
        with op.batch_alter_table('executions') as batch_op:
            batch_op.drop_column('exit_reason')

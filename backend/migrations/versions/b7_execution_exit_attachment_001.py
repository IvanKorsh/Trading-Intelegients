"""add_execution_exit_attachment

Revision ID: b7_execution_exit_attachment_001
Revises: w7_historical_import_001
Create Date: 2026-10-19 19:40:00

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'b7_execution_exit_attachment_001'
down_revision: Union[str, Sequence[str], None] = 'w7_historical_import_001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_columns = {c['name'] for c in inspector.get_columns('executions')}

    if 'exit_attachment_id' not in existing_columns:
        with op.batch_alter_table('executions') as batch_op:
            batch_op.add_column(
                sa.Column('exit_attachment_id', sa.Integer(), nullable=True)
            )
            batch_op.create_foreign_key(
                'fk_executions_exit_attachment_id',
                'attachments',
                ['exit_attachment_id'],
                ['id'],
                ondelete='SET NULL'
            )
            batch_op.create_index(
                'ix_executions_exit_attachment_id',
                ['exit_attachment_id'],
                unique=False
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_columns = {c['name'] for c in inspector.get_columns('executions')}

    if 'exit_attachment_id' in existing_columns:
        with op.batch_alter_table('executions') as batch_op:
            batch_op.drop_index('ix_executions_exit_attachment_id')
            batch_op.drop_constraint('fk_executions_exit_attachment_id', type_='foreignkey')
            batch_op.drop_column('exit_attachment_id')

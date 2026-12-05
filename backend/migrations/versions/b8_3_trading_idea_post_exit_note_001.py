"""add_trading_idea_post_exit_note

Revision ID: b8_3_trading_idea_post_exit_note_001
Revises: b8_2_execution_exit_date_source_001
Create Date: 2026-11-02 20:47:00

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'b8_3_trading_idea_post_exit_note_001'
down_revision: Union[str, Sequence[str], None] = 'b8_2_execution_exit_date_source_001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_columns = {c['name'] for c in inspector.get_columns('trading_ideas')}

    if 'post_exit_note' not in existing_columns:
        with op.batch_alter_table('trading_ideas') as batch_op:
            batch_op.add_column(
                sa.Column('post_exit_note', sa.Text(), nullable=True)
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_columns = {c['name'] for c in inspector.get_columns('trading_ideas')}

    if 'post_exit_note' in existing_columns:
        with op.batch_alter_table('trading_ideas') as batch_op:
            batch_op.drop_column('post_exit_note')

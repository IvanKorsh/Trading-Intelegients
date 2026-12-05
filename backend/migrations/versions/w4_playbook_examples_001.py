"""add_playbook_examples_to_trading_ideas

Revision ID: w4_playbook_examples_001
Revises: b6_workspace_models_001
Create Date: 2026-10-18 14:15:00

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'w4_playbook_examples_001'
down_revision: Union[str, Sequence[str], None] = 'b6_workspace_models_001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    existing_cols = {c['name'] for c in inspector.get_columns('trading_ideas')}
    if 'is_playbook_example' not in existing_cols:
        op.add_column(
            'trading_ideas',
            sa.Column('is_playbook_example', sa.Boolean(), server_default=sa.text('0'), nullable=False)
        )
    if 'playbook_type' not in existing_cols:
        op.add_column(
            'trading_ideas',
            sa.Column('playbook_type', sa.String(50), nullable=True)
        )
    if 'playbook_notes' not in existing_cols:
        op.add_column(
            'trading_ideas',
            sa.Column('playbook_notes', sa.Text(), nullable=True)
        )


def downgrade() -> None:
    with op.batch_alter_table('trading_ideas') as batch_op:
        batch_op.drop_column('playbook_notes')
        batch_op.drop_column('playbook_type')
        batch_op.drop_column('is_playbook_example')

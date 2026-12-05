"""create_challenge_rules_registry_tables

Revision ID: b4_challenge_rules_001
Revises: b1_exit_reason_001
Create Date: 2026-10-13 13:05:00

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'b4_challenge_rules_001'
down_revision: Union[str, Sequence[str], None] = 'b1_exit_reason_001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create challenge_rule_versions, rule_source_references, and account_challenge_profiles."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    # 1. challenge_rule_versions
    if 'challenge_rule_versions' not in existing_tables:
        op.create_table(
            'challenge_rule_versions',
            sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
            sa.Column('rule_version_id', sa.String(length=120), nullable=False),
            sa.Column('provider_id', sa.String(length=50), nullable=False),
            sa.Column('program_id', sa.String(length=50), nullable=False),
            sa.Column('phase_id', sa.String(length=50), nullable=False),
            sa.Column('revision_number', sa.Integer(), server_default='1', nullable=False),
            sa.Column('effective_from', sa.Date(), nullable=False),
            sa.Column('effective_to', sa.Date(), nullable=True),
            sa.Column('grandfathering_policy', sa.String(length=50), server_default='strictly_grandfathered', nullable=False),
            sa.Column('verification_status', sa.String(length=50), server_default='draft_unverified', nullable=False),
            sa.Column('is_published', sa.Boolean(), server_default=sa.text('0'), nullable=False),
            sa.Column('published_at', sa.DateTime(), nullable=True),
            sa.Column('superseded_by', sa.String(length=120), nullable=True),
            sa.Column('parameters', sa.JSON(), nullable=False),
            sa.Column('created_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.Column('updated_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.PrimaryKeyConstraint('id'),
            sa.UniqueConstraint('rule_version_id', name='uq_challenge_rule_versions_rule_version_id'),
        )
        op.create_index('ix_challenge_rule_versions_id', 'challenge_rule_versions', ['id'])
        op.create_index('ix_challenge_rule_versions_rule_version_id', 'challenge_rule_versions', ['rule_version_id'])
        op.create_index('ix_challenge_rule_versions_provider_id', 'challenge_rule_versions', ['provider_id'])
        op.create_index('ix_challenge_rule_versions_program_id', 'challenge_rule_versions', ['program_id'])
        op.create_index('ix_challenge_rule_versions_phase_id', 'challenge_rule_versions', ['phase_id'])

    # 2. rule_source_references
    if 'rule_source_references' not in existing_tables:
        op.create_table(
            'rule_source_references',
            sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
            sa.Column('source_id', sa.String(length=80), nullable=False),
            sa.Column('rule_version_id', sa.Integer(), nullable=False),
            sa.Column('parameter_key', sa.String(length=60), nullable=True),
            sa.Column('source_type', sa.String(length=50), nullable=False),
            sa.Column('source_url', sa.String(length=500), nullable=False),
            sa.Column('document_clause', sa.String(length=255), nullable=True),
            sa.Column('captured_at', sa.DateTime(), nullable=False),
            sa.Column('verified_at', sa.DateTime(), nullable=True),
            sa.Column('verified_by', sa.String(length=100), nullable=True),
            sa.Column('created_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.ForeignKeyConstraint(['rule_version_id'], ['challenge_rule_versions.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id'),
        )
        op.create_index('ix_rule_source_references_id', 'rule_source_references', ['id'])
        op.create_index('ix_rule_source_references_source_id', 'rule_source_references', ['source_id'])
        op.create_index('ix_rule_source_references_rule_version_id', 'rule_source_references', ['rule_version_id'])

    # 3. account_challenge_profiles
    if 'account_challenge_profiles' not in existing_tables:
        op.create_table(
            'account_challenge_profiles',
            sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
            sa.Column('account_id', sa.Integer(), nullable=False),
            sa.Column('provider_id', sa.String(length=50), nullable=False),
            sa.Column('program_id', sa.String(length=50), nullable=False),
            sa.Column('phase_id', sa.String(length=50), nullable=False),
            sa.Column('applied_rule_version_id', sa.Integer(), nullable=True),
            sa.Column('account_size', sa.Float(), nullable=False),
            sa.Column('purchase_date', sa.Date(), nullable=True),
            sa.Column('activation_date', sa.Date(), nullable=True),
            sa.Column('applicability_status', sa.String(length=50), server_default='needs_verification', nullable=False),
            sa.Column('is_rule_pinned', sa.Boolean(), server_default=sa.text('1'), nullable=False),
            sa.Column('custom_overrides', sa.JSON(), nullable=True),
            sa.Column('notes', sa.Text(), nullable=True),
            sa.Column('created_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.Column('updated_at', sa.DateTime(), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
            sa.ForeignKeyConstraint(['account_id'], ['accounts.id'], ondelete='CASCADE'),
            sa.ForeignKeyConstraint(['applied_rule_version_id'], ['challenge_rule_versions.id'], ondelete='RESTRICT'),
            sa.PrimaryKeyConstraint('id'),
            sa.UniqueConstraint('account_id', name='uq_account_challenge_profiles_account_id'),
        )
        op.create_index('ix_account_challenge_profiles_id', 'account_challenge_profiles', ['id'])
        op.create_index('ix_account_challenge_profiles_account_id', 'account_challenge_profiles', ['account_id'])
        op.create_index('ix_account_challenge_profiles_applied_rule_version_id', 'account_challenge_profiles', ['applied_rule_version_id'])


def downgrade() -> None:
    """Drop account_challenge_profiles, rule_source_references, and challenge_rule_versions."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if 'account_challenge_profiles' in existing_tables:
        op.drop_table('account_challenge_profiles')

    if 'rule_source_references' in existing_tables:
        op.drop_table('rule_source_references')

    if 'challenge_rule_versions' in existing_tables:
        op.drop_table('challenge_rule_versions')

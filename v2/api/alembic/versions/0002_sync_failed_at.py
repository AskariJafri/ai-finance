"""remember when V1's bank update last failed"""

import sqlalchemy as sa

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "v1_credentials",
        sa.Column("sync_failed_at", sa.DateTime(timezone=True), nullable=True),
        schema="v2",
    )


def downgrade() -> None:
    op.drop_column("v1_credentials", "sync_failed_at", schema="v2")

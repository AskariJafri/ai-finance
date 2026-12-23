"""each user's own Plaid keys"""

import sqlalchemy as sa

from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    stamp = {"server_default": sa.text("now()"), "nullable": False}
    op.create_table(
        "plaid_keys",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("client_id", sa.String(length=120), nullable=False),
        sa.Column("secret_encrypted", sa.Text(), nullable=False),
        sa.Column("env", sa.String(length=12), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), **stamp),
        sa.Column("updated_at", sa.DateTime(timezone=True), **stamp),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_plaid_keys")),
        sa.UniqueConstraint("user_id", name=op.f("uq_plaid_keys_user_id")),
        schema="v2",
    )


def downgrade() -> None:
    op.drop_table("plaid_keys", schema="v2")

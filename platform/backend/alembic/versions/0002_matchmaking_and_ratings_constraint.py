"""add matchmaking_queue and ratings unique constraint

Revision ID: 0002
Revises: 0001
Create Date: 2026-05-29

"""
from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID
from alembic import op

revision: str = "0002"
down_revision: Union[str, None] = "0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Unique constraint on ratings(user_id, mode) for upserts
    op.create_unique_constraint("ratings_user_mode_key", "ratings", ["user_id", "mode"])

    # Public matchmaking queue
    op.create_table(
        "matchmaking_queue",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("display_name", sa.String(64), nullable=False),
        sa.Column("clerk_id", sa.String(128), nullable=True),
        sa.Column("mode", sa.String(16), nullable=False, server_default="ffa4"),
        sa.Column("joined_at", sa.DateTime, server_default=sa.text("NOW()")),
    )

    # Add 'public' and 'completed' to game enums (needed by queue and finalization)
    op.execute("ALTER TYPE gamemode ADD VALUE IF NOT EXISTS 'public'")
    op.execute("ALTER TYPE gamestatus ADD VALUE IF NOT EXISTS 'completed'")


def downgrade() -> None:
    op.drop_table("matchmaking_queue")
    op.drop_constraint("ratings_user_mode_key", "ratings", type_="unique")

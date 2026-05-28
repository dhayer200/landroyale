"""initial schema

Revision ID: 0001
Revises:
Create Date: 2026-05-27

"""
from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID, JSON
from alembic import op

revision: str = "0001"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("clerk_id", sa.String(128), nullable=False, unique=True),
        sa.Column("username", sa.String(32), nullable=False, unique=True),
        sa.Column("display_name", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime, nullable=True),
    )
    op.create_index("ix_users_clerk_id", "users", ["clerk_id"])

    op.create_table(
        "games",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("mode", sa.Enum("casual", "ranked_1v1", "ranked_ffa", "private", name="gamemode"), nullable=False),
        sa.Column("status", sa.Enum("lobby", "active", "finished", "abandoned", name="gamestatus"), nullable=False),
        sa.Column("timer_mode", sa.Enum("none", "blitz", "rapid", "classical", name="timermode"), nullable=True),
        sa.Column("invite_code", sa.String(8), nullable=True, unique=True),
        sa.Column("rng_seed", sa.Integer, nullable=True),
        sa.Column("max_players", sa.Integer, nullable=True),
        sa.Column("created_at", sa.DateTime, nullable=True),
        sa.Column("started_at", sa.DateTime, nullable=True),
        sa.Column("ended_at", sa.DateTime, nullable=True),
        sa.Column("winner_id", UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("turn_number", sa.Integer, nullable=True),
    )
    op.create_index("ix_games_invite_code", "games", ["invite_code"])

    op.create_table(
        "game_players",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("game_id", UUID(as_uuid=True), sa.ForeignKey("games.id"), nullable=False),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("seat_index", sa.Integer, nullable=False),
        sa.Column("display_name", sa.String(64), nullable=False),
        sa.Column("is_bot", sa.Boolean, nullable=True),
        sa.Column("bot_difficulty", sa.String(32), nullable=True),
        sa.Column("is_bankrupt", sa.Boolean, nullable=True),
        sa.Column("final_net_worth", sa.Integer, nullable=True),
    )

    op.create_table(
        "game_events",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("game_id", UUID(as_uuid=True), sa.ForeignKey("games.id"), nullable=False),
        sa.Column("sequence_number", sa.Integer, nullable=False),
        sa.Column("player_id", sa.Integer, nullable=True),
        sa.Column("event_type", sa.String(64), nullable=False),
        sa.Column("payload", JSON, nullable=False),
        sa.Column("created_at", sa.DateTime, nullable=True),
    )
    op.create_index("ix_game_events_game_id", "game_events", ["game_id"])

    op.create_table(
        "game_state_snapshots",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("game_id", UUID(as_uuid=True), sa.ForeignKey("games.id"), nullable=False, unique=True),
        sa.Column("turn_number", sa.Integer, nullable=False),
        sa.Column("state_json", JSON, nullable=False),
        sa.Column("updated_at", sa.DateTime, nullable=True),
    )

    op.create_table(
        "ratings",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("mode", sa.String(32), nullable=False),
        sa.Column("rating", sa.Float, nullable=True),
        sa.Column("rd", sa.Float, nullable=True),
        sa.Column("volatility", sa.Float, nullable=True),
        sa.Column("games_played", sa.Integer, nullable=True),
        sa.Column("wins", sa.Integer, nullable=True),
        sa.Column("updated_at", sa.DateTime, nullable=True),
    )


def downgrade() -> None:
    op.drop_table("ratings")
    op.drop_table("game_state_snapshots")
    op.drop_index("ix_game_events_game_id", "game_events")
    op.drop_table("game_events")
    op.drop_table("game_players")
    op.drop_index("ix_games_invite_code", "games")
    op.drop_table("games")
    op.drop_index("ix_users_clerk_id", "users")
    op.drop_table("users")
    op.execute("DROP TYPE IF EXISTS gamemode")
    op.execute("DROP TYPE IF EXISTS gamestatus")
    op.execute("DROP TYPE IF EXISTS timermode")

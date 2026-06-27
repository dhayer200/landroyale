"""
Database models for game state persistence.

Games are event-sourced: all state is reconstructable from the event log.
GameStateSnapshot caches state for fast retrieval (invalidated on each new event).
"""
import uuid
from datetime import datetime
from enum import Enum as PyEnum

from sqlalchemy import (
    Column, String, Integer, Boolean, DateTime, JSON,
    ForeignKey, Enum, Text, Float
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from app.db.base import Base


def _enum_values(obj):
    return [e.value for e in obj]


class GameMode(PyEnum):
    CASUAL = "casual"
    RANKED_1V1 = "ranked_1v1"
    RANKED_FFA = "ranked_ffa"
    PRIVATE = "private"


class GameStatus(PyEnum):
    LOBBY = "lobby"
    ACTIVE = "active"
    FINISHED = "finished"
    ABANDONED = "abandoned"


class TimerMode(PyEnum):
    NONE = "none"
    BLITZ = "blitz"
    RAPID = "rapid"
    CLASSICAL = "classical"


class User(Base):
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    clerk_id = Column(String(128), unique=True, nullable=False, index=True)
    username = Column(String(32), unique=True, nullable=False)
    display_name = Column(String(64), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    games = relationship("GamePlayer", back_populates="user")
    rating_1v1 = relationship("Rating", foreign_keys="Rating.user_id",
                               primaryjoin="and_(Rating.user_id==User.id, Rating.mode=='ranked_1v1')",
                               uselist=False)


class Game(Base):
    __tablename__ = "games"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    mode = Column(Enum(GameMode, values_callable=_enum_values), nullable=False, default=GameMode.CASUAL)
    status = Column(Enum(GameStatus, values_callable=_enum_values), nullable=False, default=GameStatus.LOBBY)
    timer_mode = Column(Enum(TimerMode, values_callable=_enum_values), default=TimerMode.NONE)
    invite_code = Column(String(8), unique=True, index=True, nullable=True)
    rng_seed = Column(Integer, nullable=True)
    max_players = Column(Integer, default=4)
    created_at = Column(DateTime, default=datetime.utcnow)
    started_at = Column(DateTime, nullable=True)
    ended_at = Column(DateTime, nullable=True)
    winner_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    turn_number = Column(Integer, default=0)

    players = relationship("GamePlayer", back_populates="game", order_by="GamePlayer.seat_index")
    events = relationship("GameEvent", back_populates="game", order_by="GameEvent.sequence_number")
    snapshots = relationship("GameStateSnapshot", back_populates="game")


class GamePlayer(Base):
    __tablename__ = "game_players"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    game_id = Column(UUID(as_uuid=True), ForeignKey("games.id"), nullable=False)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)  # null = bot
    seat_index = Column(Integer, nullable=False)  # 0..3 (player_id in engine)
    display_name = Column(String(64), nullable=False)
    is_bot = Column(Boolean, default=False)
    bot_difficulty = Column(String(32), nullable=True)
    is_bankrupt = Column(Boolean, default=False)
    final_net_worth = Column(Integer, nullable=True)

    game = relationship("Game", back_populates="players")
    user = relationship("User", back_populates="games")


class GameEvent(Base):
    """Immutable event log — source of truth for game state."""
    __tablename__ = "game_events"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    game_id = Column(UUID(as_uuid=True), ForeignKey("games.id"), nullable=False, index=True)
    sequence_number = Column(Integer, nullable=False)  # monotonic per game
    player_id = Column(Integer, nullable=True)          # seat_index of acting player
    event_type = Column(String(64), nullable=False)
    payload = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime, default=datetime.utcnow)

    game = relationship("Game", back_populates="events")


class GameStateSnapshot(Base):
    """Cached game state — rebuilt from events, never the source of truth."""
    __tablename__ = "game_state_snapshots"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    game_id = Column(UUID(as_uuid=True), ForeignKey("games.id"), nullable=False, unique=True)
    turn_number = Column(Integer, nullable=False)
    state_json = Column(JSON, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    game = relationship("Game", back_populates="snapshots")


class Rating(Base):
    __tablename__ = "ratings"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    mode = Column(String(32), nullable=False)  # 'ranked_1v1', 'ranked_ffa'
    rating = Column(Float, default=1500.0)     # Glicko-2 (displayed as "Elo" in UI)
    rd = Column(Float, default=350.0)          # rating deviation
    volatility = Column(Float, default=0.06)
    games_played = Column(Integer, default=0)
    wins = Column(Integer, default=0)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

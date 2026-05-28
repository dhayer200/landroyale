import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel

from app.models.game import GameMode, TimerMode


class CreateLobbyRequest(BaseModel):
    mode: GameMode = GameMode.PRIVATE
    timer_mode: TimerMode = TimerMode.NONE
    max_players: int = 4
    bot_count: int = 0
    bot_difficulty: str = "elizabeth"


class LobbyResponse(BaseModel):
    id: uuid.UUID
    mode: str
    status: str
    timer_mode: str
    invite_code: str | None
    max_players: int
    player_count: int
    created_at: datetime

    model_config = {"from_attributes": True}


class PlayerResponse(BaseModel):
    id: uuid.UUID
    seat_index: int
    display_name: str
    is_bot: bool
    bot_difficulty: str | None
    is_bankrupt: bool

    model_config = {"from_attributes": True}


class GameEventResponse(BaseModel):
    id: uuid.UUID
    sequence_number: int
    player_id: int | None
    event_type: str
    payload: dict[str, Any]
    created_at: datetime

    model_config = {"from_attributes": True}


class GameStateResponse(BaseModel):
    game_id: uuid.UUID
    turn_number: int
    state: dict[str, Any]


class RatingResponse(BaseModel):
    user_id: uuid.UUID
    mode: str
    rating: float
    rd: float
    games_played: int
    wins: int

    model_config = {"from_attributes": True}

import random
import string
import uuid

from fastapi import APIRouter, Depends, HTTPException, Header
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import get_db
from app.models.game import Game, GamePlayer, GameMode, GameStatus, TimerMode
from app.schemas.game import CreateLobbyRequest, LobbyResponse, PlayerResponse

router = APIRouter()


def _gen_invite_code(length: int = 8) -> str:
    return "".join(random.choices(string.ascii_uppercase + string.digits, k=length))


def _clerk_user_id(x_user_id: str | None = Header(default=None)) -> str | None:
    return x_user_id


@router.post("", response_model=LobbyResponse)
async def create_lobby(
    body: CreateLobbyRequest,
    db: AsyncSession = Depends(get_db),
    user_id: str | None = Depends(_clerk_user_id),
):
    invite_code = _gen_invite_code() if body.mode == GameMode.PRIVATE else None

    game = Game(
        mode=body.mode,
        status=GameStatus.LOBBY,
        timer_mode=body.timer_mode,
        invite_code=invite_code,
        max_players=body.max_players,
    )
    db.add(game)
    await db.flush()

    # Add bots
    for i in range(body.bot_count):
        bot = GamePlayer(
            game_id=game.id,
            seat_index=i,
            display_name=f"Elizabeth ({body.bot_difficulty})",
            is_bot=True,
            bot_difficulty=body.bot_difficulty,
        )
        db.add(bot)

    await db.commit()
    await db.refresh(game)

    return LobbyResponse(
        id=game.id,
        mode=game.mode.value,
        status=game.status.value,
        timer_mode=game.timer_mode.value,
        invite_code=game.invite_code,
        max_players=game.max_players,
        player_count=body.bot_count,
        created_at=game.created_at,
    )


@router.get("/{invite_code}", response_model=LobbyResponse)
async def get_lobby(invite_code: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Game).where(Game.invite_code == invite_code))
    game = result.scalar_one_or_none()
    if not game:
        raise HTTPException(status_code=404, detail="Lobby not found")

    player_count_result = await db.execute(
        select(GamePlayer).where(GamePlayer.game_id == game.id)
    )
    players = player_count_result.scalars().all()

    return LobbyResponse(
        id=game.id,
        mode=game.mode.value,
        status=game.status.value,
        timer_mode=game.timer_mode.value,
        invite_code=game.invite_code,
        max_players=game.max_players,
        player_count=len(players),
        created_at=game.created_at,
    )


@router.post("/{invite_code}/join", response_model=PlayerResponse)
async def join_lobby(
    invite_code: str,
    display_name: str,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Game).where(Game.invite_code == invite_code))
    game = result.scalar_one_or_none()
    if not game:
        raise HTTPException(status_code=404, detail="Lobby not found")
    if game.status != GameStatus.LOBBY:
        raise HTTPException(status_code=400, detail="Game already started")

    players_result = await db.execute(
        select(GamePlayer).where(GamePlayer.game_id == game.id)
    )
    players = players_result.scalars().all()

    if len(players) >= game.max_players:
        raise HTTPException(status_code=400, detail="Lobby is full")

    taken_seats = {p.seat_index for p in players}
    seat = next(i for i in range(game.max_players) if i not in taken_seats)

    player = GamePlayer(
        game_id=game.id,
        seat_index=seat,
        display_name=display_name,
        is_bot=False,
    )
    db.add(player)
    await db.commit()
    await db.refresh(player)

    return PlayerResponse(
        id=player.id,
        seat_index=player.seat_index,
        display_name=player.display_name,
        is_bot=player.is_bot,
        bot_difficulty=player.bot_difficulty,
        is_bankrupt=player.is_bankrupt,
    )

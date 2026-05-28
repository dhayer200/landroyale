import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import get_db
from app.models.game import Game, GameEvent, GameStateSnapshot, GameStatus
from app.schemas.game import GameEventResponse, GameStateResponse

router = APIRouter()


@router.get("/{game_id}/events", response_model=list[GameEventResponse])
async def get_events(
    game_id: uuid.UUID,
    since: int = 0,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(GameEvent)
        .where(GameEvent.game_id == game_id, GameEvent.sequence_number > since)
        .order_by(GameEvent.sequence_number)
    )
    events = result.scalars().all()
    return [
        GameEventResponse(
            id=e.id,
            sequence_number=e.sequence_number,
            player_id=e.player_id,
            event_type=e.event_type,
            payload=e.payload,
            created_at=e.created_at,
        )
        for e in events
    ]


@router.get("/{game_id}/state", response_model=GameStateResponse)
async def get_state(game_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(GameStateSnapshot).where(GameStateSnapshot.game_id == game_id)
    )
    snap = result.scalar_one_or_none()
    if not snap:
        raise HTTPException(status_code=404, detail="No state snapshot available")

    return GameStateResponse(
        game_id=game_id,
        turn_number=snap.turn_number,
        state=snap.state_json,
    )


@router.post("/{game_id}/start")
async def start_game(game_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Game).where(Game.id == game_id))
    game = result.scalar_one_or_none()
    if not game:
        raise HTTPException(status_code=404, detail="Game not found")
    if game.status != GameStatus.LOBBY:
        raise HTTPException(status_code=400, detail="Game is not in lobby state")

    from app.game.session import GameSessionManager
    manager = GameSessionManager.get_instance()
    await manager.start_game(game_id, db)

    return {"status": "started", "game_id": str(game_id)}

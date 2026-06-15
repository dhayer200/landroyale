"""
GameSessionManager: bridges GameWrapper (step-by-step engine adapter) to WebSocket.

Each active game has one GameSession in memory:
  - Holds a GameWrapper (engine_adapter.py) as the source of truth
  - Persists every action as a GameEvent row (event-sourced log)
  - Updates the GameStateSnapshot cache after each event
  - Broadcasts events to all connected WebSocket clients
  - Handles bot turns automatically after each human action
  - Enforces turn timers (Blitz/Rapid/Classical)
"""

import asyncio
import json
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import AsyncSessionLocal
from app.models.game import Game, GameEvent, GamePlayer, GameStateSnapshot, GameStatus, TimerMode
from app.core.config import settings
from app.game.engine_adapter import GameWrapper


class ConnectionManager:
    def __init__(self):
        self._rooms: dict[uuid.UUID, list[Any]] = {}

    def connect(self, game_id: uuid.UUID, ws: Any):
        self._rooms.setdefault(game_id, []).append(ws)

    def disconnect(self, game_id: uuid.UUID, ws: Any):
        room = self._rooms.get(game_id, [])
        if ws in room:
            room.remove(ws)

    async def broadcast(self, game_id: uuid.UUID, message: dict):
        room = self._rooms.get(game_id, [])
        dead = []
        for ws in room:
            try:
                await ws.send_text(json.dumps(message))
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(game_id, ws)


connection_manager = ConnectionManager()


class GameSession:
    def __init__(self, game_id: uuid.UUID, game_row: Game, players: list[GamePlayer]):
        self.game_id = game_id
        self.game_row = game_row
        self.players = players
        self._wrapper: GameWrapper | None = None
        self._sequence: int = 0
        self._timer_task: asyncio.Task | None = None
        self._bot_turn_delay: float = 0.5   # pause before bot takes its turn
        self._bot_event_delay: float = 0.15  # pause between bot sub-events

    async def initialize(self):
        player_names = [p.display_name for p in sorted(self.players, key=lambda x: x.seat_index)]
        bot_seats = {p.seat_index for p in self.players if p.is_bot}

        self._wrapper = GameWrapper(
            player_names=player_names,
            bot_seats=bot_seats,
            seed=self.game_row.rng_seed,
        )

        await self._emit_event(
            event_type="game_start",
            payload={
                "players": [
                    {"seat": p.seat_index, "name": p.display_name, "is_bot": p.is_bot}
                    for p in sorted(self.players, key=lambda x: x.seat_index)
                ],
                "mode": self.game_row.mode.value,
                "timer_mode": self.game_row.timer_mode.value,
            },
        )

    async def _emit_event(self, event_type: str, payload: dict, player_id: int | None = None):
        self._sequence += 1
        async with AsyncSessionLocal() as db:
            event = GameEvent(
                game_id=self.game_id,
                sequence_number=self._sequence,
                player_id=player_id,
                event_type=event_type,
                payload=payload,
            )
            db.add(event)
            await db.commit()

        await connection_manager.broadcast(
            self.game_id,
            {"type": event_type, "seq": self._sequence, "player_id": player_id, **payload},
        )

    async def _save_snapshot(self):
        if self._wrapper is None:
            return
        state = self._wrapper.get_state_dict()
        async with AsyncSessionLocal() as db:
            result = await db.execute(
                select(GameStateSnapshot).where(GameStateSnapshot.game_id == self.game_id)
            )
            snap = result.scalar_one_or_none()
            if snap:
                snap.state_json = state
                snap.turn_number = state["turn_number"]
                snap.updated_at = datetime.utcnow()
            else:
                snap = GameStateSnapshot(
                    game_id=self.game_id,
                    turn_number=state["turn_number"],
                    state_json=state,
                )
                db.add(snap)
            await db.commit()

    def _timer_seconds(self) -> int | None:
        t = self.game_row.timer_mode
        if t == TimerMode.BLITZ:
            return settings.turn_timer_blitz_sec
        if t == TimerMode.RAPID:
            return settings.turn_timer_rapid_sec
        if t == TimerMode.CLASSICAL:
            return settings.turn_timer_classical_sec
        return None

    async def _start_turn_timer(self, seat_index: int):
        seconds = self._timer_seconds()
        if seconds is None:
            return

        async def _timeout():
            await asyncio.sleep(seconds)
            await self._emit_event(
                event_type="turn_timeout",
                player_id=seat_index,
                payload={"seat": seat_index, "seconds": seconds},
            )

        if self._timer_task and not self._timer_task.done():
            self._timer_task.cancel()
        self._timer_task = asyncio.create_task(_timeout())

    def _cancel_timer(self):
        if self._timer_task and not self._timer_task.done():
            self._timer_task.cancel()

    async def handle_action(self, seat_index: int, action: str, params: dict) -> dict:
        if self._wrapper is None:
            return {"ok": False, "error": "Game not initialized"}

        # Config actions that any player can send at any time
        if action == "set_bot_speed":
            level = params.get("level", "normal")
            delays = {
                "fast":      (0.1, 0.04),
                "normal":    (0.5, 0.15),
                "slow":      (2.0, 0.6),
                "very_slow": (5.0, 1.5),
            }
            self._bot_turn_delay, self._bot_event_delay = delays.get(level, (0.5, 0.15))
            return {"ok": True}

        current = self._wrapper.current_player_index
        if seat_index != current:
            return {"ok": False, "error": "Not your turn"}

        self._cancel_timer()

        try:
            result = self._wrapper.apply_action(action, params)
        except ValueError as e:
            return {"ok": False, "error": str(e)}

        await self._emit_event(event_type=action, player_id=seat_index, payload=result)
        await self._save_snapshot()

        if self._wrapper.is_over():
            await self._finalize_game()
        else:
            next_seat = self._wrapper.current_player_index
            await self._start_turn_timer(next_seat)
            await self._maybe_bot_turn()

        return {"ok": True}

    async def _maybe_bot_turn(self):
        if self._wrapper is None or self._wrapper.is_over():
            return
        if not self._wrapper.is_bot_turn():
            return

        await asyncio.sleep(self._bot_turn_delay)

        seat = self._wrapper.current_player_index
        events = self._wrapper.run_bot_turn()

        for event_type, payload in events:
            await self._emit_event(event_type=event_type, player_id=seat, payload=payload)
            await asyncio.sleep(self._bot_event_delay)

        await self._save_snapshot()

        if self._wrapper.is_over():
            await self._finalize_game()
        else:
            next_seat = self._wrapper.current_player_index
            await self._start_turn_timer(next_seat)
            await self._maybe_bot_turn()

    async def _finalize_game(self):
        winner_seat = self._wrapper.winner() if self._wrapper else None
        async with AsyncSessionLocal() as db:
            result = await db.execute(select(Game).where(Game.id == self.game_id))
            game = result.scalar_one()
            game.status = GameStatus.FINISHED
            game.ended_at = datetime.utcnow()
            await db.commit()

        await self._emit_event(
            event_type="game_end",
            payload={"winner_seat": winner_seat},
        )


class GameSessionManager:
    _instance: "GameSessionManager | None" = None
    _sessions: dict[uuid.UUID, GameSession] = {}

    @classmethod
    def get_instance(cls) -> "GameSessionManager":
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    async def start_game(self, game_id: uuid.UUID, db: AsyncSession) -> GameSession:
        result = await db.execute(select(Game).where(Game.id == game_id))
        game = result.scalar_one()

        players_result = await db.execute(
            select(GamePlayer).where(GamePlayer.game_id == game_id)
        )
        players = players_result.scalars().all()

        game.status = GameStatus.ACTIVE
        game.started_at = datetime.utcnow()
        await db.commit()

        session = GameSession(game_id, game, list(players))
        self._sessions[game_id] = session
        await session.initialize()
        await session._maybe_bot_turn()
        return session

    def get_session(self, game_id: uuid.UUID) -> GameSession | None:
        return self._sessions.get(game_id)

    def remove_session(self, game_id: uuid.UUID):
        self._sessions.pop(game_id, None)

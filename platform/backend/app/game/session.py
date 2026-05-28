"""
GameSessionManager: bridges the Python rules engine to WebSocket connections.

Each active game runs one GameSession in memory. The session:
  - Holds an engine.game.MonopolyGame instance as source of truth
  - Persists every action as a GameEvent row (event-sourced log)
  - Updates the GameStateSnapshot cache after each event
  - Broadcasts state diffs to all connected WebSocket clients
  - Handles bot turns automatically (runs Elizabeth on the server)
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


class ConnectionManager:
    """Manages WebSocket connections per game."""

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
        self._engine_game: Any = None
        self._sequence: int = 0
        self._timer_task: asyncio.Task | None = None

    async def initialize(self):
        """Build the engine game from player list, emit game_start event."""
        import sys
        import os
        engine_path = os.path.join(
            os.path.dirname(__file__), "../../../../.."
        )
        if engine_path not in sys.path:
            sys.path.insert(0, engine_path)

        from engine.game import MonopolyGame
        from engine.board import STARTING_CASH

        player_names = [p.display_name for p in sorted(self.players, key=lambda x: x.seat_index)]
        self._engine_game = MonopolyGame(player_names, seed=self.game_row.rng_seed)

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

    async def _emit_event(
        self,
        event_type: str,
        payload: dict,
        player_id: int | None = None,
    ) -> GameEvent:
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
        return event

    async def _save_snapshot(self):
        if self._engine_game is None:
            return
        state = self._engine_game.get_state_dict()
        async with AsyncSessionLocal() as db:
            result = await db.execute(
                select(GameStateSnapshot).where(GameStateSnapshot.game_id == self.game_id)
            )
            snap = result.scalar_one_or_none()
            if snap:
                snap.state_json = state
                snap.turn_number = self._engine_game.turn_number
                snap.updated_at = datetime.utcnow()
            else:
                snap = GameStateSnapshot(
                    game_id=self.game_id,
                    turn_number=self._engine_game.turn_number,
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
                payload={"seat": seat_index},
            )

        if self._timer_task and not self._timer_task.done():
            self._timer_task.cancel()
        self._timer_task = asyncio.create_task(_timeout())

    def _cancel_timer(self):
        if self._timer_task and not self._timer_task.done():
            self._timer_task.cancel()

    async def handle_action(self, seat_index: int, action: str, params: dict) -> dict:
        """
        Process a player action from WebSocket.
        Returns {"ok": True/False, "error": str | None}.
        """
        if self._engine_game is None:
            return {"ok": False, "error": "Game not initialized"}

        current_player = self._engine_game.current_player_index
        if seat_index != current_player:
            return {"ok": False, "error": "Not your turn"}

        self._cancel_timer()

        try:
            result = self._engine_game.apply_action(action, params)
        except Exception as e:
            return {"ok": False, "error": str(e)}

        await self._emit_event(
            event_type=action,
            player_id=seat_index,
            payload={**params, **(result or {})},
        )
        await self._save_snapshot()

        if self._engine_game.is_over():
            await self._finalize_game()
        else:
            next_seat = self._engine_game.current_player_index
            await self._start_turn_timer(next_seat)
            await self._maybe_bot_turn()

        return {"ok": True}

    async def _maybe_bot_turn(self):
        """If current player is a bot, run Elizabeth automatically."""
        if self._engine_game is None or self._engine_game.is_over():
            return

        seat = self._engine_game.current_player_index
        player_row = next((p for p in self.players if p.seat_index == seat), None)
        if player_row is None or not player_row.is_bot:
            return

        await asyncio.sleep(0.5)  # small delay so clients see the turn handoff

        from bot.elizabeth import ElizabethBot
        state = self._engine_game.get_game_state()
        bot = ElizabethBot(player_id=seat)

        actions = bot.decide_all_actions(state)
        for action, params in actions:
            result = self._engine_game.apply_action(action, params)
            await self._emit_event(
                event_type=action,
                player_id=seat,
                payload={**params, **(result or {})},
            )
            if self._engine_game.is_over():
                break

        await self._save_snapshot()

        if self._engine_game.is_over():
            await self._finalize_game()
        else:
            next_seat = self._engine_game.current_player_index
            await self._start_turn_timer(next_seat)
            await self._maybe_bot_turn()

    async def _finalize_game(self):
        winner_seat = self._engine_game.winner()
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

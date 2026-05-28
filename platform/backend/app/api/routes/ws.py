"""
WebSocket endpoint for real-time game play.

Protocol (JSON messages):
  Client → Server:
    {"action": "roll_dice"}
    {"action": "buy_property"}
    {"action": "decline_property"}
    {"action": "auction_bid", "amount": 150}
    {"action": "build_house", "position": 11}
    {"action": "mortgage", "position": 6}
    {"action": "unmortgage", "position": 6}
    {"action": "trade_offer", ...}
    {"action": "trade_accept", "offer_id": "..."}
    {"action": "trade_reject", "offer_id": "..."}
    {"action": "end_turn"}

  Server → Client:
    {"type": "game_start", ...}
    {"type": "<action>", "seq": N, "player_id": N, ...}
    {"type": "turn_timeout", "seat": N}
    {"type": "game_end", "winner_seat": N}
    {"type": "error", "message": "..."}
"""

import json
import uuid

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.game.session import connection_manager, GameSessionManager

router = APIRouter()


@router.websocket("/game/{game_id}/{seat_index}")
async def game_ws(websocket: WebSocket, game_id: uuid.UUID, seat_index: int):
    await websocket.accept()
    connection_manager.connect(game_id, websocket)

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await websocket.send_text(json.dumps({"type": "error", "message": "Invalid JSON"}))
                continue

            action = msg.get("action")
            if not action:
                await websocket.send_text(json.dumps({"type": "error", "message": "Missing action"}))
                continue

            manager = GameSessionManager.get_instance()
            session = manager.get_session(game_id)
            if session is None:
                await websocket.send_text(json.dumps({"type": "error", "message": "Game session not found"}))
                continue

            params = {k: v for k, v in msg.items() if k != "action"}
            result = await session.handle_action(seat_index, action, params)

            if not result["ok"]:
                await websocket.send_text(
                    json.dumps({"type": "error", "message": result.get("error", "Unknown error")})
                )

    except WebSocketDisconnect:
        connection_manager.disconnect(game_id, websocket)

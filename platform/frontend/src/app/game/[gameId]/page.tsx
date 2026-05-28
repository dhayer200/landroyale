"use client";

import { useEffect, useReducer, useCallback } from "react";
import { useParams } from "next/navigation";
import { useGameSocket } from "@/lib/useGameSocket";
import type { GameState, GameEvent } from "@/types/game";

const PLAYER_COLORS = ["#60a5fa", "#34d399", "#f87171", "#fbbf24"];

function gameReducer(state: GameState | null, event: GameEvent): GameState | null {
  if (!state && event.type !== "game_start") return state;

  switch (event.type) {
    case "game_start":
      return {
        turn_number: 0,
        current_player: 0,
        phase: "acquisition",
        players: (event.players as Array<{ seat: number; name: string }>).map((p) => ({
          player_id: p.seat,
          name: p.name,
          cash: 1500,
          position: 0,
          in_jail: false,
          jail_turns: 0,
          properties: {},
          mortgaged: [],
          is_bankrupt: false,
          goojf_cards: 0,
        })),
        is_over: false,
        winner: null,
        ownership: {},
        houses_in_bank: 32,
        hotels_in_bank: 12,
        pending_action: null,
        pending_position: null,
      };
    case "game_end":
      return state ? { ...state, is_over: true, winner: event.winner_seat as number } : state;
    default:
      // For now just update turn_number as events come in
      return state ? { ...state, turn_number: event.seq } : state;
  }
}

const SEAT_STORAGE_KEY = "monopolyiq_seat";

export default function GamePage() {
  const { gameId } = useParams<{ gameId: string }>();
  const [gameState, dispatch] = useReducer(gameReducer, null);

  const seatIndex = typeof window !== "undefined"
    ? parseInt(sessionStorage.getItem(SEAT_STORAGE_KEY) ?? "0", 10)
    : 0;

  const handleEvent = useCallback((event: GameEvent) => {
    dispatch(event);
  }, []);

  const { send } = useGameSocket(gameId, seatIndex, handleEvent);

  // Load initial state from snapshot
  useEffect(() => {
    fetch(`/api/games/${gameId}/state`)
      .then((r) => r.json())
      .then((data) => {
        dispatch({ type: "snapshot", seq: 0, player_id: null, state: data.state });
      })
      .catch(() => {/* game not started yet, wait for game_start event */});
  }, [gameId]);

  const myTurn = gameState?.current_player === seatIndex;

  function rollDice() { send("roll_dice"); }
  function buyProperty() { send("buy_property"); }
  function declineProperty() { send("decline_property"); }
  function endTurn() { send("end_turn"); }

  if (!gameState) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="text-white/40">Waiting for game to start...</p>
      </main>
    );
  }

  if (gameState.is_over) {
    const winner = gameState.players.find((p) => p.player_id === gameState.winner);
    return (
      <main className="min-h-screen flex items-center justify-center">
        <div className="text-center space-y-4">
          <h1 className="text-4xl font-bold">Game Over</h1>
          <p className="text-xl text-white/60">{winner?.name ?? "Unknown"} wins!</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex flex-col lg:flex-row">
      {/* Board placeholder */}
      <div className="flex-1 bg-green-950/30 border border-white/5 rounded-lg m-4 flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="text-white/20 text-sm">Board rendering</div>
          <div className="font-mono text-xs text-white/10">Turn {gameState.turn_number}</div>
        </div>
      </div>

      {/* Side panel */}
      <aside className="w-full lg:w-80 flex flex-col gap-4 p-4">
        {/* Players */}
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-white/60 uppercase tracking-wider">Players</h2>
          {gameState.players.map((p) => (
            <div
              key={p.player_id}
              className={`flex items-center gap-3 p-3 rounded-lg border transition-colors ${
                p.player_id === gameState.current_player
                  ? "border-white/30 bg-white/5"
                  : "border-white/10"
              }`}
            >
              <div
                className="w-3 h-3 rounded-full flex-shrink-0"
                style={{ background: PLAYER_COLORS[p.player_id] }}
              />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{p.name}</div>
                <div className="text-xs text-white/40">${p.cash.toLocaleString()}</div>
              </div>
              {p.player_id === seatIndex && (
                <span className="text-xs text-white/30">you</span>
              )}
            </div>
          ))}
        </div>

        {/* Action panel */}
        {myTurn && !gameState.is_over && (
          <div className="space-y-2 mt-auto">
            <h2 className="text-sm font-semibold text-white/60 uppercase tracking-wider">Your Turn</h2>

            {gameState.pending_action === "buy_or_auction" ? (
              <div className="space-y-2">
                <button
                  onClick={buyProperty}
                  className="w-full py-2 rounded-md bg-white text-black text-sm font-semibold hover:bg-white/90 transition-colors"
                >
                  Buy Property
                </button>
                <button
                  onClick={declineProperty}
                  className="w-full py-2 rounded-md border border-white/20 text-sm hover:bg-white/5 transition-colors"
                >
                  Decline (Auction)
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <button
                  onClick={rollDice}
                  className="w-full py-2 rounded-md bg-white text-black text-sm font-semibold hover:bg-white/90 transition-colors"
                >
                  Roll Dice
                </button>
                <button
                  onClick={endTurn}
                  className="w-full py-2 rounded-md border border-white/20 text-sm hover:bg-white/5 transition-colors"
                >
                  End Turn
                </button>
              </div>
            )}
          </div>
        )}

        {!myTurn && !gameState.is_over && (
          <div className="mt-auto p-3 rounded-lg border border-white/10 text-center">
            <p className="text-sm text-white/40">
              Waiting for {gameState.players[gameState.current_player]?.name}...
            </p>
          </div>
        )}
      </aside>
    </main>
  );
}

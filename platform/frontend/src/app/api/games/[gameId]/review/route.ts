import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { applyAction } from "@/lib/game/engine";
import { chooseBotAction } from "@/lib/game/bot";
import type { GameState } from "@/lib/game/types";

export interface ReviewMistake {
  seq: number;
  seat: number;
  playerName: string;
  action: string;
  recommended: string;
  reason: string;
  severity: "blunder" | "mistake" | "inaccuracy";
  stateBefore: Partial<GameState>;
  keyframeIndex?: number;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ gameId: string }> },
) {
  try {
    const { gameId } = await params;

    const game = await queryOne<{ status: string }>(
      "SELECT status FROM games WHERE id = $1", [gameId],
    );
    if (!game) return NextResponse.json({ error: "Game not found" }, { status: 404 });

    // Load initial snapshot (turn 0 = game start state)
    const snap = await queryOne<{ state_json: unknown }>(
      "SELECT state_json FROM game_state_snapshots WHERE game_id = $1", [gameId],
    );
    if (!snap) return NextResponse.json({ error: "No snapshot found" }, { status: 404 });

    // Load all events in order
    const events = await query<{ sequence_number: number; player_id: number | null; event_type: string; payload: unknown }>(
      "SELECT sequence_number, player_id, event_type, payload FROM game_events WHERE game_id = $1 ORDER BY sequence_number",
      [gameId],
    );

    // Load players to know who is bot vs human
    const players = await query<{ seat_index: number; display_name: string; is_bot: boolean }>(
      "SELECT seat_index, display_name, is_bot FROM game_players WHERE game_id = $1 ORDER BY seat_index",
      [gameId],
    );
    const botSeats = new Set(players.filter(p => p.is_bot).map(p => p.seat_index));

    // Walk through events and re-derive state at each human decision point
    let state = snap.state_json as GameState;
    const mistakes: ReviewMistake[] = [];
    const keyframes: { seq: number; label: string; state: GameState }[] = [
      { seq: 0, label: "Game start", state: structuredClone(state) as GameState },
    ];
    const summary = { totalHumanActions: 0, blunders: 0, mistakes: 0, inaccuracies: 0 };

    // Action types that represent a human decision worth analyzing
    const decisionActions = new Set([
      "buy_property", "decline_property", "build_house", "sell_house",
      "mortgage", "unmortgage", "pay_bail", "use_goojf", "auction_bid", "auction_pass",
      "end_turn",
    ]);

    for (const ev of events) {
      const payload = ev.payload as Record<string, unknown>;
      const action = ev.event_type;
      const seatIndex = ev.player_id;

      if (seatIndex === null || seatIndex === undefined) continue;
      if (botSeats.has(seatIndex)) {
        // Apply bot action to advance state
        if (payload.action) {
          const res = applyAction(state, seatIndex, payload.action as string, (payload.params ?? {}) as Record<string, unknown>);
          if (res.ok) state = res.state;
        }
        continue;
      }

      if (!decisionActions.has(action)) {
        // Non-decision event (roll_dice, etc.) — still apply to advance state
        if (payload.action) {
          const res = applyAction(state, seatIndex, payload.action as string, (payload.params ?? {}) as Record<string, unknown>);
          if (res.ok) state = res.state;
        }
        continue;
      }

      summary.totalHumanActions++;

      // What did Elizabeth recommend at this state?
      const recommended = chooseBotAction(state, seatIndex);
      const actualAction = payload.action as string ?? action;
      const actualParams = (payload.params ?? {}) as Record<string, unknown>;

      if (recommended && recommended.action !== actualAction) {
        // Classify severity by how divergent the choice is
        let severity: "blunder" | "mistake" | "inaccuracy" = "inaccuracy";
        let reason = "";

        if (actualAction === "decline_property" && recommended.action === "buy_property") {
          severity = "blunder";
          reason = `Elizabeth would buy — declining triggers an auction where opponents may win it cheaper`;
        } else if (actualAction === "buy_property" && recommended.action === "decline_property") {
          const player = state.players[seatIndex];
          severity = player && player.cash < 150 ? "blunder" : "mistake";
          reason = `Elizabeth would decline — buying leaves too little cash reserve (bankruptcy risk)`;
        } else if (actualAction === "end_turn" && recommended.action === "build_house") {
          severity = "mistake";
          reason = `Elizabeth would build a house — missed rent income opportunity`;
        } else if (actualAction === "auction_pass" && recommended.action === "auction_bid") {
          severity = "mistake";
          reason = `Elizabeth would bid — property is undervalued at current price`;
        } else if (actualAction === "end_turn" && recommended.action === "mortgage") {
          severity = "inaccuracy";
          reason = `Elizabeth would mortgage a low-value property to increase cash reserve`;
        } else {
          reason = `Elizabeth recommends "${recommended.action}" instead`;
        }

        const player = state.players[seatIndex];
        mistakes.push({
          seq: ev.sequence_number,
          seat: seatIndex,
          playerName: player?.name ?? `Seat ${seatIndex}`,
          action: actualAction,
          recommended: recommended.action,
          reason,
          severity,
          stateBefore: structuredClone(state) as GameState,
          keyframeIndex: keyframes.length,
        });
        keyframes.push({
          seq: ev.sequence_number,
          label: `${player?.name ?? "Player"} · ${actualAction}`,
          state: structuredClone(state) as GameState,
        });

        if (severity === "blunder") summary.blunders++;
        else if (severity === "mistake") summary.mistakes++;
        else summary.inaccuracies++;
      }

      // Advance state with actual action taken
      const res = applyAction(state, seatIndex, actualAction, actualParams);
      if (res.ok) state = res.state;
    }

    // Accuracy score: 100% minus weighted mistake penalty
    const penalty = summary.blunders * 8 + summary.mistakes * 4 + summary.inaccuracies * 1;
    const accuracy = Math.max(0, Math.round(100 - (summary.totalHumanActions > 0 ? (penalty / summary.totalHumanActions) * 20 : 0)));

    return NextResponse.json({
      gameId,
      accuracy,
      summary,
      mistakes,
      keyframes,
      totalEvents: events.length,
    });
  } catch (e) {
    console.error("[GET /api/games/[gameId]/review]", e);
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

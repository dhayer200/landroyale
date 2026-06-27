import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { chooseBotAction } from "@/lib/game/bot";
import type { GameState } from "@/lib/game/types";
import {
  buildReplayKeyframes,
  keyframeIndexForSeq,
  replayOneEvent,
  type StoredGameEvent,
} from "@/lib/game/replay";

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

const DECISION_ACTIONS = new Set([
  "buy_property",
  "decline_property",
  "build_house",
  "sell_house",
  "mortgage",
  "unmortgage",
  "pay_bail",
  "use_goojf",
  "auction_bid",
  "auction_pass",
  "end_turn",
]);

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

    const snap = await queryOne<{ state_json: unknown }>(
      "SELECT state_json FROM game_state_snapshots WHERE game_id = $1", [gameId],
    );
    if (!snap) return NextResponse.json({ error: "No snapshot found" }, { status: 404 });

    const events = await query<StoredGameEvent>(
      "SELECT sequence_number, player_id, event_type, payload FROM game_events WHERE game_id = $1 ORDER BY sequence_number",
      [gameId],
    );

    const players = await query<{ seat_index: number; display_name: string; is_bot: boolean }>(
      "SELECT seat_index, display_name, is_bot FROM game_players WHERE game_id = $1 ORDER BY seat_index",
      [gameId],
    );
    const botSeats = new Set(players.filter(p => p.is_bot).map(p => p.seat_index));

    const initialState = snap.state_json as GameState;
    const keyframes = buildReplayKeyframes(initialState, events);

    const mistakes: ReviewMistake[] = [];
    const summary = { totalHumanActions: 0, blunders: 0, mistakes: 0, inaccuracies: 0 };

    let state = structuredClone(initialState) as GameState;

    for (const ev of events) {
      const payload = typeof ev.payload === "string"
        ? JSON.parse(ev.payload) as Record<string, unknown>
        : (ev.payload ?? {}) as Record<string, unknown>;
      const action = ev.event_type;
      const seatIndex = ev.player_id;

      if (seatIndex === null || seatIndex === undefined) {
        const next = replayOneEvent(state, ev);
        if (next) state = next;
        continue;
      }

      const isHumanDecision = !botSeats.has(seatIndex) && DECISION_ACTIONS.has(action);

      if (isHumanDecision) {
        summary.totalHumanActions++;
        const recommended = chooseBotAction(state, seatIndex);
        const actualAction = action;

        if (recommended && recommended.action !== actualAction) {
          let severity: "blunder" | "mistake" | "inaccuracy" = "inaccuracy";
          let reason = "";

          if (actualAction === "decline_property" && recommended.action === "buy_property") {
            severity = "blunder";
            reason = "Elizabeth would buy — declining triggers an auction where opponents may win it cheaper";
          } else if (actualAction === "buy_property" && recommended.action === "decline_property") {
            const player = state.players[seatIndex];
            severity = player && player.cash < 150 ? "blunder" : "mistake";
            reason = "Elizabeth would decline — buying leaves too little cash reserve (bankruptcy risk)";
          } else if (actualAction === "end_turn" && recommended.action === "build_house") {
            severity = "mistake";
            reason = "Elizabeth would build a house — missed rent income opportunity";
          } else if (actualAction === "auction_pass" && recommended.action === "auction_bid") {
            severity = "mistake";
            reason = "Elizabeth would bid — property is undervalued at current price";
          } else if (actualAction === "end_turn" && recommended.action === "mortgage") {
            severity = "inaccuracy";
            reason = "Elizabeth would mortgage a low-value property to increase cash reserve";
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
            keyframeIndex: keyframeIndexForSeq(keyframes, ev.sequence_number),
          });

          if (severity === "blunder") summary.blunders++;
          else if (severity === "mistake") summary.mistakes++;
          else summary.inaccuracies++;
        }
      }

      const next = replayOneEvent(state, ev);
      if (next) state = next;
    }

    const penalty = summary.blunders * 8 + summary.mistakes * 4 + summary.inaccuracies * 1;
    const accuracy = Math.max(
      0,
      Math.round(100 - (summary.totalHumanActions > 0 ? (penalty / summary.totalHumanActions) * 20 : 0)),
    );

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

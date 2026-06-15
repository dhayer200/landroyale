import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { getSession } from "@/lib/game/session";
import { getAvailableActions } from "@/lib/game/engine";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ gameId: string }> },
) {
  try {
    const { gameId } = await params;
    const { searchParams } = new URL(req.url);
    const seatIndex = parseInt(searchParams.get("seat") ?? "0", 10);

    // Try in-memory session first (fast path)
    const session = getSession(gameId);
    if (session) {
      return NextResponse.json({
        game_id: gameId,
        turn_number: session.state.turnNumber,
        state: session.state,
        availableActions: getAvailableActions(session.state, seatIndex),
      });
    }

    // Fall back to DB snapshot
    const snap = await queryOne<{ turn_number: number; state_json: unknown }>(
      "SELECT turn_number, state_json FROM game_state_snapshots WHERE game_id = $1",
      [gameId],
    );

    if (!snap) return NextResponse.json({ error: "No state available" }, { status: 404 });

    return NextResponse.json({
      game_id: gameId,
      turn_number: snap.turn_number,
      state: snap.state_json,
      availableActions: [],
    });
  } catch (e) {
    console.error("[GET /api/games/[gameId]/state]", e);
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

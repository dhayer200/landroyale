// Returns the seat secret for a given seat so guests can retrieve it after the
// host starts the game. This is needed because the host's browser is the only
// one that receives seatSecrets from /start — guests must fetch theirs separately.
import { NextRequest, NextResponse } from "next/server";
import pool from "@/lib/db";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ gameId: string }> },
) {
  const { gameId } = await params;
  const seat = parseInt(new URL(req.url).searchParams.get("seat") ?? "0", 10);

  const row = await pool.query<{ secret: string }>(
    "SELECT secret FROM game_seat_secrets WHERE game_id = $1 AND seat_index = $2",
    [gameId, seat],
  );

  if (!row.rows[0]) {
    return NextResponse.json({ secret: null });
  }
  return NextResponse.json({ secret: row.rows[0].secret });
}

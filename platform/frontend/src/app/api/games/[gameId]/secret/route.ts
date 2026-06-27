// Returns the seat secret for a given seat so guests can retrieve it after the
// host starts the game. Requires invite code (private lobby) or queue entry id
// (public matchmaking) to prevent arbitrary secret harvesting by game id alone.
import { NextRequest, NextResponse } from "next/server";
import pool from "@/lib/db";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ gameId: string }> },
) {
  const { gameId } = await params;
  const url = new URL(req.url);
  const seat = parseInt(url.searchParams.get("seat") ?? "0", 10);
  const invite = url.searchParams.get("invite")?.trim() ?? "";
  const queueEntry = url.searchParams.get("queue_entry")?.trim() ?? "";

  if (!invite && !queueEntry) {
    return NextResponse.json({ error: "invite or queue_entry required" }, { status: 403 });
  }

  if (invite) {
    const row = await pool.query<{ secret: string }>(
      `SELECT s.secret
       FROM game_seat_secrets s
       JOIN games g ON g.id = s.game_id
       WHERE s.game_id = $1 AND s.seat_index = $2 AND g.invite_code = $3`,
      [gameId, seat, invite],
    );
    if (!row.rows[0]) {
      return NextResponse.json({ secret: null });
    }
    return NextResponse.json({ secret: row.rows[0].secret });
  }

  const row = await pool.query<{ secret: string }>(
    `SELECT matched_secret AS secret
     FROM matchmaking_queue
     WHERE id = $1 AND matched_game_id = $2 AND matched_seat = $3`,
    [queueEntry, gameId, seat],
  );

  if (!row.rows[0]?.secret) {
    return NextResponse.json({ secret: null });
  }
  return NextResponse.json({ secret: row.rows[0].secret });
}

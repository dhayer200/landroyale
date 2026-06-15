import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "50"), 100);
  const offset = parseInt(searchParams.get("offset") ?? "0");
  const userToken = req.headers.get("x-user-token")?.trim() || null;

  type GameRow = {
    id: string; status: string; turn_number: number;
    created_at: string; ended_at: string;
    player_count: number; winner_name: string | null;
  };

  let games: GameRow[];

  if (userToken) {
    // Show only games this user participated in
    games = await query<GameRow>(
      `SELECT g.id, g.status, g.turn_number, g.created_at, g.ended_at,
              COUNT(gp.id)::int as player_count,
              w.display_name as winner_name
       FROM games g
       JOIN game_players gp ON gp.game_id = g.id
       LEFT JOIN game_players w ON w.game_id = g.id AND w.seat_index = (
         SELECT (state_json->>'winnerSeat')::int FROM game_state_snapshots WHERE game_id = g.id
       )
       WHERE g.status = 'completed'
         AND EXISTS (
           SELECT 1 FROM game_players gp2
           JOIN users u ON u.id = gp2.user_id
           WHERE gp2.game_id = g.id AND u.user_token = $1
         )
       GROUP BY g.id, w.display_name
       ORDER BY g.ended_at DESC NULLS LAST
       LIMIT $2 OFFSET $3`,
      [userToken, limit, offset],
    );
  } else {
    // Public fallback: most recent completed games
    games = await query<GameRow>(
      `SELECT g.id, g.status, g.turn_number, g.created_at, g.ended_at,
              COUNT(gp.id)::int as player_count,
              w.display_name as winner_name
       FROM games g
       JOIN game_players gp ON gp.game_id = g.id
       LEFT JOIN game_players w ON w.game_id = g.id AND w.seat_index = (
         SELECT (state_json->>'winnerSeat')::int FROM game_state_snapshots WHERE game_id = g.id
       )
       WHERE g.status = 'completed'
       GROUP BY g.id, w.display_name
       ORDER BY g.ended_at DESC NULLS LAST
       LIMIT $1 OFFSET $2`,
      [limit, offset],
    );
  }

  const enriched = await Promise.all(games.map(async (g) => {
    const players = await query<{ display_name: string; is_bot: boolean; final_net_worth: number | null; seat_index: number }>(
      "SELECT display_name, is_bot, final_net_worth, seat_index FROM game_players WHERE game_id = $1 ORDER BY seat_index",
      [g.id],
    );
    return { ...g, players };
  }));

  return NextResponse.json(enriched);
}

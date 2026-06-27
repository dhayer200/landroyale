import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { parseUserToken } from "@/lib/userIdentity";

export async function GET(req: NextRequest) {
  const userToken = parseUserToken(req.headers.get("x-user-token"));
  if (!userToken) {
    return NextResponse.json({ user: null });
  }

  const row = await queryOne<{
    id: string;
    display_name: string | null;
    rating: number | null;
    games_played: number | null;
    wins: number | null;
  }>(
    `SELECT u.id, u.display_name,
            ROUND(r.rating)::int AS rating,
            r.games_played, r.wins
     FROM users u
     LEFT JOIN ratings r ON r.user_id = u.id AND r.mode = 'ffa'
     WHERE u.user_token = $1::uuid`,
    [userToken],
  );

  if (!row) {
    return NextResponse.json({ user: null });
  }

  return NextResponse.json({
    user: {
      id: row.id,
      display_name: row.display_name,
      rating: row.rating,
      games_played: row.games_played ?? 0,
      wins: row.wins ?? 0,
    },
  });
}

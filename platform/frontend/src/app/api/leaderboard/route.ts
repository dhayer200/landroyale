import { NextResponse } from "next/server";
import { query } from "@/lib/db";

export async function GET() {
  const rows = await query<{
    rank: number;
    display_name: string;
    rating: number;
    games_played: number;
    wins: number;
  }>(
    `SELECT
       ROW_NUMBER() OVER (ORDER BY r.rating DESC) AS rank,
       u.display_name,
       ROUND(r.rating)::int AS rating,
       r.games_played,
       r.wins
     FROM ratings r
     JOIN users u ON u.id = r.user_id
     WHERE r.games_played >= 1
     ORDER BY r.rating DESC
     LIMIT 100`,
    [],
  );

  return NextResponse.json(rows);
}

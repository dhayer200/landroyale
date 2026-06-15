import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ inviteCode: string }> },
) {
  try {
    const { inviteCode } = await params;
    const { searchParams } = new URL(req.url);
    const displayName = searchParams.get("display_name")?.trim();
    const userToken = req.headers.get("x-user-token")?.trim() || null;

    if (!displayName) {
      return NextResponse.json({ error: "display_name is required" }, { status: 400 });
    }

    const game = await queryOne<{ id: string; status: string; max_players: number }>(
      "SELECT id, status, max_players FROM games WHERE invite_code = $1",
      [inviteCode],
    );

    if (!game) return NextResponse.json({ error: "Lobby not found" }, { status: 404 });
    if (game.status !== "lobby") return NextResponse.json({ error: "Game already started" }, { status: 400 });

    const players = await query<{ seat_index: number }>(
      "SELECT seat_index FROM game_players WHERE game_id = $1",
      [game.id],
    );

    if (players.length >= game.max_players) {
      return NextResponse.json({ error: "Lobby is full" }, { status: 400 });
    }

    const takenSeats = new Set(players.map(p => p.seat_index));
    let seat = 0;
    while (takenSeats.has(seat)) seat++;

    // Upsert user by token if provided
    let userId: string | null = null;
    if (userToken) {
      const user = await queryOne<{ id: string }>(
        `INSERT INTO users (id, user_token, display_name, created_at)
         VALUES (gen_random_uuid(), $1, $2, NOW())
         ON CONFLICT (user_token) DO UPDATE SET display_name = $2
         RETURNING id`,
        [userToken, displayName],
      );
      userId = user?.id ?? null;
    }

    const player = await queryOne<{
      id: string; seat_index: number; display_name: string; is_bot: boolean;
    }>(
      `INSERT INTO game_players (id, game_id, seat_index, display_name, is_bot, user_id)
       VALUES (gen_random_uuid(), $1, $2, $3, false, $4)
       RETURNING id, seat_index, display_name, is_bot`,
      [game.id, seat, displayName, userId],
    );

    return NextResponse.json({
      id: player!.id,
      seat_index: player!.seat_index,
      display_name: player!.display_name,
      is_bot: player!.is_bot,
    });
  } catch (e) {
    console.error("[POST /api/lobbies/[inviteCode]/join]", e);
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

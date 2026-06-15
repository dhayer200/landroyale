import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ gameId: string }> },
) {
  const { gameId } = await params;
  const { seat_index, piece } = await req.json() as { seat_index: number; piece: string };
  await query(
    "UPDATE game_players SET piece = $1 WHERE game_id = $2 AND seat_index = $3",
    [piece, gameId, seat_index],
  );
  return NextResponse.json({ ok: true });
}

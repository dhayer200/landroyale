import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ gameId: string }> },
) {
  const { gameId } = await params;
  const body = await req.json() as { seat_index: number; piece?: string };
  await query(
    "UPDATE game_players SET is_ready = true WHERE game_id = $1 AND seat_index = $2",
    [gameId, body.seat_index],
  );
  return NextResponse.json({ ok: true });
}

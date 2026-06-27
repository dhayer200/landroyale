import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { parseRulesJson, rulesSummary } from "@/lib/rulePresets";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ inviteCode: string }> },
) {
  try {
    const { inviteCode } = await params;

    const game = await queryOne<{
      id: string; mode: string; status: string; timer_mode: string;
      invite_code: string; max_players: number; created_at: string; rules_json: unknown;
    }>(
      "SELECT id, mode, status, timer_mode, invite_code, max_players, created_at, rules_json FROM games WHERE invite_code = $1",
      [inviteCode],
    );

    if (!game) return NextResponse.json({ error: "Lobby not found" }, { status: 404 });

    const players = await query<{ seat_index: number; display_name: string; is_bot: boolean; is_ready: boolean; piece: string | null }>(
      "SELECT seat_index, display_name, is_bot, COALESCE(is_ready, false) as is_ready, piece FROM game_players WHERE game_id = $1 ORDER BY seat_index",
      [game.id],
    );

    const rules = parseRulesJson(game.rules_json);

    return NextResponse.json({
      id: game.id,
      mode: game.mode,
      status: game.status,
      timer_mode: game.timer_mode,
      invite_code: game.invite_code,
      max_players: game.max_players,
      player_count: players.length,
      players,
      rules,
      rules_summary: rulesSummary(rules),
      created_at: game.created_at,
    });
  } catch (e) {
    console.error("[GET /api/lobbies/[inviteCode]]", e);
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

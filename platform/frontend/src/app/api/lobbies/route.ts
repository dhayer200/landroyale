import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { mergeRules } from "@/lib/rulePresets";

function genInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as {
      mode?: string;
      timer_mode?: string;
      max_players?: number;
      bot_count?: number;
      bot_difficulty?: string;
      rules?: Record<string, unknown>;
    };

    const mode = body.mode ?? "private";
    const timerMode = body.timer_mode ?? "none";
    const maxPlayers = body.max_players ?? 4;
    const botCount = Math.min(body.bot_count ?? 0, maxPlayers - 1);
    const botDifficulty = body.bot_difficulty ?? "elizabeth";
    const rules = mergeRules(body.rules);
    const rulesJson = JSON.stringify(rules);

    // Find a unique invite code
    let inviteCode = genInviteCode();
    for (let i = 0; i < 5; i++) {
      const existing = await queryOne<{ id: string }>(
        "SELECT id FROM games WHERE invite_code = $1",
        [inviteCode],
      );
      if (!existing) break;
      inviteCode = genInviteCode();
    }

    const game = await queryOne<{
      id: string; mode: string; status: string; timer_mode: string;
      invite_code: string; max_players: number; created_at: string;
    }>(
      `INSERT INTO games (id, mode, status, timer_mode, invite_code, max_players, rng_seed, rules_json, created_at)
       VALUES (gen_random_uuid(), $1, 'lobby', $2, $3, $4, $5, $6::jsonb, NOW())
       RETURNING id, mode, status, timer_mode, invite_code, max_players, created_at`,
      [mode, timerMode, inviteCode, maxPlayers, Math.floor(Math.random() * 1e9), rulesJson],
    );

    if (!game) return NextResponse.json({ error: "DB error" }, { status: 500 });

    // Bots take the HIGHEST seats so human creator always gets seat 0
    const ALL_BOT_NAMES = ["Elizabeth", "Benjamin", "Caroline", "Morgan", "Victoria", "Theodore", "Isabelle", "Maximilian"];
    for (let i = 0; i < botCount; i++) {
      const botSeat = maxPlayers - botCount + i;
      await query(
        `INSERT INTO game_players (id, game_id, seat_index, display_name, is_bot, bot_difficulty)
         VALUES (gen_random_uuid(), $1, $2, $3, true, $4)`,
        [game.id, botSeat, ALL_BOT_NAMES[i] ?? `Bot ${i + 1}`, botDifficulty],
      );
    }

    return NextResponse.json({
      id: game.id,
      mode: game.mode,
      status: game.status,
      timer_mode: game.timer_mode,
      invite_code: game.invite_code,
      max_players: game.max_players,
      player_count: botCount,
      created_at: game.created_at,
    });
  } catch (e) {
    console.error("[POST /api/lobbies]", e);
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

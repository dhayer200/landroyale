import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { getOrCreateSession } from "@/lib/game/session";
import { parseRulesJson, RATED_RULES } from "@/lib/rulePresets";
import { generateSeatSecrets, getSecretsForGame } from "@/lib/seatSecrets";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ gameId: string }> },
) {
  try {
    const { gameId } = await params;

    const game = await queryOne<{ id: string; status: string; rng_seed: number; timer_mode: string; format: string | null; rules_json: unknown; mode: string }>(
      "SELECT id, status, rng_seed, timer_mode, format, rules_json, mode FROM games WHERE id = $1",
      [gameId],
    );

    if (!game) return NextResponse.json({ error: "Game not found" }, { status: 404 });
    if (game.status !== "lobby") return NextResponse.json({ error: "Game not in lobby state" }, { status: 400 });

    const playerRows = await query<{
      seat_index: number; display_name: string; is_bot: boolean; user_id: string | null;
    }>(
      "SELECT seat_index, display_name, is_bot, user_id FROM game_players WHERE game_id = $1 ORDER BY seat_index",
      [gameId],
    );

    if (playerRows.length < 1) {
      return NextResponse.json({ error: "No players" }, { status: 400 });
    }

    const userIdsBySeat = new Map<number, string>();
    for (const p of playerRows) {
      if (p.user_id) userIdsBySeat.set(p.seat_index, p.user_id);
    }

    const gameMode = (game.mode ?? "private") as import("@/lib/sessionConfig").GameMode;
    const rules = gameMode === "public" || gameMode.startsWith("ranked")
      ? RATED_RULES
      : parseRulesJson(game.rules_json);

    const session = getOrCreateSession(
      gameId,
      playerRows.map(p => ({
        seatIndex: p.seat_index,
        name: p.display_name,
        isBot: p.is_bot,
      })),
      game.rng_seed,
      {
        timerMode: (game.timer_mode ?? "none") as import("@/lib/timerConfig").TimerMode,
        gameFormat: (game.format ?? "ffa") as import("@/lib/teams").GameFormat,
        userIdsBySeat,
        rules,
        gameMode,
      },
    );

    // Update game status
    await query(
      "UPDATE games SET status = 'active', started_at = NOW() WHERE id = $1",
      [gameId],
    );

    // Save initial snapshot
    await query(
      `INSERT INTO game_state_snapshots (id, game_id, turn_number, state_json, updated_at)
       VALUES (gen_random_uuid(), $1, 0, $2, NOW())
       ON CONFLICT (game_id) DO UPDATE SET state_json = $2, turn_number = 0, updated_at = NOW()`,
      [gameId, JSON.stringify(session.state)],
    );

    // Generate seat secrets for human players (bots don't need them)
    const humanSeats = playerRows.filter(p => !p.is_bot).map(p => p.seat_index);
    generateSeatSecrets(gameId, humanSeats);

    return NextResponse.json({
      status: "started",
      game_id: gameId,
      state: session.state,
      seatSecrets: getSecretsForGame(gameId),
    });
  } catch (e) {
    console.error("[POST /api/games/[gameId]/start]", e);
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

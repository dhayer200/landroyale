import { NextRequest, NextResponse } from "next/server";
import pool from "@/lib/db";
import { getOrCreateSession } from "@/lib/game/session";
import { generateSeatSecrets, getSecretsForGame } from "@/lib/seatSecrets";
import { RATED_RULES } from "@/lib/rulePresets";
import { parseUserToken, upsertUserByToken } from "@/lib/userIdentity";
import { isUserAfkBanned } from "@/lib/afkBan";
import { recordQueueMatch } from "@/lib/queuePopularity";
import type { GameFormat } from "@/lib/teams";
import type { TimerMode } from "@/lib/timerConfig";

const MODE_SIZES: Record<string, number> = { "1v1": 2, "ffa4": 4, "2v2": 4 };
const MODE_FORMAT: Record<string, GameFormat> = { "1v1": "1v1", "ffa4": "ffa", "2v2": "2v2" };
const VALID_TIMERS = new Set(["none", "blitz", "rapid", "classical"]);

export async function POST(req: NextRequest) {
  const body = await req.json() as { display_name?: string; mode?: string; timer_mode?: string };
  const displayName = body.display_name?.trim();
  const mode = body.mode ?? "ffa4";
  const timerMode = (VALID_TIMERS.has(body.timer_mode ?? "") ? body.timer_mode : "rapid") as TimerMode;
  const targetSize = MODE_SIZES[mode] ?? 4;
  const gameFormat = MODE_FORMAT[mode] ?? "ffa";
  const queueKey = `${mode}:${timerMode}`;

  if (!displayName) return NextResponse.json({ error: "display_name required" }, { status: 400 });
  if (!MODE_SIZES[mode]) return NextResponse.json({ error: "Invalid mode" }, { status: 400 });

  const userToken = parseUserToken(req.headers.get("x-user-token"));
  let userId: string | null = null;
  if (userToken) {
    try {
      userId = await upsertUserByToken(userToken, displayName);
      const ban = await isUserAfkBanned(userId);
      if (ban.banned) {
        return NextResponse.json(
          { error: `AFK ban active until ${ban.until}`, afk_banned_until: ban.until },
          { status: 403 },
        );
      }
    } catch (e) {
      console.error("[POST /api/queue] upsert user:", e);
    }
  }

  const client = await pool.connect();
  try {
    await client.query(
      "DELETE FROM matchmaking_queue WHERE joined_at < NOW() - INTERVAL '3 minutes' AND matched_game_id IS NULL",
    );

    const entry = await client.query<{ id: string }>(
      `INSERT INTO matchmaking_queue (display_name, mode, user_id, timer_mode)
       VALUES ($1, $2, $3, $4::timermode) RETURNING id`,
      [displayName, mode, userId, timerMode],
    );
    const entryId = entry.rows[0].id;

    await client.query("SELECT pg_advisory_lock(hashtext($1))", [queueKey]);
    try {
      const waiting = await client.query<{ id: string; display_name: string; user_id: string | null }>(
        `SELECT id, display_name, user_id FROM matchmaking_queue
         WHERE mode = $1 AND COALESCE(timer_mode, 'none') = $2::timermode AND matched_game_id IS NULL
         ORDER BY joined_at LIMIT $3`,
        [mode, timerMode, targetSize],
      );

      if (waiting.rows.length < targetSize) {
        return NextResponse.json({
          status: "waiting", entry_id: entryId, queue_size: waiting.rows.length, needed: targetSize,
        });
      }

      const players = waiting.rows;
      const game = await client.query<{ id: string }>(
        `INSERT INTO games (id, mode, status, timer_mode, format, max_players, rng_seed, created_at)
         VALUES (gen_random_uuid(), 'public', 'active', $1::timermode, $2, $3, $4, NOW())
         RETURNING id`,
        [timerMode, gameFormat, targetSize, Math.floor(Math.random() * 1e9)],
      );
      const gameId = game.rows[0].id;

      const userIdsBySeat = new Map<number, string>();
      for (let i = 0; i < players.length; i++) {
        await client.query(
          "INSERT INTO game_players (id, game_id, seat_index, display_name, is_bot, user_id) VALUES (gen_random_uuid(), $1, $2, $3, false, $4)",
          [gameId, i, players[i].display_name, players[i].user_id],
        );
        const uid = players[i].user_id;
        if (uid) userIdsBySeat.set(i, uid);
      }

      const sessionPlayers = players.map((w, i) => ({ seatIndex: i, name: w.display_name, isBot: false }));
      const session = getOrCreateSession(gameId, sessionPlayers, undefined, {
        timerMode,
        gameFormat,
        userIdsBySeat,
        rules: RATED_RULES,
        gameMode: "public",
      });
      await client.query(
        `INSERT INTO game_state_snapshots (id, game_id, turn_number, state_json, updated_at)
         VALUES (gen_random_uuid(), $1, 0, $2, NOW())`,
        [gameId, JSON.stringify(session.state)],
      );
      generateSeatSecrets(gameId, sessionPlayers.map(p => p.seatIndex));
      const seatSecrets = getSecretsForGame(gameId);

      recordQueueMatch(mode, timerMode).catch(e => console.error("[queue] popularity:", e));

      for (let i = 0; i < players.length; i++) {
        await client.query(
          "UPDATE matchmaking_queue SET matched_game_id = $1, matched_seat = $2, matched_secret = $3 WHERE id = $4",
          [gameId, i, seatSecrets[i] ?? null, players[i].id],
        );
      }

      const myIndex = players.findIndex(w => w.id === entryId);
      const mySeat = myIndex >= 0 ? myIndex : 0;

      return NextResponse.json({
        status: "matched",
        entry_id: entryId,
        game_id: gameId,
        seat_index: mySeat,
        secret: seatSecrets[mySeat] ?? null,
      });
    } finally {
      await client.query("SELECT pg_advisory_unlock(hashtext($1))", [queueKey]);
    }
  } finally {
    client.release();
  }
}

export async function GET(req: NextRequest) {
  const entryId = new URL(req.url).searchParams.get("entry_id");
  if (!entryId) return NextResponse.json({ error: "entry_id required" }, { status: 400 });

  const result = await pool.query<{
    id: string; mode: string; timer_mode: string | null;
    matched_game_id: string | null; matched_seat: number | null; matched_secret: string | null;
  }>(
    "SELECT id, mode, timer_mode, matched_game_id, matched_seat, matched_secret FROM matchmaking_queue WHERE id = $1",
    [entryId],
  );

  if (!result.rows[0]) return NextResponse.json({ status: "expired" });

  const entry = result.rows[0];

  if (entry.matched_game_id) {
    return NextResponse.json({
      status: "matched",
      game_id: entry.matched_game_id,
      seat_index: entry.matched_seat,
      secret: entry.matched_secret,
    });
  }

  const mode = entry.mode;
  const timerMode = entry.timer_mode ?? "none";
  const targetSize = MODE_SIZES[mode] ?? 4;
  const waiting = await pool.query<{ id: string }>(
    `SELECT id FROM matchmaking_queue
     WHERE mode = $1 AND COALESCE(timer_mode, 'none') = $2::timermode AND matched_game_id IS NULL
     ORDER BY joined_at`,
    [mode, timerMode],
  );
  return NextResponse.json({ status: "waiting", queue_size: waiting.rows.length, needed: targetSize });
}

export async function DELETE(req: NextRequest) {
  const entryId = new URL(req.url).searchParams.get("entry_id");
  if (!entryId) return NextResponse.json({ error: "entry_id required" }, { status: 400 });
  await pool.query("DELETE FROM matchmaking_queue WHERE id = $1", [entryId]);
  return NextResponse.json({ status: "left" });
}

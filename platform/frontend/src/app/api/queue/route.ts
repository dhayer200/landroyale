import { NextRequest, NextResponse } from "next/server";
import pool from "@/lib/db";
import { getOrCreateSession } from "@/lib/game/session";
import { generateSeatSecrets, getSecretsForGame } from "@/lib/seatSecrets";

const MODE_SIZES: Record<string, number> = { "1v1": 2, "ffa4": 4 };

export async function POST(req: NextRequest) {
  const body = await req.json() as { display_name?: string; mode?: string };
  const displayName = body.display_name?.trim();
  const mode = body.mode ?? "ffa4";
  const targetSize = MODE_SIZES[mode] ?? 4;

  if (!displayName) return NextResponse.json({ error: "display_name required" }, { status: 400 });

  const client = await pool.connect();
  try {
    // Expire stale unmatched entries
    await client.query(
      "DELETE FROM matchmaking_queue WHERE joined_at < NOW() - INTERVAL '3 minutes' AND matched_game_id IS NULL",
    );

    // Add to queue
    const entry = await client.query<{ id: string }>(
      "INSERT INTO matchmaking_queue (display_name, mode) VALUES ($1, $2) RETURNING id",
      [displayName, mode],
    );
    const entryId = entry.rows[0].id;

    // Advisory lock so only one machine runs the match logic at a time
    await client.query("SELECT pg_advisory_lock(hashtext($1))", [mode]);
    try {
      // Re-check under lock
      const waiting = await client.query<{ id: string; display_name: string }>(
        "SELECT id, display_name FROM matchmaking_queue WHERE mode = $1 AND matched_game_id IS NULL ORDER BY joined_at LIMIT $2",
        [mode, targetSize],
      );

      if (waiting.rows.length < targetSize) {
        return NextResponse.json({ status: "waiting", entry_id: entryId, queue_size: waiting.rows.length, needed: targetSize });
      }

      const players = waiting.rows;

      // Create game
      const game = await client.query<{ id: string }>(
        `INSERT INTO games (id, mode, status, timer_mode, max_players, rng_seed, created_at)
         VALUES (gen_random_uuid(), 'public', 'active', 'none', $1, $2, NOW())
         RETURNING id`,
        [targetSize, Math.floor(Math.random() * 1e9)],
      );
      const gameId = game.rows[0].id;

      for (let i = 0; i < players.length; i++) {
        await client.query(
          "INSERT INTO game_players (id, game_id, seat_index, display_name, is_bot) VALUES (gen_random_uuid(), $1, $2, $3, false)",
          [gameId, i, players[i].display_name],
        );
      }

      // Start session + secrets
      const sessionPlayers = players.map((w, i) => ({ seatIndex: i, name: w.display_name, isBot: false }));
      const session = getOrCreateSession(gameId, sessionPlayers);
      await client.query(
        `INSERT INTO game_state_snapshots (id, game_id, turn_number, state_json, updated_at)
         VALUES (gen_random_uuid(), $1, 0, $2, NOW())`,
        [gameId, JSON.stringify(session.state)],
      );
      generateSeatSecrets(gameId, sessionPlayers.map(p => p.seatIndex));
      const seatSecrets = getSecretsForGame(gameId);

      // Mark all matched entries with their seat/secret so pollers can retrieve them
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
      await client.query("SELECT pg_advisory_unlock(hashtext($1))", [mode]);
    }
  } finally {
    client.release();
  }
}

export async function GET(req: NextRequest) {
  const entryId = new URL(req.url).searchParams.get("entry_id");
  if (!entryId) return NextResponse.json({ error: "entry_id required" }, { status: 400 });

  const result = await pool.query<{
    id: string; mode: string; matched_game_id: string | null;
    matched_seat: number | null; matched_secret: string | null;
  }>(
    "SELECT id, mode, matched_game_id, matched_seat, matched_secret FROM matchmaking_queue WHERE id = $1",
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
  const targetSize = MODE_SIZES[mode] ?? 4;
  const waiting = await pool.query<{ id: string }>(
    "SELECT id FROM matchmaking_queue WHERE mode = $1 AND matched_game_id IS NULL ORDER BY joined_at",
    [mode],
  );
  return NextResponse.json({ status: "waiting", queue_size: waiting.rows.length, needed: targetSize });
}

export async function DELETE(req: NextRequest) {
  const entryId = new URL(req.url).searchParams.get("entry_id");
  if (!entryId) return NextResponse.json({ error: "entry_id required" }, { status: 400 });
  await pool.query("DELETE FROM matchmaking_queue WHERE id = $1", [entryId]);
  return NextResponse.json({ status: "left" });
}

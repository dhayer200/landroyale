import pool from "./db";
import { getOrCreateSession } from "./game/session";
import { generateSeatSecrets } from "./seatSecrets";
import type { GameFormat } from "./teams";
import type { TimerMode } from "./timerConfig";

const MODE_SIZES: Record<string, number> = { "1v1": 2, "ffa4": 4, "2v2": 4 };
const MODE_FORMAT: Record<string, GameFormat> = { "1v1": "1v1", "ffa4": "ffa", "2v2": "2v2" };

interface Entry {
  id: string;
  user_id: string | null;
  display_name: string;
  score: number;
  eliminated: boolean;
}

/** Swiss-style table assignment: sort by score, snake-draft into tables of N. */
export function assignTables(entries: Entry[], tableSize: number): Entry[][] {
  const active = entries.filter(e => !e.eliminated);
  const sorted = [...active].sort((a, b) => b.score - a.score || a.display_name.localeCompare(b.display_name));
  const tableCount = Math.max(1, Math.ceil(sorted.length / tableSize));
  const tables: Entry[][] = Array.from({ length: tableCount }, () => []);

  for (let i = 0; i < sorted.length; i++) {
    const round = Math.floor(i / tableCount);
    const pos = i % tableCount;
    const idx = round % 2 === 0 ? pos : tableCount - 1 - pos;
    tables[idx].push(sorted[i]);
  }
  return tables.filter(t => t.length > 0);
}

export async function startTournamentRound(
  tournamentId: string,
  organizerKey: string,
): Promise<{ round: number; tables: { table_number: number; game_id: string; players: string[] }[] }> {
  const client = await pool.connect();
  try {
    const tRow = await client.query<{
      id: string; format: string; timer_mode: string; status: string; current_round: number | null;
    }>(
      "SELECT id, format, timer_mode, status, current_round FROM tournaments WHERE id = $1",
      [tournamentId],
    );
    const t = tRow.rows[0];
    if (!t) throw new Error("Tournament not found");

    const entries = await client.query<Entry>(
      `SELECT id, user_id, display_name, score, eliminated FROM tournament_entries
       WHERE tournament_id = $1 ORDER BY score DESC, registered_at`,
      [tournamentId],
    );
    if (entries.rows.length < 2) throw new Error("Need at least 2 registered players");

    const tableSize = MODE_SIZES[t.format] ?? 4;
    const tables = assignTables(entries.rows, tableSize);
    const roundNum = (t.current_round ?? 0) + 1;

    await client.query("BEGIN");

    const roundInsert = await client.query<{ id: string }>(
      `INSERT INTO tournament_rounds (tournament_id, round_number, status)
       VALUES ($1, $2, 'active') RETURNING id`,
      [tournamentId, roundNum],
    );
    const roundId = roundInsert.rows[0].id;

    const gameFormat = MODE_FORMAT[t.format] ?? "ffa";
    const timerMode = (t.timer_mode ?? "rapid") as TimerMode;
    const result: { table_number: number; game_id: string; players: string[] }[] = [];

    for (let ti = 0; ti < tables.length; ti++) {
      const tableEntries = tables[ti];
      if (tableEntries.length < 2) continue;

      const game = await client.query<{ id: string }>(
        `INSERT INTO games (id, mode, status, timer_mode, format, max_players, rng_seed, tournament_id, created_at)
         VALUES (gen_random_uuid(), 'public', 'active', $1::timermode, $2, $3, $4, $5, NOW())
         RETURNING id`,
        [timerMode, gameFormat, tableSize, Math.floor(Math.random() * 1e9), tournamentId],
      );
      const gameId = game.rows[0].id;

      const userIdsBySeat = new Map<number, string>();
      for (let si = 0; si < tableEntries.length; si++) {
        const e = tableEntries[si];
        await client.query(
          `INSERT INTO game_players (id, game_id, seat_index, display_name, is_bot, user_id)
           VALUES (gen_random_uuid(), $1, $2, $3, false, $4)`,
          [gameId, si, e.display_name, e.user_id],
        );
        if (e.user_id) userIdsBySeat.set(si, e.user_id);
      }

      const sessionPlayers = tableEntries.map((e, i) => ({
        seatIndex: i,
        name: e.display_name,
        isBot: false,
      }));
      const session = getOrCreateSession(gameId, sessionPlayers, undefined, {
        timerMode,
        gameFormat,
        userIdsBySeat,
      });
      await client.query(
        `INSERT INTO game_state_snapshots (id, game_id, turn_number, state_json, updated_at)
         VALUES (gen_random_uuid(), $1, 0, $2, NOW())`,
        [gameId, JSON.stringify(session.state)],
      );
      generateSeatSecrets(gameId, sessionPlayers.map(p => p.seatIndex));

      await client.query(
        `INSERT INTO tournament_tables (round_id, table_number, game_id, entry_ids)
         VALUES ($1, $2, $3, $4)`,
        [roundId, ti + 1, gameId, tableEntries.map(e => e.id)],
      );

      result.push({
        table_number: ti + 1,
        game_id: gameId,
        players: tableEntries.map(e => e.display_name),
      });
    }

    await client.query(
      "UPDATE tournaments SET status = 'active', current_round = $1 WHERE id = $2",
      [roundNum, tournamentId],
    );
    await client.query("COMMIT");

    return { round: roundNum, tables: result };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

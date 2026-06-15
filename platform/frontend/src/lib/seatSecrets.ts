import { randomBytes } from "crypto";

declare global {
  // eslint-disable-next-line no-var
  var __monopolyiq_secrets: Map<string, string> | undefined;
}

if (!global.__monopolyiq_secrets) {
  global.__monopolyiq_secrets = new Map<string, string>();
}

const secrets: Map<string, string> = global.__monopolyiq_secrets;

function secretKey(gameId: string, seatIndex: number) {
  return `${gameId}:${seatIndex}`;
}

export function generateSeatSecrets(gameId: string, humanSeats: number[]): void {
  for (const seat of humanSeats) {
    const key = secretKey(gameId, seat);
    if (!secrets.has(key)) {
      secrets.set(key, randomBytes(16).toString("hex"));
    }
  }
  // Persist to DB so guests can retrieve their secret after the host starts the game
  (async () => {
    try {
      const { default: pool } = await import("./db");
      for (const seat of humanSeats) {
        const secret = secrets.get(secretKey(gameId, seat));
        if (!secret) continue;
        await pool.query(
          `INSERT INTO game_seat_secrets (game_id, seat_index, secret)
           VALUES ($1, $2, $3)
           ON CONFLICT (game_id, seat_index) DO UPDATE SET secret = $3`,
          [gameId, seat, secret],
        );
      }
    } catch { /* non-fatal — in-memory fallback still works */ }
  })();
}

export async function loadSecretsFromDB(gameId: string): Promise<void> {
  try {
    const { default: pool } = await import("./db");
    const rows = await pool.query<{ seat_index: number; secret: string }>(
      "SELECT seat_index, secret FROM game_seat_secrets WHERE game_id = $1", [gameId],
    );
    for (const row of rows.rows) {
      secrets.set(secretKey(gameId, row.seat_index), row.secret);
    }
  } catch { /* non-fatal */ }
}

export function getSecret(gameId: string, seatIndex: number): string | null {
  return secrets.get(secretKey(gameId, seatIndex)) ?? null;
}

export function validateSecret(gameId: string, seatIndex: number, provided: string): boolean {
  const stored = secrets.get(secretKey(gameId, seatIndex));
  if (!stored) return true; // bot seat — no secret required
  return stored === provided;
}

export function getSecretsForGame(gameId: string): Record<number, string> {
  const result: Record<number, string> = {};
  for (const [key, secret] of secrets.entries()) {
    if (key.startsWith(`${gameId}:`)) {
      const seat = parseInt(key.split(":")[1], 10);
      result[seat] = secret;
    }
  }
  return result;
}

import { randomBytes } from "crypto";

declare global {
  // eslint-disable-next-line no-var
  var __landroyale_secrets: Map<string, string> | undefined;
  // eslint-disable-next-line no-var
  var __landroyale_human_seats: Set<string> | undefined;
}

if (!global.__landroyale_secrets) {
  global.__landroyale_secrets = new Map<string, string>();
}
if (!global.__landroyale_human_seats) {
  global.__landroyale_human_seats = new Set<string>();
}

const secrets: Map<string, string> = global.__landroyale_secrets;
const humanSeats: Set<string> = global.__landroyale_human_seats;

function secretKey(gameId: string, seatIndex: number) {
  return `${gameId}:${seatIndex}`;
}

export function generateSeatSecrets(gameId: string, humanSeatIndexes: number[]): void {
  for (const seat of humanSeatIndexes) {
    const key = secretKey(gameId, seat);
    humanSeats.add(key);
    if (!secrets.has(key)) {
      secrets.set(key, randomBytes(16).toString("hex"));
    }
  }
  // Persist to DB so guests can retrieve their secret after the host starts the game
  (async () => {
    try {
      const { default: pool } = await import("./db");
      for (const seat of humanSeatIndexes) {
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
      const key = secretKey(gameId, row.seat_index);
      secrets.set(key, row.secret);
      humanSeats.add(key);
    }
  } catch { /* non-fatal */ }
}

export function getSecret(gameId: string, seatIndex: number): string | null {
  return secrets.get(secretKey(gameId, seatIndex)) ?? null;
}

export function validateSecret(gameId: string, seatIndex: number, provided: string): boolean {
  const key = secretKey(gameId, seatIndex);
  const stored = secrets.get(key);
  if (!stored) {
    // Only bot seats lack secrets; human seats must authenticate
    return !humanSeats.has(key);
  }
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

import { queryOne } from "./db";
import { AFK_BAN_DURATION_MINUTES } from "./timerConfig";

export async function isUserAfkBanned(userId: string | null): Promise<{ banned: boolean; until: string | null }> {
  if (!userId) return { banned: false, until: null };
  const row = await queryOne<{ afk_banned_until: string | null }>(
    "SELECT afk_banned_until FROM users WHERE id = $1",
    [userId],
  );
  if (!row?.afk_banned_until) return { banned: false, until: null };
  if (new Date(row.afk_banned_until).getTime() <= Date.now()) {
    return { banned: false, until: null };
  }
  return { banned: true, until: row.afk_banned_until };
}

export async function applyAfkBan(userId: string): Promise<void> {
  const { default: pool } = await import("./db");
  await pool.query(
    `UPDATE users SET afk_banned_until = NOW() + INTERVAL '${AFK_BAN_DURATION_MINUTES} minutes' WHERE id = $1`,
    [userId],
  );
}

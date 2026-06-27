import { queryOne } from "./db";

/** Load FFA ratings for seats with linked user accounts. */
export async function loadRatingsBySeat(
  userIdsBySeat: Map<number, string>,
  mode = "ffa",
): Promise<Record<number, number>> {
  const out: Record<number, number> = {};
  for (const [seat, userId] of userIdsBySeat) {
    const row = await queryOne<{ rating: number | null }>(
      `SELECT ROUND(rating)::int AS rating FROM ratings WHERE user_id = $1 AND mode = $2`,
      [userId, mode],
    );
    if (row?.rating != null) out[seat] = row.rating;
  }
  return out;
}

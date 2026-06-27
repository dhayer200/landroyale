import { queryOne } from "./db";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Parse the anonymous browser token sent as x-user-token. */
export function parseUserToken(header: string | null | undefined): string | null {
  const token = header?.trim();
  if (!token || !UUID_RE.test(token)) return null;
  return token;
}

/** Create or update a user row keyed by browser token (no Clerk required). */
export async function upsertUserByToken(
  userToken: string,
  displayName: string,
): Promise<string> {
  const row = await queryOne<{ id: string }>(
    `INSERT INTO users (id, user_token, display_name, created_at)
     VALUES (gen_random_uuid(), $1::uuid, $2, NOW())
     ON CONFLICT (user_token) DO UPDATE SET display_name = EXCLUDED.display_name
     RETURNING id`,
    [userToken, displayName],
  );
  if (!row?.id) throw new Error("Failed to upsert user");
  return row.id;
}

import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { parseUserToken, upsertUserByToken } from "@/lib/userIdentity";
import { isUserAfkBanned } from "@/lib/afkBan";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const t = await queryOne<{
    id: string; slug: string; name: string; format: string; timer_mode: string;
    status: string; max_players: number | null; starts_at: string | null; current_round: number | null;
  }>(
    "SELECT id, slug, name, format, timer_mode, status, max_players, starts_at, current_round FROM tournaments WHERE slug = $1",
    [slug],
  );
  if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const entries = await query<{ display_name: string; score: number; eliminated: boolean }>(
    "SELECT display_name, score, eliminated FROM tournament_entries WHERE tournament_id = $1 ORDER BY score DESC, registered_at",
    [t.id],
  );

  const rounds = await query<{ round_number: number; status: string; id: string }>(
    "SELECT id, round_number, status FROM tournament_rounds WHERE tournament_id = $1 ORDER BY round_number",
    [t.id],
  );

  const tables = rounds.length > 0
    ? await query<{ round_number: number; table_number: number; game_id: string | null }>(
        `SELECT tr.round_number, tt.table_number, tt.game_id
         FROM tournament_tables tt
         JOIN tournament_rounds tr ON tr.id = tt.round_id
         WHERE tr.tournament_id = $1
         ORDER BY tr.round_number, tt.table_number`,
        [t.id],
      )
    : [];

  return NextResponse.json({
    ...t,
    entries,
    entry_count: entries.length,
    current_round: (t as { current_round?: number }).current_round ?? 0,
    rounds: rounds.map(r => ({
      round_number: r.round_number,
      status: r.status,
      tables: tables.filter(tb => tb.round_number === r.round_number),
    })),
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const body = await req.json() as { display_name?: string };
  const displayName = body.display_name?.trim();
  if (!displayName) return NextResponse.json({ error: "display_name required" }, { status: 400 });

  const t = await queryOne<{ id: string; status: string; max_players: number | null }>(
    "SELECT id, status, max_players FROM tournaments WHERE slug = $1",
    [slug],
  );
  if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (t.status !== "registration") {
    return NextResponse.json({ error: "Registration closed" }, { status: 400 });
  }

  const userToken = parseUserToken(req.headers.get("x-user-token"));
  let userId: string | null = null;
  if (userToken) {
    userId = await upsertUserByToken(userToken, displayName);
    const ban = await isUserAfkBanned(userId);
    if (ban.banned) {
      return NextResponse.json({ error: `AFK ban until ${ban.until}` }, { status: 403 });
    }
  }

  const countRow = await queryOne<{ c: number }>(
    "SELECT COUNT(*)::int AS c FROM tournament_entries WHERE tournament_id = $1",
    [t.id],
  );
  if (t.max_players && (countRow?.c ?? 0) >= t.max_players) {
    return NextResponse.json({ error: "Tournament full" }, { status: 400 });
  }

  await queryOne(
    `INSERT INTO tournament_entries (id, tournament_id, user_id, display_name)
     VALUES (gen_random_uuid(), $1, $2, $3)
     ON CONFLICT (tournament_id, user_id) DO UPDATE SET display_name = EXCLUDED.display_name
     RETURNING id`,
    [t.id, userId, displayName],
  );

  return NextResponse.json({ status: "registered" });
}

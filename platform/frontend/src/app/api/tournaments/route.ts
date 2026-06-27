import { NextRequest, NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { parseUserToken, upsertUserByToken } from "@/lib/userIdentity";

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
}

export async function GET() {
  const rows = await query<{
    id: string; slug: string; name: string; format: string; timer_mode: string;
    status: string; max_players: number | null; starts_at: string | null;
    entry_count: number;
  }>(
    `SELECT t.id, t.slug, t.name, t.format, t.timer_mode, t.status, t.max_players, t.starts_at,
            COUNT(e.id)::int AS entry_count
     FROM tournaments t
     LEFT JOIN tournament_entries e ON e.tournament_id = t.id
     WHERE t.status IN ('registration', 'active')
     GROUP BY t.id
     ORDER BY t.created_at DESC
     LIMIT 50`,
    [],
  );
  return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
  const key = req.headers.get("x-organizer-key");
  const expected = process.env.ORGANIZER_KEY ?? "landroyale-dev";
  if (key !== expected) {
    return NextResponse.json({ error: "Invalid organizer key" }, { status: 403 });
  }

  const body = await req.json() as {
    name?: string; slug?: string; format?: string; timer_mode?: string;
    max_players?: number; starts_at?: string;
  };
  if (!body.name?.trim()) {
    return NextResponse.json({ error: "name required" }, { status: 400 });
  }

  const slug = (body.slug?.trim() || slugify(body.name)).slice(0, 64);
  const format = body.format ?? "ffa4";
  const timerMode = body.timer_mode ?? "rapid";

  const row = await queryOne<{ id: string; slug: string }>(
    `INSERT INTO tournaments (slug, name, format, timer_mode, max_players, starts_at, organizer_key, status)
     VALUES ($1, $2, $3, $4::timermode, $5, $6, $7, 'registration')
     RETURNING id, slug`,
    [slug, body.name.trim(), format, timerMode, body.max_players ?? null, body.starts_at ?? null, expected],
  );

  return NextResponse.json({ id: row!.id, slug: row!.slug, url: `/tournament/${row!.slug}` });
}

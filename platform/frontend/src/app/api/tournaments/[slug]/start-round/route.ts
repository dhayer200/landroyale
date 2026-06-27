import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { startTournamentRound } from "@/lib/tournamentRound";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const key = req.headers.get("x-organizer-key");
  const expected = process.env.ORGANIZER_KEY ?? "landroyale-dev";
  if (key !== expected) {
    return NextResponse.json({ error: "Invalid organizer key" }, { status: 403 });
  }

  const { slug } = await params;
  const t = await queryOne<{ id: string; status: string }>(
    "SELECT id, status FROM tournaments WHERE slug = $1",
    [slug],
  );
  if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (t.status === "finished") {
    return NextResponse.json({ error: "Tournament finished" }, { status: 400 });
  }

  try {
    const result = await startTournamentRound(t.id, expected);
    return NextResponse.json(result);
  } catch (e) {
    console.error("[POST start-round]", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}

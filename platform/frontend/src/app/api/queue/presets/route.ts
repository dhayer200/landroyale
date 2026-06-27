import { NextResponse } from "next/server";
import { getPopularPresets } from "@/lib/queuePopularity";

export async function GET() {
  try {
    const data = await getPopularPresets();
    return NextResponse.json(data);
  } catch (e) {
    console.error("[GET /api/queue/presets]", e);
    return NextResponse.json({ ready: false, total: 0, presets: [] });
  }
}

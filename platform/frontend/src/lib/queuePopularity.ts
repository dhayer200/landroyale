import { query, queryOne } from "./db";

/** Minimum completed queue matches site-wide before presets appear. */
export const PRESET_MIN_TOTAL = 25;
/** Minimum matches for a mode+timer combo to qualify as a preset. */
export const PRESET_MIN_COUNT = 5;
/** Max presets shown. */
export const PRESET_MAX = 3;

export type QueueMode = "1v1" | "ffa4" | "2v2";
export type QueueTimer = "none" | "blitz" | "rapid" | "classical";

export interface QueuePreset {
  mode: QueueMode;
  timer_mode: QueueTimer;
  match_count: number;
  share_pct: number;
}

/** Increment when a rated queue match is created. */
export async function recordQueueMatch(mode: string, timerMode: string): Promise<void> {
  await queryOne(
    `INSERT INTO queue_popularity (mode, timer_mode, match_count, updated_at)
     VALUES ($1, $2, 1, NOW())
     ON CONFLICT (mode, timer_mode)
     DO UPDATE SET match_count = queue_popularity.match_count + 1, updated_at = NOW()`,
    [mode, timerMode],
  );
}

export async function getPopularPresets(): Promise<{ ready: boolean; total: number; presets: QueuePreset[] }> {
  const rows = await query<{ mode: string; timer_mode: string; match_count: number }>(
    `SELECT mode, timer_mode, match_count FROM queue_popularity
     ORDER BY match_count DESC`,
    [],
  );

  const total = rows.reduce((s, r) => s + r.match_count, 0);
  if (total < PRESET_MIN_TOTAL) {
    return { ready: false, total, presets: [] };
  }

  const presets: QueuePreset[] = rows
    .filter(r => r.match_count >= PRESET_MIN_COUNT)
    .slice(0, PRESET_MAX)
    .map(r => ({
      mode: r.mode as QueueMode,
      timer_mode: r.timer_mode as QueueTimer,
      match_count: r.match_count,
      share_pct: Math.round((r.match_count / total) * 100),
    }));

  return { ready: presets.length > 0, total, presets };
}

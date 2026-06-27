import { query, queryOne } from "./db";
import type { GameFormat } from "./teams";
import type { TimerMode } from "./timerConfig";
import { parseRulesJson, RATED_RULES, type GameRules } from "./rulePresets";

export type GameMode = "private" | "public" | "casual" | "ranked_1v1" | "ranked_ffa";

export interface SessionConfig {
  timerMode: TimerMode;
  gameFormat: GameFormat;
  userIdsBySeat: Map<number, string>;
  rules: GameRules;
  gameMode: GameMode;
}

export function isRankedGameMode(mode: string): boolean {
  return mode === "public" || mode === "ranked_1v1" || mode === "ranked_ffa";
}

export async function loadSessionConfig(gameId: string): Promise<SessionConfig> {
  const game = await queryOne<{ timer_mode: string; format: string | null; rules_json: unknown; mode: string }>(
    "SELECT timer_mode, format, rules_json, mode FROM games WHERE id = $1",
    [gameId],
  );

  const list = await query<{ seat_index: number; user_id: string | null }>(
    "SELECT seat_index, user_id FROM game_players WHERE game_id = $1",
    [gameId],
  );

  const userIdsBySeat = new Map<number, string>();
  for (const p of list) {
    if (p.user_id) userIdsBySeat.set(p.seat_index, p.user_id);
  }

  const gameMode = (game?.mode ?? "private") as GameMode;
  const rules = isRankedGameMode(gameMode)
    ? RATED_RULES
    : parseRulesJson(game?.rules_json);

  return {
    timerMode: (game?.timer_mode ?? "none") as TimerMode,
    gameFormat: (game?.format ?? "ffa") as GameFormat,
    userIdsBySeat,
    rules,
    gameMode,
  };
}

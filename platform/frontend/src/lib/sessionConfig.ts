import { query, queryOne } from "./db";
import type { GameFormat } from "./teams";
import type { TimerMode } from "./timerConfig";
import { parseRulesJson, type GameRules } from "./rulePresets";

export interface SessionConfig {
  timerMode: TimerMode;
  gameFormat: GameFormat;
  userIdsBySeat: Map<number, string>;
  rules: GameRules;
}

export async function loadSessionConfig(gameId: string): Promise<SessionConfig> {
  const game = await queryOne<{ timer_mode: string; format: string | null; rules_json: unknown }>(
    "SELECT timer_mode, format, rules_json FROM games WHERE id = $1",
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

  return {
    timerMode: (game?.timer_mode ?? "none") as TimerMode,
    gameFormat: (game?.format ?? "ffa") as GameFormat,
    userIdsBySeat,
    rules: parseRulesJson(game?.rules_json),
  };
}

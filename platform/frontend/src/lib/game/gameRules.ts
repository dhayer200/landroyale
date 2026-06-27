import type { GameState } from "./types";
import { DEFAULT_RULES, type GameRules } from "../rulePresets";

export function rulesOf(state: GameState): GameRules {
  return { ...DEFAULT_RULES, ...state.rules };
}

export function goSalaryAmount(state: GameState): number {
  return rulesOf(state).doubleGoSalary ? 400 : 200;
}

/** Charge a player; when jackpot is on, bank payments go to the Free Parking pool. */
export function payToBank(state: GameState, seatIndex: number, amount: number): number {
  const rules = rulesOf(state);
  const player = state.players[seatIndex];
  if (!player) return 0;
  const paid = Math.min(amount, player.cash);
  player.cash -= paid;
  if (rules.freeParkingJackpot && paid > 0) {
    state.freeParkingPool = (state.freeParkingPool ?? 0) + paid;
  }
  return paid;
}

export function collectFreeParkingJackpot(state: GameState, seatIndex: number): { amount: number; log: string | null } {
  const rules = rulesOf(state);
  const pool = state.freeParkingPool ?? 0;
  if (!rules.freeParkingJackpot || pool <= 0) return { amount: 0, log: null };
  state.players[seatIndex].cash += pool;
  const name = state.players[seatIndex].name;
  const log = `${name} landed on Free Parking — collected $${pool.toLocaleString()} jackpot!`;
  state.freeParkingPool = 0;
  return { amount: pool, log };
}

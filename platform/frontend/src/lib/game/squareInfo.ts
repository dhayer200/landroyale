import type { Card } from "./cards";
import type { GameRules } from "../rulePresets";
import { DEFAULT_RULES } from "../rulePresets";

export function deckDrawStatus(cards: Card[], nextIndex: number): { done: Card[]; remaining: Card[] } {
  const idx = ((nextIndex % cards.length) + cards.length) % cards.length;
  return {
    done: cards.slice(0, idx),
    remaining: cards.slice(idx),
  };
}

export function playersInJail(players: Array<{ name: string; inJail: boolean; isBankrupt: boolean }>) {
  return players.filter(p => p.inJail && !p.isBankrupt);
}

export function goSalaryForRules(rules?: GameRules): number {
  const r = { ...DEFAULT_RULES, ...rules };
  return r.doubleGoSalary ? 400 : 200;
}

export function taxDestinationNote(rules?: GameRules, freeParkingPool?: number): string | null {
  const r = { ...DEFAULT_RULES, ...rules };
  if (!r.freeParkingJackpot) return null;
  const pool = freeParkingPool ?? 0;
  return pool > 0
    ? `Payments go to the Free Parking pot (currently $${pool.toLocaleString()}).`
    : "Payments go to the Free Parking pot.";
}

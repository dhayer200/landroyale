export interface GameRules {
  startingCash: number;
}

export const DEFAULT_RULES: GameRules = { startingCash: 1500 };

export const RULE_PRESETS: { id: string; label: string; rules: GameRules }[] = [
  { id: "standard", label: "Standard · $1,500 start", rules: { startingCash: 1500 } },
  { id: "quick", label: "Quick Start · $2,000 start", rules: { startingCash: 2000 } },
  { id: "survival", label: "Survival · $1,000 start", rules: { startingCash: 1000 } },
];

export function parseRulesJson(raw: unknown): GameRules {
  if (!raw || typeof raw !== "object") return DEFAULT_RULES;
  const o = raw as Record<string, unknown>;
  const cash = typeof o.startingCash === "number" && o.startingCash >= 500 && o.startingCash <= 5000
    ? o.startingCash
    : DEFAULT_RULES.startingCash;
  return { startingCash: cash };
}

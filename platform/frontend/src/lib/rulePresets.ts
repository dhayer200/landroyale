export type AfkPolicy = "ai_until_back" | "replace_ai" | "kick_ban";

export interface GameRules {
  /** Starting cash per player ($500–$10,000). */
  startingCash: number;
  /** Taxes, fines, and bank fees pool on Free Parking; landing there collects the pot. */
  freeParkingJackpot: boolean;
  /** When true (official rules), declining an unowned property starts an auction. */
  auctionOnDecline: boolean;
  /** $400 salary when passing or landing on Go instead of $200. */
  doubleGoSalary: boolean;
  /** One hotel allowed per color group (slows runaway development). */
  oneHotelPerMonopoly: boolean;
  /** Ms of inactivity before AFK triggers; 0 = off (private lobbies only). */
  afkTimerMs: number;
  /** What happens when a player goes AFK in private games. Rated queue always uses kick_ban. */
  afkPolicy: AfkPolicy;
}

export const AFK_TIMER_OPTIONS: { ms: number; label: string }[] = [
  { ms: 0, label: "Off" },
  { ms: 60_000, label: "1 min" },
  { ms: 120_000, label: "2 min" },
  { ms: 300_000, label: "5 min" },
  { ms: 600_000, label: "10 min" },
];

export const AFK_POLICY_OPTIONS: { id: AfkPolicy; label: string; description: string }[] = [
  {
    id: "ai_until_back",
    label: "AI until they return",
    description: "Elizabeth plays their turns. Any action when they reconnect resumes human control.",
  },
  {
    id: "replace_ai",
    label: "Replaced by AI",
    description: "Kicked from the seat — AI keeps playing their position for the rest of the game.",
  },
  {
    id: "kick_ban",
    label: "Removed from game",
    description: "Player is eliminated (bankrupt). Rated games also apply a queue ban.",
  },
];

export const DEFAULT_RULES: GameRules = {
  startingCash: 1500,
  freeParkingJackpot: false,
  auctionOnDecline: true,
  doubleGoSalary: false,
  oneHotelPerMonopoly: false,
  afkTimerMs: 120_000,
  afkPolicy: "ai_until_back",
};

/** Ranked / public matchmaking — AFK is always on with removal + ban. */
export const RATED_RULES: GameRules = {
  ...DEFAULT_RULES,
  afkTimerMs: 120_000,
  afkPolicy: "kick_ban",
};

export const STARTING_CASH_MIN = 500;
export const STARTING_CASH_MAX = 10_000;

export const RULE_PRESETS: { id: string; label: string; description: string; rules: GameRules }[] = [
  {
    id: "standard",
    label: "Official rules",
    description: "$1,500 · auctions on skip · no jackpot",
    rules: { ...DEFAULT_RULES },
  },
  {
    id: "quick",
    label: "Quick start",
    description: "$2,500 starting cash",
    rules: { ...DEFAULT_RULES, startingCash: 2500 },
  },
  {
    id: "vegas",
    label: "Free Parking jackpot",
    description: "Fines pool on Free Parking · $400 Go salary",
    rules: { ...DEFAULT_RULES, freeParkingJackpot: true, doubleGoSalary: true },
  },
  {
    id: "no_auction",
    label: "No auctions",
    description: "Skipped properties stay unowned",
    rules: { ...DEFAULT_RULES, auctionOnDecline: false },
  },
];

export const HOUSE_RULE_INFO: (
  | { key: "startingCash"; label: string; description: string; type: "cash" }
  | { key: "freeParkingJackpot" | "auctionOnDecline" | "doubleGoSalary" | "oneHotelPerMonopoly"; label: string; description: string; type: "toggle" }
)[] = [
  {
    key: "startingCash",
    label: "Starting money",
    description: "Cash each player begins with. Official Monopoly uses $1,500.",
    type: "cash",
  },
  {
    key: "auctionOnDecline",
    label: "Auction when skipping property",
    description: "If enabled, declining a purchase starts a bidding round (official rules). If off, the property stays unowned.",
    type: "toggle",
  },
  {
    key: "freeParkingJackpot",
    label: "Free Parking jackpot",
    description: "Taxes, jail fines, and Chance/Community Chest bank payments accumulate in a pot. Landing on Free Parking collects it.",
    type: "toggle",
  },
  {
    key: "doubleGoSalary",
    label: "Double Go salary",
    description: "Collect $400 instead of $200 when passing or landing on Go.",
    type: "toggle",
  },
  {
    key: "oneHotelPerMonopoly",
    label: "One hotel per monopoly",
    description: "Only one hotel per color group on the board at a time — slows late-game rent spikes.",
    type: "toggle",
  },
];

function clampCash(n: number): number {
  return Math.min(STARTING_CASH_MAX, Math.max(STARTING_CASH_MIN, Math.round(n)));
}

const AFK_MS_ALLOWED = new Set(AFK_TIMER_OPTIONS.map(o => o.ms));

function parseAfkPolicy(raw: unknown): AfkPolicy {
  if (raw === "replace_ai" || raw === "kick_ban" || raw === "ai_until_back") return raw;
  return DEFAULT_RULES.afkPolicy;
}

function parseAfkTimerMs(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return DEFAULT_RULES.afkTimerMs;
  const rounded = Math.round(raw);
  if (AFK_MS_ALLOWED.has(rounded)) return rounded;
  if (rounded <= 0) return 0;
  return DEFAULT_RULES.afkTimerMs;
}

export function formatAfkTimer(ms: number): string {
  if (ms <= 0) return "AFK off";
  const opt = AFK_TIMER_OPTIONS.find(o => o.ms === ms);
  if (opt) return `AFK ${opt.label}`;
  return `AFK ${Math.round(ms / 60_000)}m`;
}

export function formatAfkPolicy(policy: AfkPolicy): string {
  if (policy === "ai_until_back") return "AI until return";
  if (policy === "replace_ai") return "AI replacement";
  return "remove on AFK";
}

export function parseRulesJson(raw: unknown): GameRules {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_RULES };
  const o = raw as Record<string, unknown>;
  return {
    startingCash: typeof o.startingCash === "number" ? clampCash(o.startingCash) : DEFAULT_RULES.startingCash,
    freeParkingJackpot: o.freeParkingJackpot === true,
    auctionOnDecline: o.auctionOnDecline !== false,
    doubleGoSalary: o.doubleGoSalary === true,
    oneHotelPerMonopoly: o.oneHotelPerMonopoly === true,
    afkTimerMs: parseAfkTimerMs(o.afkTimerMs),
    afkPolicy: parseAfkPolicy(o.afkPolicy),
  };
}

export function mergeRules(partial: unknown): GameRules {
  return parseRulesJson({ ...DEFAULT_RULES, ...(partial && typeof partial === "object" ? partial : {}) });
}

export function rulesSummary(rules: GameRules): string {
  const parts: string[] = [`$${rules.startingCash.toLocaleString()} start`];
  if (rules.freeParkingJackpot) parts.push("Free Parking pot");
  if (rules.doubleGoSalary) parts.push("$400 Go");
  if (!rules.auctionOnDecline) parts.push("no auctions");
  if (rules.oneHotelPerMonopoly) parts.push("1 hotel/color");
  if (rules.afkTimerMs === 0) parts.push("AFK off");
  else if (rules.afkPolicy !== "ai_until_back" || rules.afkTimerMs !== DEFAULT_RULES.afkTimerMs) {
    parts.push(formatAfkTimer(rules.afkTimerMs));
    if (rules.afkPolicy !== "ai_until_back") parts.push(formatAfkPolicy(rules.afkPolicy));
  }
  return parts.join(" · ");
}

export type TimerMode = "none" | "blitz" | "rapid" | "classical";

export const TURN_LIMIT_MS: Record<TimerMode, number | null> = {
  none: null,
  blitz: 30_000,
  rapid: 60_000,
  classical: 120_000,
};

export const TIMER_LABEL: Record<TimerMode, string> = {
  none: "No clock",
  blitz: "Blitz · 30s/turn",
  rapid: "Rapid · 60s/turn",
  classical: "Classical · 120s/turn",
};

export function turnLimitMs(mode: string | null | undefined): number | null {
  const m = (mode ?? "none") as TimerMode;
  return TURN_LIMIT_MS[m] ?? null;
}

export const AFK_BAN_MS = 120_000;
export const AFK_BAN_DURATION_MINUTES = 30;

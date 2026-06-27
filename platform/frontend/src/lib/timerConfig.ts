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

export const QUEUE_PRESETS: {
  id: string;
  label: string;
  subtitle: string;
  mode: "1v1" | "ffa4" | "2v2";
  timer: TimerMode;
}[] = [
  { id: "casual", label: "Casual FFA", subtitle: "No clock · 4 players", mode: "ffa4", timer: "none" },
  { id: "rapid", label: "Rapid Royale", subtitle: "60s/turn · 4 players", mode: "ffa4", timer: "rapid" },
  { id: "blitz", label: "Bullet Monopoly", subtitle: "30s/turn · 1v1", mode: "1v1", timer: "blitz" },
  { id: "teams", label: "Team Battle", subtitle: "60s/turn · 2v2", mode: "2v2", timer: "rapid" },
];

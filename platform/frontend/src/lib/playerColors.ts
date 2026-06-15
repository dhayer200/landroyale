// Canonical player colors — seat 0 = red, 1 = blue, 2 = green, 3 = yellow
// Import from here everywhere so board borders match sidebar tokens
export const PLAYER_COLORS = ["#ef4444", "#3b82f6", "#22c55e", "#f59e0b"];

export function playerColor(seatIndex: number): string {
  return PLAYER_COLORS[seatIndex % PLAYER_COLORS.length];
}

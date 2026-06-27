export type GameFormat = "ffa" | "1v1" | "2v2";

/** Standard 2v2: partners sit opposite (seats 0+2 vs 1+3). */
export function teamBySeatForFormat(format: GameFormat, seatCount: number): Record<number, number> | undefined {
  if (format !== "2v2" || seatCount !== 4) return undefined;
  return { 0: 0, 1: 1, 2: 0, 3: 1 };
}

export function partnerSeat(
  teamBySeat: Record<number, number> | undefined,
  players: Array<{ seatIndex: number; isBankrupt: boolean }>,
  seat: number,
): number | null {
  if (!teamBySeat) return null;
  const team = teamBySeat[seat];
  const partner = players.find(
    p => p.seatIndex !== seat && !p.isBankrupt && teamBySeat[p.seatIndex] === team,
  );
  return partner?.seatIndex ?? null;
}

export function teamLabel(teamId: number): string {
  return teamId === 0 ? "Team A" : "Team B";
}

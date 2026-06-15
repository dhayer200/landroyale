export interface MonopolyPiece {
  emoji: string;
  name: string;
}

export const MONOPOLY_PIECES: MonopolyPiece[] = [
  { emoji: "🎩", name: "Top Hat" },
  { emoji: "🏎️", name: "Race Car" },
  { emoji: "🐕", name: "Scottie Dog" },
  { emoji: "⚓", name: "Battleship" },
  { emoji: "👞", name: "Boot" },
  { emoji: "🎯", name: "Thimble" },
  { emoji: "🐈", name: "Cat" },
  { emoji: "🛺", name: "Rickshaw" },
  { emoji: "🎲", name: "Dice" },
  { emoji: "🏦", name: "Bank" },
];

export const PIECE_KEY = "lr_piece";

// Given the human's chosen piece and a bot's seat index, deterministically assign a piece
export function botPiece(botSeatIndex: number, humanEmoji: string): string {
  const pool = MONOPOLY_PIECES.filter(p => p.emoji !== humanEmoji);
  return pool[botSeatIndex % pool.length].emoji;
}

// Build the full piece map for all seats: {seatIndex → emoji}
export function buildPieceMap(
  players: { seatIndex: number; isBot: boolean }[],
  humanEmoji: string,
): Record<number, string> {
  const map: Record<number, string> = {};
  let botIdx = 0;
  for (const p of players) {
    map[p.seatIndex] = p.isBot ? botPiece(botIdx++, humanEmoji) : humanEmoji;
  }
  return map;
}

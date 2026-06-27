"use client";

import { useEffect, useRef, useState } from "react";
import type { GameState } from "@/lib/game/types";
import { PLAYER_COLORS } from "@/lib/playerColors";
import { BOARD as BOARD_DATA } from "@/lib/game/board";

export { PLAYER_COLORS };

interface SquareDef {
  pos: number;
  name: string;
  short: string;
  groupColor?: string;
  type: string;
}

const SQUARES: SquareDef[] = [
  { pos: 0,  name: "GO",                 short: "GO",   type: "corner" },
  { pos: 1,  name: "Maple Lane",       short: "MAP",  type: "property", groupColor: "#92400e" },
  { pos: 2,  name: "Community Chest",         short: "CC",   type: "chest" },
  { pos: 3,  name: "Oak Street",        short: "OAK",  type: "property", groupColor: "#92400e" },
  { pos: 4,  name: "Property Tax",      short: "TAX",  type: "tax" },
  { pos: 5,  name: "North Line",        short: "N-LN", type: "railroad" },
  { pos: 6,  name: "Pine Avenue",       short: "PIN",  type: "property", groupColor: "#38bdf8" },
  { pos: 7,  name: "Chance",       short: "?",  type: "chance" },
  { pos: 8,  name: "Cedar Drive",       short: "CED",  type: "property", groupColor: "#38bdf8" },
  { pos: 9,  name: "Birch Blvd",        short: "BIR",  type: "property", groupColor: "#38bdf8" },
  { pos: 10, name: "Jail / Just Visiting", short: "JAIL", type: "corner" },
  { pos: 11, name: "Harbor View",       short: "HAR",  type: "property", groupColor: "#db2777" },
  { pos: 12, name: "Power Grid",        short: "PWR",  type: "utility" },
  { pos: 13, name: "Bay Street",        short: "BAY",  type: "property", groupColor: "#db2777" },
  { pos: 14, name: "Marina Drive",      short: "MAR",  type: "property", groupColor: "#db2777" },
  { pos: 15, name: "East Line",         short: "E-LN", type: "railroad" },
  { pos: 16, name: "Riverside Rd",      short: "RIV",  type: "property", groupColor: "#f97316" },
  { pos: 17, name: "Community Chest",         short: "CC",   type: "chest" },
  { pos: 18, name: "Valley Way",        short: "VAL",  type: "property", groupColor: "#f97316" },
  { pos: 19, name: "Summit St",         short: "SUM",  type: "property", groupColor: "#f97316" },
  { pos: 20, name: "Central Park",      short: "PARK", type: "corner" },
  { pos: 21, name: "Northgate Rd",      short: "NTH",  type: "property", groupColor: "#dc2626" },
  { pos: 22, name: "Chance",       short: "?",  type: "chance" },
  { pos: 23, name: "Eastside Ave",      short: "EST",  type: "property", groupColor: "#dc2626" },
  { pos: 24, name: "Midtown Blvd",      short: "MID",  type: "property", groupColor: "#dc2626" },
  { pos: 25, name: "South Line",        short: "S-LN", type: "railroad" },
  { pos: 26, name: "Lakefront Dr",      short: "LAK",  type: "property", groupColor: "#ca8a04" },
  { pos: 27, name: "Parkside Ave",      short: "PKS",  type: "property", groupColor: "#ca8a04" },
  { pos: 28, name: "City Water",        short: "H2O",  type: "utility" },
  { pos: 29, name: "Hilltop Gdns",      short: "HLT",  type: "property", groupColor: "#ca8a04" },
  { pos: 30, name: "Go To Jail",         short: "GTJ",  type: "corner" },
  { pos: 31, name: "Westport Way",      short: "WST",  type: "property", groupColor: "#16a34a" },
  { pos: 32, name: "Clearwater Ct",     short: "CLR",  type: "property", groupColor: "#16a34a" },
  { pos: 33, name: "Community Chest",         short: "CC",   type: "chest" },
  { pos: 34, name: "Capital Square",    short: "CAP",  type: "property", groupColor: "#16a34a" },
  { pos: 35, name: "West Line",         short: "W-LN", type: "railroad" },
  { pos: 36, name: "Chance",       short: "?",  type: "chance" },
  { pos: 37, name: "Skyline Tower",     short: "SKY",  type: "property", groupColor: "#1d4ed8" },
  { pos: 38, name: "Wealth Tax",        short: "W-TX", type: "tax" },
  { pos: 39, name: "The Grand Plaza",   short: "PLZA", type: "property", groupColor: "#1d4ed8" },
];

function gridPos(pos: number) {
  if (pos === 0)  return { row: 11, col: 1 };
  if (pos <= 9)   return { row: 11, col: pos + 1 };
  if (pos === 10) return { row: 11, col: 11 };
  if (pos <= 19)  return { row: 11 - (pos - 10), col: 11 };
  if (pos === 20) return { row: 1,  col: 11 };
  if (pos <= 29)  return { row: 1,  col: 11 - (pos - 20) };
  if (pos === 30) return { row: 1,  col: 1 };
  return { row: pos - 29, col: 1 };
}

// Which edge gets the color strip and text
function stripEdge(pos: number): "top" | "bottom" | "left" | "right" | null {
  if ([0, 10, 20, 30].includes(pos)) return null;
  if (pos >= 1  && pos <= 9)  return "top";
  if (pos >= 11 && pos <= 19) return "left";
  if (pos >= 21 && pos <= 29) return "bottom";
  return "right";
}

// Convert board position to percentage coords for the animated overlay
function posToPercent(pos: number): { left: string; top: string } {
  const { row, col } = gridPos(pos);
  const cellSize = 100 / 11;
  const left = (col - 1) * cellSize + cellSize * 0.5;
  const top  = (row - 1) * cellSize + cellSize * 0.5;
  return { left: `${left}%`, top: `${top}%` };
}

const COLOR_HEX_MAP: Record<string, string> = {
  purple: "#92400e", light_blue: "#38bdf8", pink: "#db2777",
  orange: "#f97316", red: "#dc2626", yellow: "#ca8a04",
  green: "#16a34a", dark_blue: "#1d4ed8",
};

const COLOR_DISPLAY_NAME: Record<string, string> = {
  purple: "Brown", light_blue: "Light Blue", pink: "Pink",
  orange: "Orange", red: "Red", yellow: "Yellow",
  green: "Green", dark_blue: "Dark Blue",
};

function boardNetWorth(p: GameState["players"][0]): number {
  let w = p.cash;
  for (const pos of p.properties) {
    const sq = BOARD_DATA[pos];
    w += p.mortgaged.includes(pos) ? (sq.mortgageValue ?? 0) : (sq.price ?? 0);
    const h = p.houses[pos] ?? 0;
    if (h > 0 && sq.houseCost) w += Math.floor(h * sq.houseCost * 0.5);
  }
  return w;
}

export default function GameBoard({
  gameState, seatIndex, onSquareClick, onPlayerSquareClick, pieces, lastLog, selectedSquare, onProposeTrade, onOpenLedger,
}: {
  gameState: GameState;
  seatIndex: number;
  onSquareClick?: (pos: number) => void;
  onPlayerSquareClick?: (pos: number) => void;
  pieces?: Record<number, string>;
  lastLog?: string;
  selectedSquare?: number;
  onProposeTrade?: (toSeat: number) => void;
  onOpenLedger?: (seatIndex: number) => void;
}) {
  const humanPlayer = gameState.players.find(p => p.seatIndex === seatIndex);
  const humanPos = humanPlayer?.position ?? 0;

  // Animated position state — lags one render behind then catches up (CSS transition handles the rest)
  const [animPos, setAnimPos] = useState(humanPos);
  const [arrived, setArrived] = useState(false);
  const prevPosRef = useRef(humanPos);

  useEffect(() => {
    if (humanPos !== prevPosRef.current) {
      prevPosRef.current = humanPos;
      setArrived(false);
      // Small delay so React paints the "from" position before starting transition
      const t = setTimeout(() => {
        setAnimPos(humanPos);
        // Pulse after animation finishes (~550ms transition)
        const t2 = setTimeout(() => setArrived(true), 560);
        return () => clearTimeout(t2);
      }, 30);
      return () => clearTimeout(t);
    }
  }, [humanPos]);

  const tokenCoords = posToPercent(animPos);
  const [expandedSeat, setExpandedSeat] = useState<number | null>(null);

  const ownership: Record<number, number> = {};
  for (const [k, v] of Object.entries(gameState.ownership)) {
    ownership[Number(k)] = Number(v);
  }

  // Build set of mortgaged positions across all players
  const mortgagedPositions = new Set<number>();
  for (const p of gameState.players) {
    for (const pos of p.mortgaged ?? []) mortgagedPositions.add(pos);
  }

  return (
    <div style={{ width: "100%", height: "100%", position: "relative" }}>
      {/* Animated human token overlay */}
      <div style={{
        position: "absolute",
        left: tokenCoords.left,
        top: tokenCoords.top,
        transform: "translate(-50%, -50%)",
        transition: "left 0.35s ease-out, top 0.35s ease-out",
        zIndex: 50,
        pointerEvents: "none",
        fontSize: 18,
        filter: arrived ? "drop-shadow(0 0 6px white)" : "none",
      }}>
        {pieces?.[seatIndex] ?? "🎩"}
      </div>

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(11, 1fr)",
        gridTemplateRows: "repeat(11, 1fr)",
        width: "100%",
        height: "100%",
        gap: 1,
        backgroundColor: "#1a1209",
        border: "2px solid #3a2a10",
        borderRadius: 0,
      }}>
        {SQUARES.map((sq) => {
          const { row, col } = gridPos(sq.pos);
          const edge = stripEdge(sq.pos);
          const isCorner = !edge;
          const ownerId = ownership[sq.pos];
          const ownerColor = ownerId !== undefined ? PLAYER_COLORS[ownerId % PLAYER_COLORS.length] : null;
          const isMortgaged = mortgagedPositions.has(sq.pos);
          // Human player rendered in animated overlay — exclude from cell tokens
          const playersHere = gameState.players.filter(p => p.position === sq.pos && !p.isBankrupt && p.seatIndex !== seatIndex);
          const owner = ownerId !== undefined ? gameState.players.find(p => p.seatIndex === ownerId) : null;
          const houseCount = owner ? (owner.houses[sq.pos] ?? 0) : 0;

          // Strip style
          const stripStyle: React.CSSProperties = sq.groupColor && edge ? {
            position: "absolute",
            background: isMortgaged ? "rgba(80,80,80,0.7)" : sq.groupColor,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
            ...(edge === "top"    ? { top: 0, left: 0, right: 0, height: "32%" } :
                edge === "bottom" ? { bottom: 0, left: 0, right: 0, height: "32%" } :
                edge === "left"   ? { top: 0, bottom: 0, left: 0, width: "32%" } :
                                    { top: 0, bottom: 0, right: 0, width: "32%" }),
          } : {};

          const isRailroad = sq.type === "railroad";
          const isUtility  = sq.type === "utility";
          const isChance   = sq.type === "chance";
          const isChest    = sq.type === "chest";
          const isTax      = sq.type === "tax";

          // Monopoly-style warm cream tones
          let cellBg = "#1e1508";
          if (isCorner) cellBg = sq.pos === 0 ? "#0f2d14" : "#141008";
          if (ownerColor) cellBg = isMortgaged ? `${ownerColor}18` : `${ownerColor}38`;
          if (isChance) cellBg = "#2a1f08";
          if (isChest) cellBg = "#0d1f2e";
          if (isRailroad && !ownerColor) cellBg = "#111111";
          if (isTax) cellBg = "#200a0a";

          const borderColor = ownerColor
            ? `${ownerColor}${isMortgaged ? "55" : "dd"}`
            : isCorner ? "rgba(255,255,255,0.18)" : "rgba(255,220,150,0.08)";
          const borderStyle = `1px solid ${borderColor}`;

          const isSelected = sq.pos === selectedSquare;
          return (
            <div
              key={sq.pos}
              title={sq.name}
              onClick={() => onSquareClick?.(sq.pos)}
              style={{
                gridRow: row,
                cursor: onSquareClick ? "pointer" : undefined,
                gridColumn: col,
                position: "relative",
                background: cellBg,
                border: isSelected ? "2px solid #6366f1" : borderStyle,
                boxShadow: isSelected ? "inset 0 0 0 1px #6366f188, 0 0 8px #6366f155" : undefined,
                zIndex: isSelected ? 20 : undefined,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
              }}
            >
              {/* Property color strip — always shows name */}
              {sq.groupColor && edge && (
                <div style={stripStyle}>
                  <span style={{
                    fontSize: 6,
                    fontWeight: 800,
                    color: "rgba(255,255,255,0.9)",
                    textShadow: "0 1px 2px rgba(0,0,0,0.8)",
                    letterSpacing: 0.2,
                    transform: (edge === "left" || edge === "right") ? "rotate(-90deg)" : undefined,
                    whiteSpace: "nowrap",
                    userSelect: "none",
                  }}>
                    {sq.short}
                  </span>
                </div>
              )}

              {/* Houses / hotel — rendered in the cell body, opposite end from the color strip */}
              {houseCount > 0 && sq.groupColor && edge && (
                <div style={{
                  position: "absolute",
                  ...(edge === "top"    ? { bottom: 1, left: 0, right: 0 } :
                      edge === "bottom" ? { top: 1, left: 0, right: 0 } :
                      edge === "left"   ? { right: 1, top: 0, bottom: 0, flexDirection: "column" } :
                                          { left: 1, top: 0, bottom: 0, flexDirection: "column" }),
                  display: "flex",
                  gap: 1,
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 1,
                  zIndex: 5,
                  pointerEvents: "none",
                }}>
                  {houseCount === 5
                    ? <div style={{ width: 7, height: 7, background: "#ef4444", borderRadius: 0, border: "1px solid rgba(255,255,255,0.5)" }} />
                    : Array.from({ length: houseCount }).map((_, i) => (
                        <div key={i} style={{ width: 4, height: 4, background: "#4ade80", borderRadius: 0, border: "1px solid rgba(0,0,0,0.3)" }} />
                      ))
                  }
                </div>
              )}

              {/* GO corner */}
              {sq.pos === 0 && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
                  <span style={{ fontSize: 16, fontWeight: 900, color: "#4ade80", letterSpacing: 1 }}>GO</span>
                  <span style={{ fontSize: 7, color: "#4ade80", opacity: 0.7 }}>→ collect $200</span>
                </div>
              )}

              {/* Jail / Just Visiting */}
              {sq.pos === 10 && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
                  <span style={{ fontSize: 9 }}>🔒</span>
                  <span style={{ fontSize: 6, color: "rgba(255,255,255,0.5)", fontWeight: 700 }}>JAIL</span>
                  <span style={{ fontSize: 5, color: "rgba(255,255,255,0.3)" }}>visiting</span>
                </div>
              )}

              {/* Free Parking */}
              {sq.pos === 20 && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
                  <span style={{ fontSize: 11 }}>🅿</span>
                  <span style={{ fontSize: 6, color: "#fbbf24", fontWeight: 700 }}>FREE</span>
                  <span style={{ fontSize: 5, color: "rgba(251,191,36,0.6)" }}>PARKING</span>
                </div>
              )}

              {/* Go To Jail */}
              {sq.pos === 30 && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
                  <span style={{ fontSize: 9 }}>🚔</span>
                  <span style={{ fontSize: 5, color: "#ef4444", fontWeight: 900 }}>GO TO JAIL</span>
                </div>
              )}

              {/* Railroad */}
              {isRailroad && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
                  <span style={{ fontSize: 10 }}>🚂</span>
                  <span style={{ fontSize: 6, color: "rgba(255,255,255,0.5)", fontWeight: 700 }}>{sq.short}</span>
                </div>
              )}

              {/* Utility */}
              {isUtility && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
                  <span style={{ fontSize: 10 }}>{sq.pos === 12 ? "⚡" : "💧"}</span>
                  <span style={{ fontSize: 6, color: "rgba(255,255,255,0.4)" }}>{sq.short}</span>
                </div>
              )}

              {/* Chance */}
              {isChance && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
                  <span style={{ fontSize: 10, color: "#fb923c", fontWeight: 900 }}>?</span>
                  <span style={{ fontSize: 5, color: "#fb923c", opacity: 0.8, fontWeight: 700 }}>CHANCE</span>
                </div>
              )}

              {/* Community Chest */}
              {isChest && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
                  <span style={{ fontSize: 8, color: "#60a5fa" }}>🏦</span>
                  <span style={{ fontSize: 5, color: "#60a5fa", opacity: 0.8, fontWeight: 700 }}>COMM.</span>
                  <span style={{ fontSize: 5, color: "#60a5fa", opacity: 0.8, fontWeight: 700 }}>CHEST</span>
                </div>
              )}

              {/* Tax */}
              {isTax && (
                <span style={{ fontSize: 8, color: "#f87171", fontWeight: 700, textAlign: "center" }}>
                  {sq.pos === 4 ? "PROP\nTAX" : "WLTH\nTAX"}
                </span>
              )}

              {/* Property price — shown bottom of tile when unowned */}
              {sq.type === "property" && BOARD_DATA[sq.pos]?.price && !ownerId && edge && (
                <div style={{
                  position: "absolute",
                  ...(edge === "top"    ? { bottom: 2, left: 0, right: 0 } :
                      edge === "bottom" ? { top: 2, left: 0, right: 0 } :
                      edge === "left"   ? { right: 1, top: 0, bottom: 0, display: "flex", alignItems: "center" } :
                                          { left: 1, top: 0, bottom: 0, display: "flex", alignItems: "center" }),
                  zIndex: 3, pointerEvents: "none",
                  display: "flex", justifyContent: "center", alignItems: edge === "left" || edge === "right" ? "center" : "center",
                }}>
                  <span style={{
                    fontSize: 5.5, fontWeight: 700, color: "rgba(255,220,150,0.6)",
                    transform: (edge === "left" || edge === "right") ? "rotate(-90deg)" : undefined,
                    whiteSpace: "nowrap",
                  }}>${BOARD_DATA[sq.pos]?.price}</span>
                </div>
              )}

              {/* Owner badge — colored dot with player number */}
              {ownerColor && owner && !isCorner && (
                <div style={{
                  position: "absolute", top: 1, left: 1, zIndex: 7,
                  width: 9, height: 9, borderRadius: "50%",
                  background: ownerColor,
                  border: "1px solid rgba(0,0,0,0.5)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 5, fontWeight: 900, color: "#000", lineHeight: 1,
                  opacity: isMortgaged ? 0.45 : 1,
                }}>
                  {owner.seatIndex + 1}
                </div>
              )}

              {/* Mortgaged overlay — gray diagonal stripe */}
              {isMortgaged && (
                <div style={{
                  position: "absolute", inset: 0, zIndex: 4,
                  background: "repeating-linear-gradient(-45deg, transparent, transparent 3px, rgba(0,0,0,0.35) 3px, rgba(0,0,0,0.35) 4px)",
                  pointerEvents: "none",
                }} />
              )}

              {/* M badge for mortgaged */}
              {isMortgaged && (
                <div style={{
                  position: "absolute", top: 1, right: 1,
                  fontSize: 7, fontWeight: 900, color: "#9ca3af",
                  zIndex: 6, lineHeight: 1,
                }}>M</div>
              )}

              {/* Bot player tokens (human is rendered in animated overlay) */}
              {playersHere.length > 0 && (
                <div style={{
                  position: "absolute", bottom: 1, left: 0, right: 0,
                  display: "flex", justifyContent: "center", flexWrap: "wrap", gap: 1, zIndex: 10, padding: "0 1px",
                }}>
                  {playersHere.map((p) => {
                    const pieceEmoji = pieces?.[p.seatIndex];
                    return (
                      <div
                        key={p.seatIndex}
                        title={`${p.name}${p.inJail ? " (JAIL)" : ""}`}
                        style={{
                          position: "relative",
                          fontSize: pieceEmoji ? 12 : 9,
                          lineHeight: 1,
                          filter: `drop-shadow(0 0 3px ${PLAYER_COLORS[p.seatIndex % PLAYER_COLORS.length]})`,
                          flexShrink: 0,
                        }}
                      >
                        {pieceEmoji ?? (p.seatIndex + 1)}
                        {p.inJail && (
                          <span style={{
                            position: "absolute", top: -4, right: -4,
                            fontSize: 8, lineHeight: 1,
                          }}>🔒</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* Center */}
        <div style={{
          gridRow: "2 / 11", gridColumn: "2 / 11",
          background: "#0f1a0c",
          border: "1px solid rgba(255,220,150,0.06)",
          display: "flex", flexDirection: "column",
          alignItems: "center", justifyContent: "center",
          padding: 12, gap: 8,
        }}>
          {/* Brand + round */}
          <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: 2, color: "rgba(255,255,255,0.12)", textTransform: "uppercase", marginBottom: 2, flexShrink: 0 }}>
            Land Royale · Round {gameState.turnNumber + 1}
          </div>

          {/* Player list — exact same design as right-panel PLAYERS */}
          <div style={{ width: "100%", overflowY: "auto", flex: 1 }}>
            {[...gameState.players].sort((a, b) => {
              const n = gameState.players.length;
              return ((a.seatIndex - gameState.currentSeat + n) % n) - ((b.seatIndex - gameState.currentSeat + n) % n);
            }).map((p) => {
              const pColor = PLAYER_COLORS[p.seatIndex % PLAYER_COLORS.length];
              const isActive = p.seatIndex === gameState.currentSeat;
              const isExpanded = expandedSeat === p.seatIndex;
              const worth = boardNetWorth(p);
              const propValue = worth - p.cash;

              // Group properties by color
              const groups: Record<string, { label: string; color: string; items: { pos: number; houses: number; mortgaged: boolean }[] }> = {};
              for (const pos of p.properties) {
                const sq = BOARD_DATA[pos];
                const key = sq.color ?? sq.type;
                const label = sq.color ? (COLOR_DISPLAY_NAME[sq.color] ?? sq.color.replace("_", " ").replace(/\b\w/g, c => c.toUpperCase())) : sq.type === "railroad" ? "Railroads" : "Utilities";
                const color = sq.color ? (COLOR_HEX_MAP[sq.color] ?? "#666") : "#6b7280";
                if (!groups[key]) groups[key] = { label, color, items: [] };
                groups[key].items.push({ pos, houses: p.houses[pos] ?? 0, mortgaged: p.mortgaged.includes(pos) });
              }

              return (
                <div key={p.seatIndex} style={{ marginBottom: 6, opacity: p.isBankrupt ? 0.25 : 1 }}>
                  <button onClick={() => setExpandedSeat(isExpanded ? null : p.seatIndex)}
                    style={{ width: "100%", background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 3 }}>
                      <div style={{ width: 16, height: 16, borderRadius: "50%", background: pColor, border: isActive ? "2px solid white" : "1px solid rgba(255,255,255,0.15)", boxShadow: isActive ? `0 0 6px ${pColor}` : undefined, flexShrink: 0, fontSize: 8, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, color: "#000" }}>{p.seatIndex + 1}</div>
                      <span style={{ flex: 1, fontSize: 11, color: p.seatIndex === seatIndex ? "white" : "rgba(255,255,255,0.65)", textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: p.seatIndex === seatIndex ? 600 : 400 }}>
                        {p.name}{p.seatIndex === seatIndex ? " ★" : ""}{p.inJail ? " 🔒" : ""}
                      </span>
                      {/* Trade button */}
                      {onProposeTrade && p.seatIndex !== seatIndex && !p.isBankrupt && (
                        <button
                          onClick={e => { e.stopPropagation(); onProposeTrade(p.seatIndex); }}
                          title={`Propose trade with ${p.name}`}
                          style={{ fontSize: 9, background: "rgba(99,102,241,0.15)", border: "1px solid rgba(99,102,241,0.35)", borderRadius: 0, cursor: "pointer", padding: "2px 5px", flexShrink: 0, color: "#a5b4fc", lineHeight: 1.4 }}>🤝</button>
                      )}
                      {/* Ledger button */}
                      {onOpenLedger && (
                        <button
                          onClick={e => { e.stopPropagation(); onOpenLedger(p.seatIndex); }}
                          title={`View ${p.name}'s ledger`}
                          style={{ fontSize: 9, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 0, cursor: "pointer", padding: "2px 5px", flexShrink: 0, color: "rgba(255,255,255,0.4)", lineHeight: 1.4 }}>📒</button>
                      )}
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: 10, fontVariantNumeric: "tabular-nums", color: "rgba(255,255,255,0.85)", fontWeight: 700 }}>${worth.toLocaleString()}</div>
                        <div style={{ fontSize: 8, color: "rgba(255,255,255,0.3)" }}>net worth</div>
                      </div>
                      <span style={{ fontSize: 8, color: "rgba(255,255,255,0.2)" }}>{isExpanded ? "▲" : "▼"}</span>
                    </div>
                    <div style={{ display: "flex", gap: 8, marginLeft: 23, fontSize: 9 }}>
                      <span style={{ color: "#4ade80", fontVariantNumeric: "tabular-nums" }}>💵 ${p.cash.toLocaleString()}</span>
                      <span style={{ color: "#60a5fa", fontVariantNumeric: "tabular-nums" }}>🏘 ${propValue.toLocaleString()}</span>
                      {(p.goojfCards ?? 0) > 0 && <span style={{ color: "#fbbf24" }}>🃏×{p.goojfCards}</span>}
                    </div>
                  </button>

                  {isExpanded && (
                    <div style={{ paddingLeft: 23, marginTop: 4 }}>
                      {Object.values(groups).length === 0
                        ? <div style={{ fontSize: 10, color: "rgba(255,255,255,0.2)", fontStyle: "italic" }}>No properties</div>
                        : Object.values(groups).map(g => (
                            <div key={g.label} style={{ marginBottom: 4 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 2 }}>
                                <div style={{ width: 7, height: 7, borderRadius: "50%", background: g.color }} />
                                <span style={{ fontSize: 9, color: "rgba(255,255,255,0.4)", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.4 }}>{g.label}</span>
                              </div>
                              {g.items.map(({ pos, houses, mortgaged }) => {
                                const sq = BOARD_DATA[pos];
                                const rent = mortgaged ? null : sq.rent?.[Math.min(houses, 5)] ?? null;
                                const price = sq.price ?? null;
                                return (
                                  <button key={pos} onClick={e => { e.stopPropagation(); onPlayerSquareClick?.(pos); }}
                                    style={{ display: "flex", alignItems: "center", gap: 5, width: "100%", background: "none", border: "none", cursor: "pointer", padding: "1px 0" }}>
                                    <span style={{ flex: 1, fontSize: 10, color: mortgaged ? "rgba(255,255,255,0.25)" : "rgba(255,255,255,0.7)", textDecoration: mortgaged ? "line-through" : "none", textAlign: "left" }}>{sq.name}</span>
                                    {houses === 5 && <span style={{ fontSize: 9 }}>🏨</span>}
                                    {houses > 0 && houses < 5 && <span style={{ fontSize: 9, color: "#4ade80" }}>{houses}🏠</span>}
                                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                                      <div style={{ fontSize: 8, color: "rgba(255,255,255,0.35)", fontVariantNumeric: "tabular-nums", textDecoration: mortgaged ? "line-through" : "none" }}>
                                        {price !== null ? `$${price}` : ""}
                                      </div>
                                      {mortgaged
                                        ? <div style={{ fontSize: 8, color: "#f59e0b" }}>MORT</div>
                                        : rent !== null && <div style={{ fontSize: 8, color: "#4ade80", fontVariantNumeric: "tabular-nums" }}>${rent}</div>
                                      }
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          ))
                      }
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Last action pill */}
          {lastLog && (
            <div style={{
              flexShrink: 0, marginTop: 2, padding: "3px 6px", borderRadius: 0,
              background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)",
              fontSize: 8, color: "rgba(255,255,255,0.4)", textAlign: "center",
              maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>
              {lastLog}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

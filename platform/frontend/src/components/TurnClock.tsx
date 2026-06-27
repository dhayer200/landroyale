"use client";

import { useEffect, useState } from "react";

interface TurnClockProps {
  deadlineAt: number | null;
  timerMode: string;
  activeSeat: number;
  mySeat: number;
  playerName?: string;
}

export default function TurnClock({ deadlineAt, timerMode, activeSeat, mySeat, playerName }: TurnClockProps) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!deadlineAt || timerMode === "none") return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [deadlineAt, timerMode]);

  if (timerMode === "none" || !deadlineAt) return null;

  const msLeft = Math.max(0, deadlineAt - now);
  const secs = Math.ceil(msLeft / 1000);
  const urgent = secs <= 10;
  const isMine = activeSeat === mySeat;

  return (
    <div style={{
      display: "inline-flex", alignItems: "center", gap: 8,
      padding: "4px 10px", background: urgent ? "rgba(239,68,68,0.15)" : "var(--surface-2)",
      border: `1px solid ${urgent ? "rgba(239,68,68,0.5)" : "var(--border)"}`,
      fontVariantNumeric: "tabular-nums", fontSize: 13, fontWeight: 700,
      color: urgent ? "#f87171" : "var(--text)",
    }}>
      <span style={{ fontSize: 10, fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase" }}>
        {isMine ? "Your clock" : playerName ?? `Seat ${activeSeat + 1}`}
      </span>
      <span>{secs}s</span>
    </div>
  );
}

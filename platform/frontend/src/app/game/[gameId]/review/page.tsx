"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import SiteHeader from "@/components/SiteHeader";
import GameBoard from "@/components/GameBoard";
import type { ReviewMistake } from "@/app/api/games/[gameId]/review/route";
import type { GameState } from "@/lib/game/types";

interface ReviewData {
  gameId: string;
  accuracy: number;
  summary: { totalHumanActions: number; blunders: number; mistakes: number; inaccuracies: number };
  mistakes: ReviewMistake[];
  keyframes: { seq: number; label: string; state: GameState }[];
  totalEvents: number;
}

const SEV_COLOR = { blunder: "#f87171", mistake: "#fb923c", inaccuracy: "#facc15" };
const SEV_LABEL = { blunder: "Blunder", mistake: "Mistake", inaccuracy: "Inaccuracy" };

function AccuracyRing({ pct }: { pct: number }) {
  const r = 38, circ = 2 * Math.PI * r;
  const color = pct >= 80 ? "#4ade80" : pct >= 60 ? "#facc15" : "#f87171";
  return (
    <svg width={96} height={96} viewBox="0 0 96 96">
      <circle cx={48} cy={48} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={8} />
      <circle cx={48} cy={48} r={r} fill="none" stroke={color} strokeWidth={8}
        strokeDasharray={`${circ * pct / 100} ${circ}`}
        strokeLinecap="round" transform="rotate(-90 48 48)" />
      <text x={48} y={48} textAnchor="middle" dominantBaseline="central"
        fill={color} fontSize={18} fontWeight={800}>{pct}%</text>
    </svg>
  );
}

export default function ReviewPage() {
  const { gameId } = useParams<{ gameId: string }>();
  const router = useRouter();
  const [data, setData] = useState<ReviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [frameIdx, setFrameIdx] = useState(0);

  useEffect(() => {
    fetch(`/api/games/${gameId}/review`)
      .then(r => r.json())
      .then(d => { if (d.error) setError(d.error); else { setData(d); setFrameIdx(0); } setLoading(false); })
      .catch(e => { setError(String(e)); setLoading(false); });
  }, [gameId]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!data?.keyframes?.length) return;
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowLeft") setFrameIdx(i => Math.max(0, i - 1));
      if (e.key === "ArrowRight") setFrameIdx(i => Math.min(data.keyframes.length - 1, i + 1));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [data]);

  if (loading) return (
    <>
      <SiteHeader />
      <main style={{ minHeight: "calc(100vh - 48px)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <p style={{ color: "var(--text-muted)", fontStyle: "italic" }}>Analyzing game…</p>
      </main>
    </>
  );

  if (error || !data) return (
    <>
      <SiteHeader />
      <main style={{ minHeight: "calc(100vh - 48px)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <p style={{ color: "var(--danger)" }}>{error || "Review not available"}</p>
      </main>
    </>
  );

  const { accuracy, summary, mistakes, keyframes } = data;
  const frame = keyframes[frameIdx] ?? keyframes[0];
  const boardState = frame?.state;

  return (
    <>
      <SiteHeader />
      <main style={{ minHeight: "calc(100vh - 48px)", padding: "24px 20px", maxWidth: 900, margin: "0 auto" }}>
        <button onClick={() => router.push("/history")}
          style={{ fontSize: 12, color: "var(--text-muted)", background: "none", border: "none", cursor: "pointer", marginBottom: 20 }}>
          ← Game History
        </button>

        <h1 style={{ fontSize: 24, fontWeight: 900, letterSpacing: -0.5, marginBottom: 20 }}>Game Review</h1>

        <div style={{
          display: "flex", alignItems: "center", gap: 28, background: "var(--surface)",
          border: "1px solid var(--border)", padding: "20px 24px", marginBottom: 24,
        }}>
          <AccuracyRing pct={accuracy} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 10 }}>
              {summary.totalHumanActions} human decisions analyzed by Elizabeth
            </div>
            <div style={{ display: "flex", gap: 16 }}>
              {[
                { label: "Blunders", val: summary.blunders, color: SEV_COLOR.blunder },
                { label: "Mistakes", val: summary.mistakes, color: SEV_COLOR.mistake },
                { label: "Inaccuracies", val: summary.inaccuracies, color: SEV_COLOR.inaccuracy },
              ].map(({ label, val, color }) => (
                <div key={label} style={{ textAlign: "center" }}>
                  <div style={{ fontSize: 22, fontWeight: 800, color }}>{val}</div>
                  <div style={{ fontSize: 10, color: "var(--text-muted)" }}>{label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Board scrubber */}
        {boardState && keyframes.length > 0 && (
          <div style={{ marginBottom: 28 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{frame.label}</div>
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                {keyframes.length > 1 ? "← → or drag slider · " : ""}{frameIdx + 1}/{keyframes.length}
              </div>
            </div>
            {keyframes.length > 1 && (
              <input
                type="range"
                min={0}
                max={keyframes.length - 1}
                step={1}
                value={frameIdx}
                onChange={e => setFrameIdx(parseInt(e.target.value, 10))}
                style={{ width: "100%", marginBottom: 12, accentColor: "var(--accent)" }}
              />
            )}
            <div className="force-dark" style={{ maxWidth: 560, margin: "0 auto" }}>
              <GameBoard key={`${frameIdx}-${frame.seq}`} gameState={boardState} seatIndex={0} />
            </div>
          </div>
        )}

        {mistakes.length === 0 ? (
          <div style={{ padding: 20, background: "rgba(34,197,94,0.08)", border: "1px solid rgba(34,197,94,0.3)", textAlign: "center" }}>
            <div style={{ fontSize: 24, marginBottom: 6 }}>🎯</div>
            <div style={{ fontWeight: 700, color: "var(--success)" }}>No mistakes found</div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>Your decisions matched Elizabeth&apos;s recommendations</div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 10, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>
              Decisions to review — click to jump
            </div>
            {mistakes.map((m, i) => (
              <button key={i} onClick={() => m.keyframeIndex != null && setFrameIdx(m.keyframeIndex)}
                style={{
                  textAlign: "left", cursor: "pointer",
                  background: "var(--surface)", border: `1px solid ${SEV_COLOR[m.severity]}40`,
                  borderLeft: `3px solid ${SEV_COLOR[m.severity]}`, padding: "12px 14px",
                  color: "inherit",
                }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 10, fontWeight: 700, color: SEV_COLOR[m.severity], textTransform: "uppercase", letterSpacing: 0.5 }}>
                      {SEV_LABEL[m.severity]}
                    </span>
                    <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                      {m.playerName} · Turn {(m.stateBefore as GameState).turnNumber ?? "?"}
                    </span>
                  </div>
                  <span style={{ fontSize: 10, color: "var(--text-faint)" }}>#{m.seq}</span>
                </div>
                <div style={{ fontSize: 12, marginBottom: 4 }}>
                  <span style={{ color: "#f87171" }}>Played: </span>
                  <span style={{ fontFamily: "monospace" }}>{m.action}</span>
                  <span style={{ color: "var(--text-faint)", margin: "0 8px" }}>→</span>
                  <span style={{ color: "#4ade80" }}>Elizabeth: </span>
                  <span style={{ fontFamily: "monospace" }}>{m.recommended}</span>
                </div>
                <div style={{ fontSize: 11, color: "var(--text-muted)", lineHeight: 1.5 }}>{m.reason}</div>
              </button>
            ))}
          </div>
        )}
      </main>
    </>
  );
}

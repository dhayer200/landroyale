"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import type { ReviewMistake } from "@/app/api/games/[gameId]/review/route";

interface ReviewData {
  gameId: string;
  accuracy: number;
  summary: { totalHumanActions: number; blunders: number; mistakes: number; inaccuracies: number };
  mistakes: ReviewMistake[];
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

  useEffect(() => {
    fetch(`/api/games/${gameId}/review`)
      .then(r => r.json())
      .then(d => { if (d.error) setError(d.error); else setData(d); setLoading(false); })
      .catch(e => { setError(String(e)); setLoading(false); });
  }, [gameId]);

  if (loading) return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <p style={{ color: "rgba(255,255,255,0.3)", fontStyle: "italic" }}>Analyzing game…</p>
    </main>
  );

  if (error || !data) return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <p style={{ color: "#f87171" }}>{error || "Review not available"}</p>
    </main>
  );

  const { accuracy, summary, mistakes } = data;

  return (
    <main style={{ minHeight: "100vh", padding: "40px 24px", maxWidth: 740, margin: "0 auto" }}>
      <button onClick={() => router.push("/history")}
        style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", background: "none", border: "none", cursor: "pointer", marginBottom: 24 }}>
        ← Game History
      </button>

      <h1 style={{ fontSize: 24, fontWeight: 900, letterSpacing: -0.5, marginBottom: 24 }}>Game Review</h1>

      {/* Accuracy summary */}
      <div style={{
        display: "flex", alignItems: "center", gap: 28, background: "var(--bg-card)",
        border: "1px solid var(--border)", borderRadius: 14, padding: "20px 24px", marginBottom: 24,
      }}>
        <AccuracyRing pct={accuracy} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, color: "rgba(255,255,255,0.5)", marginBottom: 10 }}>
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
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }}>{label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Mistake list */}
      {mistakes.length === 0 ? (
        <div style={{ padding: "20px", borderRadius: 10, background: "rgba(74,222,128,0.08)", border: "1px solid rgba(74,222,128,0.3)", textAlign: "center" }}>
          <div style={{ fontSize: 24, marginBottom: 6 }}>🎯</div>
          <div style={{ fontWeight: 700, color: "#4ade80" }}>No mistakes found</div>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", marginTop: 4 }}>Your decisions matched Elizabeth's recommendations</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>
            Decisions to review
          </div>
          {mistakes.map((m, i) => (
            <div key={i} style={{
              background: "var(--bg-card)", border: `1px solid ${SEV_COLOR[m.severity]}40`,
              borderLeft: `3px solid ${SEV_COLOR[m.severity]}`, borderRadius: 8, padding: "12px 14px",
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: SEV_COLOR[m.severity], textTransform: "uppercase", letterSpacing: 0.5 }}>
                    {SEV_LABEL[m.severity]}
                  </span>
                  <span style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>
                    {m.playerName} · Turn {m.stateBefore.turnNumber ?? "?"}
                  </span>
                </div>
                <span style={{ fontSize: 10, color: "rgba(255,255,255,0.25)" }}>#{m.seq}</span>
              </div>
              <div style={{ fontSize: 12, marginBottom: 4 }}>
                <span style={{ color: "#f87171" }}>Played: </span>
                <span style={{ color: "rgba(255,255,255,0.8)", fontFamily: "monospace" }}>{m.action}</span>
                <span style={{ color: "rgba(255,255,255,0.3)", margin: "0 8px" }}>→</span>
                <span style={{ color: "#4ade80" }}>Elizabeth: </span>
                <span style={{ color: "rgba(255,255,255,0.8)", fontFamily: "monospace" }}>{m.recommended}</span>
              </div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.45)", lineHeight: 1.5 }}>{m.reason}</div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

"use client";

import { useEffect, useState } from "react";
import SiteHeader from "@/components/SiteHeader";
import { useRouter } from "next/navigation";

interface LeaderboardRow {
  rank: number;
  display_name: string;
  rating: number;
  games_played: number;
  wins: number;
}

export default function LeaderboardPage() {
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    fetch("/api/leaderboard")
      .then(r => r.json())
      .then(data => { setRows(Array.isArray(data) ? data : []); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const medal = (rank: number) => rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : null;

  return (
    <>
      <SiteHeader />
      <main style={{ minHeight: "calc(100vh - 48px)", padding: "40px 24px", maxWidth: 640, margin: "0 auto" }}>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 26, fontWeight: 900, letterSpacing: -0.5, marginBottom: 4 }}>Leaderboard</h1>
        <p style={{ fontSize: 13, color: "rgba(255,255,255,0.4)" }}>All games count — every win moves you up.</p>
      </div>

      {loading && <p style={{ color: "rgba(255,255,255,0.3)", fontStyle: "italic" }}>Loading…</p>}

      {!loading && rows.length === 0 && (
        <p style={{ color: "rgba(255,255,255,0.3)", fontStyle: "italic" }}>No rated players yet — finish a game to appear here.</p>
      )}

      {rows.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {/* Header */}
          <div style={{ display: "grid", gridTemplateColumns: "40px 1fr 80px 80px 60px", gap: 8, padding: "6px 12px", fontSize: 10, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", letterSpacing: 0.8 }}>
            <span>#</span>
            <span>Player</span>
            <span style={{ textAlign: "right" }}>Rating</span>
            <span style={{ textAlign: "right" }}>Games</span>
            <span style={{ textAlign: "right" }}>Wins</span>
          </div>

          {rows.map(row => (
            <div key={row.rank} style={{
              display: "grid", gridTemplateColumns: "40px 1fr 80px 80px 60px", gap: 8,
              padding: "12px", borderRadius: 0, alignItems: "center",
              background: row.rank <= 3 ? "var(--surface)" : "transparent",
              border: row.rank <= 3 ? "1px solid var(--surface-2)" : "1px solid transparent",
              transition: "background 0.1s",
            }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: row.rank <= 3 ? "var(--text)" : "var(--text-faint)" }}>
                {medal(row.rank) ?? row.rank}
              </span>
              <span style={{ fontSize: 14, fontWeight: row.rank <= 3 ? 700 : 400, color: row.rank <= 3 ? "var(--text)" : "rgba(255,255,255,0.8)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {row.display_name}
              </span>
              <span style={{ fontSize: 14, fontWeight: 700, color: "#818cf8", textAlign: "right" }}>
                {row.rating.toLocaleString()}
              </span>
              <span style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", textAlign: "right" }}>
                {row.games_played}
              </span>
              <span style={{ fontSize: 12, color: "rgba(134,239,172,0.7)", textAlign: "right" }}>
                {row.wins}
              </span>
            </div>
          ))}
        </div>
      )}

      <button onClick={() => router.push("/")}
        style={{ marginTop: 32, fontSize: 12, color: "rgba(255,255,255,0.4)", background: "none", border: "none", cursor: "pointer" }}>
        ← Back to home
      </button>
      </main>
    </>
  );
}

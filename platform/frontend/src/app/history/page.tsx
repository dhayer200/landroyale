"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import SiteHeader from "@/components/SiteHeader";
import { PLAYER_COLORS } from "@/lib/playerColors";
import { tokenHeaders } from "@/lib/userToken";

interface GamePlayer { display_name: string; is_bot: boolean; final_net_worth: number | null; seat_index: number }
interface GameRecord {
  id: string; status: string; turn_number: number;
  created_at: string; ended_at: string | null;
  player_count: number; winner_name: string | null;
  players: GamePlayer[];
}

function timeAgo(iso: string | null): string {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export default function HistoryPage() {
  const [games, setGames] = useState<GameRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    fetch("/api/games/history?limit=50", { headers: tokenHeaders() })
      .then(r => r.json())
      .then(data => { setGames(Array.isArray(data) ? data : []); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  return (
    <>
      <SiteHeader />
      <main style={{ minHeight: "calc(100vh - 48px)", padding: "40px 24px", maxWidth: 740, margin: "0 auto" }}>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 26, fontWeight: 900, letterSpacing: -0.5, marginBottom: 4 }}>Game History</h1>
        <p style={{ fontSize: 13, color: "rgba(255,255,255,0.4)" }}>Your completed games</p>
      </div>

      {loading && <p style={{ color: "rgba(255,255,255,0.3)", fontStyle: "italic" }}>Loading…</p>}
      {!loading && games.length === 0 && (
        <p style={{ color: "rgba(255,255,255,0.3)", fontStyle: "italic" }}>No games yet — play one to see your history here.</p>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {games.map(g => (
          <div key={g.id}
            onClick={() => router.push(`/game/${g.id}/review`)}
            style={{
              background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 0,
              padding: "16px 20px", cursor: "pointer", transition: "border-color 0.15s",
            }}
            onMouseEnter={e => (e.currentTarget.style.borderColor = "var(--border)")}
            onMouseLeave={e => (e.currentTarget.style.borderColor = "var(--border)")}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text)", marginBottom: 2 }}>
                  {g.winner_name ? `🏆 ${g.winner_name} won` : "Game ended"}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-faint)" }}>
                  Round {g.turn_number} · {timeAgo(g.ended_at)}
                </div>
              </div>
              <span style={{ fontSize: 11, color: "rgba(99,102,241,0.8)", fontWeight: 600 }}>Review →</span>
            </div>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {g.players.map(p => (
                <div key={p.seat_index} style={{
                  display: "flex", alignItems: "center", gap: 5,
                  padding: "3px 8px", borderRadius: 0,
                  background: "var(--surface)", border: "1px solid var(--surface-2)",
                }}>
                  <div style={{ width: 7, height: 7, borderRadius: "50%", background: PLAYER_COLORS[p.seat_index % PLAYER_COLORS.length] }} />
                  <span style={{ fontSize: 11, color: p.is_bot ? "rgba(255,255,255,0.4)" : "var(--text)" }}>
                    {p.display_name}
                  </span>
                  {p.final_net_worth != null && (
                    <span style={{ fontSize: 10, color: "rgba(255,255,255,0.3)" }}>${p.final_net_worth.toLocaleString()}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <button onClick={() => router.push("/")}
        style={{ marginTop: 32, fontSize: 12, color: "rgba(255,255,255,0.4)", background: "none", border: "none", cursor: "pointer" }}>
        ← Back to home
      </button>
      </main>
    </>
  );
}

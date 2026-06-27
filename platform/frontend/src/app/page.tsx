"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import ThemeToggle from "@/components/ThemeToggle";
import AuthNav from "@/components/AuthNav";

interface LeaderboardRow { rank: number; display_name: string; rating: number; wins: number; games_played: number }

export default function HomePage() {
  const [leaders, setLeaders] = useState<LeaderboardRow[]>([]);

  useEffect(() => {
    fetch("/api/leaderboard").then(r => r.json()).then(d => setLeaders(Array.isArray(d) ? d.slice(0, 5) : [])).catch(() => {});
  }, []);

  return (
    <main style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "var(--bg)", color: "var(--text)" }}>

      {/* Nav */}
      <nav style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 24px", borderBottom: "1px solid var(--border)" }}>
        <span style={{ fontSize: 17, fontWeight: 700, letterSpacing: -0.3, fontFamily: "var(--font-sans)", color: "var(--text)" }}>Land Royale</span>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <Link href="/rules"       style={{ fontSize: 13, color: "var(--text-muted)", textDecoration: "none" }}>Rules</Link>
          <Link href="/leaderboard" style={{ fontSize: 13, color: "var(--text-muted)", textDecoration: "none" }}>Leaderboard</Link>
          <Link href="/history"     style={{ fontSize: 13, color: "var(--text-muted)", textDecoration: "none" }}>History</Link>
          <Link href="/queue"       style={{ fontSize: 13, color: "var(--text-muted)", textDecoration: "none" }}>Find Game</Link>
          <AuthNav />
          <ThemeToggle inline />
        </div>
      </nav>

      {/* Body */}
      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr min(480px,100%) 220px", gap: 0, maxWidth: 1100, margin: "0 auto", width: "100%", padding: "32px 24px", alignItems: "start" }}>

        <div />

        {/* Center — play hub */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ marginBottom: 8 }}>
            <h1 style={{ fontSize: 30, fontWeight: 800, letterSpacing: -0.5, marginBottom: 4, fontFamily: "var(--font-sans)", color: "var(--text)" }}>Land Royale</h1>
            <p style={{ fontSize: 13, color: "var(--text-faint)" }}>Property trading · Every game rated</p>
          </div>

          {/* Quick play grid */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>

            <Link href="/lobby/create" style={{ textDecoration: "none" }}>
              <div className="tile-card"
                style={{ borderRadius: 0, padding: "20px", cursor: "pointer", background: "var(--surface)", border: "1px solid var(--border)", transition: "background 0.12s, border-color 0.12s", display: "block" }}
                onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.background = "var(--surface-2)"; (e.currentTarget as HTMLDivElement).style.borderColor = "var(--text-faint)"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.background = "var(--surface)"; (e.currentTarget as HTMLDivElement).style.borderColor = "var(--border)"; }}>
                <div style={{ fontSize: 24, marginBottom: 8 }}>🤖</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text)", marginBottom: 2 }}>Play vs Bot</div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Solo game vs Elizabeth</div>
              </div>
            </Link>

            <Link href="/queue" style={{ textDecoration: "none" }}>
              <div
                style={{ borderRadius: 0, padding: "20px", cursor: "pointer", background: "var(--accent-soft)", border: "1px solid var(--accent)", transition: "background 0.12s, border-color 0.12s", display: "block" }}
                onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.filter = "brightness(1.08)"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.filter = ""; }}>
                <div style={{ fontSize: 24, marginBottom: 8 }}>🔍</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "var(--accent)", marginBottom: 2 }}>Find Game</div>
                <div style={{ fontSize: 11, color: "var(--accent-text)", opacity: 0.7 }}>1v1 or 4-player queue</div>
              </div>
            </Link>

            <Link href="/lobby/create" style={{ textDecoration: "none" }}>
              <div
                style={{ borderRadius: 0, padding: "20px", cursor: "pointer", background: "var(--surface)", border: "1px solid var(--border-soft)", transition: "background 0.12s, border-color 0.12s", display: "block" }}
                onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.background = "var(--surface-2)"; (e.currentTarget as HTMLDivElement).style.borderColor = "var(--border)"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.background = "var(--surface)"; (e.currentTarget as HTMLDivElement).style.borderColor = "var(--border-soft)"; }}>
                <div style={{ fontSize: 22, marginBottom: 6 }}>🔒</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text)", marginBottom: 2 }}>Private Game</div>
                <div style={{ fontSize: 11, color: "var(--text-faint)" }}>Invite friends with a link</div>
              </div>
            </Link>

            <Link href="/lobby/join" style={{ textDecoration: "none" }}>
              <div
                style={{ borderRadius: 0, padding: "20px", cursor: "pointer", background: "var(--surface)", border: "1px solid var(--border-soft)", transition: "background 0.12s, border-color 0.12s", display: "block" }}
                onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.background = "var(--surface-2)"; (e.currentTarget as HTMLDivElement).style.borderColor = "var(--border)"; }}
                onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.background = "var(--surface)"; (e.currentTarget as HTMLDivElement).style.borderColor = "var(--border-soft)"; }}>
                <div style={{ fontSize: 22, marginBottom: 6 }}>🔗</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text)", marginBottom: 2 }}>Join by Code</div>
                <div style={{ fontSize: 11, color: "var(--text-faint)" }}>Enter an invite code</div>
              </div>
            </Link>
          </div>
        </div>

        {/* Right — leaderboard snippet */}
        <div style={{ paddingLeft: 24, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-faint)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>
            Top Players
          </div>
          {leaders.length === 0 && (
            <div style={{ fontSize: 12, color: "var(--text-faint)" }}>No ratings yet</div>
          )}
          {leaders.map(row => (
            <div key={row.rank} style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 11, color: "var(--text-faint)", width: 16, textAlign: "right" }}>{row.rank}</span>
              <span style={{ fontSize: 12, color: "var(--text-muted)", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.display_name}</span>
              <span style={{ fontSize: 11, color: "var(--accent)", fontVariantNumeric: "tabular-nums" }}>{row.rating}</span>
            </div>
          ))}
          {leaders.length > 0 && (
            <Link href="/leaderboard" style={{ fontSize: 11, color: "var(--text-faint)", textDecoration: "none", marginTop: 4 }}>
              Full leaderboard →
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}

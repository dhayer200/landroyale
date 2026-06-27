"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import { TIMER_LABEL, type TimerMode } from "@/lib/timerConfig";

interface TournamentRow {
  slug: string; name: string; format: string; timer_mode: string;
  status: string; entry_count: number; max_players: number | null; starts_at: string | null;
}

export default function TournamentsPage() {
  const [rows, setRows] = useState<TournamentRow[]>([]);

  useEffect(() => {
    fetch("/api/tournaments").then(r => r.json()).then(d => setRows(Array.isArray(d) ? d : [])).catch(() => {});
  }, []);

  return (
    <>
      <SiteHeader />
      <main style={{ maxWidth: 720, margin: "0 auto", padding: "32px 20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 24 }}>
          <div>
            <h1 style={{ fontSize: 26, fontWeight: 800, marginBottom: 4 }}>Tournaments</h1>
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Open registration · site-wide events</p>
          </div>
          <Link href="/organizer/tournament/create" style={{ fontSize: 13, color: "var(--accent-text)" }}>Organizer create →</Link>
        </div>

        {rows.length === 0 && (
          <p style={{ color: "var(--text-muted)", fontSize: 14 }}>No open tournaments yet.</p>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {rows.map(t => (
            <Link key={t.slug} href={`/tournament/${t.slug}`} style={{
              display: "block", padding: 16, background: "var(--surface)", border: "1px solid var(--border)",
              textDecoration: "none", color: "inherit",
            }}>
              <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>{t.name}</div>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                {t.format} · {TIMER_LABEL[t.timer_mode as TimerMode] ?? t.timer_mode} · {t.entry_count}{t.max_players ? `/${t.max_players}` : ""} registered
              </div>
            </Link>
          ))}
        </div>
      </main>
    </>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import { getSavedName, tokenHeaders } from "@/lib/userToken";

interface Me {
  display_name: string | null;
  rating: number | null;
  games_played: number;
  wins: number;
}

export default function ProfilePage() {
  const [me, setMe] = useState<Me | null>(null);
  const [localName, setLocalName] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLocalName(getSavedName());
    fetch("/api/me", { headers: tokenHeaders() })
      .then(r => r.json())
      .then(d => { setMe(d.user ?? null); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const name = me?.display_name ?? localName;
  const losses = me ? Math.max(0, me.games_played - me.wins) : 0;
  const winRate = me && me.games_played > 0 ? Math.round((me.wins / me.games_played) * 100) : null;

  return (
    <>
      <SiteHeader />
      <main style={{ maxWidth: 520, margin: "0 auto", padding: "32px 20px" }}>
        <h1 style={{ fontSize: 26, fontWeight: 800, marginBottom: 4 }}>Your Profile</h1>
        <p style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 28 }}>
          Browser token identity · same device keeps your rating
        </p>

        {loading && <p style={{ color: "var(--text-muted)", fontStyle: "italic" }}>Loading…</p>}

        {!loading && !name && (
          <div style={{ padding: 20, background: "var(--surface)", border: "1px solid var(--border)" }}>
            <p style={{ fontSize: 14, marginBottom: 12 }}>Play a rated game to create your profile.</p>
            <Link href="/queue" style={{ color: "var(--accent-text)", fontSize: 13 }}>Find a game →</Link>
          </div>
        )}

        {!loading && name && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ padding: 20, background: "var(--surface)", border: "1px solid var(--border)" }}>
              <div style={{ fontSize: 22, fontWeight: 800, marginBottom: 4 }}>{name}</div>
              {me?.rating != null && me.games_played > 0 ? (
                <div style={{ fontSize: 32, fontWeight: 900, color: "var(--accent-text)", fontVariantNumeric: "tabular-nums" }}>
                  {me.rating}
                  <span style={{ fontSize: 14, fontWeight: 600, color: "var(--text-muted)", marginLeft: 8 }}>FFA rating</span>
                </div>
              ) : (
                <div style={{ fontSize: 14, color: "var(--text-muted)" }}>Unrated — finish a public game to get a rating</div>
              )}
            </div>

            {me && me.games_played > 0 && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                {[
                  { label: "Games", value: me.games_played },
                  { label: "Wins", value: me.wins },
                  { label: "Win rate", value: winRate != null ? `${winRate}%` : "—" },
                ].map(s => (
                  <div key={s.label} style={{ padding: 14, background: "var(--surface)", border: "1px solid var(--border)", textAlign: "center" }}>
                    <div style={{ fontSize: 20, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{s.value}</div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: 0.5, marginTop: 4 }}>{s.label}</div>
                  </div>
                ))}
              </div>
            )}

            {me && me.games_played > 0 && (
              <p style={{ fontSize: 12, color: "var(--text-faint)" }}>{losses} losses recorded in rated FFA games.</p>
            )}

            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <Link href="/history" style={{ padding: "10px 14px", background: "var(--surface-2)", border: "1px solid var(--border)", color: "var(--text)", textDecoration: "none", fontSize: 13 }}>Game history</Link>
              <Link href="/queue" style={{ padding: "10px 14px", background: "var(--accent)", color: "var(--button-primary-text)", textDecoration: "none", fontSize: 13, fontWeight: 700 }}>Play rated</Link>
            </div>
          </div>
        )}
      </main>
    </>
  );
}

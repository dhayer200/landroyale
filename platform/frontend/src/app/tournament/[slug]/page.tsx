"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import { getSavedName, saveName, tokenHeaders } from "@/lib/userToken";
import { TIMER_LABEL, type TimerMode } from "@/lib/timerConfig";

interface RoundTable { table_number: number; game_id: string | null }

export default function TournamentPage() {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<{
    name: string; format: string; timer_mode: string; status: string;
    entry_count: number; max_players: number | null; entries: { display_name: string; score: number }[];
    current_round: number;
    rounds: { round_number: number; status: string; tables: RoundTable[] }[];
  } | null>(null);
  const [name, setName] = useState("");
  const [organizerKey, setOrganizerKey] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [starting, setStarting] = useState(false);

  function reload() {
    fetch(`/api/tournaments/${slug}`).then(r => r.json()).then(setData).catch(() => {});
  }

  useEffect(() => {
    const saved = getSavedName();
    if (saved) setName(saved);
    reload();
  }, [slug]);

  async function register() {
    if (!name.trim()) { setErr("Enter a name"); return; }
    saveName(name.trim());
    setErr("");
    const res = await fetch(`/api/tournaments/${slug}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...tokenHeaders() },
      body: JSON.stringify({ display_name: name.trim() }),
    });
    const d = await res.json();
    if (!res.ok) { setErr(d.error ?? "Registration failed"); return; }
    setMsg("Registered!");
    reload();
  }

  async function startRound() {
    if (!organizerKey.trim()) { setErr("Organizer key required"); return; }
    setStarting(true);
    setErr("");
    const res = await fetch(`/api/tournaments/${slug}/start-round`, {
      method: "POST",
      headers: { "x-organizer-key": organizerKey.trim() },
    });
    const d = await res.json();
    setStarting(false);
    if (!res.ok) { setErr(d.error ?? "Failed to start round"); return; }
    setMsg(`Round ${d.round} started — ${d.tables?.length ?? 0} tables`);
    reload();
  }

  if (!data) {
    return (
      <>
        <SiteHeader />
        <main style={{ padding: 40, textAlign: "center", color: "var(--text-muted)" }}>Loading…</main>
      </>
    );
  }

  return (
    <>
      <SiteHeader />
      <main style={{ maxWidth: 560, margin: "0 auto", padding: "32px 20px" }}>
        <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 8 }}>{data.name}</h1>
        <p style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 24 }}>
          {data.format} · {TIMER_LABEL[data.timer_mode as TimerMode] ?? data.timer_mode} · {data.status}
          {data.current_round > 0 && ` · Round ${data.current_round}`}
        </p>

        {data.status === "registration" && (
          <div style={{ marginBottom: 28, padding: 16, background: "var(--surface)", border: "1px solid var(--border)" }}>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Display name"
              style={{ width: "100%", padding: 10, marginBottom: 10, background: "var(--bg)", border: "1px solid var(--border)", color: "var(--text)" }} />
            {err && <p style={{ color: "var(--danger)", fontSize: 12, marginBottom: 8 }}>{err}</p>}
            {msg && <p style={{ color: "var(--success)", fontSize: 12, marginBottom: 8 }}>{msg}</p>}
            <button onClick={register} style={{ width: "100%", padding: 12, background: "var(--accent)", color: "var(--button-primary-text)", border: "none", fontWeight: 700, cursor: "pointer" }}>
              Register ({data.entry_count}{data.max_players ? ` / ${data.max_players}` : ""})
            </button>
          </div>
        )}

        {/* Organizer controls */}
        <div style={{ marginBottom: 28, padding: 16, background: "var(--surface)", border: "1px solid var(--border)" }}>
          <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: 1, color: "var(--text-muted)", marginBottom: 10 }}>Organizer</div>
          <input value={organizerKey} onChange={e => setOrganizerKey(e.target.value)} type="password" placeholder="Organizer key"
            style={{ width: "100%", padding: 10, marginBottom: 10, background: "var(--bg)", border: "1px solid var(--border)", color: "var(--text)" }} />
          <button onClick={startRound} disabled={starting || data.entry_count < 2}
            style={{ width: "100%", padding: 12, background: "var(--surface-2)", border: "1px solid var(--border)", color: "var(--text)", fontWeight: 700, cursor: starting ? "wait" : "pointer" }}>
            {starting ? "Starting…" : `Start round ${(data.current_round ?? 0) + 1}`}
          </button>
        </div>

        {data.rounds.length > 0 && (
          <>
            <h2 style={{ fontSize: 14, textTransform: "uppercase", letterSpacing: 1, color: "var(--text-muted)", marginBottom: 12 }}>Rounds</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 24 }}>
              {data.rounds.map(r => (
                <div key={r.round_number} style={{ padding: 12, background: "var(--surface)", border: "1px solid var(--border)" }}>
                  <div style={{ fontWeight: 700, marginBottom: 8 }}>Round {r.round_number} · {r.status}</div>
                  {r.tables.map(t => (
                    <div key={t.table_number} style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>
                      Table {t.table_number}
                      {t.game_id && (
                        <> · <Link href={`/game/${t.game_id}`} style={{ color: "var(--accent-text)" }}>Join game →</Link></>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </>
        )}

        <h2 style={{ fontSize: 14, textTransform: "uppercase", letterSpacing: 1, color: "var(--text-muted)", marginBottom: 12 }}>Standings</h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {data.entries.map((e, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "8px 12px", background: "var(--surface)", fontSize: 13 }}>
              <span>{i + 1}. {e.display_name}</span>
              <span style={{ color: "var(--text-muted)" }}>{e.score} pts</span>
            </div>
          ))}
        </div>
      </main>
    </>
  );
}

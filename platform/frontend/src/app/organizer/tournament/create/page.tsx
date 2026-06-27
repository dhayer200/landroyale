"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import SiteHeader from "@/components/SiteHeader";

export default function CreateTournamentPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [organizerKey, setOrganizerKey] = useState("");
  const [format, setFormat] = useState("ffa4");
  const [timerMode, setTimerMode] = useState("rapid");
  const [maxPlayers, setMaxPlayers] = useState("64");
  const [error, setError] = useState("");

  async function create() {
    setError("");
    const res = await fetch("/api/tournaments", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-organizer-key": organizerKey },
      body: JSON.stringify({
        name: name.trim(),
        slug: slug.trim() || undefined,
        format,
        timer_mode: timerMode,
        max_players: parseInt(maxPlayers, 10) || null,
      }),
    });
    const d = await res.json();
    if (!res.ok) { setError(d.error ?? "Failed"); return; }
    router.push(`/tournament/${d.slug}`);
  }

  return (
    <>
      <SiteHeader />
      <main style={{ maxWidth: 480, margin: "0 auto", padding: "32px 20px" }}>
        <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 20 }}>Create tournament</h1>
        <p style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 20 }}>
          Requires organizer key (default dev key: <code>landroyale-dev</code> or set ORGANIZER_KEY on server).
        </p>

        <label style={{ display: "block", fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>Organizer key</label>
        <input value={organizerKey} onChange={e => setOrganizerKey(e.target.value)} type="password"
          style={{ width: "100%", padding: 10, marginBottom: 14, background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)" }} />

        <label style={{ display: "block", fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>Name</label>
        <input value={name} onChange={e => setName(e.target.value)}
          style={{ width: "100%", padding: 10, marginBottom: 14, background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)" }} />

        <label style={{ display: "block", fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>Slug (optional)</label>
        <input value={slug} onChange={e => setSlug(e.target.value)} placeholder="world-championship-2026"
          style={{ width: "100%", padding: 10, marginBottom: 14, background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)" }} />

        <label style={{ display: "block", fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>Format</label>
        <select value={format} onChange={e => setFormat(e.target.value)}
          style={{ width: "100%", padding: 10, marginBottom: 14, background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)" }}>
          <option value="ffa4">4-player FFA</option>
          <option value="1v1">1 vs 1</option>
          <option value="2v2">2 vs 2</option>
        </select>

        <label style={{ display: "block", fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>Time control</label>
        <select value={timerMode} onChange={e => setTimerMode(e.target.value)}
          style={{ width: "100%", padding: 10, marginBottom: 14, background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)" }}>
          <option value="none">None</option>
          <option value="blitz">Blitz</option>
          <option value="rapid">Rapid</option>
          <option value="classical">Classical</option>
        </select>

        <label style={{ display: "block", fontSize: 11, color: "var(--text-muted)", marginBottom: 4 }}>Max players</label>
        <input value={maxPlayers} onChange={e => setMaxPlayers(e.target.value)} type="number"
          style={{ width: "100%", padding: 10, marginBottom: 20, background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)" }} />

        {error && <p style={{ color: "var(--danger)", fontSize: 13, marginBottom: 12 }}>{error}</p>}

        <button onClick={create} style={{ width: "100%", padding: 14, background: "var(--accent)", color: "var(--button-primary-text)", border: "none", fontWeight: 800, cursor: "pointer" }}>
          Create tournament
        </button>
      </main>
    </>
  );
}

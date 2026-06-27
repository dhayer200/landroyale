"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import SiteHeader from "@/components/SiteHeader";
import { storeSeatSecret } from "@/lib/useGameSocket";
import { getSavedName, saveName, tokenHeaders } from "@/lib/userToken";
import { TIMER_LABEL, QUEUE_PRESETS, type TimerMode } from "@/lib/timerConfig";

type Mode = "1v1" | "ffa4" | "2v2";
const MODE_LABEL: Record<Mode, string> = { "1v1": "1 vs 1", "ffa4": "4-Player FFA", "2v2": "2 vs 2 Teams" };
const MODE_SIZE: Record<Mode, number> = { "1v1": 2, "ffa4": 4, "2v2": 4 };
const TIMERS: TimerMode[] = ["none", "blitz", "rapid", "classical"];

export default function QueuePage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [mode, setMode] = useState<Mode>("ffa4");
  const [timerMode, setTimerMode] = useState<TimerMode>("rapid");
  const [myRating, setMyRating] = useState<number | null>(null);
  const [state, setState] = useState<"idle" | "waiting" | "matched">("idle");
  const [queueSize, setQueueSize] = useState(0);
  const [entryId, setEntryId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const saved = getSavedName();
    if (saved) setName(saved);
    fetch("/api/me", { headers: tokenHeaders() })
      .then(r => r.json())
      .then(d => { if (d.user?.rating != null) setMyRating(d.user.rating); })
      .catch(() => {});
  }, []);

  function applyPreset(presetId: string) {
    const p = QUEUE_PRESETS.find(x => x.id === presetId);
    if (!p) return;
    setMode(p.mode);
    setTimerMode(p.timer);
  }

  async function join() {
    if (!name.trim()) { setError("Enter a name"); return; }
    saveName(name.trim());
    setError("");
    setState("waiting");

    const res = await fetch("/api/queue", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...tokenHeaders() },
      body: JSON.stringify({ display_name: name.trim(), mode, timer_mode: timerMode }),
    });
    const data = await res.json();

    if (!res.ok) {
      setState("idle");
      setError(data.error ?? "Could not join queue");
      return;
    }

    if (data.status === "matched") { handleMatched({ ...data, entry_id: data.entry_id }); return; }

    setEntryId(data.entry_id);
    setQueueSize(data.queue_size ?? 1);

    pollRef.current = setInterval(async () => {
      const r = await fetch(`/api/queue?entry_id=${data.entry_id}`);
      const d = await r.json();
      if (d.status === "waiting") {
        setQueueSize(d.queue_size ?? 1);
      } else if (d.status === "matched") {
        clearInterval(pollRef.current!);
        handleMatched({ ...d, entry_id: entryId ?? data.entry_id });
      } else if (d.status === "expired") {
        clearInterval(pollRef.current!);
        setState("idle");
        setError("Queue expired — try again");
      }
    }, 2000);
  }

  function handleMatched(data: { game_id: string; seat_index: number; secret?: string; entry_id?: string }) {
    setState("matched");
    if (data.secret) storeSeatSecret(data.game_id, data.seat_index, data.secret);
    sessionStorage.setItem("lr_seat", String(data.seat_index));
    if (data.entry_id) sessionStorage.setItem("lr_queue_entry", data.entry_id);
    setTimeout(() => router.push(`/game/${data.game_id}`), 800);
  }

  async function leave() {
    if (pollRef.current) clearInterval(pollRef.current);
    if (entryId) await fetch(`/api/queue?entry_id=${entryId}`, { method: "DELETE" });
    setState("idle");
    setEntryId(null);
  }

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  return (
    <>
      <SiteHeader />
      <main style={{ minHeight: "calc(100vh - 48px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: "var(--bg)" }}>
        <div style={{ width: "min(96vw, 440px)" }}>
          <div style={{ marginBottom: 28 }}>
            <h1 style={{ fontSize: 24, fontWeight: 900, letterSpacing: -0.5, marginBottom: 4 }}>Find a Game</h1>
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
              Rated matchmaking · per-turn clock
              {myRating != null && <span style={{ marginLeft: 8, color: "var(--accent-text)", fontVariantNumeric: "tabular-nums" }}>· {myRating} rating</span>}
            </p>
          </div>

          {state === "idle" && (
            <>
              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 6 }}>Quick presets</label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 14 }}>
                  {QUEUE_PRESETS.map(p => (
                    <button key={p.id} onClick={() => applyPreset(p.id)} style={{
                      padding: "10px", borderRadius: 0, fontSize: 11, cursor: "pointer", textAlign: "left",
                      background: mode === p.mode && timerMode === p.timer ? "var(--accent-soft)" : "var(--surface)",
                      border: mode === p.mode && timerMode === p.timer ? "1px solid var(--accent)" : "1px solid var(--border-soft)",
                      color: "var(--text)",
                    }}>
                      <div style={{ fontWeight: 700, marginBottom: 2 }}>{p.label}</div>
                      <div style={{ color: "var(--text-muted)", fontSize: 10 }}>{p.subtitle}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 6 }}>Your name</label>
                <input value={name} onChange={e => setName(e.target.value)} placeholder="Display name"
                  onKeyDown={e => e.key === "Enter" && join()} autoFocus={!name}
                  style={{ width: "100%", padding: "11px 12px", borderRadius: 0, background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)", fontSize: 14, outline: "none", boxSizing: "border-box" }} />
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 6 }}>Mode</label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
                  {(["1v1", "ffa4", "2v2"] as Mode[]).map(m => (
                    <button key={m} onClick={() => setMode(m)} style={{
                      padding: "10px 8px", borderRadius: 0, fontSize: 12, cursor: "pointer", fontWeight: 600,
                      background: mode === m ? "var(--surface-2)" : "var(--surface)",
                      border: mode === m ? "1px solid var(--border)" : "1px solid var(--border-soft)",
                      color: mode === m ? "var(--text)" : "var(--text-muted)",
                    }}>
                      {MODE_LABEL[m]}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 6 }}>Time control</label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  {TIMERS.map(t => (
                    <button key={t} onClick={() => setTimerMode(t)} style={{
                      padding: "10px", borderRadius: 0, fontSize: 12, cursor: "pointer", textAlign: "left",
                      background: timerMode === t ? "var(--accent-soft)" : "var(--surface)",
                      border: timerMode === t ? "1px solid var(--accent)" : "1px solid var(--border-soft)",
                      color: timerMode === t ? "var(--accent-text)" : "var(--text-muted)",
                    }}>
                      {TIMER_LABEL[t]}
                    </button>
                  ))}
                </div>
                <p style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 8, lineHeight: 1.5 }}>
                  Per-turn clock auto-plays when time runs out. AFK 2 min without acting = resign + 30 min queue ban.
                </p>
              </div>

              {error && <p style={{ fontSize: 12, color: "var(--danger)", marginBottom: 12 }}>{error}</p>}

              <button onClick={join} style={{ width: "100%", padding: "14px", borderRadius: 0, fontSize: 15, fontWeight: 800, cursor: "pointer", background: "var(--accent)", color: "var(--button-primary-text)", border: "none" }}>
                Join Queue
              </button>
            </>
          )}

          {state === "waiting" && (
            <div style={{ textAlign: "center", padding: "32px 0" }}>
              <div style={{ display: "flex", gap: 6, justifyContent: "center", marginBottom: 20 }}>
                {Array.from({ length: MODE_SIZE[mode] }).map((_, i) => (
                  <div key={i} style={{
                    width: 14, height: 14, borderRadius: "50%",
                    background: i < queueSize ? "var(--success)" : "var(--surface-2)",
                  }} />
                ))}
              </div>
              <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>Searching…</div>
              <div style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 8 }}>
                {queueSize} / {MODE_SIZE[mode]} players · {TIMER_LABEL[timerMode]}
              </div>
              <button onClick={leave} style={{ fontSize: 12, color: "var(--text-faint)", background: "none", border: "none", cursor: "pointer" }}>
                Leave queue
              </button>
            </div>
          )}

          {state === "matched" && (
            <div style={{ textAlign: "center", padding: "32px 0" }}>
              <div style={{ fontWeight: 700, fontSize: 18, color: "var(--success)", marginBottom: 6 }}>Match found!</div>
              <div style={{ fontSize: 13, color: "var(--text-muted)" }}>Joining game…</div>
            </div>
          )}
        </div>
      </main>
    </>
  );
}

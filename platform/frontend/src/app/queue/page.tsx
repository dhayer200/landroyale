"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { storeSeatSecret } from "@/lib/useGameSocket";
import { getSavedName, saveName, tokenHeaders } from "@/lib/userToken";

type Mode = "1v1" | "ffa4";
const MODE_LABEL: Record<Mode, string> = { "1v1": "1 vs 1", "ffa4": "4-Player FFA" };
const MODE_SIZE: Record<Mode, number> = { "1v1": 2, "ffa4": 4 };

export default function QueuePage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [mode, setMode] = useState<Mode>("ffa4");
  const [state, setState] = useState<"idle" | "waiting" | "matched">("idle");
  const [queueSize, setQueueSize] = useState(0);
  const [entryId, setEntryId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const saved = getSavedName();
    if (saved) setName(saved);
  }, []);

  async function join() {
    if (!name.trim()) { setError("Enter a name"); return; }
    saveName(name.trim());
    setError("");
    setState("waiting");

    const res = await fetch("/api/queue", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...tokenHeaders() },
      body: JSON.stringify({ display_name: name.trim(), mode }),
    });
    const data = await res.json();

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
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: "var(--bg)" }}>
      <div style={{ width: "min(96vw, 400px)" }}>

        <div style={{ marginBottom: 28 }}>
          <h1 style={{ fontSize: 24, fontWeight: 900, letterSpacing: -0.5, marginBottom: 4 }}>Find a Game</h1>
          <p style={{ fontSize: 13, color: "rgba(255,255,255,0.4)" }}>Matched instantly when enough players queue up</p>
        </div>

        {state === "idle" && (
          <>
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 6 }}>Your name</label>
              <input value={name} onChange={e => setName(e.target.value)} placeholder="Display name"
                onKeyDown={e => e.key === "Enter" && join()} autoFocus={!name}
                style={{ width: "100%", padding: "11px 12px", borderRadius: 0, background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)", fontSize: 14, outline: "none", boxSizing: "border-box" }} />
            </div>

            <div style={{ marginBottom: 24 }}>
              <label style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 6 }}>Mode</label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {(["1v1", "ffa4"] as Mode[]).map(m => (
                  <button key={m} onClick={() => setMode(m)} style={{
                    padding: "12px", borderRadius: 0, fontSize: 14, cursor: "pointer", fontWeight: 600,
                    background: mode === m ? "var(--surface-2)" : "var(--surface)",
                    border: mode === m ? "1px solid rgba(255,255,255,0.3)" : "1px solid var(--surface-2)",
                    color: mode === m ? "var(--text)" : "rgba(255,255,255,0.5)",
                    transition: "all 0.15s",
                  }}>
                    {MODE_LABEL[m]}
                  </button>
                ))}
              </div>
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
                  transition: "background 0.3s",
                }} />
              ))}
            </div>
            <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>Searching…</div>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.4)", marginBottom: 28 }}>
              {queueSize} / {MODE_SIZE[mode]} players ready
            </div>
            <button onClick={leave} style={{ fontSize: 12, color: "var(--text-faint)", background: "none", border: "none", cursor: "pointer" }}>
              Leave queue
            </button>
          </div>
        )}

        {state === "matched" && (
          <div style={{ textAlign: "center", padding: "32px 0" }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>🎮</div>
            <div style={{ fontWeight: 700, fontSize: 18, color: "var(--success)", marginBottom: 6 }}>Match found!</div>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.4)" }}>Joining game…</div>
          </div>
        )}

        <button onClick={() => router.push("/")}
          style={{ marginTop: 24, fontSize: 12, color: "rgba(255,255,255,0.3)", background: "none", border: "none", cursor: "pointer" }}>
          ← Home
        </button>
      </div>
    </main>
  );
}

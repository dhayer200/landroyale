"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import SiteHeader from "@/components/SiteHeader";
import { storeSeatSecret } from "@/lib/useGameSocket";
import { getSavedName, saveName, tokenHeaders } from "@/lib/userToken";
import type { TimerMode } from "@/lib/timerConfig";
import type { QueuePreset } from "@/lib/queuePopularity";

type Mode = "1v1" | "ffa4" | "2v2";
type Step = "mode" | "clock";

const MODES: { id: Mode; label: string; detail: string }[] = [
  { id: "1v1", label: "1 vs 1", detail: "Head to head" },
  { id: "ffa4", label: "4-player FFA", detail: "Free-for-all" },
  { id: "2v2", label: "2 vs 2", detail: "Teams · seats 0+2 vs 1+3" },
];

const CLOCKS: { id: TimerMode; label: string; detail: string }[] = [
  { id: "none", label: "No timer", detail: "Untimed turns" },
  { id: "blitz", label: "Blitz", detail: "30 seconds per turn" },
  { id: "rapid", label: "Rapid", detail: "60 seconds per turn" },
  { id: "classical", label: "Classical", detail: "120 seconds per turn" },
];

const MODE_LABEL: Record<Mode, string> = Object.fromEntries(MODES.map(m => [m.id, m.label])) as Record<Mode, string>;
const CLOCK_LABEL: Record<TimerMode, string> = Object.fromEntries(CLOCKS.map(c => [c.id, c.label])) as Record<TimerMode, string>;

function presetLabel(p: QueuePreset): string {
  return `${MODE_LABEL[p.mode]} · ${CLOCK_LABEL[p.timer_mode]}`;
}

const MODE_SIZE: Record<Mode, number> = { "1v1": 2, "ffa4": 4, "2v2": 4 };

export default function QueuePage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("mode");
  const [name, setName] = useState("");
  const [mode, setMode] = useState<Mode | null>(null);
  const [timerMode, setTimerMode] = useState<TimerMode | null>(null);
  const [presets, setPresets] = useState<QueuePreset[]>([]);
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
    fetch("/api/queue/presets")
      .then(r => r.json())
      .then(d => { if (d.ready && Array.isArray(d.presets)) setPresets(d.presets); })
      .catch(() => {});
  }, []);

  function pickMode(m: Mode) {
    setMode(m);
    setTimerMode(null);
    setStep("clock");
    setError("");
  }

  function pickPreset(p: QueuePreset) {
    setMode(p.mode);
    setTimerMode(p.timer_mode);
    setStep("clock");
    setError("");
  }

  async function join() {
    if (!mode || !timerMode) return;
    if (!name.trim()) { setError("Enter a display name"); return; }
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

  const modeLabel = MODES.find(m => m.id === mode)?.label ?? "";
  const clockLabel = CLOCKS.find(c => c.id === timerMode)?.label ?? "";

  return (
    <>
      <SiteHeader />
      <main className="lobby-page">
        <div className="lobby-card">
          {state === "idle" && step === "mode" && (
            <>
              <h1 className="lobby-title">Play</h1>
              <p className="lobby-sub">
                Rated matchmaking
                {myRating != null && <> · <span style={{ fontVariantNumeric: "tabular-nums" }}>{myRating}</span></>}
              </p>

              {presets.length > 0 && (
                <div className="lobby-presets">
                  <p className="lobby-step-label">Popular</p>
                  <div className="lobby-list">
                    {presets.map(p => (
                      <button
                        key={`${p.mode}:${p.timer_mode}`}
                        type="button"
                        className="lobby-preset-row"
                        onClick={() => pickPreset(p)}
                      >
                        <span>
                          {presetLabel(p)}
                          <span className="lobby-row-meta" style={{ display: "block", marginTop: 2 }}>
                            {p.share_pct}% of recent games
                          </span>
                        </span>
                        <span className="lobby-row-chevron">›</span>
                      </button>
                    ))}
                  </div>
                  <div className="lobby-divider">or choose manually</div>
                </div>
              )}

              <p className="lobby-step-label">Choose a mode</p>
              <div className="lobby-list">
                {MODES.map(m => (
                  <button key={m.id} type="button" className="lobby-row" onClick={() => pickMode(m.id)}>
                    <span>
                      {m.label}
                      <span className="lobby-row-meta" style={{ display: "block", marginTop: 2 }}>{m.detail}</span>
                    </span>
                    <span className="lobby-row-chevron">›</span>
                  </button>
                ))}
              </div>
            </>
          )}

          {state === "idle" && step === "clock" && mode && (
            <>
              <button type="button" className="lobby-back" onClick={() => { setStep("mode"); setTimerMode(null); setError(""); }}>
                ‹ {modeLabel}
              </button>
              <h1 className="lobby-title">Time control</h1>
              <p className="lobby-sub">Per-turn clock for {modeLabel.toLowerCase()}</p>
              <div className="lobby-list">
                {CLOCKS.map(c => (
                  <button
                    key={c.id}
                    type="button"
                    className={`lobby-row${timerMode === c.id ? " selected" : ""}`}
                    onClick={() => { setTimerMode(c.id); setError(""); }}
                  >
                    <span>
                      {c.label}
                      <span className="lobby-row-meta" style={{ display: "block", marginTop: 2 }}>{c.detail}</span>
                    </span>
                    {timerMode === c.id && <span className="lobby-row-chevron" style={{ color: "var(--accent-text)" }}>✓</span>}
                  </button>
                ))}
              </div>
              {timerMode && timerMode !== "none" && (
                <p className="lobby-hint">
                  If you run out of time on your turn, the game rolls the dice for you and ends your turn immediately.
                </p>
              )}
              <input
                className="lobby-name"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Display name"
                onKeyDown={e => e.key === "Enter" && timerMode && join()}
              />
              {error && <p className="lobby-error">{error}</p>}
              <button type="button" className="lobby-play" disabled={!timerMode} onClick={join}>
                Join queue
              </button>
            </>
          )}

          {state === "waiting" && mode && timerMode && (
            <div style={{ textAlign: "center", paddingTop: 24 }}>
              <p className="lobby-title" style={{ marginBottom: 16 }}>Searching…</p>
              <div style={{ display: "flex", gap: 8, justifyContent: "center", marginBottom: 16 }}>
                {Array.from({ length: MODE_SIZE[mode] }).map((_, i) => (
                  <div key={i} style={{
                    width: 10, height: 10, borderRadius: "50%",
                    background: i < queueSize ? "var(--success)" : "var(--surface-2)",
                    border: "1px solid var(--border)",
                  }} />
                ))}
              </div>
              <p className="lobby-sub">
                {queueSize} / {MODE_SIZE[mode]} · {modeLabel} · {clockLabel}
              </p>
              <button type="button" className="lobby-back" style={{ marginTop: 20 }} onClick={leave}>
                Cancel
              </button>
            </div>
          )}

          {state === "matched" && (
            <div style={{ textAlign: "center", paddingTop: 32 }}>
              <p className="lobby-title" style={{ color: "var(--success)" }}>Match found</p>
              <p className="lobby-sub">Joining game…</p>
            </div>
          )}
        </div>
      </main>
    </>
  );
}

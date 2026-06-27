"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { PLAYER_COLORS } from "@/lib/playerColors";
import { getSavedName, saveName, tokenHeaders } from "@/lib/userToken";
import { RULE_PRESETS } from "@/lib/rulePresets";

const BOT_NAMES = ["Elizabeth", "Benjamin", "Caroline", "Morgan", "Victoria", "Theodore", "Isabelle", "Maximilian"];

export default function CreateLobbyPage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");

  const [maxPlayers, setMaxPlayers] = useState(4);
  const [botCount, setBotCount] = useState(0);
  const [timerMode, setTimerMode] = useState<"none" | "blitz" | "rapid" | "classical">("none");
  const [rulePreset, setRulePreset] = useState(RULE_PRESETS[0].id);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const saved = getSavedName();
    if (saved) setDisplayName(saved);
  }, []);

  const humanCount = maxPlayers - botCount;

  function addBot() {
    if (botCount < maxPlayers - 1) setBotCount(b => b + 1);
  }
  function removeBot() {
    if (botCount > 0) setBotCount(b => b - 1);
  }

  async function handleCreate() {
    const name = displayName.trim();
    if (!name) { setError("Enter a display name"); return; }
    saveName(name);
    setLoading(true); setError("");
    try {
      const rules = RULE_PRESETS.find(p => p.id === rulePreset)?.rules ?? RULE_PRESETS[0].rules;
      const res = await fetch("/api/lobbies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "private", max_players: maxPlayers, bot_count: botCount, timer_mode: timerMode, rules }),
      });
      if (!res.ok) throw new Error(await res.text());
      const lobby = await res.json();
      const joinRes = await fetch(`/api/lobbies/${lobby.invite_code}/join?display_name=${encodeURIComponent(name)}`, {
        method: "POST",
        headers: tokenHeaders(),
      });
      if (joinRes.ok) {
        const player = await joinRes.json();
        sessionStorage.setItem("lr_seat", String(player.seat_index));
      }
      sessionStorage.setItem("lr_invite", lobby.invite_code);
      router.push(`/lobby/${lobby.invite_code}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to create lobby");
    } finally { setLoading(false); }
  }

  return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "0 16px" }}>
      <div style={{ width: "100%", maxWidth: 440 }}>
        <div style={{ marginBottom: 28 }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Create Game</h1>
          <p style={{ fontSize: 13, color: "rgba(255,255,255,0.4)" }}>Set up a private lobby — solo vs bots or invite friends.</p>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>

          {/* Name */}
          <div>
            <label style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", marginBottom: 6, display: "block", textTransform: "uppercase", letterSpacing: 0.8 }}>Your name</label>
            <input type="text" value={displayName} onChange={e => setDisplayName(e.target.value)} onKeyDown={e => e.key === "Enter" && handleCreate()}
              placeholder="Display name" maxLength={32} autoFocus
              style={{ width: "100%", padding: "10px 12px", borderRadius: 0, background: "var(--surface)", border: "1px solid var(--surface-2)", color: "var(--text)", fontSize: 14, outline: "none", boxSizing: "border-box" }} />
          </div>

          {/* Player count slider */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
              <label style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", textTransform: "uppercase", letterSpacing: 0.8 }}>Total players</label>
              <span style={{ fontSize: 20, fontWeight: 700 }}>{maxPlayers}</span>
            </div>
            <input type="range" min={2} max={8} value={maxPlayers}
              onChange={e => {
                const n = parseInt(e.target.value);
                setMaxPlayers(n);
                if (botCount >= n) setBotCount(n - 1);
              }}
              style={{ width: "100%", accentColor: "var(--text)" }}
            />
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "var(--border)", marginTop: 4 }}>
              <span>2</span><span>8</span>
            </div>
          </div>

          {/* Timer */}
          <div>
            <label style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", textTransform: "uppercase", letterSpacing: 0.8, display: "block", marginBottom: 8 }}>Turn clock</label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              {(["none", "blitz", "rapid", "classical"] as const).map(t => (
                <button key={t} onClick={() => setTimerMode(t)} style={{
                  padding: "9px", fontSize: 11, cursor: "pointer",
                  background: timerMode === t ? "var(--surface-2)" : "var(--surface)",
                  border: timerMode === t ? "1px solid var(--border)" : "1px solid var(--surface-2)",
                  color: timerMode === t ? "var(--text)" : "rgba(255,255,255,0.4)",
                }}>
                  {t === "none" ? "No clock" : t === "blitz" ? "Blitz 30s" : t === "rapid" ? "Rapid 60s" : "Classical 120s"}
                </button>
              ))}
            </div>
          </div>

          {/* Rule preset */}
          <div>
            <label style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", textTransform: "uppercase", letterSpacing: 0.8, display: "block", marginBottom: 8 }}>House rules</label>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {RULE_PRESETS.map(p => (
                <button key={p.id} onClick={() => setRulePreset(p.id)} style={{
                  padding: "10px 12px", textAlign: "left", fontSize: 12, cursor: "pointer",
                  background: rulePreset === p.id ? "var(--surface-2)" : "var(--surface)",
                  border: rulePreset === p.id ? "1px solid var(--border)" : "1px solid var(--surface-2)",
                  color: rulePreset === p.id ? "var(--text)" : "rgba(255,255,255,0.5)",
                }}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Bot count */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
              <label style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", textTransform: "uppercase", letterSpacing: 0.8 }}>Bots</label>
              <span style={{ fontSize: 13, color: "rgba(255,255,255,0.5)" }}>{botCount} of {maxPlayers - 1} max</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <button onClick={removeBot} disabled={botCount === 0}
                style={{ width: 36, height: 36, borderRadius: 0, fontSize: 18, cursor: botCount === 0 ? "not-allowed" : "pointer", opacity: botCount === 0 ? 0.3 : 1, background: "var(--surface)", border: "1px solid rgba(255,255,255,0.1)", color: "var(--text)" }}>
                −
              </button>
              {/* Bot slots visualization */}
              <div style={{ flex: 1, display: "flex", gap: 5, flexWrap: "wrap" }}>
                {Array.from({ length: maxPlayers - 1 }, (_, i) => (
                  <div key={i} style={{
                    width: 28, height: 28, borderRadius: "50%",
                    background: i < botCount ? PLAYER_COLORS[i % PLAYER_COLORS.length] : "var(--surface)",
                    border: `1px solid ${i < botCount ? PLAYER_COLORS[i % PLAYER_COLORS.length] + "88" : "rgba(255,255,255,0.1)"}`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: 10, fontWeight: 900, color: i < botCount ? "#000" : "var(--border)",
                    transition: "all 0.15s",
                  }}>
                    {i < botCount ? "AI" : ""}
                  </div>
                ))}
              </div>
              <button onClick={addBot} disabled={botCount >= maxPlayers - 1}
                style={{ width: 36, height: 36, borderRadius: 0, fontSize: 18, cursor: botCount >= maxPlayers - 1 ? "not-allowed" : "pointer", opacity: botCount >= maxPlayers - 1 ? 0.3 : 1, background: "var(--surface)", border: "1px solid rgba(255,255,255,0.1)", color: "var(--text)" }}>
                +
              </button>
            </div>
          </div>

          {/* Roster preview */}
          <div style={{ padding: "12px", background: "var(--surface)", borderRadius: 0, border: "1px solid var(--surface)" }}>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", marginBottom: 8, textTransform: "uppercase", letterSpacing: 0.8 }}>
              {humanCount === 1 ? "You + " + botCount + " bot" + (botCount !== 1 ? "s" : "") + " · " + maxPlayers + " total" : `${humanCount} humans · ${botCount} bots · ${maxPlayers} total`}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {Array.from({ length: maxPlayers }, (_, i) => {
                const isHuman = i >= botCount;
                return (
                  <div key={i} title={isHuman ? (displayName.trim() || "You") : BOT_NAMES[i] ?? `Bot ${i+1}`}
                    style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 8px", borderRadius: 0, background: isHuman ? "var(--surface-2)" : "transparent" }}>
                    <div style={{ width: 18, height: 18, borderRadius: "50%", background: PLAYER_COLORS[i % PLAYER_COLORS.length], display: "flex", alignItems: "center", justifyContent: "center", fontSize: 8, fontWeight: 900, color: "#000" }}>{i+1}</div>
                    <span style={{ fontSize: 12, color: isHuman ? "var(--text)" : "rgba(255,255,255,0.4)", maxWidth: 80, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {isHuman ? (displayName.trim() || "You") : BOT_NAMES[i] ?? `Bot ${i+1}`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

        </div>

        {error && <p style={{ color: "var(--danger)", fontSize: 13, marginTop: 16 }}>{error}</p>}

        <button onClick={handleCreate} disabled={loading}
          style={{ width: "100%", padding: "13px", marginTop: 24, borderRadius: 0, background: loading ? "var(--border)" : "var(--text)", color: "var(--button-primary-text)", fontWeight: 700, fontSize: 15, cursor: loading ? "not-allowed" : "pointer", border: "none" }}>
          {loading ? "Creating…" : "Create Game →"}
        </button>

        <p style={{ textAlign: "center", marginTop: 12, fontSize: 12, color: "rgba(255,255,255,0.3)" }}>
          Have an invite code?{" "}
          <a href="/lobby/join" style={{ color: "var(--text-muted)", textDecoration: "underline" }}>Join a game</a>
        </p>
      </div>
    </main>
  );
}

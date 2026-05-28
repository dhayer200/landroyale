"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type TimerMode = "none" | "blitz" | "rapid" | "classical";

const TIMER_LABELS: Record<TimerMode, string> = {
  none: "No timer",
  blitz: "Blitz (30s)",
  rapid: "Rapid (90s)",
  classical: "Classical (3min)",
};

export default function CreateLobbyPage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [botCount, setBotCount] = useState(0);
  const [timerMode, setTimerMode] = useState<TimerMode>("none");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleCreate() {
    if (!displayName.trim()) {
      setError("Enter a display name");
      return;
    }
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/lobbies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "private",
          timer_mode: timerMode,
          max_players: maxPlayers,
          bot_count: botCount,
        }),
      });

      if (!res.ok) throw new Error(await res.text());
      const lobby = await res.json();

      // Join as host
      await fetch(`/api/lobbies/${lobby.invite_code}/join?display_name=${encodeURIComponent(displayName)}`, {
        method: "POST",
      });

      router.push(`/lobby/${lobby.invite_code}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to create lobby");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-md space-y-6">
        <h1 className="text-2xl font-bold">Create Lobby</h1>

        <div className="space-y-4">
          <div className="space-y-1">
            <label className="text-sm text-white/60">Your name</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Display name"
              className="w-full px-3 py-2 rounded-md bg-white/5 border border-white/10 text-white placeholder:text-white/30 focus:outline-none focus:border-white/30"
              maxLength={32}
            />
          </div>

          <div className="space-y-1">
            <label className="text-sm text-white/60">Players (including you)</label>
            <div className="flex gap-2">
              {[2, 3, 4].map((n) => (
                <button
                  key={n}
                  onClick={() => { setMaxPlayers(n); if (botCount > n - 1) setBotCount(n - 1); }}
                  className={`flex-1 py-2 rounded-md border text-sm font-medium transition-colors ${
                    maxPlayers === n
                      ? "bg-white text-black border-white"
                      : "border-white/20 hover:bg-white/5"
                  }`}
                >
                  {n}P
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-sm text-white/60">Bots (Elizabeth)</label>
            <div className="flex gap-2">
              {Array.from({ length: maxPlayers }, (_, i) => i).map((n) => (
                <button
                  key={n}
                  onClick={() => setBotCount(n)}
                  className={`flex-1 py-2 rounded-md border text-sm font-medium transition-colors ${
                    botCount === n
                      ? "bg-white text-black border-white"
                      : "border-white/20 hover:bg-white/5"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-sm text-white/60">Timer</label>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(TIMER_LABELS) as TimerMode[]).map((t) => (
                <button
                  key={t}
                  onClick={() => setTimerMode(t)}
                  className={`py-2 rounded-md border text-sm font-medium transition-colors ${
                    timerMode === t
                      ? "bg-white text-black border-white"
                      : "border-white/20 hover:bg-white/5"
                  }`}
                >
                  {TIMER_LABELS[t]}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && <p className="text-red-400 text-sm">{error}</p>}

        <button
          onClick={handleCreate}
          disabled={loading}
          className="w-full py-3 rounded-md bg-white text-black font-semibold hover:bg-white/90 disabled:opacity-50 transition-colors"
        >
          {loading ? "Creating..." : "Create Game"}
        </button>
      </div>
    </main>
  );
}

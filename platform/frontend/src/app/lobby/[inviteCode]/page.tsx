"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

interface LobbyData {
  id: string;
  mode: string;
  status: string;
  timer_mode: string;
  invite_code: string;
  max_players: number;
  player_count: number;
}

export default function LobbyWaitingPage() {
  const { inviteCode } = useParams<{ inviteCode: string }>();
  const router = useRouter();
  const [lobby, setLobby] = useState<LobbyData | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;

    async function fetchLobby() {
      try {
        const res = await fetch(`/api/lobbies/${inviteCode}`);
        if (!res.ok) { setError("Lobby not found"); return; }
        const data = await res.json();
        setLobby(data);
        if (data.status === "active") {
          router.push(`/game/${data.id}`);
        }
      } catch {
        setError("Network error");
      }
    }

    fetchLobby();
    interval = setInterval(fetchLobby, 2000);
    return () => clearInterval(interval);
  }, [inviteCode, router]);

  async function handleStart() {
    if (!lobby) return;
    setStarting(true);
    try {
      await fetch(`/api/games/${lobby.id}/start`, { method: "POST" });
      router.push(`/game/${lobby.id}`);
    } catch {
      setError("Failed to start game");
      setStarting(false);
    }
  }

  const inviteUrl = typeof window !== "undefined"
    ? `${window.location.origin}/lobby/join?code=${inviteCode}`
    : "";

  if (error) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="text-red-400">{error}</p>
      </main>
    );
  }

  if (!lobby) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="text-white/40">Loading lobby...</p>
      </main>
    );
  }

  const isFull = lobby.player_count >= lobby.max_players;
  const canStart = lobby.player_count >= 2;

  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-md space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Waiting Room</h1>
          <p className="text-white/40 text-sm mt-1">
            {lobby.player_count} / {lobby.max_players} players
          </p>
        </div>

        <div className="p-4 rounded-lg border border-white/10 space-y-2">
          <p className="text-sm text-white/60">Invite code</p>
          <p className="font-mono text-2xl tracking-widest font-bold">{inviteCode}</p>
          <button
            onClick={() => navigator.clipboard.writeText(inviteUrl)}
            className="text-xs text-white/40 hover:text-white/70 transition-colors"
          >
            Copy invite link
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="p-3 rounded-md border border-white/10">
            <div className="text-white/40">Mode</div>
            <div className="capitalize">{lobby.mode.replace("_", " ")}</div>
          </div>
          <div className="p-3 rounded-md border border-white/10">
            <div className="text-white/40">Timer</div>
            <div className="capitalize">{lobby.timer_mode}</div>
          </div>
        </div>

        {isFull && (
          <p className="text-sm text-yellow-400">Lobby is full — ready to start.</p>
        )}

        <button
          onClick={handleStart}
          disabled={!canStart || starting}
          className="w-full py-3 rounded-md bg-white text-black font-semibold hover:bg-white/90 disabled:opacity-30 transition-colors"
        >
          {starting ? "Starting..." : "Start Game"}
        </button>

        {!canStart && (
          <p className="text-xs text-white/40 text-center">Need at least 2 players to start</p>
        )}
      </div>
    </main>
  );
}

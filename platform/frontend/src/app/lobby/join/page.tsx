"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function JoinLobbyPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleJoin() {
    const trimCode = code.trim().toUpperCase();
    const trimName = displayName.trim();
    if (!trimCode || !trimName) {
      setError("Enter both an invite code and a name");
      return;
    }
    setLoading(true);
    setError("");

    try {
      const check = await fetch(`/api/lobbies/${trimCode}`);
      if (!check.ok) throw new Error("Lobby not found");

      const joinRes = await fetch(
        `/api/lobbies/${trimCode}/join?display_name=${encodeURIComponent(trimName)}`,
        { method: "POST" }
      );
      if (!joinRes.ok) throw new Error(await joinRes.text());

      router.push(`/lobby/${trimCode}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to join");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <h1 className="text-2xl font-bold">Join Game</h1>

        <div className="space-y-4">
          <div className="space-y-1">
            <label className="text-sm text-white/60">Invite code</label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="XXXXXXXX"
              className="w-full px-3 py-2 rounded-md bg-white/5 border border-white/10 text-white placeholder:text-white/30 focus:outline-none focus:border-white/30 tracking-widest font-mono uppercase"
              maxLength={8}
            />
          </div>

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
        </div>

        {error && <p className="text-red-400 text-sm">{error}</p>}

        <button
          onClick={handleJoin}
          disabled={loading}
          className="w-full py-3 rounded-md bg-white text-black font-semibold hover:bg-white/90 disabled:opacity-50 transition-colors"
        >
          {loading ? "Joining..." : "Join Game"}
        </button>
      </div>
    </main>
  );
}

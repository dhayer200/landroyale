"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { MONOPOLY_PIECES, PIECE_KEY, botPiece } from "@/lib/pieces";
import { PLAYER_COLORS } from "@/lib/playerColors";
import { storeSeatSecret } from "@/lib/useGameSocket";

interface Player {
  seat_index: number;
  display_name: string;
  is_bot: boolean;
  is_ready?: boolean;
  piece?: string | null;
}

interface LobbyData {
  id: string;
  status: string;
  invite_code: string;
  max_players: number;
  player_count: number;
  timer_mode: string;
  rules_summary?: string;
  players: Player[];
}

export default function LobbyWaitingPage() {
  const { inviteCode } = useParams<{ inviteCode: string }>();
  const router = useRouter();
  const [lobby, setLobby] = useState<LobbyData | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const [selectedPiece, setSelectedPiece] = useState(MONOPOLY_PIECES[0].emoji);
  const [myReady, setMyReady] = useState(false);
  const [mySeat, setMySeat] = useState(0);
  // Read seat from sessionStorage on client only (avoids SSR hydration mismatch)
  useEffect(() => {
    const s = sessionStorage.getItem("lr_seat");
    if (s) setMySeat(parseInt(s, 10));
    sessionStorage.setItem("lr_invite", inviteCode);
  }, [inviteCode]);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    async function fetchLobby() {
      try {
        const res = await fetch(`/api/lobbies/${inviteCode}`);
        if (!res.ok) { setError("Lobby not found"); return; }
        const data = await res.json();
        setLobby(data);
        if (data.status === "active") router.push(`/game/${data.id}`);
      } catch { setError("Network error"); }
    }
    fetchLobby();
    interval = setInterval(fetchLobby, 2000);
    return () => clearInterval(interval);
  }, [inviteCode, router]);

  async function handleReady() {
    if (!lobby || myReady) return;
    setMyReady(true);
    sessionStorage.setItem(PIECE_KEY, selectedPiece);

    const isHost = mySeat === 0;

    // Mark this seat as ready via API
    await fetch(`/api/games/${lobby.id}/ready`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ seat_index: mySeat, piece: selectedPiece }),
    }).catch(() => {});

    // Only host starts the game (once everyone is ready)
    if (!isHost) return;

    setTimeout(async () => {
      setStarting(true);
      try {
        const res = await fetch(`/api/games/${lobby.id}/start`, { method: "POST" });
        const data = await res.json();
        if (data.seatSecrets) {
          for (const [seat, secret] of Object.entries(data.seatSecrets as Record<string, string>)) {
            storeSeatSecret(lobby.id, parseInt(seat, 10), secret);
          }
        }
        // Seat already stored from join/create — don't overwrite it
        router.push(`/game/${lobby.id}`);
      } catch {
        setError("Failed to start");
        setStarting(false);
        setMyReady(false);
      }
    }, 800);
  }

  if (error) return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <p style={{ color: "var(--danger)" }}>{error}</p>
    </main>
  );

  if (!lobby) return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <p style={{ color: "rgba(255,255,255,0.3)", fontStyle: "italic" }}>Loading…</p>
    </main>
  );

  const humans = lobby.players.filter(p => !p.is_bot);
  const bots = lobby.players.filter(p => p.is_bot);
  const isHost = mySeat === 0;

  function writePiece(gameId: string, piece: string) {
    fetch(`/api/games/${gameId}/piece`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ seat_index: mySeat, piece }),
    }).catch(() => {});
  }

  // Assign pieces: my seat gets selectedPiece, bots get botPiece, other humans get their DB piece
  function getPieceForSeat(p: Player): string {
    if (p.seat_index === mySeat) return selectedPiece;
    if (p.is_bot) return botPiece(p.seat_index, selectedPiece);
    return p.piece ?? "❓";
  }

  const inviteUrl = typeof window !== "undefined"
    ? `${window.location.origin}/lobby/join?code=${inviteCode}`
    : "";

  const allHumansReady = humans.every(p => p.seat_index === mySeat ? myReady : p.is_ready);

  return (
    <main style={{
      minHeight: "100vh",
      background: "radial-gradient(ellipse at center, rgba(15,60,30,0.25) 0%, var(--bg) 70%)",
      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      padding: 24,
    }}>
      <div style={{
        width: "min(96vw, 640px)",
        background: "var(--bg-card)",
        border: "1px solid var(--border)",
        borderRadius: 0,
        padding: "32px 36px",
      }}>
        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", textTransform: "uppercase", letterSpacing: 2, marginBottom: 6 }}>
            {lobby.timer_mode === "none" ? "No timer" : `${lobby.timer_mode} game`}
          </div>
          <h1 style={{ fontSize: 26, fontWeight: 900, letterSpacing: -0.5 }}>Choose Your Piece</h1>
          <p style={{ fontSize: 13, color: "rgba(255,255,255,0.4)", marginTop: 4 }}>
            Pick a token, then ready up to start
          </p>
          {lobby.rules_summary && (
            <p style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", marginTop: 8, fontStyle: "italic" }}>
              House rules: {lobby.rules_summary}
            </p>
          )}
        </div>

        {/* Piece grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 28 }}>
          {MONOPOLY_PIECES.map(piece => (
            <button
              key={piece.emoji}
              onClick={() => { if (!myReady && lobby) { setSelectedPiece(piece.emoji); writePiece(lobby.id, piece.emoji); } }}
              disabled={myReady}
              style={{
                padding: "14px 8px", borderRadius: 0, cursor: myReady ? "default" : "pointer",
                textAlign: "center",
                background: selectedPiece === piece.emoji ? "rgba(74,222,128,0.15)" : "var(--surface)",
                border: selectedPiece === piece.emoji ? "2px solid rgba(74,222,128,0.6)" : "1px solid var(--surface-2)",
                transform: selectedPiece === piece.emoji ? "scale(1.04)" : "scale(1)",
                transition: "all 0.15s ease",
                opacity: myReady && selectedPiece !== piece.emoji ? 0.3 : 1,
              }}
            >
              <div style={{ fontSize: 28, marginBottom: 6, lineHeight: 1 }}>{piece.emoji}</div>
              <div style={{ fontSize: 10, color: selectedPiece === piece.emoji ? "var(--success)" : "var(--text-faint)", fontWeight: selectedPiece === piece.emoji ? 600 : 400 }}>
                {piece.name}
              </div>
            </button>
          ))}
        </div>

        {/* Player list */}
        <div style={{ marginBottom: 24 }}>
          {[...humans, ...bots].sort((a, b) => a.seat_index - b.seat_index).map(p => {
            const isMe = p.seat_index === mySeat;
            const isReady = p.is_bot || (isMe ? myReady : p.is_ready);
            const color = PLAYER_COLORS[p.seat_index % PLAYER_COLORS.length];
            const piece = getPieceForSeat(p);
            const role = p.is_bot ? "AI · Elizabeth" : p.seat_index === 0 ? "Host" : "Player";
            return (
              <div key={p.seat_index} style={{
                display: "flex", alignItems: "center", gap: 12, padding: "8px 12px",
                borderRadius: 0, marginBottom: 6,
                background: isMe ? "var(--surface)" : "transparent",
                border: isMe ? "1px solid rgba(255,255,255,0.1)" : "1px solid transparent",
              }}>
                <div style={{ width: 24, height: 24, borderRadius: "50%", background: color, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 900, color: "#000", flexShrink: 0 }}>
                  {p.seat_index + 1}
                </div>
                <span style={{ fontSize: 22, lineHeight: 1 }}>{piece}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, color: isMe ? "var(--text)" : "rgba(255,255,255,0.5)", fontWeight: isMe ? 600 : 400 }}>
                    {p.display_name} {isMe && <span style={{ fontSize: 10, color: "rgba(255,255,255,0.3)" }}>(you)</span>}
                  </div>
                  <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", marginTop: 1 }}>{role}</div>
                </div>
                <div style={{
                  fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 0,
                  background: isReady ? "rgba(74,222,128,0.15)" : "var(--surface)",
                  color: isReady ? "var(--success)" : "rgba(255,255,255,0.3)",
                  border: isReady ? "1px solid rgba(74,222,128,0.4)" : "1px solid rgba(255,255,255,0.1)",
                }}>
                  {isReady ? "✓ Ready" : "Picking…"}
                </div>
              </div>
            );
          })}
        </div>

        {/* Ready Up button — always show, but only host triggers start */}
        <button
          onClick={handleReady}
          disabled={myReady || starting}
          style={{
            width: "100%", padding: "16px", borderRadius: 0,
            fontSize: 16, fontWeight: 800, letterSpacing: 0.5,
            cursor: myReady ? "default" : "pointer",
            background: myReady ? "rgba(74,222,128,0.15)" : "var(--text)",
            color: myReady ? "var(--success)" : "black",
            border: myReady ? "2px solid rgba(74,222,128,0.5)" : "none",
            transition: "all 0.2s ease",
          }}
        >
          {starting ? "Starting game…" : myReady
            ? isHost ? `✓ Ready! Waiting for others…` : "✓ Ready! Waiting for host…"
            : `Ready Up with ${selectedPiece}`}
        </button>

        {isHost && allHumansReady && !myReady && (
          <p style={{ textAlign: "center", fontSize: 12, color: "var(--success)", marginTop: 8 }}>
            All players ready — click Ready Up to start!
          </p>
        )}

        {/* Invite link */}
        {humans.length < lobby.max_players - bots.length && (
          <div style={{ textAlign: "center", marginTop: 16 }}>
            <p style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", marginBottom: 4 }}>Invite others</p>
            <button onClick={() => navigator.clipboard.writeText(inviteUrl)}
              style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", background: "none", border: "none", cursor: "pointer", textDecoration: "underline" }}>
              Copy invite link · {inviteCode}
            </button>
          </div>
        )}
      </div>
    </main>
  );
}

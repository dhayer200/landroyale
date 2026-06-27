"use client";

import { useEffect, useRef, useCallback } from "react";
import type { GameEvent } from "@/lib/game/types";

/** Use the page's host in the browser so prod never bakes in localhost from dev .env. */
function wsBase(): string {
  if (typeof window !== "undefined") {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${window.location.host}`;
  }
  return process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:3000";
}

const SECRET_KEY = (gameId: string, seat: number) => `lr_secret_${gameId}_${seat}`;

export function storeSeatSecret(gameId: string, seatIndex: number, secret: string) {
  try { localStorage.setItem(SECRET_KEY(gameId, seatIndex), secret); } catch { /* SSR */ }
}

// wsVersion: increment to force reconnect (e.g. after storing the secret). 0 = do not connect yet.
export function useGameSocket(
  gameId: string,
  seatIndex: number,
  wsVersion: number,
  onEvent: (event: GameEvent) => void,
  onConnectionChange?: (connected: boolean) => void,
) {
  const wsRef = useRef<WebSocket | null>(null);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!gameId || wsVersion <= 0) return;

    let dead = false;

    function connect() {
      if (dead) return;
      let secret = "";
      try { secret = localStorage.getItem(SECRET_KEY(gameId, seatIndex)) ?? ""; } catch { /* SSR */ }

      const url = `${wsBase()}/ws/game/${gameId}/${seatIndex}${secret ? `?secret=${secret}` : ""}`;
      console.log(`[WS] connecting seat=${seatIndex} secret=${secret ? "✓" : "NONE"} v=${wsVersion}`);
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        console.log(`[WS] open seat=${seatIndex}`);
        onConnectionChange?.(true);
      };
      ws.onmessage = (e) => {
        try {
          const event = JSON.parse(e.data) as GameEvent;
          if (event.type === "error") console.error(`[WS] server error:`, event.message);
          onEventRef.current(event);
        } catch { /* ignore */ }
      };
      ws.onerror = (e) => console.error(`[WS] error`, e);
      ws.onclose = (e) => {
        console.log(`[WS] closed code=${e.code} reason=${e.reason}`);
        onConnectionChange?.(false);
        if (!dead && e.code !== 1000 && e.code !== 1008) {
          setTimeout(connect, 2000);
        }
      };
    }

    connect();

    return () => {
      dead = true;
      if (wsRef.current) { wsRef.current.onclose = null; wsRef.current.close(1000); }
    };
  }, [gameId, seatIndex, wsVersion, onConnectionChange]);

  const send = useCallback((action: string, params: Record<string, unknown> = {}) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ action, ...params }));
      return true;
    }
    return false;
  }, []);

  return { send };
}

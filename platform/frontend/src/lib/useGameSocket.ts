"use client";

import { useEffect, useRef, useCallback } from "react";
import type { GameEvent } from "@/types/game";

const WS_BASE = process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:8000";

export function useGameSocket(
  gameId: string,
  seatIndex: number,
  onEvent: (event: GameEvent) => void
) {
  const wsRef = useRef<WebSocket | null>(null);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    const ws = new WebSocket(`${WS_BASE}/ws/game/${gameId}/${seatIndex}`);
    wsRef.current = ws;

    ws.onmessage = (e) => {
      try {
        const event = JSON.parse(e.data) as GameEvent;
        onEventRef.current(event);
      } catch {
        // ignore malformed messages
      }
    };

    ws.onerror = () => {
      console.error("[WS] Connection error");
    };

    return () => {
      ws.close();
    };
  }, [gameId, seatIndex]);

  const send = useCallback((action: string, params: Record<string, unknown> = {}) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ action, ...params }));
    }
  }, []);

  return { send };
}

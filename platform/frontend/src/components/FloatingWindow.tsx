"use client";

import { useRef, useState, useEffect, type ReactNode } from "react";

interface Props {
  title: ReactNode;
  children: ReactNode;
  initialX?: number;
  initialY?: number;
  initialW?: number;
  initialH?: number;
  onClose: () => void;
  zIndex?: number;
  minW?: number;
  minH?: number;
}

export default function FloatingWindow({
  title, children,
  initialX = 140, initialY = 80,
  initialW = 500, initialH = 440,
  onClose, zIndex = 400,
  minW = 280, minH = 180,
}: Props) {
  const [pos, setPos] = useState({ x: initialX, y: initialY });
  const draggingRef = useRef(false);
  const offsetRef = useRef({ x: 0, y: 0 });
  // Use a ref so mouse handlers always read current pos without stale closure
  const posRef = useRef(pos);
  useEffect(() => { posRef.current = pos; }, [pos]);

  useEffect(() => {
    function onMove(e: MouseEvent) {
      if (!draggingRef.current) return;
      const nx = e.clientX - offsetRef.current.x;
      const ny = e.clientY - offsetRef.current.y;
      // Clamp to viewport so window can't be dragged off-screen
      setPos({
        x: Math.max(0, Math.min(nx, window.innerWidth - 80)),
        y: Math.max(0, Math.min(ny, window.innerHeight - 40)),
      });
    }
    function onUp() { draggingRef.current = false; }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  function startDrag(e: React.MouseEvent) {
    // Only drag from header, not from buttons inside header
    if ((e.target as HTMLElement).closest("button")) return;
    draggingRef.current = true;
    offsetRef.current = { x: e.clientX - posRef.current.x, y: e.clientY - posRef.current.y };
    e.preventDefault();
  }

  return (
    <div
      style={{
        position: "fixed",
        left: pos.x,
        top: pos.y,
        width: initialW,
        height: initialH,
        minWidth: minW,
        minHeight: minH,
        maxWidth: "92vw",
        maxHeight: "90vh",
        display: "flex",
        flexDirection: "column",
        background: "#0d0f14",
        border: "1px solid rgba(255,255,255,0.18)",
        boxShadow: "0 12px 48px rgba(0,0,0,0.75)",
        zIndex,
        resize: "both",
        overflow: "hidden",
      }}
    >
      {/* Drag handle / title bar */}
      <div
        onMouseDown={startDrag}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "9px 14px",
          background: "#141720",
          borderBottom: "1px solid rgba(255,255,255,0.1)",
          cursor: "grab",
          flexShrink: 0,
          userSelect: "none",
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 600, color: "white", flex: 1 }}>{title}</span>
        <button
          onMouseDown={e => e.stopPropagation()}
          onClick={onClose}
          style={{
            fontSize: 16, color: "rgba(255,255,255,0.4)", background: "none",
            border: "none", cursor: "pointer", padding: "0 2px", lineHeight: 1,
          }}
        >✕</button>
      </div>

      {/* Scrollable content area */}
      <div style={{ flex: 1, overflow: "auto" }}>
        {children}
      </div>
    </div>
  );
}

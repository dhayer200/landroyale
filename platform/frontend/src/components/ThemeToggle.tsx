"use client";

import { useEffect, useState } from "react";

const THEME_KEY = "lr_theme";

export default function ThemeToggle({ inline }: { inline?: boolean }) {
  const [light, setLight] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "light") {
      setLight(true);
      document.documentElement.classList.add("light");
    }
  }, []);

  function toggle() {
    const next = !light;
    setLight(next);
    if (next) {
      document.documentElement.classList.add("light");
      localStorage.setItem(THEME_KEY, "light");
    } else {
      document.documentElement.classList.remove("light");
      localStorage.setItem(THEME_KEY, "dark");
    }
  }

  if (!mounted) return null;

  const btn = (
    <button
      onClick={toggle}
      title={light ? "Switch to dark mode" : "Switch to light mode"}
      style={{
        display: "flex", alignItems: "center", gap: 6,
        padding: inline ? "4px 10px" : "7px 12px",
        borderRadius: 999,
        border: "1px solid var(--border)",
        background: inline ? "transparent" : "var(--bg-card-2)",
        cursor: "pointer",
        fontSize: 13,
        color: "var(--fg-muted)",
        backdropFilter: "blur(8px)",
        transition: "all 0.2s ease",
      }}
    >
      <div style={{
        width: 32, height: 18, borderRadius: 9,
        background: light ? "rgba(251,191,36,0.3)" : "rgba(99,102,241,0.3)",
        border: `1px solid ${light ? "rgba(251,191,36,0.5)" : "rgba(99,102,241,0.4)"}`,
        position: "relative", transition: "all 0.2s ease", flexShrink: 0,
      }}>
        <div style={{
          position: "absolute", top: 2, left: light ? 13 : 2,
          width: 12, height: 12, borderRadius: "50%",
          background: light ? "#fbbf24" : "#818cf8",
          transition: "left 0.2s ease, background 0.2s ease",
          boxShadow: `0 0 5px ${light ? "#fbbf2488" : "#818cf888"}`,
        }} />
      </div>
      <span style={{ fontSize: 13 }}>{light ? "☀️" : "🌙"}</span>
    </button>
  );

  if (inline) return btn;

  return (
    <div style={{ position: "fixed", bottom: 16, right: 16, zIndex: 1000 }}>
      {btn}
    </div>
  );
}

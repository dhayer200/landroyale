"use client";

import { useEffect } from "react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[AppError]", error);
  }, [error]);

  return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: "#0f0f0f", color: "white" }}>
      <div style={{ maxWidth: 600, width: "100%" }}>
        <div style={{ fontSize: 13, color: "#f87171", fontWeight: 700, marginBottom: 12, textTransform: "uppercase", letterSpacing: 1 }}>
          Client Error
        </div>
        <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 12 }}>
          {error.message || "Unknown error"}
        </div>
        <pre style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", background: "rgba(255,255,255,0.05)", padding: 16, borderRadius: 0, overflow: "auto", marginBottom: 20, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
          {error.stack}
        </pre>
        <button onClick={reset} style={{ padding: "10px 20px", borderRadius: 0, background: "white", color: "black", fontWeight: 700, cursor: "pointer", border: "none", fontSize: 13 }}>
          Try again
        </button>
      </div>
    </main>
  );
}

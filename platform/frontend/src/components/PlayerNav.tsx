"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getSavedName, tokenHeaders } from "@/lib/userToken";

interface Me {
  display_name: string | null;
  rating: number | null;
  games_played: number;
}

/** Browser-token identity (no Clerk required). */
export default function PlayerNav() {
  const [me, setMe] = useState<Me | null>(null);
  const [localName, setLocalName] = useState("");

  useEffect(() => {
    setLocalName(getSavedName());
    fetch("/api/me", { headers: tokenHeaders() })
      .then(r => r.json())
      .then(data => { if (data.user) setMe(data.user); })
      .catch(() => {});
  }, []);

  const name = me?.display_name ?? localName;
  if (!name) return null;

  return (
    <Link href="/profile" style={{ textDecoration: "none", color: "inherit" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          fontSize: 13,
          color: "var(--text-muted)",
        }}
      >
        <span style={{ fontWeight: 600, color: "var(--text)" }}>{name}</span>
        {me?.rating != null && me.games_played > 0 && (
          <span style={{ fontVariantNumeric: "tabular-nums" }}>{me.rating}</span>
        )}
      </div>
    </Link>
  );
}

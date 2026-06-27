"use client";

import Link from "next/link";
import ThemeToggle from "@/components/ThemeToggle";
import PlayerNav from "@/components/PlayerNav";

const LINKS = [
  { href: "/queue", label: "Play" },
  { href: "/tournaments", label: "Tournaments" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/history", label: "History" },
  { href: "/profile", label: "Profile" },
  { href: "/rules", label: "Rules" },
];

export default function SiteHeader() {
  return (
    <nav style={{
      display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: "10px 20px", borderBottom: "1px solid var(--border)", background: "var(--surface)",
    }}>
      <Link href="/" style={{ fontSize: 16, fontWeight: 800, letterSpacing: -0.3, color: "var(--text)", textDecoration: "none" }}>
        Land Royale
      </Link>
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        {LINKS.map(l => (
          <Link key={l.href} href={l.href} style={{ fontSize: 13, color: "var(--text-muted)", textDecoration: "none" }}>
            {l.label}
          </Link>
        ))}
        <PlayerNav />
        <ThemeToggle inline />
      </div>
    </nav>
  );
}

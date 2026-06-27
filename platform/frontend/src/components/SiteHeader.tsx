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
    <nav className="site-nav">
      <Link href="/" className="site-nav-brand">Land Royale</Link>
      <div className="site-nav-links">
        {LINKS.map(l => (
          <Link key={l.href} href={l.href} className="site-nav-link">{l.label}</Link>
        ))}
        <PlayerNav />
        <ThemeToggle inline />
      </div>
    </nav>
  );
}

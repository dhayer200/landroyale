import Link from "next/link";
import { SignInButton, SignedIn, SignedOut, UserButton } from "@clerk/nextjs";

export default function HomePage() {
  return (
    <main className="min-h-screen flex flex-col">
      <nav className="flex items-center justify-between px-6 py-4 border-b border-white/10">
        <span className="text-xl font-bold tracking-tight">MonopolyIQ</span>
        <div className="flex items-center gap-4">
          <SignedOut>
            <SignInButton>
              <button className="px-4 py-2 rounded-md bg-white text-black text-sm font-medium hover:bg-white/90 transition-colors">
                Sign in
              </button>
            </SignInButton>
          </SignedOut>
          <SignedIn>
            <UserButton />
          </SignedIn>
        </div>
      </nav>

      <div className="flex-1 flex flex-col items-center justify-center gap-8 px-6 text-center">
        <div className="space-y-4">
          <h1 className="text-5xl font-bold tracking-tight">
            Chess.com for Monopoly
          </h1>
          <p className="text-lg text-white/60 max-w-xl">
            Play online. Review every decision. Improve with Elizabeth — a
            mathematically grounded expert agent trained on 10,000+ simulated games.
          </p>
        </div>

        <div className="flex gap-4 flex-wrap justify-center">
          <Link
            href="/lobby/create"
            className="px-6 py-3 rounded-md bg-white text-black font-semibold hover:bg-white/90 transition-colors"
          >
            Play Now
          </Link>
          <Link
            href="/lobby/join"
            className="px-6 py-3 rounded-md border border-white/20 text-white font-semibold hover:bg-white/5 transition-colors"
          >
            Join Game
          </Link>
        </div>

        <div className="grid grid-cols-3 gap-6 mt-8 max-w-2xl w-full text-left">
          {[
            { label: "Private Lobbies", desc: "Invite friends with a link. Play with bots." },
            { label: "Bot Analysis", desc: "Elizabeth reviews every move post-game." },
            { label: "Ranked Ladders", desc: "1v1 and 4-player FFA with Glicko-2 ratings." },
          ].map((f) => (
            <div key={f.label} className="p-4 rounded-lg border border-white/10 space-y-1">
              <div className="text-sm font-semibold">{f.label}</div>
              <div className="text-xs text-white/50">{f.desc}</div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

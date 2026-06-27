# Land Royale — Deep start (Kapare SDLC)

**Canonical playbook:** [deep-onboarding.md](../deep-onboarding.md) at repo root (symlink to `~/brain/projects/deep-onboarding.md`).

**Extended references:**
- [RR_Austin/docs/agentic-workflow.md](../../RR_Austin/docs/agentic-workflow.md) — full 13-step detail
- [RR_Austin/docs/sdlc.md](../../RR_Austin/docs/sdlc.md) — CI, testing pyramid, definition of done
- [docs/DEVELOPMENT.md](./DEVELOPMENT.md) — daily commands for this repo

---

## What this repo is

| Path | Role |
|------|------|
| `platform/frontend/` | **Live app** — Next.js + `server.ts` WebSocket + Postgres |
| `engine/`, `bot/`, `simulation/` | Python rules engine, Elizabeth bot, Monte Carlo |
| `platform/backend/` | Legacy FastAPI mirror (not used for live play) |
| `docs/agentic/tickets/` | Kapare tickets (`LR-NNN-short-name.md`) |

Planning and code live in **one repo** (solo/small-team layout from deep-onboarding).

---

## Day-one commands

```bash
cd platform/frontend
npm install
npm run setup:hooks    # once per clone — blocks direct push to main
npm test               # Vitest regression
npm run dev            # localhost:3000 + WebSocket
```

Before claiming work done:

```bash
npm run pre-ship       # lint + test + typecheck + build
npm run health         # smoke routes (dev server must be up)
```

New feature branch:

```bash
npm run feature -- LR-012-turn-clock
```

Open PR (only when user asks):

```bash
npm run open-pr
```

---

## Ticket workflow

1. Create `docs/agentic/tickets/LR-NNN-short-name.md` — declare **tier T0–T4**
2. For T2+: add `docs/agentic/work/LR-NNN/plan.md` (one page)
3. T3+ game engine / WS / bots: **failing tests first**, then implement
4. Verify → Bugbot on T3+ → update ticket checkboxes → PR when user asks

Example ticket: [LR-000-example.md](./agentic/tickets/LR-000-example.md)

---

## Deploy (user asks only)

```bash
cd platform/frontend
CLERK_PK=$(grep '^NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=' .env.local | cut -d= -f2-)
fly deploy -a monopolyiq \
  --build-arg NEXT_PUBLIC_WS_URL=wss://landroyale.com \
  --build-arg NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="$CLERK_PK"
```

Do **not** source full `.env.local` for deploy — it may contain `ws://localhost:3000`.

---

## Tier examples (Land Royale)

| Tier | Examples |
|------|----------|
| T0 | README, copy, status docs |
| T1 | CSS, layout, Lichess palette |
| T2 | New page, queue UI, `/api/me` |
| T3 | `engine.ts`, `session.ts`, bots, trades, auctions, Glicko |
| T4 | Seat secrets, migrations, auth paths, tournament PII |

When stuck: ask **“What tier is this?”** and **“What Kapare step am I on?”**

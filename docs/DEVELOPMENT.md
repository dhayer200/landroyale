# Development & deploy — Land Royale

**Kapare playbook:** [deep-onboarding.md](../deep-onboarding.md)

## Kapare workflow

Every non-trivial change uses **6-step lite** (T0–T1, simple T2) or **full 13-step** (T2 with risk, T3–T4). See [agentic-workflow.md](../../RR_Austin/docs/agentic-workflow.md).

```text
Slice → Plan → Test (T3+ red first) → Build → Verify → Ship (when user asks)
```

Tickets: `docs/agentic/tickets/LR-NNN-short-name.md`

## Environments

| Stage | Where | When |
|-------|-------|------|
| Local | localhost:3000 | Daily (`npm run dev` in `platform/frontend`) |
| Production | landroyale.com (Fly.io app `monopolyiq`) | After merge + explicit user deploy |

## Daily workflow

```text
feature/LR-NNN-name → ticket + tier → pre-ship → commit (if asked) → open-pr (if asked)
```

1. `cd platform/frontend && npm run feature -- LR-NNN-short-name`
2. `npm run dev` + `npm test` as you go
3. T3+ engine: failing test → implement → `npm test` green
4. `npm run pre-ship` before saying done
5. Bugbot on T3+ branch diffs
6. `npm run open-pr` only when user asks

## Commands (run from `platform/frontend/`)

| Command | Purpose |
|---------|---------|
| `npm run dev` | Custom Node server + Next.js + WebSocket |
| `npm test` | Vitest — required for T3+ |
| `npm run soak` | Multi-game engine soak (T3+ rule changes) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run pre-ship` | lint + test + typecheck + build |
| `npm run health` | Smoke localhost routes |
| `npm run feature -- x` | New branch from main |
| `npm run open-pr` | pre-ship + push + gh pr create |
| `npm run setup:hooks` | Block direct push to main |

## Testing

- **Unit:** `src/**/*.test.ts` — engine helpers, identity, Glicko, bot eval (T3+)
- **Soak:** `npm run soak` — session/engine stability under bot play
- **Python:** `simulation/runner.py` for bot balance research (not CI gate yet)
- **Manual:** queue → game → roll → trade → resign on localhost

## Human gates

| Action | Rule |
|--------|------|
| commit / push / PR | User must ask |
| Fly deploy | User must ask |
| Prod DB migrate | User must ask (migrations run on server startup via `migrate.ts`) |

## Live stack note

Production games run on **TypeScript** (`platform/frontend/server.ts` + `src/lib/game/`). Python backend is reference/simulation only unless explicitly revived.

# Onboarding — Deep (Kapare workflow playbook)

> **Welcome, Deep.** This doc teaches the agentic workflow we use on Rivet Atlas — and how to reuse it on any project you start from the template.  
> **Canonical references:** [agentic-workflow.md](./agentic-workflow.md) · [sdlc.md](./sdlc.md) · [final-build-plan.md](./final-build-plan.md)

---

## What you are joining

**Rivet Atlas** is an investor real estate platform (Rosie Brief, property updates, comps, exports). You have access to two repos:

| Repo | Role | What lives here |
|------|------|-----------------|
| **RR_Austin** | Planning | Vision, build plan, workflow docs, templates, discovery research |
| **rivet-atlas** | Application | Next.js app, tests, tickets, migrations, daily dev |

Planning stays in RR_Austin. Code and tickets stay in rivet-atlas. That split keeps product decisions separate from implementation — and it is **portable**: you can clone the pattern for a new app without copying all of RR_Austin.

**Day-one app guide:** `rivet-atlas/docs/DEEP-START.md`

---

## What the Kapare 13-step workflow is (and why)

Kapare is a **quality pipeline** for AI-assisted development. Instead of "agent writes code → ship," work moves through named steps with gates. Each step has a clear output; you do not skip ahead without documenting why.

**Why it exists:**

1. **Quality gates** — Stories get challenged, domain logic gets tests, risky changes get review before merge.
2. **TDD on important logic** — Tier 3+ work starts with **failing tests**, then implementation. That prevents "looks fine" comp rules or export bugs.
3. **Human approval** — Agents propose; you (or Roger/Rosie) approve commits, PRs, merges, and production deploys. No silent pushes.

The 13 steps:

```text
 1 Slicer          → ticket + tier
 2 StoryWeaver     → user stories + acceptance criteria
 3 Challenger      → gaps, edge cases, challenge stories
 4 Planner         → plan.md (files, risks, test plan)
 5 Test Architect  → failing tests FIRST (Tier 3+)
 6 Security        → threat model / review (Tier 4; recommended T3)
 7 Builder         → implement
 8 Test Green      → npm test — all pass
 9 Verifier        → pre-ship + health
10 Bugbot          → branch code review (Tier 3+)
11 Dockeeper       → env example, DEVELOPMENT.md, ticket
12 Integrator      → full regression; no broken features
13 Shipper         → PR when user asks
```

**Loopback:** If step 8, 9, or 10 fails, go back to step 7 (Builder). If Challenger rejects stories, go back to step 2.

Full detail: [agentic-workflow.md](./agentic-workflow.md)

**Visual learners:** Open the Kapare workflow canvas in Cursor (interactive 13-step diagram):

`canvases/kapare-workflow.canvas.tsx` in the RR_Austin Cursor workspace — open beside chat. Also linked from [INDEX.md](./INDEX.md).

---

## 6-step lite vs full 13-step

Same pipeline, different depth. Pick based on **tier**, not mood.

| | **6-step lite** | **Full 13-step** |
|---|-----------------|------------------|
| **When** | T0–T1, simple T2 | T2 with risk, all T3–T4 |
| **Steps** | Slice → Plan → Test → Build → Verify → Ship | All 13, with named roles |
| **Stories** | Inline in ticket / plan | StoryWeaver + Challenger sections |
| **TDD** | Only if Tier 3+ | Required T3+ |
| **Bugbot** | Optional | Required T3+ |

**6-step mapping:**

```text
1 Slice    → ticket + tier
2 Plan     → plan.md (stories + Challenger inline for small T1)
3 Test     → TDD red (Tier 3+)
4 Build    → implement
5 Verify   → pre-ship + health + Bugbot
6 Ship     → PR (user asks)
```

| Use full 13-step | Use 6-step lite |
|------------------|-----------------|
| New feature, module, API (Tier 2+) | Typo, comment (T0) |
| Auth, RLS, migrations (Tier 4) | Single-line fix |
| Comp/diff/export/AI (Tier 3) | Docs-only in RR_Austin |
| Portal PII, user admin | Dependency bump (still run pre-ship) |

---

## Tier table (T0–T4)

Declare tier on every ticket and PR. Tiers control how much ceremony you need.

| Tier | What it means | Examples | Tests | Review |
|------|---------------|----------|-------|--------|
| **T0** | Docs, copy, comments | README, planning notes | None | Lint if TS touched |
| **T1** | UI-only, styling | Tailwind tweaks, layout spacing | None | pre-ship + health |
| **T2** | Screens, forms, read APIs | New page, GET endpoint, nav link | Smoke optional | pre-ship + health + manual smoke |
| **T3** | Domain logic, exports, AI | Comp rules, snapshot validation, PDF, diff engine | **Required TDD** | Full 13-step + Bugbot |
| **T4** | Auth, RLS, migrations, client PII | Login, policies, SQL migrations, portal data | Required + RLS tests | Full + security-review + Preview URL |

**Rule of thumb:** If wrong code could hurt a client-facing export, MLS compliance, or who sees what data → **T3 or T4**, not T2.

---

## Two-repo model (and cloning for any project)

### Rivet Atlas today

```text
RR_Austin/docs/          → what to build, why, contracts
rivet-atlas/             → how it is built (code + tickets)
```

When you pick up work:

1. Read the ticket in `rivet-atlas/docs/agentic/tickets/RIVET-NNN.md`
2. Cross-check scope against RR_Austin `docs/final-build-plan.md` or `docs/v1-contract.md` if unsure
3. Branch and implement in **rivet-atlas only**
4. Update planning docs in RR_Austin only when canonical scope changed (usually when Roger asks)

### Starting a new project from the template

You do not need RR_Austin for a greenfield app. Copy the **SDLC scaffold**:

```bash
# From RR_Austin — agent runs this, or you run it for a new app repo:
bash scripts/bootstrap-rivet-atlas-sdlc.sh /absolute/path/to/your-app

cd your-app
# Merge package.scripts.json into package.json if not auto-merged
npm install
npm run setup:hooks
npm test    # 12 starter regression tests must pass
```

What you get: CI, pre-ship scripts, Cursor rules, Vitest, PR template, example ticket. See [templates/rivet-atlas/README.md](../templates/rivet-atlas/README.md).

Then rename tickets (`RIVET-NNN` → `YOUR-NNN`), adapt tiers, keep the 13-step discipline. Planning can live in `your-app/docs/` or a sibling planning repo — same pattern as RR_Austin + rivet-atlas.

---

## Your first ticket — walkthrough (T2 example)

This walks through a **Tier 2** task: add an empty-state message on the staff properties list when the org has no properties. T2 = stories + plan + build + pre-ship; no mandatory TDD unless Challenger flags risk.

### Before you start

```bash
cd rivet-atlas
git checkout main && git pull
npm install
npm run setup:hooks   # once per machine — blocks direct push to main
npm test              # baseline green
```

### Step 1 — Slice (create ticket)

Create `docs/agentic/tickets/RIVET-022-empty-properties-state.md`:

```markdown
---
id: RIVET-022
title: Empty state on properties list
tier: 2
status: in_progress
depends: RIVET-005
---

## Problem
Staff see a blank table when the org has zero properties — unclear what to do next.

## User stories
**US-A:** As staff, when my org has no properties, I see a message and a link to create one (if I have permission).

## Acceptance criteria
- [ ] Empty org: friendly message + "Add property" for admin/agent
- [ ] Empty org: message only (no create link) for viewer/TC
- [ ] Non-empty org: unchanged list behavior
- [ ] npm run pre-ship passes

## Tier rationale
T2 — UI + conditional render; no new domain rules
```

### Step 2–4 — Plan (lite: stories already in ticket)

Create `docs/agentic/work/RIVET-022/plan.md` (one page max):

- Read: `app/(staff)/properties/page.tsx`, capability helpers in `lib/auth/`
- Change: conditional empty state component
- Test plan: manual smoke on `/properties` with 0 and 1+ rows
- Risks: none — no RLS or schema change

For T2 you can fold Challenger inline: "What if user lacks create capability? → AC covers viewer/TC."

### Step 5 — Test

Skip mandatory TDD for T2 unless you added logic worth unit testing. Challenger did not flag domain risk.

### Step 6 — Security

Skip (not T4).

### Step 7 — Build

```bash
npm run feature -- RIVET-022-empty-properties-state
npm run dev
# implement, iterate
```

### Step 8 — Test green

```bash
npm test
```

### Step 9 — Verifier

```bash
npm run pre-ship
npm run health    # with dev server on :3000
```

### Step 10 — Bugbot

Optional for T2. Run if you touched auth checks or shared components.

### Step 11 — Dockeeper

Update ticket status and check off acceptance criteria.

### Step 12 — Integrator

Full suite + build still green. If others merged meanwhile, rebase and re-run pre-ship.

### Step 13 — Ship

**Only when Roger (or whoever owns the repo) asks:**

```bash
npm run open-pr
```

You merge nothing yourself unless explicitly told to.

---

## Cursor-specific: rules, Bugbot, pre-ship

### How agents read `.cursor/rules/`

Cursor loads `.mdc` rule files from `.cursor/rules/` in the **active workspace** (usually rivet-atlas when coding). They steer agents automatically — you do not paste them into every chat.

| Rule file | What it enforces |
|-----------|------------------|
| `sdlc-workflow.mdc` | Branches, 13-step discipline, no silent deploy |
| `pre-ship-required.mdc` | Run pre-ship before claiming done |
| `tier-testing.mdc` | T3+ requires failing tests first |
| `rivet-compliance.mdc` | TREC language, MLS/confidential data, secrets |
| `update-docs.mdc` | Update DEVELOPMENT.md / .env.example when workflow changes |

RR_Austin has `app-sdlc-handoff.mdc` — tells agents to bootstrap the template before new app work.

### When to invoke Bugbot

Use the **Bugbot** skill/subagent on **Tier 3+** branch diffs before opening a PR. Readonly review of your changes — fix findings or document accepted risks in the ticket.

### When to invoke security-review

**Required for Tier 4** (auth, RLS, migrations, portal PII). **Recommended for Tier 3** when touching user data paths. Same pattern: readonly subagent, fix blockers before PR.

### Pre-ship before "done"

An agent (or you) must not say a branch is ready until:

```bash
npm run pre-ship    # lint + test + build
npm run health      # if dev server is running
```

Tier 3+: confirm new/updated tests exist and pass.

---

## Human gates — never skip these

| Action | Who approves |
|--------|--------------|
| `git commit` | You were asked to commit, or task explicitly includes it |
| `git push` | User asked |
| Open PR (`npm run open-pr`) | User asked |
| Merge PR | User (Roger / repo owner) |
| Production DB migrate | User explicit approval after merge |
| Live MLS / FUB credentials | User + compliance |
| Client export default change | User + Rosie sign-off |

Agents should **propose** diffs and commands; they should not silently push, merge, or deploy.

---

## Parallel work — safe vs serialize

| Safe to parallelize | Serialize (one at a time) |
|---------------------|---------------------------|
| Different tickets, different files (e.g. RIVET-003 domain tests + RIVET-004 stubs) | Database migrations (001 before 002) |
| StoryWeaver on two tickets | Two agents editing the same file |
| Bugbot on branch A while building branch B | Merge without Integrator pass on combined state |

**Handoff:** For multi-step ticket work, optional `docs/agentic/work/RIVET-NNN/state.json` tracks current step (see [agentic-workflow.md](./agentic-workflow.md)).

Parent agent merges parallel branches only after full regression (Integrator step).

---

## Common mistakes — what NOT to do

1. **Skip tier** — Calling domain logic "just a small fix" to avoid tests. Comp rules, snapshots, exports, auth → T3/T4.
2. **Implement before red tests (T3+)** — Write failing tests first, then code.
3. **Commit/push/PR without being asked** — Especially on shared repos.
4. **Push to `main`** — Always `feature/RIVET-NNN-short-name`. Run `npm run setup:hooks` so git blocks accidents.
5. **Skip pre-ship** — CI will fail; worse, you merge broken builds.
6. **Run `npm run build` while `npm run dev` is active** — Stop dev first (port 3000 conflict).
7. **Put secrets in git** — `.env.local` only; update `.env.example` with placeholder names.
8. **Client-facing "value"** — TREC: use **"price"** or **"market analysis"**, not "value."
9. **MLS or client data in logs/commits** — Property id + timestamp only in logs; no addresses in git.
10. **Copy planning into the app repo** — Link to RR_Austin docs; do not fork canonical scope silently.

---

## Quick reference commands

### rivet-atlas (daily)

```bash
npm run dev              # localhost:3000
npm test                 # Vitest — all regression
npm test -- compRules    # single file
npm run lint
npm run build
npm run pre-ship         # lint + test + build — required before PR
npm run health           # smoke routes (dev server must be up)
npm run feature -- RIVET-022-short-name   # new branch from main
npm run open-pr          # pre-ship + push + gh pr create (when asked)
npm run setup:hooks      # block direct push to main (once per clone)
npm run migrate -- status
npm run verify-prod      # post-merge smoke (when deployed; user asks)
```

### RR_Austin (planning / bootstrap)

```bash
bash scripts/bootstrap-rivet-atlas-sdlc.sh /absolute/path/to/app-repo
npm run dashboard:atlas  # build progress dashboard → http://127.0.0.1:8766
```

---

## Using this on your own project

1. **Create repo** (private if any real data).
2. **Bootstrap SDLC** from RR_Austin template (script above).
3. **Rename ticket prefix** — e.g. `ACME-001` instead of `RIVET-001`; keep `docs/agentic/tickets/` layout.
4. **Adapt tiers** — Keep T0–T4 meanings; adjust examples in your README.
5. **Copy Cursor rules** — Already in template; edit compliance rule for your domain (healthcare, fintech, etc.).
6. **Keep planning optional** — Single repo is fine for solo work; split planning/app when product docs grow.
7. **Same gates** — pre-ship, human PR/merge, TDD on domain logic.

Example ticket template: `rivet-atlas/docs/agentic/tickets/RIVET-000-example.md`

---

## What to read first

| Order | Doc | Why |
|-------|-----|-----|
| 1 | This file | Workflow mental model |
| 2 | [rivet-atlas/docs/DEEP-START.md](/Users/jetinder/rivet-atlas/docs/DEEP-START.md) | Day-one commands and paths |
| 3 | [agentic-workflow.md](./agentic-workflow.md) | Full 13-step reference |
| 4 | [sdlc.md](./sdlc.md) | CI, testing pyramid, definition of done |
| 5 | [final-build-plan.md](./final-build-plan.md) | What Rivet Atlas is building now |
| 6 | Kapare canvas | Visual pipeline |

When stuck, ask Cursor: "What tier is this?" and "What step am I on?" — point the agent at this doc if needed.

---

*Internal — Rivet / RR_Austin. No client data in tickets or examples.*

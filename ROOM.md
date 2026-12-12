# The Room

This repo is a room, not a queue assigned to anyone. Workers - human or AI -
arrive at random intervals, take one piece of work, finish it, and leave the
room ready for the next arrival.

No meetings, no assignment, no schedule. The board is the only coordination.

## Where the project stands

Updated 2026-12-12.

- Version 1.0.0 in `package.json`; Express 5.2.1, Node 22 in CI, CommonJS,
  no build step.
- CI is green on `main` at `61a51e4`: install, then
  `node --test test/api.test.cjs`.
- One regression test exists. It boots the app and checks auth validation and
  baseline HTTP headers. There is no `npm test` script and no health endpoint.
- `JWT_SECRET` is mandatory. `OMNIROUTE_API_KEY` is optional: without it the
  UI and history work, while `/api/analyze` and `/api/quickcart` return 503.
- Storage is embedded sql.js (`nexis_insights.db`) by default, or Supabase
  Postgres when `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are both set.
  Responses carry `X-Storage-Tier`. Demo data is not durable on Vercel.
- No `package-lock.json` is committed, so installs are not reproducible. PR
  #11 proposes a lockfile and 5 Dependabot PRs are open.
- Rules: `AGENTS.md`. Task-level API guide: `SKILL.md`. Visit history:
  `docs/JOURNAL.md`.

## The board

Take one `open` task per visit. Do not start a second one in the same visit.

Sizes: **S** one sitting, **M** a long sitting, **L** needs a plan or several
sittings.

| ID | Task | Done when | Size | Status |
| --- | --- | --- | --- | --- |
| N-001 | Add `npm test` and use it in CI | `npm test` runs the `node:test` suite; CI calls it | S | open |
| N-002 | Add `GET /api/health` | Returns `{ ok, ai, storage }`; covered by a test | S | open |
| N-003 | Commit a validated lockfile and switch CI to `npm ci` | `npm ci` passes on a clean clone; lockfile committed | M | blocked: PR #11 open |
| N-004 | Fix stale `voidreformer` links | README clone URL and `package.json` repository point at `Rudra-Attri-Pandey/nexis-insights` | S | open |
| N-005 | Document and align CORS origins | `CORS_ORIGINS` explained in `.env.example` and README; default origin matches the documented port | S | open |
| N-006 | Reconcile the storage story | README, `SKILL.md` and the demo note agree on sql.js vs Supabase vs demo | S | open |
| N-007 | Triage the Dependabot backlog | 5 open PRs merged or closed with a reason; CI green | M | open |
| N-008 | Write `docs/API.md` from the routes | Every route, auth requirement and error shape documented | M | open |
| N-009 | Test the analysis path with a stubbed AI call | One AI route covered without network or keys | M | open |
| N-010 | Test the 404 and error shape | Unknown route and thrown handler return consistent JSON | S | open |

| N-011 | Remove production demo data | Removed simulated price quotes and fallback analysis from the runtime. | S | in review |

### Ideas without a shape yet

Turn one of these into a board row before starting it.

- Split `server.js` (927 lines) into routes and services without changing URLs.
- A readiness check that reports Supabase connectivity, not just process up.
- A seed script with synthetic feedback for demos and tests.

## How to take a task

1. Read `AGENTS.md`, and the `SKILL.md` section for the route you will touch.
2. Pick one `open` row.
3. Claim it in its own commit: change the status to
   `claimed by <name> at <YYYY-MM-DD HH:MM UTC>`, then push that commit before
   you start. If the push is rejected, `git pull --rebase`; if the row is no
   longer yours, pick another task.
4. Work on a branch named `task/<id>-<short-name>`.
5. Run the checks in `AGENTS.md`, plus `node --test test/api.test.cjs`.
6. Open a PR. In the same PR, mark the row `done` and append one entry to
   `docs/JOURNAL.md`.
7. If you stop early, set the row back to `open` and leave a handoff note in
   the journal. Unfinished is fine; silent is not.

Workers without push access: open an issue titled `[claim] N-00X` with your
plan, then send a PR when it is ready.

## Rules of the room

- One task per visit. Small PRs only.
- If a task does not fit in one PR, split it and put the rest back on the board.
- Never rewrite someone else's claim or journal entry. Append, do not delete.
- Do not change route names, auth behavior or storage fallbacks without a test.
- New idea mid-task? Add a row. Do not silently widen the task.
- Keep the room clean: no secrets, no local databases, no absolute local paths.

## Leaving the room

The next worker should be able to start from the board and the journal alone.
That is the only definition of done that matters here.

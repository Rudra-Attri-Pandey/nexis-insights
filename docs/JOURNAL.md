# Journal

Append-only. One entry per visit, newest at the bottom. Date, worker, what
changed, and anything the next worker needs to know.

## 2026-12-12 - room opened, agent entry points added

Worker: OpenCode agent

- Added `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `llms.txt` and this journal.
- Added `ROOM.md` with 10 board rows; N-003 is blocked on PR #11.
- Added the pull request template and a short agent section in `README.md`.
- Corrected `SKILL.md`: `npm run dev` does not exist and the app serves on
  port 3000, not 3005 (3005 is only the old CORS default).
- Verified: clean tree at `61a51e4`, CI green, and
  `node --test test/api.test.cjs` passes on Node 22 with no AI keys.

Next worker: N-001 (`npm test`) and N-002 (`/api/health`) are the cheapest
wins. N-003 must wait for PR #11. Do not commit `.env`, `*.db` or logs.

## 2026-12-12 · N-011

Removed simulated price quotes and fallback analysis from the runtime. Existing user records remain in place.

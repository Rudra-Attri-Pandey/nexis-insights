# AGENTS.md

Guidance for AI coding agents working on Nexis Insights.

## What this is

Nexis Insights is a single-process Express 5 application (MIT) that turns
customer feedback or product URLs into sentiment, themes and price
intelligence. The API lives in `server.js`; the UI is plain HTML, CSS and
JavaScript. Storage is embedded sql.js by default, with optional Supabase
Postgres. AI features use an OpenAI-compatible gateway and are optional.

## Start here

Contributing at random? `ROOM.md` holds the live board, the claim protocol and
the current state. This file holds the rules you must follow while you work.
Task-level usage lives in `SKILL.md`.

## Hard constraints

- Node 22 is what CI runs. CommonJS (`require`) only, no build step.
- `JWT_SECRET` is required at startup; the server refuses to boot without it.
  AI and Supabase keys are optional: no AI key means AI routes return 503, no
  Supabase pair means sql.js. Keep that graceful degradation working.
- `server.js` is the whole API. Do not rename or reshape existing routes
  without updating `README.md`, `SKILL.md` and the tests.
- Never commit `.env`, `.env.local`, `*.db`, `*.log`, `node_modules/` or
  secrets. Only `.env.example` is tracked. Use synthetic data everywhere.
- `.npmrc` may reference a token through an environment variable; never put a
  literal token in it.
- One Express process and no new frameworks. Do not replace sql.js with a
  native database driver without a written plan on the board.
- The public pages must keep working: `GET /` serves `index.html`.

## Layout

- `server.js` - Express app, routes, auth, AI calls, startup
- `db.js` - sql.js persistence; `supabase.js` - optional Postgres mode
- `index.html`, `app.js`, `styles.css` - the single-page UI
- `test/api.test.cjs` - `node:test` API regression suite
- `figma-sds/` - design-system references, not part of the runtime
- `SKILL.md` - task-level API guide; `CLAUDE.md`, `GEMINI.md` and `llms.txt`
  are thin entry points - change this file or `SKILL.md`, not them

## Commands

```bash
npm install
JWT_SECRET=local-dev-only npm start
# http://localhost:3000

node --test test/api.test.cjs
```

There is no `npm test` script yet (board task N-001). CI runs `npm install`
and the `node --test` line above on Node 22. The test sets its own
`JWT_SECRET` and clears AI keys, so it needs no network.

## Style rules

- CommonJS, two-space indent, single quotes; match the file you edit.
- Validate request bodies at the route boundary and return JSON errors.
- Do not log secrets, tokens, full request bodies or personal data.
- New routes need a test in `test/api.test.cjs` that boots the app on port 0.
- Keep changes focused. Put follow-up ideas on the board instead of widening
  the task.

## Before committing

- `node --test test/api.test.cjs` passes
- The app starts with only `JWT_SECRET` set and `GET /` returns the UI
- `git status` shows no `.env`, `*.db`, logs or `node_modules`
- The board row is updated in `ROOM.md` and an entry is appended to
  `docs/JOURNAL.md`

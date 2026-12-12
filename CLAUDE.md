# CLAUDE.md

Nexis Insights is an Express 5 app (MIT) that analyzes product feedback and
prices: sentiment, themes, pain points and retailer price comparisons. Storage
is embedded sql.js or optional Supabase Postgres. AI calls go through an
OpenAI-compatible gateway and are optional.

Repo rules, layout and commands live in `AGENTS.md` and are imported below.
Task-level usage lives in `SKILL.md`.

@AGENTS.md

@SKILL.md

## Quick check before you finish

```bash
npm install
node --test test/api.test.cjs
```

# GEMINI.md

Nexis Insights is an Express 5 app (MIT) that analyzes product feedback and
prices: sentiment, themes, pain points and retailer price comparisons. Storage
is embedded sql.js or optional Supabase Postgres. AI calls go through an
OpenAI-compatible gateway and are optional.

Project instructions, layout and commands:

@./AGENTS.md

When you need to use the app rather than change it, load the API quick
reference:

@./SKILL.md

Verify any change with `node --test test/api.test.cjs`. The suite sets its own
`JWT_SECRET` and needs no network.

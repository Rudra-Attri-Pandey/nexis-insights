# Nexis Insights — Skill: Product Feedback & Price Intelligence Engine

## What this skill does
Nexis Insights is a real-time universal product feedback analyzer. It processes raw customer feedback across e-commerce categories, extracts sentiment, pain points, feature requests, and price intelligence — scoring and prioritizing themes for product teams.

## Capabilities
- **Sentiment analysis** — Positive/neutral/negative classification per feedback item
- **Theme extraction** — Auto-identifies pain points and feature requests
- **Price intelligence** — Competitor price tracking across retailers
- **Multi-category support** — Fashion, beauty, PC hardware, smartphones, home appliances, SaaS
- **WASM SQLite storage** — `nexis_insights.db` persists feedback and analyses
- **Supabase dual-mode** — Optional Postgres persistence when configured

## How to invoke
```bash
git clone https://github.com/Rudra-Attri-Pandey/nexis-insights.git
cd nexis-insights
npm install
# JWT_SECRET is required; OMNIROUTE_API_KEY is optional for AI routes.
JWT_SECRET=change-me npm start
# Open http://localhost:3000

# Live app: https://02productfeedbackanalyzer.vercel.app
```

`JWT_SECRET` must be set or the server refuses to start. Without
`OMNIROUTE_API_KEY`, the UI and stored history work while `/api/analyze` and
`/api/quickcart` return 503.

## Verify
```bash
node --test test/api.test.cjs
```

The test boots the app on a random port and needs no network or AI keys.

## Input/Output
- **Input:** Customer feedback text, product URLs, retailer data
- **Output:** Scored themes, sentiment breakdown, price comparisons, feature priorities

## Stack
- Express.js + sql.js (WASM SQLite)
- NVIDIA Nemotron 3 Ultra 550B
- Supabase PostgREST (optional dual-mode)

## License
MIT License 2026 — VoidReformer

QuickCart returns 503 while verified retailer data is unavailable.

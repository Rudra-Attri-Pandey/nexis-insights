# 🔮 Nexis Insights — Universal Product Feedback & Price Intelligence Engine

[![CI](https://github.com/Rudra-Attri-Pandey/nexis-insights/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Rudra-Attri-Pandey/nexis-insights/actions/workflows/ci.yml)

**AI-powered product feedback analyzer featuring sentiment analysis, customer insights, theme extraction, and competitive price intelligence.**

[![Live App](https://img.shields.io/badge/🌐_Live_App-02productfeedbackanalyzer.vercel.app-000000?style=for-the-badge&logo=vercel)](https://02productfeedbackanalyzer.vercel.app)
![AI Engine](https://img.shields.io/badge/AI%20Engine-NVIDIA%20Nemotron%203%20Ultra%20550B-76B900?style=for-the-badge&logo=nvidia)
![Database](https://img.shields.io/badge/Database-SQLite%20WASM%20(sql.js)-003B57?style=for-the-badge&logo=sqlite)
![License](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)

> 🚀 **Official Production Web App:** **[https://02productfeedbackanalyzer.vercel.app](https://02productfeedbackanalyzer.vercel.app)**
>
> **Nexis Insights** is a production-grade, real-world AI engine that extracts sentiment, key pain points, feature requests, and category-matched price intelligence from customer reviews or live e-commerce product URLs.
>
> 💎 **Enterprise & Premium Roadmap Note:** As user adoption and market demand increase, advanced Enterprise subscription tiers, custom multi-tenant packages, and dedicated SLA API keys will be released.

---

## 🌟 Key Features

- **🌐 Live Real-Time Web Scraper:** Automatically detects e-commerce URLs, extracts JSON-LD Schema.org product metadata (`price`, `currency`, `title`), and feeds clean page context to the AI.
- **🤖 Universal Multi-Category Price Engine:** Automatically detects product category and matches real-world competitor stores without cross-category errors.
- **🛡️ WASM SQLite Persistence & JWT Auth:** Zero-config embedded SQLite database (`nexis_insights.db`) with user registration, login, and report history storage.
- **📊 Interactive Price Trend Analytics:** 6-month historical price trend charts rendered using Chart.js.
- **📑 Analysis History & CSV Export:** Save, manage, filter, and export feedback reports into Excel/CSV format with a single click.

---

## 🏬 Universal Multi-Category Retailer Support

| Product Category | Supported Retailers & Competitor Outlets |
|------------------|-------------------------------------------|
| **PC Hardware (CPUs, GPUs, RAM)** | Amazon, MDComputers, Vedant Computers, PrimeABGB, Flipkart |
| **Fashion & Apparel** | Myntra, Ajio, Tata CLiQ, Amazon Fashion, Flipkart |
| **Smartphones & Mobile** | Amazon, Flipkart, Croma, Reliance Digital, Vijay Sales |
| **Beauty & Cosmetics** | Nykaa, Purplle, Tira, Amazon Beauty |
| **Home Appliances & Audio** | Croma, Reliance Digital, Amazon, Flipkart, Vijay Sales |
| **SaaS & Digital Products** | Official Site, AppSumo, G2 Deals, ProductHunt |

---

## 🏗️ System Architecture

```mermaid
graph TD
    User[User / Client Interface] -->|Submits Text or Product URL| Express[Express.js REST API :3000]
    Express -->|URL Detected| Scraper[Cheerio + JSON-LD Schema Scraper]
    Scraper -->|Extracted HTML Metadata| AI[NVIDIA Nemotron 3 Ultra 550B]
    Express -->|Raw Review Text| AI
    AI -->|Structured JSON Output| Engine[Price Intelligence & Sentiment Engine]
    Engine -->|Save Record| SQLite[SQLite WASM - nexis_insights.db]
    Engine -->|JSON Response| User
```

---

## 🚀 Quick Start & Installation

### 1. Clone Repository
```bash
git clone https://github.com/voidreformer/nexis-insights.git
cd nexis-insights
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Environment Variables
Copy `.env.example` to `.env` and provide your API keys:
```env
PORT=3000
OMNIROUTE_API_KEY=your_nvidia_nim_or_openrouter_api_key
OMNIROUTE_GATEWAY_URL=https://integrate.api.nvidia.com/v1
MODEL_NAME=nvidia/nemotron-3-ultra-550b-a55b
JWT_SECRET=your_jwt_secret_here
```

### 4. Run Server
```bash
npm start
```
Open **`http://localhost:3000`** in your browser!

---

## Working on this repo (humans and agents)

This repo is a room: take one task from the board, finish it, and leave the
journal entry that helps the next worker.

- [`AGENTS.md`](AGENTS.md) - rules, layout and commands
- [`SKILL.md`](SKILL.md) - task-level API and usage guide
- [`ROOM.md`](ROOM.md) - current state, board and claim protocol
- [`docs/JOURNAL.md`](docs/JOURNAL.md) - append-only visit history

Verify a change with `node --test test/api.test.cjs`. Claude Code and Gemini
CLI/Antigravity load `CLAUDE.md` and `GEMINI.md`; other agents can start from
`llms.txt`.

---

## 📄 License
Distributed under the MIT License. Built with ❤️ for real-world problem solving.

---

## Demo data note
Demo mode — your data lives in temporary storage and resets when the server restarts or redeploys. Connect a persistent database (e.g. Supabase Postgres) for production.

Price analysis displays prices observed on the submitted page. QuickCart returns 503 while verified retailer data is unavailable.

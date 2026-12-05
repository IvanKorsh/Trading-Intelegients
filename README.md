# Trading Intelligence V2

A local-first desktop trading journal, quantitative analytics suite, and AI execution mentor designed for multi-account prop traders.

Built with strict separation between **Macro Trading Ideas** and **Independent Account Executions**, an interactive **TradingView Lightweight Charts** position tool, automated **2-Hour Post-Exit Auditing**, and a built-in **AI Process & Discipline Mentor** — all running locally with full data ownership.

---

## Screenshots

### Quantitative Analytics & Equity Dashboard
![Analytics Dashboard](docs/screenshots/analytics-dashboard.png)

### AI Intelligence & Process Mentor
![AI Mentor](docs/screenshots/ai-mentor.png)

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, TradingView Lightweight Charts, Lucide Icons, i18next (UA / EN)
- **Backend:** Python 3.11+, FastAPI, SQLAlchemy 2, Pydantic v2, Alembic, HTTPX
- **Storage:** SQLite (WAL mode) for journal data (`trading_v2.db`) and local OHLCV candle cache (`market_cache.db`)
- **Desktop Runtime:** PyWebView (Edge WebView2) + PyInstaller
- **Market Data:** Binance Public Spot API (Crypto), Yahoo Finance v8 Chart API (Forex, Indices, Commodities), optional Twelve Data API
- **AI Providers:** Gemini, OpenAI, Anthropic, or Mock mode (configured via environment variables or local UI settings)

---

## Key Features

- **Multi-Account Isolation (1 Idea → N Executions):** Track one setup across multiple prop/live accounts with independent risk %, R-multiple, PnL %, and outcomes without cross-account distortion.
- **Interactive TradingView Chart & 2D Position Box:** Click-to-place entry with OHLC candle magnet, R:R lock, automatic entry date/time extraction, and 6 timeframes (`1m`, `5m`, `15m`, `1H`, `4H`, `1D`) powered by local SQLite candle caching.
- **2-Hour Post-Exit Audit:** Evaluates price action for 2 hours after Break-Even or Stop Loss exits to classify premature BEs (`BAD_BE`), stop hunts (`STOP_HUNT`), and valid protective stops.
- **Quantitative Analytics:** Net Realized R, Expectancy, Win Rate (excl. BE), Profit Factor, Max Drawdown, Rolling Expectancy, Edge Concentration, Session/Strategy breakdowns, and Calendar heatmap.
- **AI Process & Discipline Mentor:** Analyzes execution quality, plan adherence, management mistakes, and psychological patterns without generating trading signals.
- **Dual UI Themes:** Switch seamlessly between **Classic** and **Midnight Glass** themes with hybrid draft autosave (LocalStorage + SQLite) and automated database backups.

---

## Quick Start

### 1. Clone & Configure Environment
```bash
git clone <your-repo-url>
cd trading-intelligence-v2
cp .env.example .env
```
Edit `.env` if you want to configure an AI provider key (`AI_PROVIDER`, `AI_API_KEY`) or an optional `TWELVEDATA_API_KEY`. Market charts (Crypto, Forex, Indices, Gold) work out of the box without any API keys.

### 2. Backend Setup (FastAPI)
```bash
python -m venv venv
# Windows:
venv\Scripts\activate
# macOS / Linux:
# source venv/bin/activate

pip install -r requirements.txt
uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

### 3. Frontend Setup (React + Vite)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

### 4. Desktop Mode (Optional — Windows)
Build the frontend and launch the native PyWebView desktop window:
```bash
cd frontend && npm run build && cd ..
python desktop_main.py
```

---

## Architecture & Documentation

- [System Architecture & Data Flow](docs/ARCHITECTURE_PORTFOLIO.md)
- [Visual Node Workflow (n8n / Make Style)](docs/N8N_NODE_WORKFLOW_PORTFOLIO.md)

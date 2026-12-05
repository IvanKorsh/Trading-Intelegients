# Trading Intelligence V2 — System Architecture & Data Flow (Portfolio Case Study)

## 1. Executive Summary (Опис проєкту для портфоліо)

**Trading Intelligence V2** — це локальний (local-first) десктопний аналітичний комплекс та торговий журнал інституційного рівня для prop-трейдерів, побудований на базі **React 19 + TypeScript + FastAPI + SQLite (WAL) + PyWebView**.

Система вирішує головну проблему мультиакаунтного prop-трейдингу: **суворе розділення торгової ідеї (Macro Setup) та її незалежних виконань (Account Executions)** без змішування ризиків між рахунками, з інтерактивним свічковим графіком **TradingView Lightweight Charts**, автоматичним **2-годинним пост-аудитом виходу з позиції** та локальним AI-аналізатором торгових помилок.

---

## 2. High-Level Service Architecture (Блок-схема сервісів та потоків даних)

```mermaid
flowchart TB
    subgraph ClientLayer["1. Frontend Presentation Layer (React 19 + TypeScript + Vite)"]
        UITheme["Dual-UI Theme Engine (Classic Institutional & Midnight Glass)"]
        EditorUI["Trade Idea Editor & Multi-Account Execution Cards"]
        ChartTool["Interactive TradingView Chart & 2D Position Box"]
        JournalUI["Hierarchical Journal & Quick-Close Engine"]
        AnalyticsUI["Quantitative Analytics, Equity & Post-Exit Audit Dashboard"]
        DraftHook["Hybrid Draft Autosave Engine (300ms LocalStorage + 4s Server Sync)"]
    end

    subgraph DesktopShell["2. Native Desktop Runtime"]
        PyWebView["PyWebView Native Window (Edge WebView2 + Static Asset Server)"]
    end

    subgraph APIGateway["3. FastAPI REST Layer (/api/v1 & /api/sandbox)"]
        JournalRouter["Journal & Executions Router"]
        AnalyticsRouter["Analytics & Equity Router"]
        SandboxRouter["Market Klines & Post-Exit Audit Router"]
        CatalogRouter["Accounts, Strategies & Setup Factors Router"]
        DraftAttachmentRouter["Drafts, Media Attachments & Backup Router"]
        AIRouter["AI Insights Router"]
    end

    subgraph DomainServices["4. Core Backend Domain Services (Python 3.14)"]
        JournalSvc["JournalService (CRUD, Idempotency Guard, Eager Loading)"]
        CalcSvc["CalculationService (Session Detection, Canonical R/PnL Classification)"]
        MarketSvc["MarketDataService (Multi-Provider Klines, Historical Window, 2h Audit)"]
        AnalyticsSvc["AnalyticsService (Expectancy, Drawdown, Streaks, TTL Dataset Cache)"]
        AISvc["AIService (Rule-Based Heuristics + Local Ollama LLM Engine)"]
        BackupSvc["BackupService (Atomic SQLite Snapshots & Startup Recovery)"]
    end

    subgraph PersistenceLayer["5. Local-First Persistence Layer (SQLite WAL & File Vault)"]
        MainDB[("trading_v2.db (SQLite WAL: Ideas, Executions, Accounts, Catalogs)")]
        CacheDB[("market_cache.db (SQLite OHLCV Candle Cache with TTL)")]
        MediaVault[("data/attachments/ (Screenshots & Chart Captures)")]
        SettingsJSON[("user_settings.json (Persistent Market & UI Config)")]
    end

    subgraph ExternalProviders["6. External Market Data & Local AI Providers"]
        BinanceAPI["Binance Public Spot API (Crypto OHLCV: BTCUSDT, ETHUSDT)"]
        YahooAPI["Yahoo Finance v8 Chart API (Forex, Futures, Commodities: GBPUSD, EURUSD, NQ=F, GC=F, ES=F, DXY)"]
        TwelveDataAPI["Twelve Data API (Optional Custom API Key Fallback)"]
        OllamaLLM["Local Ollama Server (Llama / Qwen Offline Trade Coach)"]
    end

    %% Connections: Client to Desktop/API
    UITheme --> EditorUI
    UITheme --> JournalUI
    UITheme --> AnalyticsUI
    EditorUI --> ChartTool
    EditorUI --> DraftHook
    PyWebView --> ClientLayer
    ClientLayer <-->|"JSON REST / Multipart"| APIGateway

    %% Connections: Routers to Services
    JournalRouter --> JournalSvc
    AnalyticsRouter --> AnalyticsSvc
    SandboxRouter --> MarketSvc
    CatalogRouter --> JournalSvc
    DraftAttachmentRouter --> BackupSvc
    AIRouter --> AISvc

    %% Inter-Service Dependencies
    JournalSvc --> CalcSvc
    AnalyticsSvc --> CalcSvc

    %% Services to Persistence
    JournalSvc <-->|"SQLAlchemy ORM (joinedload)"| MainDB
    AnalyticsSvc <-->|"Read-Only Aggregations"| MainDB
    MarketSvc <-->|"7d Historical / 60s Live TTL"| CacheDB
    MarketSvc <--> SettingsJSON
    DraftAttachmentRouter <--> MediaVault
    BackupSvc <--> MainDB

    %% External Integrations
    MarketSvc <-->|"HTTPS REST"| BinanceAPI
    MarketSvc <-->|"HTTPS REST + 1H->4H Aggregation"| YahooAPI
    MarketSvc <-->|"HTTPS REST"| TwelveDataAPI
    AISvc <-->|"Local HTTP"| OllamaLLM
```

---

## 3. Data Interaction & Lifecycle Sequence (Взаємодія даних у реальному часі)

```mermaid
sequenceDiagram
    autonumber
    actor Trader as Trader (User)
    participant Chart as ExecutionMiniChart (TradingView)
    participant Editor as TradeEditor + DraftAutosave
    participant API as FastAPI Backend
    participant Market as MarketDataService
    participant Providers as Yahoo / Binance API
    participant DB as SQLite (trading_v2.db & market_cache.db)

    Trader->>Editor: Обирає актив (напр. GBPUSD або NQ) та таймфрейм (15m / 1H / 4H)
    Editor->>Chart: Ініціалізує чистий графік для обраного символу
    Chart->>API: GET /api/sandbox/klines?symbol=GBPUSD&timeframe=15m&target_date=...
    API->>Market: get_market_klines() — розрахунок історичного вікна UTC
    Market->>DB: Перевірка локального кешу свічок (market_cache.db)
    alt Кеш відсутній або протермінований
        Market->>Providers: Запит OHLCV свічок (Yahoo GBPUSD=X / Binance)
        Providers-->>Market: Сирі свічкові дані + поточний тік
        Market->>Market: Вирівнювання інтервалів та агрегація (1H -> 4H)
        Market->>DB: Запис у market_cache.db (TTL 7 днів для історії / 60с для live)
    end
    Market-->>Chart: Масив нормалізованих OHLCV свічок
    Chart-->>Trader: Відображає чистий свічковий графік

    Trader->>Chart: Натискає "Додати позицію" та клікає у свічку входу
    Chart->>Chart: Магніт OHLC + розрахунок пропорційних SL / TP і точного часу свічки
    Chart-->>Editor: onEntryTimeChange(entry_date, entry_time) + onPriceLevelsChange(Entry, SL, TP, R:R)
    Editor->>Editor: Миттєвий запис чернетки у LocalStorage (300ms debounce)
    Editor->>API: PUT /api/v1/drafts/{draft_id} (фонова синхронізація кожні 4с)
    API->>DB: Збереження JSON-чернетки

    Trader->>Editor: Натискає "Зберегти угоду" (Ctrl+S)
    Editor->>API: POST /api/v1/journal/ideas
    API->>API: CalculationService: авто-визначення сесії (London / NY AM) та валідація R/PnL
    API->>DB: Транзакційний запис TradingIdea + N Executions + DescriptionBlocks
    API-->>Editor: 200 OK (TradingIdeaDetailResponse)

    Trader->>Chart: Натискає "Аудит 2h" на закритій угоді (BE або Stop Loss)
    Chart->>API: GET /api/sandbox/post-exit-audit (exit_date, exit_time, entry, sl, tp)
    API->>Market: audit_post_exit_behavior() — аналіз 24 свічок (5m) після моменту виходу
    Market-->>Chart: Класифікація: BAD_BE / GOOD_BE / STOP_HUNT / VALID_STOP
    Chart->>API: POST /api/sandbox/save-execution-audit
    API->>DB: Кешування результату аудиту в Execution.post_exit_audit_json
```

---

## 4. Relational Data Model (ER-діаграма бази даних)

```mermaid
erDiagram
    TRADING_IDEA ||--o{ EXECUTION : "has independent executions"
    ACCOUNT ||--o{ EXECUTION : "executes on"
    STRATEGY ||--o{ TRADING_IDEA : "categorizes"
    TRADING_IDEA }o--o{ SETUP_FACTOR : "confluences (idea_factors)"
    TRADING_IDEA ||--o{ DESCRIPTION_BLOCK : "contains multi-TF analysis"
    DESCRIPTION_BLOCK ||--o{ BLOCK_ATTACHMENT : "links media"
    ATTACHMENT ||--o{ BLOCK_ATTACHMENT : "stored in"
    ATTACHMENT ||--o{ EXECUTION : "exit_attachment"

    TRADING_IDEA {
        int id PK
        string client_id UK "Idempotency UUID"
        string instrument "BTCUSDT, GBPUSD, NQ, XAUUSD"
        string instrument_category "Crypto, Forex, Indices, Commodities"
        string status "open, closed, missed"
        int strategy_id FK
        string title "Setup thesis & context"
        string post_exit_note "Macro retrospective"
        datetime created_at
    }

    EXECUTION {
        int id PK
        int idea_id FK
        int account_id FK
        string direction "Long / Short"
        date entry_date
        string entry_time "Kyiv Time HH:MM"
        date exit_date
        string exit_time
        string trading_session "Asia, London, New York AM/PM"
        float actual_risk_pct "Per-account risk %"
        float planned_rr "Planned 1:R"
        float realized_r "Canonical realized R"
        float calculated_pnl_pct "Account PnL %"
        string result "Win, Lose, BE, Open, Missed"
        float entry_price "Chart Entry level"
        float sl_price "Chart Stop Loss level"
        float tp_price "Chart Take Profit level"
        text post_exit_audit_json "Cached 2h Post-Exit Audit"
    }

    ACCOUNT {
        int id PK
        string name "FTMO 100k, FundingPips"
        string provider
        string account_type "Prop Challenge, Funded, Live"
        float default_risk_pct
        float initial_balance
    }

    DESCRIPTION_BLOCK {
        int id PK
        int idea_id FK
        string section "analysis / review"
        string timeframe "4H, 1H, 15M, 5M"
        string asset "Optional correlated ticker e.g. DXY"
        text content
    }

    KLING_CACHE_DB {
        string cache_key PK "symbol:tf:limit:window_tag"
        string symbol
        string timeframe
        string source "binance / yahoo / twelvedata"
        text candles_json
        int ttl_seconds
    }
```

---

## 5. Ключові інженерні рішення (Key Engineering Highlights)

| Модуль / Напрям | Технічне рішення | Бізнес-цінність для трейдера |
| :--- | :--- | :--- |
| **Multi-Account Isolation** | Розділення таблиць `trading_ideas` (1) та `executions` (N) із забороною крос-акаунтного підсумовування `R` без фільтрації рахунку | Дозволяє вести 1 ідею одночасно на 2–5 prop-рахунках (де на одному взято `+2R Win`, а на іншому `-1R Lose` або `BE`) без викривлення кривої капіталу |
| **Multi-Provider Market Data & SQLite Cache** | Гібридний провайдер `Binance Spot API` (крипто) + `Yahoo Finance v8 Chart API` (форекс, ф'ючерси `NQ=F`, `ES=F`, `GC=F`, `DXY`) + локальний `market_cache.db` | Миттєве відображення історичних та live-свічок на всіх таймфреймах (`1m`–`1D`) без платних API-ключів та з підтримкою історичного вікна угоди |
| **Interactive 2D Position Box** | Кастомний графічний оверлей поверх `lightweight-charts` із 2D-повзунком точки входу, OHLC-магнітом, фіксацією `R:R` та режимом `Click-to-Place` | Виставлення позиції в 1 клік прямо на свічці входу з автоматичним витягуванням точного часу входу (`entry_date`, `entry_time`) та розрахунком `R:R` |
| **2-Hour Post-Exit Audit Engine** | Алгоритм аналізу ринкового руху протягом 2 годин після виходу (`audit_post_exit_behavior`) та дашборд `GET /api/sandbox/audit-summary` | Автоматично виявляє системні помилки супроводу: **Поганий БУ (`BAD_BE`)** та **Зняття стопу перед розворотом (`STOP_HUNT`)**, рахуючи втрачений потенціал у `+R` |
| **Dual-Theme Architecture & Code Splitting** | Дві повноцінні дизайн-системи (`Classic Institutional` та `Midnight Glass`) на спільних бізнес-хуках + `Vite manualChunks` | Швидкий старт десктопного додатка (`main chunk ~375 KB`), миттєве перемикання тем без перезавантаження стану |
| **Zero-Data-Loss Reliability** | Дворівневий `useDraftAutosave` (`LocalStorage 300ms` + `SQLite Drafts 4s`), захист від колізій `client_id` та атомарні бекапи БД при старті | Жодна чернетка, скріншот або нова угода не втрачаються навіть при раптовому закритті вікна чи збої живлення |

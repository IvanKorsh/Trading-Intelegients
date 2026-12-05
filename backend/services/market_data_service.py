"""
Market Data Service — Unified Market Data, Historical Klines Window, SQLite Candle Cache & Persistent Settings
Fetches OHLCV candlestick data from public market data providers:
- Binance Public API (Crypto: BTCUSDT, ETHUSDT, EURUSDT, GBPUSDT, etc.)
- Twelve Data API (Forex & Indices: EUR/USD, NQ, SPX, etc.)
Includes local SQLite caching (market_cache.db) and persistent API key storage (user_settings.json).
"""

import json
import os
import sqlite3
import time
import httpx
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Optional, List, Dict, Any
from zoneinfo import ZoneInfo

from backend.config import settings, is_test_environment

BINANCE_KLINES_URL = "https://api.binance.com/api/v3/klines"
TWELVEDATA_SERIES_URL = "https://api.twelvedata.com/time_series"
YAHOO_CHART_URL = "https://query1.finance.yahoo.com/v8/finance/chart/{ticker}"

# Map friendly symbols to Yahoo Finance tickers (Forex, Futures Indices, Commodities)
YAHOO_SYMBOL_MAP = {
    "GBPUSD": "GBPUSD=X",
    "GBP/USD": "GBPUSD=X",
    "EURUSD": "EURUSD=X",
    "EUR/USD": "EURUSD=X",
    "USDJPY": "USDJPY=X",
    "USD/JPY": "USDJPY=X",
    "AUDUSD": "AUDUSD=X",
    "AUD/USD": "AUDUSD=X",
    "USDCAD": "USDCAD=X",
    "USD/CAD": "USDCAD=X",
    "USDCHF": "USDCHF=X",
    "USD/CHF": "USDCHF=X",
    "NZDUSD": "NZDUSD=X",
    "NZD/USD": "NZDUSD=X",
    "EURGBP": "EURGBP=X",
    "EUR/GBP": "EURGBP=X",
    "EURJPY": "EURJPY=X",
    "EUR/JPY": "EURJPY=X",
    "GBPJPY": "GBPJPY=X",
    "GBP/JPY": "GBPJPY=X",
    "DXY": "DX-Y.NYB",
    "USDX": "DX-Y.NYB",
    "XAU": "GC=F",
    "XAUUSD": "GC=F",
    "XAU/USD": "GC=F",
    "GOLD": "GC=F",
    "XAG": "SI=F",
    "XAGUSD": "SI=F",
    "XAG/USD": "SI=F",
    "SILVER": "SI=F",
    "NQ": "NQ=F",
    "NQ100": "NQ=F",
    "NAS100": "NQ=F",
    "NDX": "NQ=F",
    "USTEC": "NQ=F",
    "NQ=F": "NQ=F",
    "US500": "ES=F",
    "SPX500": "ES=F",
    "SPX": "ES=F",
    "SP500": "ES=F",
    "ES": "ES=F",
    "ES=F": "ES=F",
    "US30": "YM=F",
    "DJI": "YM=F",
    "DOW": "YM=F",
    "YM": "YM=F",
    "GER40": "^GDAXI",
    "DAX": "^GDAXI",
    "DE40": "^GDAXI",
    "UK100": "^FTSE",
    "FTSE": "^FTSE",
    "WTI": "CL=F",
    "USOIL": "CL=F",
}

# Yahoo interval & default range map
YAHOO_INTERVAL_CONFIG = {
    "1m": ("1m", "5d", 60, 7),
    "3m": ("5m", "1mo", 180, 55),
    "5m": ("5m", "1mo", 300, 55),
    "15m": ("15m", "1mo", 900, 55),
    "30m": ("30m", "1mo", 1800, 55),
    "1h": ("1h", "3mo", 3600, 700),
    "2h": ("1h", "3mo", 7200, 700),
    "4h": ("1h", "6mo", 14400, 700),
    "1d": ("1d", "2y", 86400, 3650),
    "1D": ("1d", "2y", 86400, 3650),
    "1w": ("1wk", "5y", 604800, 3650),
    "1W": ("1wk", "5y", 604800, 3650),
}

# Map friendly timeframe to Binance interval
BINANCE_INTERVAL_MAP = {
    "1m": "1m",
    "3m": "3m",
    "5m": "5m",
    "15m": "15m",
    "30m": "30m",
    "1h": "1h",
    "2h": "2h",
    "4h": "4h",
    "6h": "6h",
    "8h": "8h",
    "12h": "12h",
    "1d": "1d",
    "1D": "1d",
    "1w": "1w",
    "1W": "1w",
}

# Map friendly timeframe to Twelve Data interval
TWELVEDATA_INTERVAL_MAP = {
    "1m": "1min",
    "5m": "5min",
    "15m": "15min",
    "30m": "30min",
    "1h": "1h",
    "2h": "2h",
    "4h": "4h",
    "1d": "1day",
    "1D": "1day",
    "1w": "1week",
    "1W": "1week",
}

TIMEFRAME_MINUTES_MAP = {
    "1m": 1,
    "3m": 3,
    "5m": 5,
    "15m": 15,
    "30m": 30,
    "1h": 60,
    "2h": 120,
    "4h": 240,
    "6h": 360,
    "8h": 480,
    "12h": 720,
    "1d": 1440,
    "1D": 1440,
    "1w": 10080,
    "1W": 10080,
}

CRYPTO_KEYWORDS = {
    "USDT", "BUSD", "USDC", "BTC", "ETH", "SOL", "BNB", "XRP", "DOGE", "ADA", "AVAX"
}


# ---------------------------------------------------------------------------
# Persistent User Settings (Twelve Data API Key, Chart Preferences)
# ---------------------------------------------------------------------------

def _get_user_settings_path() -> Path:
    settings.DATA_DIR.mkdir(parents=True, exist_ok=True)
    return settings.DATA_DIR / "user_settings.json"


def load_user_settings() -> Dict[str, Any]:
    path = _get_user_settings_path()
    if not path.is_file():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {}


def save_user_settings(updates: Dict[str, Any]) -> Dict[str, Any]:
    current = load_user_settings()
    current.update(updates)
    path = _get_user_settings_path()
    try:
        path.write_text(json.dumps(current, indent=2, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass
    return current


def resolve_twelvedata_api_key(client_key: Optional[str] = None) -> str:
    """
    Resolves the Twelve Data API key:
    1. If client passed a valid key, persist it to user_settings.json and use it.
    2. Otherwise check user_settings.json.
    3. Fallback to 'demo'.
    """
    if client_key and client_key.strip() and client_key.strip().lower() != "demo":
        clean_k = client_key.strip()
        if not is_test_environment():
            saved = load_user_settings().get("twelvedata_api_key")
            if saved != clean_k:
                save_user_settings({"twelvedata_api_key": clean_k})
        return clean_k

    if not is_test_environment():
        saved_k = load_user_settings().get("twelvedata_api_key")
        if saved_k and isinstance(saved_k, str) and saved_k.strip():
            return saved_k.strip()

    env_k = os.getenv("TWELVEDATA_API_KEY", "").strip()
    if env_k and env_k.lower() != "demo":
        return env_k

    return "demo"


# ---------------------------------------------------------------------------
# Local SQLite OHLCV Candle Cache (data/market_cache.db)
# ---------------------------------------------------------------------------

def _get_cache_db_path() -> Path:
    settings.DATA_DIR.mkdir(parents=True, exist_ok=True)
    return settings.DATA_DIR / "market_cache.db"


def _init_cache_db(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS klines_cache (
            cache_key TEXT PRIMARY KEY,
            symbol TEXT NOT NULL,
            timeframe TEXT NOT NULL,
            source TEXT NOT NULL,
            candles_json TEXT NOT NULL,
            cached_at REAL NOT NULL,
            ttl_seconds INTEGER NOT NULL
        )
        """
    )


def get_cached_klines(cache_key: str) -> Optional[Dict[str, Any]]:
    if is_test_environment():
        return None
    try:
        db_path = _get_cache_db_path()
        with sqlite3.connect(str(db_path), timeout=3.0) as conn:
            _init_cache_db(conn)
            row = conn.execute(
                "SELECT symbol, timeframe, source, candles_json, cached_at, ttl_seconds FROM klines_cache WHERE cache_key = ?",
                (cache_key,),
            ).fetchone()
            if not row:
                return None
            sym, tf, source, candles_json, cached_at, ttl_sec = row
            if time.time() - cached_at > ttl_sec:
                return None
            candles = json.loads(candles_json)
            if not candles:
                return None
            return {
                "symbol": sym,
                "timeframe": tf,
                "source": f"{source} (cache)",
                "candles_count": len(candles),
                "candles": candles,
                "cached": True,
            }
    except Exception:
        return None


def set_cached_klines(
    cache_key: str,
    symbol: str,
    timeframe: str,
    source: str,
    candles: List[Dict[str, Any]],
    ttl_seconds: int,
) -> None:
    if is_test_environment() or not candles:
        return
    try:
        db_path = _get_cache_db_path()
        with sqlite3.connect(str(db_path), timeout=3.0) as conn:
            _init_cache_db(conn)
            conn.execute(
                """
                INSERT OR REPLACE INTO klines_cache
                (cache_key, symbol, timeframe, source, candles_json, cached_at, ttl_seconds)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    cache_key,
                    symbol,
                    timeframe,
                    source,
                    json.dumps(candles),
                    time.time(),
                    ttl_seconds,
                ),
            )
            conn.commit()
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Helpers & Historical Window Calculation
# ---------------------------------------------------------------------------

def is_crypto_symbol(symbol: str) -> bool:
    clean = symbol.upper().replace("/", "").replace("-", "").strip()
    return any(ck in clean for ck in CRYPTO_KEYWORDS)


def normalize_forex_symbol(symbol: str) -> str:
    clean = symbol.upper().strip()
    if "/" in clean:
        return clean
    if len(clean) == 6:
        return f"{clean[:3]}/{clean[3:]}"
    return clean


def compute_historical_window_utc(
    target_date: Optional[str],
    target_time: Optional[str],
    timeframe: str,
    limit: int = 150,
) -> Optional[Dict[str, Any]]:
    """
    If target_date (YYYY-MM-DD) is provided and is in the past, computes a window
    centered around the entry time (~35 bars before entry and ~115 bars after entry).
    Returns None if target_date is missing or very recent (within last 10 bars).
    """
    if not target_date or not target_date.strip():
        return None
    try:
        t_str = (target_time or "12:00").strip()[:5]
        if len(t_str) < 4 or ":" not in t_str:
            t_str = "12:00"
        dt_str = f"{target_date.strip()} {t_str}"
        local_dt = datetime.strptime(dt_str, "%Y-%m-%d %H:%M").replace(tzinfo=ZoneInfo("Europe/Kyiv"))
        target_utc = local_dt.astimezone(timezone.utc)
        now_utc = datetime.now(timezone.utc)

        tf_mins = TIMEFRAME_MINUTES_MAP.get(timeframe, 60)
        # If target time is within the most recent 20 bars, live window already covers it well
        if target_utc >= now_utc - timedelta(minutes=tf_mins * 20):
            return None

        bars_before = min(40, max(15, int(limit * 0.28)))
        bars_after = max(30, limit - bars_before)

        start_utc = target_utc - timedelta(minutes=tf_mins * bars_before)
        end_utc = min(now_utc, target_utc + timedelta(minutes=tf_mins * bars_after))

        return {
            "target_utc": target_utc,
            "start_utc": start_utc,
            "end_utc": end_utc,
            "start_ms": int(start_utc.timestamp() * 1000),
            "end_ms": int(end_utc.timestamp() * 1000),
            "end_date_str": end_utc.strftime("%Y-%m-%d %H:%M:%S"),
            "window_tag": f"{target_date.strip()}_{t_str}",
        }
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Provider Fetchers (Binance & Twelve Data)
# ---------------------------------------------------------------------------

def fetch_binance_klines(
    symbol: str,
    timeframe: str = "1h",
    limit: int = 500,
    start_ms: Optional[int] = None,
    end_ms: Optional[int] = None,
) -> List[Dict[str, Any]]:
    clean_symbol = symbol.upper().replace("/", "").replace("-", "").strip()
    if clean_symbol in ("BTCUSD", "BTC"):
        clean_symbol = "BTCUSDT"
    elif clean_symbol in ("ETHUSD", "ETH"):
        clean_symbol = "ETHUSDT"
    elif clean_symbol in ("SOLUSD", "SOL"):
        clean_symbol = "SOLUSDT"
    elif clean_symbol in ("EURUSD", "EUR/USD"):
        clean_symbol = "EURUSDT"
    elif clean_symbol in ("XAU", "XAUUSD", "XAU/USD", "GOLD"):
        clean_symbol = "PAXGUSDT"
    interval = BINANCE_INTERVAL_MAP.get(timeframe.lower(), "1h")

    params: Dict[str, Any] = {
        "symbol": clean_symbol,
        "interval": interval,
        "limit": min(limit, 1000),
    }
    if start_ms and end_ms and end_ms > start_ms:
        params["startTime"] = start_ms
        params["endTime"] = end_ms

    with httpx.Client(timeout=10.0) as client:
        response = client.get(BINANCE_KLINES_URL, params=params)
        if response.status_code != 200:
            error_msg = f"Binance API error {response.status_code}: {response.text}"
            try:
                err_json = response.json()
                if "msg" in err_json:
                    error_msg = f"Binance: {err_json['msg']}"
            except Exception:
                pass
            raise ValueError(error_msg)

        raw_data = response.json()

    candles = []
    for k in raw_data:
        open_time_sec = int(k[0] / 1000)
        candles.append({
            "time": open_time_sec,
            "open": float(k[1]),
            "high": float(k[2]),
            "low": float(k[3]),
            "close": float(k[4]),
            "volume": float(k[5]),
        })
    return candles


def resolve_yahoo_ticker(symbol: str) -> Optional[str]:
    clean = symbol.upper().strip()
    if clean in YAHOO_SYMBOL_MAP:
        return YAHOO_SYMBOL_MAP[clean]
    no_slash = clean.replace("/", "").replace("-", "")
    if no_slash in YAHOO_SYMBOL_MAP:
        return YAHOO_SYMBOL_MAP[no_slash]
    # Standard 6-letter Forex pair (e.g. GBPUSD, AUDJPY, EURCHF)
    if len(no_slash) == 6 and no_slash.isalpha() and not is_crypto_symbol(no_slash):
        return f"{no_slash}=X"
    return None


def fetch_yahoo_klines(
    symbol: str,
    timeframe: str = "1h",
    limit: int = 500,
    start_ms: Optional[int] = None,
    end_ms: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """
    Fetches OHLCV candlestick data from Yahoo Finance v8 Chart API.
    Supports Forex (GBPUSD=X, EURUSD=X), Indices/Futures (NQ=F, ES=F, ^GDAXI, DX-Y.NYB),
    and Commodities (GC=F) across all timeframes (1m, 5m, 15m, 30m, 1h, 4h, 1d, 1w).
    Automatically buckets timestamps to exact candle boundaries and aggregates 1h -> 4h.
    """
    yahoo_ticker = resolve_yahoo_ticker(symbol)
    if not yahoo_ticker:
        raise ValueError(f"Unsupported Yahoo Finance ticker for '{symbol}'")

    tf_key = timeframe.strip()
    if tf_key not in YAHOO_INTERVAL_CONFIG:
        tf_key = timeframe.lower().strip()
    y_interval, default_range, bucket_sec, max_hist_days = YAHOO_INTERVAL_CONFIG.get(
        tf_key, ("1h", "3mo", 3600, 700)
    )

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
    }

    now_sec = int(time.time())
    use_period = False
    params: Dict[str, Any] = {"interval": y_interval}

    if start_ms and end_ms and end_ms > start_ms:
        p1 = int(start_ms / 1000) - (3 * 86400)  # Include 3 days buffer for weekends/market holidays
        p2 = min(now_sec + 3600, int(end_ms / 1000) + 86400)
        if (now_sec - p1) <= (max_hist_days * 86400) and p2 > p1:
            params["period1"] = p1
            params["period2"] = p2
            use_period = True

    if not use_period:
        params["range"] = default_range

    url = YAHOO_CHART_URL.format(ticker=yahoo_ticker)

    with httpx.Client(headers=headers, timeout=12.0) as client:
        response = client.get(url, params=params)
        if (response.status_code != 200 or not response.json().get("chart", {}).get("result")) and use_period:
            # Fallback to default range if historical period fell on a closed weekend/holiday
            params.pop("period1", None)
            params.pop("period2", None)
            params["range"] = default_range
            response = client.get(url, params=params)

        if response.status_code != 200:
            raise ValueError(f"Yahoo Finance API HTTP {response.status_code} for {symbol} ({yahoo_ticker})")

        payload = response.json()
        results = payload.get("chart", {}).get("result")
        if not results:
            raise ValueError(f"Yahoo Finance returned empty result for {symbol} ({yahoo_ticker})")

        res = results[0]
        timestamps = res.get("timestamp") or []
        quotes = (res.get("indicators", {}).get("quote") or [{}])[0]
        opens = quotes.get("open") or []
        highs = quotes.get("high") or []
        lows = quotes.get("low") or []
        closes = quotes.get("close") or []
        volumes = quotes.get("volume") or []

    buckets: Dict[int, Dict[str, Any]] = {}
    for i, ts in enumerate(timestamps):
        if i >= len(opens) or i >= len(highs) or i >= len(lows) or i >= len(closes):
            continue
        o, h, l, c = opens[i], highs[i], lows[i], closes[i]
        if o is None or h is None or l is None or c is None:
            continue
        vol = float(volumes[i]) if (i < len(volumes) and volumes[i] is not None) else 0.0
        ts_int = int(ts)
        # Align intraday timestamps to exact candle intervals (merges live partial tick & aggregates 1h -> 4h)
        b_time = (ts_int // bucket_sec) * bucket_sec if bucket_sec < 86400 else ts_int

        if b_time not in buckets:
            buckets[b_time] = {
                "time": b_time,
                "open": float(o),
                "high": float(h),
                "low": float(l),
                "close": float(c),
                "volume": vol,
            }
        else:
            b = buckets[b_time]
            b["high"] = max(b["high"], float(h))
            b["low"] = min(b["low"], float(l))
            b["close"] = float(c)
            b["volume"] += vol

    sorted_candles = [buckets[k] for k in sorted(buckets.keys())]
    if len(sorted_candles) > limit:
        sorted_candles = sorted_candles[-limit:]
    return sorted_candles


def fetch_twelvedata_klines(
    symbol: str,
    timeframe: str = "1h",
    api_key: Optional[str] = None,
    limit: int = 500,
    end_date_str: Optional[str] = None,
) -> List[Dict[str, Any]]:
    clean_symbol = normalize_forex_symbol(symbol)
    interval = TWELVEDATA_INTERVAL_MAP.get(timeframe.lower(), "1h")
    key = resolve_twelvedata_api_key(api_key)

    base_params: Dict[str, Any] = {
        "symbol": clean_symbol,
        "interval": interval,
        "apikey": key,
        "outputsize": min(limit, 500),
    }
    if end_date_str and key != "demo":
        base_params["end_date"] = end_date_str

    with httpx.Client(timeout=12.0) as client:
        response = client.get(TWELVEDATA_SERIES_URL, params=base_params)

        # Fallback if end_date caused an issue or if NQ needs QQQ on demo key
        if (response.status_code != 200 or response.json().get("status") == "error") and "end_date" in base_params:
            base_params.pop("end_date", None)
            response = client.get(TWELVEDATA_SERIES_URL, params=base_params)

        if (response.status_code == 401 or response.status_code != 200 or response.json().get("status") == "error") and clean_symbol in ("NQ", "NDX", "NQ=F"):
            fallback_params = {
                "symbol": "QQQ",
                "interval": interval,
                "apikey": key,
                "outputsize": min(limit, 500),
            }
            if end_date_str and key != "demo":
                fallback_params["end_date"] = end_date_str
            fallback_resp = client.get(TWELVEDATA_SERIES_URL, params=fallback_params)
            if fallback_resp.status_code == 200 and fallback_resp.json().get("status") != "error":
                response = fallback_resp
                clean_symbol = "QQQ"

        if response.status_code != 200:
            err_text = response.text
            try:
                err_json = response.json()
                msg = err_json.get("message", "")
                if err_json.get("code") == 404 or "symbol" in msg.lower() or "figi" in msg.lower():
                    raise ValueError(f"Символ '{symbol}' не знайдено або він не підтримується провайдером Twelve Data. Використовуйте перевірені активи: EURUSD, NQ, BTCUSDT.")
                if err_json.get("code") == 401 or "demo" in msg.lower():
                    raise ValueError(f"Для активу '{symbol}' потрібен власний API ключ Twelve Data (демо-ключ не підтримує цей символ).")
            except ValueError:
                raise
            except Exception:
                pass
            raise ValueError(f"Twelve Data API HTTP error {response.status_code}: {err_text}")

        data = response.json()
        if data.get("status") == "error" or "values" not in data:
            message = data.get("message", "Unknown Twelve Data error. Check your API key and symbol.")
            raise ValueError(f"Twelve Data: {message}")

        raw_values = data.get("values", [])

    candles = []
    for row in reversed(raw_values):
        dt_str = row["datetime"]
        try:
            if len(dt_str) == 10:
                dt = datetime.strptime(dt_str, "%Y-%m-%d").replace(tzinfo=timezone.utc)
            else:
                dt = datetime.strptime(dt_str, "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
            timestamp_sec = int(dt.timestamp())
        except Exception:
            continue

        candles.append({
            "time": timestamp_sec,
            "open": float(row["open"]),
            "high": float(row["high"]),
            "low": float(row["low"]),
            "close": float(row["close"]),
            "volume": float(row.get("volume", 0.0) or 0.0),
        })
    return candles


def get_market_klines(
    symbol: str,
    timeframe: str = "1h",
    api_key: Optional[str] = None,
    limit: int = 500,
    target_date: Optional[str] = None,
    target_time: Optional[str] = None,
    force_refresh: bool = False,
) -> Dict[str, Any]:
    """
    Auto-detects data provider, resolves optional historical trade date window,
    checks local SQLite cache (market_cache.db), and retrieves OHLCV candlestick data.
    """
    clean_sym = symbol.strip().upper()
    if not clean_sym:
        raise ValueError("Symbol cannot be empty.")

    resolved_key = resolve_twelvedata_api_key(api_key)
    has_custom_key = bool(resolved_key and resolved_key.lower() != "demo")

    hist_win = compute_historical_window_utc(target_date, target_time, timeframe, limit=limit)
    window_tag = hist_win["window_tag"] if hist_win else "live"
    ttl_seconds = 7 * 86400 if hist_win else 60  # 7 days for historical trade windows, 60s for live market

    cache_key = f"{clean_sym}:{timeframe.lower()}:{limit}:{window_tag}"
    if not force_refresh:
        cached = get_cached_klines(cache_key)
        if cached:
            return cached

    start_ms = hist_win["start_ms"] if hist_win else None
    end_ms = hist_win["end_ms"] if hist_win else None
    end_date_str = hist_win["end_date_str"] if hist_win else None

    if is_crypto_symbol(clean_sym):
        source = "binance"
        candles = fetch_binance_klines(clean_sym, timeframe, limit=limit, start_ms=start_ms, end_ms=end_ms)
    elif resolve_yahoo_ticker(clean_sym) and not has_custom_key:
        y_ticker = resolve_yahoo_ticker(clean_sym)
        try:
            candles = fetch_yahoo_klines(clean_sym, timeframe, limit=limit, start_ms=start_ms, end_ms=end_ms)
            source = f"yahoo ({y_ticker})"
        except Exception as y_err:
            # Fallback for EURUSD -> Binance EURUSDT, XAUUSD -> Binance PAXGUSDT, else Twelve Data
            if clean_sym in ("EURUSD", "EUR/USD"):
                candles = fetch_binance_klines("EURUSDT", timeframe, limit=limit, start_ms=start_ms, end_ms=end_ms)
                source = "binance (EUR/USDT)"
            elif clean_sym in ("XAU", "XAUUSD", "XAU/USD", "GOLD"):
                candles = fetch_binance_klines("PAXGUSDT", timeframe, limit=limit, start_ms=start_ms, end_ms=end_ms)
                source = "binance (PAXG/USDT)"
            else:
                try:
                    candles = fetch_twelvedata_klines(
                        clean_sym, timeframe, api_key=resolved_key, limit=limit, end_date_str=end_date_str
                    )
                    source = "twelvedata"
                except Exception:
                    raise y_err
    else:
        source = "twelvedata"
        try:
            candles = fetch_twelvedata_klines(
                clean_sym, timeframe, api_key=resolved_key, limit=limit, end_date_str=end_date_str
            )
            if len(candles) <= 30 and resolve_yahoo_ticker(clean_sym):
                try:
                    yahoo_candles = fetch_yahoo_klines(
                        clean_sym, timeframe, limit=limit, start_ms=start_ms, end_ms=end_ms
                    )
                    if len(yahoo_candles) > len(candles):
                        candles = yahoo_candles
                        source = f"yahoo ({resolve_yahoo_ticker(clean_sym)})"
                except Exception:
                    pass
        except Exception as e:
            if resolve_yahoo_ticker(clean_sym):
                try:
                    candles = fetch_yahoo_klines(clean_sym, timeframe, limit=limit, start_ms=start_ms, end_ms=end_ms)
                    source = f"yahoo ({resolve_yahoo_ticker(clean_sym)})"
                except Exception:
                    if clean_sym in ("EURUSD", "EUR/USD"):
                        candles = fetch_binance_klines("EURUSDT", timeframe, limit=limit, start_ms=start_ms, end_ms=end_ms)
                        source = "binance (EUR/USDT)"
                    elif clean_sym in ("XAU", "XAUUSD", "XAU/USD", "GOLD"):
                        candles = fetch_binance_klines("PAXGUSDT", timeframe, limit=limit, start_ms=start_ms, end_ms=end_ms)
                        source = "binance (PAXG/USDT)"
                    else:
                        raise e
            elif "demo" in str(e).lower() or "api_key" in str(e).lower():
                try:
                    candles = fetch_binance_klines(clean_sym, timeframe, limit=limit, start_ms=start_ms, end_ms=end_ms)
                    source = "binance"
                except Exception:
                    raise e
            else:
                raise e

    set_cached_klines(cache_key, clean_sym, timeframe, source, candles, ttl_seconds)

    return {
        "symbol": clean_sym,
        "timeframe": timeframe,
        "source": source,
        "window": window_tag,
        "candles_count": len(candles),
        "candles": candles,
        "cached": False,
    }


def audit_post_exit_behavior(
    symbol: str,
    direction: str = "Long",
    entry_price: Optional[float] = None,
    sl_price: Optional[float] = None,
    tp_price: Optional[float] = None,
    exit_date: Optional[str] = None,
    exit_time: Optional[str] = None,
    planned_rr: Optional[float] = None,
    result: Optional[str] = None,
    exit_reason: Optional[str] = None,
    api_key: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Evaluates market price action for 2 hours immediately following position exit.
    Determines whether a BE stop or Stop Loss was:
    - Premature / Bad BE (price reached TP afterwards)
    - Stop Hunt / Bad entry (price dipped past SL then rallied to TP)
    - Valid exit / Capital protected (market plunged further against the trade)
    """
    resolved_key = resolve_twelvedata_api_key(api_key)
    has_custom_key = bool(resolved_key and resolved_key.lower() != "demo")

    clean_sym = symbol.strip().upper()
    if clean_sym in ("BTCUSD", "BTC"):
        clean_sym = "BTCUSDT"

    candles = []
    start_ms = None
    end_ms = None
    end_date_str = None

    if exit_date and exit_time:
        try:
            dt_str = f"{exit_date.strip()} {exit_time.strip()[:5]}"
            local_dt = datetime.strptime(dt_str, "%Y-%m-%d %H:%M").replace(tzinfo=ZoneInfo("Europe/Kyiv"))
            utc_dt = local_dt.astimezone(timezone.utc)
            now_utc = datetime.now(timezone.utc)

            if utc_dt <= now_utc:
                start_ms = int(utc_dt.timestamp() * 1000)
                end_target = min(utc_dt + timedelta(hours=2), now_utc)
                end_ms = int(end_target.timestamp() * 1000)
                end_date_str = end_target.strftime("%Y-%m-%d %H:%M:%S")
        except Exception:
            pass

    if is_crypto_symbol(clean_sym):
        try:
            candles = fetch_binance_klines(clean_sym, "5m", limit=28, start_ms=start_ms, end_ms=end_ms)
        except Exception:
            candles = []
        if not candles:
            try:
                candles = fetch_binance_klines(clean_sym, "5m", limit=24)
            except Exception:
                candles = []
    elif resolve_yahoo_ticker(clean_sym) and not has_custom_key:
        try:
            candles = fetch_yahoo_klines(clean_sym, "5m", limit=28, start_ms=start_ms, end_ms=end_ms)
        except Exception:
            candles = []
        if not candles:
            try:
                candles = fetch_yahoo_klines(clean_sym, "5m", limit=24)
            except Exception:
                candles = []
    else:
        try:
            candles = fetch_twelvedata_klines(
                clean_sym, "5m", api_key=resolved_key, limit=24, end_date_str=end_date_str
            )
        except Exception:
            candles = []
        if not candles and resolve_yahoo_ticker(clean_sym):
            try:
                candles = fetch_yahoo_klines(clean_sym, "5m", limit=28, start_ms=start_ms, end_ms=end_ms)
            except Exception:
                candles = []

    if not candles:
        return {
            "status": "no_data",
            "symbol": clean_sym,
            "classification": "NO_DATA",
            "status_level": "neutral",
            "badge_text": "НЕМАЄ ДАНИХ",
            "headline": "Не вдалося завантажити свічкові дані за період виходу.",
            "recommendation": "Перевірте інтернет-з'єднання або ключ Twelve Data.",
            "candles_count": 0,
            "candles": [],
        }

    is_long = direction.upper() in ("LONG", "BUY")
    highest_price = max(c["high"] for c in candles)
    lowest_price = min(c["low"] for c in candles)
    latest_price = candles[-1]["close"]

    risk_dist = abs(entry_price - sl_price) if (entry_price and sl_price) else 0.0
    if not tp_price and entry_price and risk_dist > 0 and planned_rr:
        tp_price = entry_price + (risk_dist * planned_rr) if is_long else entry_price - (risk_dist * planned_rr)

    if is_long:
        favorable_distance = (highest_price - entry_price) if entry_price else 0.0
        adverse_distance = (entry_price - lowest_price) if entry_price else 0.0
        reached_tp = (highest_price >= tp_price) if tp_price else False
    else:
        favorable_distance = (entry_price - lowest_price) if entry_price else 0.0
        adverse_distance = (highest_price - entry_price) if entry_price else 0.0
        reached_tp = (lowest_price <= tp_price) if tp_price else False

    favorable_r = round(favorable_distance / risk_dist, 2) if risk_dist > 0 else 0.0
    adverse_r = round(adverse_distance / risk_dist, 2) if risk_dist > 0 else 0.0

    is_be = (result in ("BE", "Breakeven")) or (exit_reason in ("Break-even Stop", "BE Stop"))
    is_loss = (result in ("Loss", "Lose", "Stop")) or (exit_reason in ("Stop Loss", "SL"))

    if is_be:
        if reached_tp or favorable_r >= (planned_rr or 2.0):
            classification = "BAD_BE"
            status_level = "danger"
            badge_text = "ПОГАНИЙ БУ (Bad BE)"
            headline = f"Ціна вибила БУ і дійшла до Take Profit (втрачено +{favorable_r}R)"
            recommendation = "Передчасне переведення в безубиток. Позиція не мала достатнього запасу для ринкового дихання."
        elif favorable_r < 0.6 and adverse_r >= 1.0:
            classification = "GOOD_BE"
            status_level = "success"
            badge_text = "ВИПРАВДАНИЙ БУ"
            headline = f"Ціна розвернулася проти позиції (-{adverse_r}R). Безубиток захистив результат."
            recommendation = "Грамотний супровід і своєчасний захист прибутку."
        else:
            classification = "NEUTRAL_BE"
            status_level = "info"
            badge_text = "НЕЙТРАЛЬНИЙ БУ"
            headline = f"Ціна консолідувалася в діапазоні (макс. рух {favorable_r}R)."
            recommendation = "Рух видихнувся, вихід без суттєвих втрат чи упущеної вигоди."
    elif is_loss:
        if reached_tp or favorable_r >= (planned_rr or 2.0):
            classification = "STOP_HUNT"
            status_level = "danger"
            badge_text = "ЗНЯТТЯ СТОПУ / ПОМИЛКА ВХОДУ"
            headline = f"Ціна зняла Stop Loss і розвернулася точно до тейку (+{favorable_r}R рух)"
            recommendation = "Вхід був передчасним (перед зняттям ліквідності) або рівень стопу розташовано занадто близько."
        elif adverse_r >= 1.5:
            classification = "VALID_STOP"
            status_level = "success"
            badge_text = "ЗАХИСНИЙ СТОП"
            headline = f"Ринок продовжив стрімкий рух проти вас (-{adverse_r}R). Стоп врятував капітал."
            recommendation = "Відмінне дотримання ризик-менеджменту."
        else:
            classification = "NORMAL_LOSS"
            status_level = "neutral"
            badge_text = "ЗВИЧАЙНИЙ СТОП"
            headline = f"Стандартний стоп за планом (рух проти позиції -{adverse_r}R)."
            recommendation = "Втрата в межах нормальної системної ймовірності."
    else:
        classification = "STANDARD_EXECUTION"
        status_level = "success" if result == "Win" else "info"
        badge_text = "СТАНДАРТНИЙ ВИХІД"
        headline = f"Максимальний сприятливий рух після виходу: +{favorable_r}R"
        recommendation = "Позиція відпрацьована за торговим планом."

    return {
        "status": "success",
        "symbol": clean_sym,
        "direction": direction,
        "classification": classification,
        "status_level": status_level,
        "badge_text": badge_text,
        "headline": headline,
        "recommendation": recommendation,
        "favorable_r": favorable_r,
        "adverse_r": adverse_r,
        "highest_price": highest_price,
        "lowest_price": lowest_price,
        "latest_price": latest_price,
        "candles_count": len(candles),
        "candles": candles,
    }

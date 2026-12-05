import time
import logging
from abc import ABC, abstractmethod
from datetime import datetime, timezone, timedelta
from typing import List, Dict, Any, Optional, Tuple
from pydantic import BaseModel
import httpx

logger = logging.getLogger("market_data_provider")
logger.setLevel(logging.INFO)


class Candle(BaseModel):
    time: int  # UTC unix timestamp in seconds
    open: float
    high: float
    low: float
    close: float
    volume: float = 0.0

    @property
    def datetime_utc(self) -> datetime:
        return datetime.fromtimestamp(self.time, tz=timezone.utc)


class MarketDataResult(BaseModel):
    candles: List[Candle]
    provider: str
    symbol: str
    interval: str
    is_complete: bool
    gaps_detected: int = 0
    warning: Optional[str] = None


class BaseMarketDataProvider(ABC):
    @abstractmethod
    def fetch_candles(
        self,
        symbol: str,
        interval: str,
        start_dt: datetime,
        end_dt: datetime
    ) -> MarketDataResult:
        pass


class BinanceMarketDataProvider(BaseMarketDataProvider):
    """
    Binance Spot Market Data Provider for BTCUSDT 1m.
    Uses Binance Vision / Public Spot REST API without requiring credentials.
    """
    ENDPOINTS = [
        "https://data-api.binance.vision/api/v3/klines",
        "https://api.binance.com/api/v3/klines",
    ]

    def __init__(self, cache_ttl_seconds: int = 3600):
        self.cache_ttl_seconds = cache_ttl_seconds
        # In-memory cache: (symbol, interval, start_ms, end_ms) -> (timestamp_cached, MarketDataResult)
        self._cache: Dict[Tuple[str, str, int, int], Tuple[float, MarketDataResult]] = {}

    def normalize_symbol(self, raw_symbol: str) -> str:
        s = raw_symbol.upper().replace("/", "").replace("-", "").replace("_", "").strip()
        if s in ("BTC", "BTCUSD", "XBTUSD", "BTCUSDT"):
            return "BTCUSDT"
        return s

    def fetch_candles(
        self,
        symbol: str,
        interval: str = "1m",
        start_dt: Optional[datetime] = None,
        end_dt: Optional[datetime] = None,
        mock_candles: Optional[List[Candle]] = None
    ) -> MarketDataResult:
        if mock_candles is not None:
            return MarketDataResult(
                candles=mock_candles,
                provider="binance_spot",
                symbol=symbol,
                interval=interval,
                is_complete=True,
                gaps_detected=0
            )

        norm_symbol = self.normalize_symbol(symbol)
        now_utc = datetime.now(timezone.utc)

        if start_dt is None:
            start_dt = now_utc - timedelta(hours=4)
        if end_dt is None:
            end_dt = start_dt + timedelta(hours=4)

        # Enforce UTC timezone
        if start_dt.tzinfo is None:
            start_dt = start_dt.replace(tzinfo=timezone.utc)
        if end_dt.tzinfo is None:
            end_dt = end_dt.replace(tzinfo=timezone.utc)

        # Do not fetch into the future
        if end_dt > now_utc:
            end_dt = now_utc

        start_ms = int(start_dt.timestamp() * 1000)
        end_ms = int(end_dt.timestamp() * 1000)

        cache_key = (norm_symbol, interval, start_ms, end_ms)
        if cache_key in self._cache:
            cached_time, cached_res = self._cache[cache_key]
            if time.time() - cached_time < self.cache_ttl_seconds:
                return cached_res

        # Fetch from Binance API
        raw_candles: List[List[Any]] = []
        last_error = None

        for endpoint in self.ENDPOINTS:
            try:
                with httpx.Client(timeout=8.0) as client:
                    resp = client.get(
                        endpoint,
                        params={
                            "symbol": norm_symbol,
                            "interval": interval,
                            "startTime": start_ms,
                            "endTime": end_ms,
                            "limit": 1000,
                        }
                    )
                    if resp.status_code == 200:
                        raw_candles = resp.json()
                        break
                    elif resp.status_code == 429:
                        logger.warning(f"Binance rate limit (429) hit on {endpoint}")
                        time.sleep(1.0)
                        continue
                    else:
                        last_error = f"HTTP {resp.status_code}: {resp.text[:100]}"
            except Exception as e:
                last_error = str(e)
                logger.warning(f"Binance fetch error on {endpoint}: {e}")

        if not raw_candles and last_error:
            raise RuntimeError(f"Failed to fetch market data from Binance: {last_error}")

        candles: List[Candle] = []
        for c in raw_candles:
            open_time_ms = int(c[0])
            close_time_ms = int(c[6])

            # Exclude incomplete candles (if close time is in the future)
            if close_time_ms > int(now_utc.timestamp() * 1000):
                continue

            candles.append(
                Candle(
                    time=int(open_time_ms / 1000),
                    open=float(c[1]),
                    high=float(c[2]),
                    low=float(c[3]),
                    close=float(c[4]),
                    volume=float(c[5]),
                )
            )

        # Sort strictly by time
        candles.sort(key=lambda x: x.time)

        # Check sequence & gap detection
        gaps_detected = 0
        expected_step = 60 if interval == "1m" else 60
        for i in range(1, len(candles)):
            diff = candles[i].time - candles[i - 1].time
            if diff > expected_step:
                gaps_detected += (diff // expected_step) - 1

        # Check completeness of 4h window: 4 hours = 240 minutes
        # We allow a small tolerance (e.g. 235+ candles) if window recently completed
        is_complete = len(candles) >= 235 and gaps_detected <= 5

        warning = None
        if gaps_detected > 0:
            warning = f"Виявлено {gaps_detected} пропусків хвилинних свічок у 4-годинному вікні."

        result = MarketDataResult(
            candles=candles,
            provider="binance_spot",
            symbol=norm_symbol,
            interval=interval,
            is_complete=is_complete,
            gaps_detected=gaps_detected,
            warning=warning
        )

        self._cache[cache_key] = (time.time(), result)
        return result

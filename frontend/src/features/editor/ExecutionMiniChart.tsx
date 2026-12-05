import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import {
  createChart,
  ColorType,
  LineStyle,
  CandlestickSeries,
} from 'lightweight-charts';
import type {
  IChartApi,
  ISeriesApi,
  IPriceLine,
  CandlestickData,
  Time,
} from 'lightweight-charts';
import {
  TrendingUp,
  RefreshCw,
  MoveVertical,
  Target,
  Sparkles,
  X,
  Compass,
  Camera,
  Check,
  Layers,
  Magnet,
  Lock,
  Unlock,
  PlusCircle,
  Trash2,
  Crosshair,
} from 'lucide-react';
import { formatUnixSecToKyivDateTime, parseKyivDateTimeToUnixSec } from '../../utils/dateTime';
import {
  getSymbolPrecision,
  MINI_TIMEFRAMES,
} from './chart/chartTypes';
import type {
  KlineResponseItem,
  PostExitAuditResult,
  ExecutionMiniChartProps,
  DragTargetType,
} from './chart/chartTypes';
import { PostExitAuditBanner } from './chart/PostExitAuditBanner';
import { TradingViewPositionBox } from './chart/TradingViewPositionBox';

export { getSymbolPrecision };

export const ExecutionMiniChart: React.FC<ExecutionMiniChartProps> = ({
  executionId,
  symbol = 'BTCUSDT',
  direction,
  actualRiskPct,
  plannedRr,
  targetPct,
  initialEntryPrice,
  initialSlPrice,
  initialTpPrice,
  savedAuditJson,
  entryDate,
  entryTime,
  exitDate,
  exitTime,
  result,
  exitReason,
  chartHeight,
  isSplitView = false,
  onPriceLevelsChange,
  onAuditSaved,
  onPlannedRrChange,
  onEntryTimeChange,
  onClose,
  onSaveScreenshot,
}) => {
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);

  const entryLineRef = useRef<IPriceLine | null>(null);
  const slLineRef = useRef<IPriceLine | null>(null);
  const tpLineRef = useRef<IPriceLine | null>(null);

  const [timeframe, setTimeframe] = useState<string>('5m');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastPrice, setLastPrice] = useState<number | null>(null);
  const [isHistoricalWindow, setIsHistoricalWindow] = useState<boolean>(false);

  // Position tool view mode & placement helpers
  const [displayMode, setDisplayMode] = useState<'box' | 'lines'>('box');
  const [isMagnetEnabled, setIsMagnetEnabled] = useState<boolean>(true);
  const isMagnetEnabledRef = useRef<boolean>(true);
  useEffect(() => {
    isMagnetEnabledRef.current = isMagnetEnabled;
  }, [isMagnetEnabled]);

  const [isRrLocked, setIsRrLocked] = useState<boolean>(false);
  const isRrLockedRef = useRef<boolean>(false);
  useEffect(() => {
    isRrLockedRef.current = isRrLocked;
  }, [isRrLocked]);

  // Interactive Click-to-Place Position Mode (armed via Toolbar button)
  const [isPlacingPosition, setIsPlacingPosition] = useState<boolean>(false);
  const isPlacingPositionRef = useRef<boolean>(false);
  useEffect(() => {
    isPlacingPositionRef.current = isPlacingPosition;
  }, [isPlacingPosition]);

  useEffect(() => {
    if (!isPlacingPosition) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setIsPlacingPosition(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPlacingPosition]);

  const [snappedOhlcLabel, setSnappedOhlcLabel] = useState<string | null>(null);

  // Price levels
  const [entryPrice, setEntryPrice] = useState<number>(
    initialEntryPrice && initialEntryPrice > 0 ? initialEntryPrice : 0
  );
  const [slPrice, setSlPrice] = useState<number>(
    initialSlPrice && initialSlPrice > 0 ? initialSlPrice : 0
  );
  const [tpPrice, setTpPrice] = useState<number>(
    initialTpPrice && initialTpPrice > 0 ? initialTpPrice : 0
  );

  const entryPriceRef = useRef(entryPrice);
  useEffect(() => {
    entryPriceRef.current = entryPrice;
  }, [entryPrice]);

  const slPriceRef = useRef(slPrice);
  useEffect(() => {
    slPriceRef.current = slPrice;
  }, [slPrice]);

  const tpPriceRef = useRef(tpPrice);
  useEffect(() => {
    tpPriceRef.current = tpPrice;
  }, [tpPrice]);

  // Sync state if initial props change asynchronously (e.g. trade loaded from API)
  // NEVER overwrite while user is actively dragging!
  useEffect(() => {
    if (draggingLineRef.current) return;
    if (initialEntryPrice && initialEntryPrice > 0) {
      setEntryPrice(initialEntryPrice);
    }
  }, [initialEntryPrice]);

  useEffect(() => {
    if (draggingLineRef.current) return;
    if (initialSlPrice && initialSlPrice > 0) {
      setSlPrice(initialSlPrice);
    }
  }, [initialSlPrice]);

  useEffect(() => {
    if (draggingLineRef.current) return;
    if (initialTpPrice && initialTpPrice > 0) {
      setTpPrice(initialTpPrice);
    }
  }, [initialTpPrice]);

  // Stable refs for props to prevent fetch loops and re-render thrashing
  const directionRef = useRef(direction);
  useEffect(() => {
    directionRef.current = direction;
  }, [direction]);

  const plannedRrRef = useRef(plannedRr);
  useEffect(() => {
    plannedRrRef.current = plannedRr;
  }, [plannedRr]);

  const targetPctRef = useRef(targetPct);
  useEffect(() => {
    targetPctRef.current = targetPct;
  }, [targetPct]);

  const actualRiskPctRef = useRef(actualRiskPct);
  useEffect(() => {
    actualRiskPctRef.current = actualRiskPct;
  }, [actualRiskPct]);

  const onPriceLevelsChangeRef = useRef(onPriceLevelsChange);
  useEffect(() => {
    onPriceLevelsChangeRef.current = onPriceLevelsChange;
  }, [onPriceLevelsChange]);

  const onPlannedRrChangeRef = useRef(onPlannedRrChange);
  useEffect(() => {
    onPlannedRrChangeRef.current = onPlannedRrChange;
  }, [onPlannedRrChange]);

  const onEntryTimeChangeRef = useRef(onEntryTimeChange);
  useEffect(() => {
    onEntryTimeChangeRef.current = onEntryTimeChange;
  }, [onEntryTimeChange]);

  const entryDateRef = useRef(entryDate);
  useEffect(() => {
    entryDateRef.current = entryDate;
  }, [entryDate]);

  const entryTimeRef = useRef(entryTime);
  useEffect(() => {
    entryTimeRef.current = entryTime;
  }, [entryTime]);

  const candleListRef = useRef<KlineResponseItem[]>([]);
  const [boxStartTime, setBoxStartTime] = useState<number | null>(null);
  const boxStartTimeRef = useRef<number | null>(null);
  const [, setBoxEndTime] = useState<number | null>(null);
  const boxEndTimeRef = useRef<number | null>(null);
  const [boxCoords, setBoxCoords] = useState<{ left: number; width: number }>({
    left: 28,
    width: 240,
  });
  const [draggedTimeBadge, setDraggedTimeBadge] = useState<string | null>(null);
  const dragStartYRef = useRef<number | null>(null);

  // Sync box start candle if entryDate or entryTime prop changes from parent
  useEffect(() => {
    if (draggingLineRef.current) return;
    if (entryDate && candleListRef.current.length > 0) {
      const parsedTs = parseKyivDateTimeToUnixSec(entryDate, entryTime);
      if (parsedTs) {
        let closest = candleListRef.current[0];
        let minDiff = Math.abs(closest.time - parsedTs);
        for (let i = 1; i < candleListRef.current.length; i++) {
          const diff = Math.abs(candleListRef.current[i].time - parsedTs);
          if (diff < minDiff) {
            minDiff = diff;
            closest = candleListRef.current[i];
          }
        }
        setBoxStartTime(closest.time);
        boxStartTimeRef.current = closest.time;
        updateLineCoordsRef.current();
      }
    }
  }, [entryDate, entryTime]);

  // Restore saved Twelve Data API key from backend if localStorage was wiped on rebuild
  useEffect(() => {
    const localKey = localStorage.getItem('twelvedata_api_key');
    if (!localKey) {
      fetch('/api/sandbox/settings')
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.twelvedata_api_key) {
            localStorage.setItem('twelvedata_api_key', data.twelvedata_api_key);
          }
        })
        .catch(() => {});
    }
  }, []);

  // Drag & drop state
  const [draggingLine, setDraggingLine] = useState<DragTargetType>(null);
  const [hoveredLine, setHoveredLine] = useState<DragTargetType>(null);
  const draggingLineRef = useRef<DragTargetType>(null);
  const [lineCoords, setLineCoords] = useState<{
    entry: number | null;
    sl: number | null;
    tp: number | null;
  }>({ entry: null, sl: null, tp: null });

  const [screenshotFeedback, setScreenshotFeedback] = useState<string | null>(null);

  // 2-Hour Post-Exit Audit state
  const [auditResult, setAuditResult] = useState<PostExitAuditResult | null>(null);
  const [isAuditing, setIsAuditing] = useState<boolean>(false);
  const [showAuditPanel, setShowAuditPanel] = useState<boolean>(false);

  useEffect(() => {
    if (savedAuditJson && !auditResult) {
      try {
        const parsed = JSON.parse(savedAuditJson);
        if (parsed && parsed.status === 'success') {
          setAuditResult(parsed);
          setShowAuditPanel(true);
        }
      } catch (e) {
        console.warn('Failed to parse cached audit JSON:', e);
      }
    }
  }, [savedAuditJson]);

  const activeSymbol = useMemo(() => {
    const s = (symbol || 'BTCUSDT').trim().toUpperCase();
    if (s === 'BTCUSD' || s === 'BTC') return 'BTCUSDT';
    return s;
  }, [symbol]);

  const formatPrice = useCallback(
    (val: number): string => {
      if (val === undefined || val === null || isNaN(val)) return '0.00';
      const { formatDecimals } = getSymbolPrecision(activeSymbol, val);
      return val.toFixed(formatDecimals);
    },
    [activeSymbol]
  );

  // Update Y-pixel coordinates of price lines & X coordinates of the position box
  const updateLineCoords = useCallback(() => {
    if (!seriesRef.current || !chartContainerRef.current) return;
    const height = chartContainerRef.current.clientHeight || 500;
    const width = chartContainerRef.current.clientWidth || 500;
    const entryY = entryPrice > 0 ? seriesRef.current.priceToCoordinate(entryPrice) : null;
    const slY = slPrice > 0 ? seriesRef.current.priceToCoordinate(slPrice) : null;
    const tpY = tpPrice > 0 ? seriesRef.current.priceToCoordinate(tpPrice) : null;

    const isValidCoord = (y: number | null) =>
      y !== null && !isNaN(y) && y >= -150 && y <= height + 150;

    setLineCoords({
      entry: isValidCoord(entryY) ? entryY : null,
      sl: isValidCoord(slY) ? slY : null,
      tp: isValidCoord(tpY) ? tpY : null,
    });

    if (chartRef.current) {
      let leftX = 28;
      const sTime = boxStartTimeRef.current;
      const eTime = boxEndTimeRef.current;

      if (sTime) {
        const cLeft = chartRef.current.timeScale().timeToCoordinate(sTime as Time);
        if (cLeft !== null && !isNaN(cLeft)) {
          leftX = Math.max(8, cLeft);
        } else {
          const sIdx = candleListRef.current.findIndex((c) => c.time === sTime);
          if (sIdx !== -1) {
            const lCoord = chartRef.current.timeScale().logicalToCoordinate(sIdx as any);
            if (lCoord !== null && !isNaN(lCoord)) {
              leftX = Math.max(8, lCoord);
            }
          }
        }
      }

      let widthPx = 190;
      const maxAllowedWidth = Math.max(80, width - leftX - 62);
      if (eTime) {
        let rightX = leftX + 190;
        const cRight = chartRef.current.timeScale().timeToCoordinate(eTime as Time);
        if (cRight !== null && !isNaN(cRight)) {
          rightX = Math.max(leftX + 135, cRight);
        } else {
          const eIdx = candleListRef.current.findIndex((c) => c.time === eTime);
          if (eIdx !== -1) {
            const lCoord = chartRef.current.timeScale().logicalToCoordinate(eIdx as any);
            if (lCoord !== null && !isNaN(lCoord)) {
              rightX = Math.max(leftX + 135, lCoord);
            }
          }
        }
        widthPx = Math.max(90, Math.min(maxAllowedWidth, rightX - leftX));
      } else {
        widthPx = Math.max(110, Math.min(maxAllowedWidth, 190));
      }

      setBoxCoords({ left: leftX, width: widthPx });
    }
  }, [entryPrice, slPrice, tpPrice]);

  const updateLineCoordsRef = useRef(updateLineCoords);
  useEffect(() => {
    updateLineCoordsRef.current = updateLineCoords;
  }, [updateLineCoords]);

  const boxGeometry = useMemo(() => {
    const { entry, sl, tp } = lineCoords;
    if (entry === null || sl === null || tp === null) return null;

    const targetTop = Math.min(entry, tp);
    const targetHeight = Math.max(Math.abs(entry - tp), 4);
    const stopTop = Math.min(entry, sl);
    const stopHeight = Math.max(Math.abs(entry - sl), 4);

    const targetDelta = entryPrice > 0 ? Math.abs(tpPrice - entryPrice) : 0;
    const stopDelta = entryPrice > 0 ? Math.abs(slPrice - entryPrice) : 0;
    const targetPctCalc = entryPrice > 0 ? ((targetDelta / entryPrice) * 100).toFixed(2) : '0.00';
    const stopPctCalc = entryPrice > 0 ? ((stopDelta / entryPrice) * 100).toFixed(2) : '0.00';

    return {
      targetTop,
      targetHeight,
      stopTop,
      stopHeight,
      entryY: entry,
      targetY: tp,
      stopY: sl,
      targetDelta,
      stopDelta,
      targetPctCalc,
      stopPctCalc,
    };
  }, [lineCoords, entryPrice, slPrice, tpPrice]);

  const handleApplyPresetRr = useCallback(
    (presetRr: number) => {
      if (entryPrice <= 0 || slPrice <= 0) return;
      const risk = Math.abs(entryPrice - slPrice);
      if (risk <= 0) return;
      const newTp =
        direction === 'Long' ? entryPrice + risk * presetRr : entryPrice - risk * presetRr;
      const { formatDecimals } = getSymbolPrecision(activeSymbol, newTp);
      const roundedTp = Number(newTp.toFixed(formatDecimals));
      setTpPrice(roundedTp);
    },
    [entryPrice, slPrice, direction, activeSymbol]
  );

  const handleClearPosition = useCallback(() => {
    setIsPlacingPosition(false);
    setEntryPrice(0);
    setSlPrice(0);
    setTpPrice(0);
    onPriceLevelsChangeRef.current?.(
      0,
      0,
      0,
      plannedRrRef.current || 0,
      targetPctRef.current || 0
    );
  }, []);

  // Place Position Box at a clicked candle & price coordinate
  const placePositionAtClientCoord = useCallback(
    (clientX: number, clientY: number) => {
      if (!chartRef.current || !seriesRef.current || !chartContainerRef.current) return;
      if (candleListRef.current.length === 0) return;

      const logical = chartRef.current.timeScale().coordinateToLogical(clientX);
      if (logical === null || logical === undefined) return;

      const barIndex = Math.max(
        0,
        Math.min(candleListRef.current.length - 1, Math.round(logical))
      );
      const candle = candleListRef.current[barIndex];
      if (!candle) return;

      const { formatDecimals, minMove } = getSymbolPrecision(activeSymbol, candle.close);
      const clickedPrice = seriesRef.current.coordinateToPrice(clientY) || candle.close;

      // Snap to closest OHLC of that candle if Magnet is active and within 12px, otherwise use clickedPrice
      let newEntry = clickedPrice;
      if (isMagnetEnabledRef.current) {
        const candidates = [candle.open, candle.high, candle.low, candle.close];
        let best = clickedPrice;
        let minPx = 13;
        for (const c of candidates) {
          const cy = seriesRef.current.priceToCoordinate(c);
          if (cy !== null && !isNaN(cy)) {
            const pxDist = Math.abs(cy - clientY);
            if (pxDist < minPx) {
              minPx = pxDist;
              best = c;
            }
          }
        }
        newEntry = best;
      }
      const roundedEntry = Number(newEntry.toFixed(formatDecimals));

      // Compute proportional Stop Loss from visible chart price range + local 5-bar swing
      const winStart = Math.max(0, barIndex - 25);
      const winEnd = Math.min(candleListRef.current.length, barIndex + 15);
      const visibleBars = candleListRef.current.slice(winStart, winEnd);
      const visHigh = Math.max(...visibleBars.map((b) => b.high));
      const visLow = Math.min(...visibleBars.map((b) => b.low));
      const visRange = Math.max(visHigh - visLow, minMove * 20, roundedEntry * 0.0012);

      const lookbackStart = Math.max(0, barIndex - 4);
      const recentBars = candleListRef.current.slice(lookbackStart, barIndex + 1);
      const localLow = Math.min(...recentBars.map((b) => b.low));
      const localHigh = Math.max(...recentBars.map((b) => b.high));

      const currentDir = directionRef.current;
      const rawSwingDist =
        currentDir === 'Long'
          ? Math.max(0, roundedEntry - localLow) + visRange * 0.03
          : Math.max(0, localHigh - roundedEntry) + visRange * 0.03;

      const clampedRiskDist = Math.max(
        visRange * 0.14,
        Math.min(visRange * 0.28, rawSwingDist || visRange * 0.18)
      );

      const rawSl =
        currentDir === 'Long'
          ? roundedEntry - clampedRiskDist
          : roundedEntry + clampedRiskDist;
      const roundedSl = Number(rawSl.toFixed(formatDecimals));

      const riskDist = Math.max(minMove, Math.abs(roundedEntry - roundedSl));
      const targetRr =
        plannedRrRef.current && plannedRrRef.current > 0 ? plannedRrRef.current : 2.0;
      const rawTp =
        currentDir === 'Long'
          ? roundedEntry + riskDist * targetRr
          : roundedEntry - riskDist * targetRr;
      const roundedTp = Number(rawTp.toFixed(formatDecimals));

      // Update start time & end time (leave eTime null if near right edge so box extends into rightOffset)
      setBoxStartTime(candle.time);
      boxStartTimeRef.current = candle.time;
      if (barIndex + 14 < candleListRef.current.length) {
        const endIdx = Math.min(candleListRef.current.length - 1, barIndex + 18);
        setBoxEndTime(candleListRef.current[endIdx].time);
        boxEndTimeRef.current = candleListRef.current[endIdx].time;
      } else {
        setBoxEndTime(null);
        boxEndTimeRef.current = null;
      }

      const { date, time } = formatUnixSecToKyivDateTime(candle.time);
      onEntryTimeChangeRef.current?.(date, time);

      setEntryPrice(roundedEntry);
      setSlPrice(roundedSl);
      setTpPrice(roundedTp);
      setIsPlacingPosition(false);

      const targetP =
        actualRiskPctRef.current > 0
          ? Number((actualRiskPctRef.current * targetRr).toFixed(2))
          : targetPctRef.current || 0;
      onPriceLevelsChangeRef.current?.(
        roundedEntry,
        roundedSl,
        roundedTp,
        targetRr,
        targetP
      );
      setTimeout(() => updateLineCoordsRef.current(), 30);
    },
    [activeSymbol]
  );

  // Double-Click on any candle to place the position immediately on that candle!
  const handleContainerDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!chartContainerRef.current) return;
      const rect = chartContainerRef.current.getBoundingClientRect();
      placePositionAtClientCoord(e.clientX - rect.left, e.clientY - rect.top);
    },
    [placePositionAtClientCoord]
  );

  const handleTakeScreenshot = useCallback(() => {
    if (!chartRef.current) return;
    try {
      const canvas = chartRef.current.takeScreenshot();
      if (!canvas) return;
      const dataUrl = canvas.toDataURL('image/png');

      if (onSaveScreenshot) {
        onSaveScreenshot(dataUrl);
        setScreenshotFeedback('Прикріплено до угоди!');
      } else {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `chart_${activeSymbol}_${direction}_${Date.now()}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setScreenshotFeedback('Збережено PNG!');
      }

      setTimeout(() => {
        setScreenshotFeedback(null);
      }, 3000);
    } catch (e) {
      console.warn('Screenshot capture failed:', e);
    }
  }, [activeSymbol, direction, onSaveScreenshot]);

  // Initialize Lightweight Chart
  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#090a0d' },
        textColor: '#94a3b8',
        fontSize: 10,
      },
      grid: {
        vertLines: { color: 'rgba(30, 41, 59, 0.25)', style: LineStyle.Dotted },
        horzLines: { color: 'rgba(30, 41, 59, 0.25)', style: LineStyle.Dotted },
      },
      crosshair: {
        vertLine: { color: '#64748b', width: 1, style: LineStyle.Dashed },
        horzLine: { color: '#64748b', width: 1, style: LineStyle.Dashed },
      },
      rightPriceScale: {
        borderColor: '#1e293b',
        scaleMargins: { top: 0.22, bottom: 0.22 },
        autoScale: true,
      },
      timeScale: {
        borderColor: '#1e293b',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 18,
        barSpacing: 9,
        minBarSpacing: 3,
      },
    });

    const candlestickSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#089981',
      downColor: '#f23645',
      borderVisible: true,
      borderUpColor: '#089981',
      borderDownColor: '#f23645',
      wickUpColor: '#089981',
      wickDownColor: '#f23645',
    });

    chartRef.current = chart;
    seriesRef.current = candlestickSeries;

    const onRangeChanged = () => {
      updateLineCoordsRef.current();
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(onRangeChanged);

    const handleResize = () => {
      if (chartContainerRef.current && chart) {
        chart.applyOptions({
          width: chartContainerRef.current.clientWidth,
          height: chartContainerRef.current.clientHeight || 270,
        });
        updateLineCoordsRef.current();
      }
    };

    const resizeObserver = new ResizeObserver(() => handleResize());
    resizeObserver.observe(chartContainerRef.current);
    handleResize();

    return () => {
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRangeChanged);
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      entryLineRef.current = null;
      slLineRef.current = null;
      tpLineRef.current = null;
    };
  }, []);

  // Fetch Candles (with Historical Trade Window & SQLite Cache support)
  const fetchCandles = useCallback(
    async (sym = activeSymbol, tf = timeframe, forceRefresh = false) => {
      if (!sym) return;
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const apiKey = localStorage.getItem('twelvedata_api_key') || '';
        const params = new URLSearchParams({
          symbol: sym,
          timeframe: tf,
          limit: '150',
        });
        if (apiKey.trim()) {
          params.append('api_key', apiKey.trim());
        }
        if (entryDateRef.current) {
          params.append('target_date', entryDateRef.current);
        }
        if (entryTimeRef.current) {
          params.append('target_time', entryTimeRef.current);
        }
        if (forceRefresh) {
          params.append('force_refresh', 'true');
        }

        const res = await fetch(`/api/sandbox/klines?${params.toString()}`);
        if (!res.ok) {
          const errorData = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
          throw new Error(errorData.detail || `Server error: ${res.status}`);
        }

        const json = await res.json();
        const candleList: KlineResponseItem[] = json.candles || json.data || [];
        setIsHistoricalWindow(Boolean(json.window && json.window !== 'live'));

        if (candleList.length > 0 && seriesRef.current) {
          candleListRef.current = candleList;
          const latest = candleList[candleList.length - 1];
          const { precision, minMove } = getSymbolPrecision(
            activeSymbol,
            latest.close
          );

          seriesRef.current.applyOptions({
            priceFormat: {
              type: 'price',
              precision,
              minMove,
            },
          });

          const formattedData: CandlestickData<Time>[] = candleList.map((item) => ({
            time: item.time as Time,
            open: item.open,
            high: item.high,
            low: item.low,
            close: item.close,
          }));

          seriesRef.current.setData(formattedData);

          const totalBars = formattedData.length;
          if (totalBars > 0 && chartRef.current) {
            const visibleCount = Math.min(totalBars, 55);
            chartRef.current.timeScale().setVisibleLogicalRange({
              from: totalBars - visibleCount,
              to: totalBars + 10,
            });
          }

          setLastPrice(latest.close);

          // Anchor start candle if position is placed
          let initialStartCandle: KlineResponseItem | null = null;
          let initialStartIdx = Math.max(0, candleList.length - 25);
          if (entryDateRef.current) {
            const parsedTs = parseKyivDateTimeToUnixSec(entryDateRef.current, entryTimeRef.current);
            if (parsedTs) {
              let closestIdx = 0;
              let minDiff = Math.abs(candleList[0].time - parsedTs);
              for (let i = 1; i < candleList.length; i++) {
                const diff = Math.abs(candleList[i].time - parsedTs);
                if (diff < minDiff) {
                  minDiff = diff;
                  closestIdx = i;
                }
              }
              initialStartCandle = candleList[closestIdx];
              initialStartIdx = closestIdx;
            }
          }
          if (!initialStartCandle) {
            initialStartCandle = candleList[initialStartIdx];
          }
          setBoxStartTime(initialStartCandle.time);
          boxStartTimeRef.current = initialStartCandle.time;

          if (initialStartIdx + 14 < candleList.length) {
            const endIdx = Math.min(candleList.length - 1, initialStartIdx + 18);
            setBoxEndTime(candleList[endIdx].time);
            boxEndTimeRef.current = candleList[endIdx].time;
          } else {
            setBoxEndTime(null);
            boxEndTimeRef.current = null;
          }

          if (json.window && json.window !== 'live' && chartRef.current && totalBars > 0) {
            const fromBar = Math.max(0, initialStartIdx - 15);
            const toBar = Math.min(totalBars + 10, initialStartIdx + 40);
            chartRef.current.timeScale().setVisibleLogicalRange({
              from: fromBar,
              to: toBar,
            });
          }

          const refClose = initialStartCandle ? initialStartCandle.close : latest.close;
          const cMin = Math.min(...candleList.map((c) => c.low));
          const cMax = Math.max(...candleList.map((c) => c.high));
          const cSpan = Math.max(cMax - cMin, refClose * 0.005);
          const isOutOfScale = (p: number) =>
            p <= 0 || p < cMin - cSpan * 2.5 || p > cMax + cSpan * 2.5;

          // Only display the position box if the trade ALREADY has valid saved prices within the visible chart range!
          // Never auto-spawn a position box on chart load — user places it via the "+ Додати позицію" button.
          const candidateEntry =
            initialEntryPrice && initialEntryPrice > 0 ? initialEntryPrice : entryPriceRef.current;
          if (candidateEntry > 0 && !isOutOfScale(candidateEntry)) {
            setEntryPrice(candidateEntry);
            if (initialSlPrice && initialSlPrice > 0 && !isOutOfScale(initialSlPrice)) {
              setSlPrice(initialSlPrice);
            }
            if (initialTpPrice && initialTpPrice > 0 && !isOutOfScale(initialTpPrice)) {
              setTpPrice(initialTpPrice);
            }
          } else {
            setEntryPrice(0);
            setSlPrice(0);
            setTpPrice(0);
          }

          setTimeout(() => {
            updateLineCoordsRef.current();
          }, 100);
        }
      } catch (err: any) {
        setErrorMessage(err.message || 'Помилка завантаження свічок');
      } finally {
        setIsLoading(false);
      }
    },
    [activeSymbol, timeframe]
  );

  useEffect(() => {
    fetchCandles();
  }, [fetchCandles]);

  // Dynamic Price Lines
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;

    if (entryPrice > 0) {
      const isHigh = hoveredLine === 'entry' || draggingLine === 'entry';
      if (entryLineRef.current) {
        entryLineRef.current.applyOptions({
          price: entryPrice,
          title: `ENTRY: ${formatPrice(entryPrice)}`,
          lineWidth: isHigh ? 3 : 2,
        });
      } else {
        entryLineRef.current = series.createPriceLine({
          price: entryPrice,
          color: '#38bdf8',
          lineWidth: isHigh ? 3 : 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: `ENTRY: ${formatPrice(entryPrice)}`,
        });
      }
    } else if (entryLineRef.current) {
      series.removePriceLine(entryLineRef.current);
      entryLineRef.current = null;
    }

    if (slPrice > 0) {
      const isHigh = hoveredLine === 'sl' || draggingLine === 'sl';
      if (slLineRef.current) {
        slLineRef.current.applyOptions({
          price: slPrice,
          title: `SL: ${formatPrice(slPrice)}`,
          lineWidth: isHigh ? 3 : 2,
        });
      } else {
        slLineRef.current = series.createPriceLine({
          price: slPrice,
          color: '#ef4444',
          lineWidth: isHigh ? 3 : 2,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `SL: ${formatPrice(slPrice)}`,
        });
      }
    } else if (slLineRef.current) {
      series.removePriceLine(slLineRef.current);
      slLineRef.current = null;
    }

    if (tpPrice > 0) {
      const isHigh = hoveredLine === 'tp' || draggingLine === 'tp';
      if (tpLineRef.current) {
        tpLineRef.current.applyOptions({
          price: tpPrice,
          title: `TP: ${formatPrice(tpPrice)}`,
          lineWidth: isHigh ? 3 : 2,
        });
      } else {
        tpLineRef.current = series.createPriceLine({
          price: tpPrice,
          color: '#22c55e',
          lineWidth: isHigh ? 3 : 2,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `TP: ${formatPrice(tpPrice)}`,
        });
      }
    } else if (tpLineRef.current) {
      series.removePriceLine(tpLineRef.current);
      tpLineRef.current = null;
    }

    updateLineCoords();
  }, [entryPrice, slPrice, tpPrice, hoveredLine, draggingLine, updateLineCoords, formatPrice]);

  // Real-time Risk / Reward Calculation
  const currentRr = useMemo(() => {
    if (entryPrice <= 0 || slPrice <= 0 || tpPrice <= 0) return null;
    let risk = 0;
    let reward = 0;
    if (direction === 'Long') {
      risk = entryPrice - slPrice;
      reward = tpPrice - entryPrice;
    } else {
      risk = slPrice - entryPrice;
      reward = entryPrice - tpPrice;
    }

    if (risk <= 0 || reward <= 0) return null;
    return Number((reward / risk).toFixed(2));
  }, [entryPrice, slPrice, tpPrice, direction]);

  useEffect(() => {
    if (draggingLineRef.current) return;
    if (currentRr && currentRr > 0 && onPlannedRrChange) {
      const targetP = actualRiskPct > 0 ? Number((actualRiskPct * currentRr).toFixed(2)) : undefined;
      onPlannedRrChange(currentRr, targetP || 0);
    }
  }, [currentRr, actualRiskPct, onPlannedRrChange]);

  useEffect(() => {
    if (draggingLineRef.current) return;
    if (entryPrice > 0 && slPrice > 0 && tpPrice > 0 && onPriceLevelsChange) {
      const rr = currentRr || plannedRr || 0;
      const targetP =
        actualRiskPct > 0 && rr > 0 ? Number((actualRiskPct * rr).toFixed(2)) : targetPct || 0;
      onPriceLevelsChange(entryPrice, slPrice, tpPrice, rr, targetP);
    }
  }, [
    entryPrice,
    slPrice,
    tpPrice,
    currentRr,
    actualRiskPct,
    plannedRr,
    targetPct,
    onPriceLevelsChange,
  ]);

  // Drag Controls
  const startDrag = useCallback((target: Exclude<DragTargetType, null>) => {
    setDraggingLine(target);
    draggingLineRef.current = target;
    dragStartYRef.current = null;
    setSnappedOhlcLabel(null);
    chartRef.current?.applyOptions({ handleScroll: false, handleScale: false });
    chartRef.current?.priceScale('right').applyOptions({ autoScale: false });
  }, []);

  const stopDrag = useCallback(() => {
    if (draggingLineRef.current) {
      const currentTarget = draggingLineRef.current;
      setDraggingLine(null);
      draggingLineRef.current = null;
      dragStartYRef.current = null;
      setSnappedOhlcLabel(null);
      chartRef.current?.applyOptions({ handleScroll: true, handleScale: true });
      chartRef.current?.priceScale('right').applyOptions({ autoScale: true });

      if (currentTarget === 'startTime') {
        const sTime = boxStartTimeRef.current;
        if (sTime) {
          const { date, time } = formatUnixSecToKyivDateTime(sTime);
          onEntryTimeChangeRef.current?.(date, time);
        }
        setDraggedTimeBadge(null);
      }

      setEntryPrice((currEntry) => {
        setSlPrice((currSl) => {
          setTpPrice((currTp) => {
            if (currEntry > 0 && currSl > 0 && currTp > 0) {
              let risk = 0;
              let reward = 0;
              if (direction === 'Long') {
                risk = currEntry - currSl;
                reward = currTp - currEntry;
              } else {
                risk = currSl - currEntry;
                reward = currEntry - currTp;
              }
              const rr =
                risk > 0 && reward > 0 ? Number((reward / risk).toFixed(2)) : plannedRr || 0;
              const targetP =
                actualRiskPct > 0 && rr > 0
                  ? Number((actualRiskPct * rr).toFixed(2))
                  : targetPct || 0;
              onPriceLevelsChangeRef.current?.(currEntry, currSl, currTp, rr, targetP);
              if (rr > 0) onPlannedRrChangeRef.current?.(rr, targetP);
            }
            return currTp;
          });
          return currSl;
        });
        return currEntry;
      });

      updateLineCoords();
    }
  }, [direction, plannedRr, actualRiskPct, targetPct, updateLineCoords]);

  // Helper to snap a price to the hovered candle's OHLC if within pixel tolerance
  const snapPriceToCandleOhlc = useCallback(
    (
      rawPrice: number,
      clientY: number,
      candle: KlineResponseItem | undefined
    ): { price: number; label: string | null } => {
      if (!candle || !seriesRef.current || !isMagnetEnabledRef.current) {
        return { price: rawPrice, label: null };
      }
      const candidates: Array<{ val: number; name: string }> = [
        { val: candle.high, name: 'High' },
        { val: candle.low, name: 'Low' },
        { val: candle.close, name: 'Close' },
        { val: candle.open, name: 'Open' },
      ];
      const SNAP_PX = 7;
      let bestVal = rawPrice;
      let bestLabel: string | null = null;
      let minPxDist = SNAP_PX + 1;

      for (const c of candidates) {
        const cy = seriesRef.current.priceToCoordinate(c.val);
        if (cy !== null && !isNaN(cy)) {
          const dist = Math.abs(cy - clientY);
          if (dist <= SNAP_PX && dist < minPxDist) {
            minPxDist = dist;
            bestVal = c.val;
            bestLabel = c.name;
          }
        }
      }
      return { price: bestVal, label: bestLabel };
    },
    []
  );

  // Window drag move & mouseup
  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (!draggingLineRef.current || !seriesRef.current || !chartContainerRef.current) return;
      e.preventDefault();

      const rect = chartContainerRef.current.getBoundingClientRect();
      const clientX = e.clientX - rect.left;
      const clientY = e.clientY - rect.top;
      const clampedY = Math.max(10, Math.min(rect.height - 10, clientY));

      if (dragStartYRef.current === null) {
        dragStartYRef.current = clampedY;
      }

      const logical = chartRef.current?.timeScale().coordinateToLogical(clientX);
      const hoveredCandle =
        logical !== null && logical !== undefined && candleListRef.current.length > 0
          ? candleListRef.current[
              Math.max(0, Math.min(candleListRef.current.length - 1, Math.round(logical)))
            ]
          : undefined;

      // 1. 2D Entry Handle (startTime): Moves BOTH Horizontally (Candle Time) AND Vertically (Entry Price)!
      if (draggingLineRef.current === 'startTime') {
        if (hoveredCandle) {
          const { date, time } = formatUnixSecToKyivDateTime(hoveredCandle.time);
          setBoxStartTime(hoveredCandle.time);
          boxStartTimeRef.current = hoveredCandle.time;
          setDraggedTimeBadge(`${date} ${time}`);

          const candleCoord = chartRef.current
            ?.timeScale()
            .timeToCoordinate(hoveredCandle.time as Time);
          const currentLeft =
            candleCoord !== null && candleCoord !== undefined && !isNaN(candleCoord)
              ? candleCoord
              : clientX;
          const clampedLeft = Math.max(8, Math.min(rect.width - 45, currentLeft));

          setBoxCoords((prev) => {
            const prevRight = prev.left + prev.width;
            const newWidth = Math.max(35, prevRight - clampedLeft);
            return { left: clampedLeft, width: newWidth };
          });
        }

        // Also update Entry Price vertically if user moved mouse vertically by >= 4px
        if (Math.abs(clampedY - (dragStartYRef.current ?? clampedY)) >= 4) {
          const rawPrice = seriesRef.current.coordinateToPrice(clampedY);
          if (rawPrice !== null && !isNaN(rawPrice) && rawPrice > 0) {
            const snapped = snapPriceToCandleOhlc(rawPrice, clampedY, hoveredCandle);
            setSnappedOhlcLabel(snapped.label);
            const { formatDecimals } = getSymbolPrecision(activeSymbol, snapped.price);
            const rounded = Number(snapped.price.toFixed(formatDecimals));
            setEntryPrice(rounded);
            entryLineRef.current?.applyOptions({
              price: rounded,
              title: `ENTRY: ${formatPrice(rounded)}`,
            });
            const coordY = seriesRef.current.priceToCoordinate(rounded) ?? clampedY;
            setLineCoords((prev) => ({ ...prev, entry: coordY }));
          }
        }
        return;
      }

      // 2. Move Whole Box Vertically (moveBox): Shifts Entry, SL, and TP together keeping distances intact!
      if (draggingLineRef.current === 'moveBox') {
        const rawPrice = seriesRef.current.coordinateToPrice(clampedY);
        if (rawPrice !== null && !isNaN(rawPrice) && rawPrice > 0) {
          const { formatDecimals } = getSymbolPrecision(activeSymbol, rawPrice);
          const delta = rawPrice - entryPriceRef.current;
          const newEntry = Number((entryPriceRef.current + delta).toFixed(formatDecimals));
          const newSl = Number((slPriceRef.current + delta).toFixed(formatDecimals));
          const newTp = Number((tpPriceRef.current + delta).toFixed(formatDecimals));

          if (newEntry > 0 && newSl > 0 && newTp > 0) {
            setEntryPrice(newEntry);
            setSlPrice(newSl);
            setTpPrice(newTp);
            entryLineRef.current?.applyOptions({
              price: newEntry,
              title: `ENTRY: ${formatPrice(newEntry)}`,
            });
            slLineRef.current?.applyOptions({
              price: newSl,
              title: `SL: ${formatPrice(newSl)}`,
            });
            tpLineRef.current?.applyOptions({
              price: newTp,
              title: `TP: ${formatPrice(newTp)}`,
            });
          }
        }
        return;
      }

      // 3. Width Handle
      if (draggingLineRef.current === 'width') {
        if (
          hoveredCandle &&
          boxStartTimeRef.current &&
          hoveredCandle.time >= boxStartTimeRef.current
        ) {
          setBoxEndTime(hoveredCandle.time);
          boxEndTimeRef.current = hoveredCandle.time;
        }
        setBoxCoords((prev) => {
          const newWidth = Math.max(30, Math.min(rect.width - prev.left - 4, clientX - prev.left));
          return { ...prev, width: newWidth };
        });
        return;
      }

      // 4. Vertical Price Line Moves (Entry, SL, TP) with OHLC Magnet & Optional R:R Lock
      const rawPrice = seriesRef.current.coordinateToPrice(clampedY);

      if (rawPrice !== null && !isNaN(rawPrice) && rawPrice > 0) {
        const snapped = snapPriceToCandleOhlc(rawPrice, clampedY, hoveredCandle);
        setSnappedOhlcLabel(snapped.label);
        const { formatDecimals } = getSymbolPrecision(activeSymbol, snapped.price);
        const rounded = Number(snapped.price.toFixed(formatDecimals));
        const currentTarget = draggingLineRef.current;

        if (currentTarget === 'entry') {
          setEntryPrice(rounded);
          entryLineRef.current?.applyOptions({
            price: rounded,
            title: `ENTRY: ${formatPrice(rounded)}`,
          });
          if (isRrLockedRef.current && slPriceRef.current > 0) {
            const risk = Math.abs(rounded - slPriceRef.current);
            const targetRr = plannedRrRef.current || 2.0;
            const autoTp = Number(
              (
                directionRef.current === 'Long'
                  ? rounded + risk * targetRr
                  : rounded - risk * targetRr
              ).toFixed(formatDecimals)
            );
            setTpPrice(autoTp);
            tpLineRef.current?.applyOptions({
              price: autoTp,
              title: `TP: ${formatPrice(autoTp)}`,
            });
          }
        } else if (currentTarget === 'sl') {
          setSlPrice(rounded);
          slLineRef.current?.applyOptions({
            price: rounded,
            title: `SL: ${formatPrice(rounded)}`,
          });
          if (isRrLockedRef.current && entryPriceRef.current > 0) {
            const risk = Math.abs(entryPriceRef.current - rounded);
            const targetRr = plannedRrRef.current || 2.0;
            const autoTp = Number(
              (
                directionRef.current === 'Long'
                  ? entryPriceRef.current + risk * targetRr
                  : entryPriceRef.current - risk * targetRr
              ).toFixed(formatDecimals)
            );
            setTpPrice(autoTp);
            tpLineRef.current?.applyOptions({
              price: autoTp,
              title: `TP: ${formatPrice(autoTp)}`,
            });
          }
        } else if (currentTarget === 'tp') {
          setTpPrice(rounded);
          tpLineRef.current?.applyOptions({
            price: rounded,
            title: `TP: ${formatPrice(rounded)}`,
          });
        }

        const finalCoordY = seriesRef.current.priceToCoordinate(rounded) ?? clampedY;
        setLineCoords((prev) => ({
          ...prev,
          [currentTarget]: finalCoordY,
        }));
      }
    };

    const handleGlobalMouseUp = () => {
      stopDrag();
    };

    window.addEventListener('mousemove', handleGlobalMouseMove);
    window.addEventListener('mouseup', handleGlobalMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleGlobalMouseMove);
      window.removeEventListener('mouseup', handleGlobalMouseUp);
    };
  }, [formatPrice, stopDrag, activeSymbol, snapPriceToCandleOhlc]);

  const handleContainerMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (draggingLineRef.current || !seriesRef.current || !chartContainerRef.current) return;
    const rect = chartContainerRef.current.getBoundingClientRect();
    const y = e.clientY - rect.top;

    const entryY = entryPrice > 0 ? seriesRef.current.priceToCoordinate(entryPrice) : null;
    const slY = slPrice > 0 ? seriesRef.current.priceToCoordinate(slPrice) : null;
    const tpY = tpPrice > 0 ? seriesRef.current.priceToCoordinate(tpPrice) : null;

    const TOLERANCE = 8;
    if (entryY !== null && Math.abs(y - entryY) <= TOLERANCE) {
      setHoveredLine('entry');
    } else if (slY !== null && Math.abs(y - slY) <= TOLERANCE) {
      setHoveredLine('sl');
    } else if (tpY !== null && Math.abs(y - tpY) <= TOLERANCE) {
      setHoveredLine('tp');
    } else {
      setHoveredLine(null);
    }
  };

  const handleContainerMouseDownCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isPlacingPositionRef.current && e.button === 0 && chartContainerRef.current) {
      e.preventDefault();
      e.stopPropagation();
      const rect = chartContainerRef.current.getBoundingClientRect();
      placePositionAtClientCoord(e.clientX - rect.left, e.clientY - rect.top);
      return;
    }
    if (hoveredLine) {
      e.preventDefault();
      e.stopPropagation();
      startDrag(hoveredLine);
    }
  };

  // Perform 2-Hour Post-Exit Audit
  const handleRunPostExitAudit = async () => {
    setIsAuditing(true);
    setShowAuditPanel(true);
    try {
      const apiKey = localStorage.getItem('twelvedata_api_key') || '';
      const params = new URLSearchParams({
        symbol: activeSymbol,
        direction,
        entry_price: entryPrice.toString(),
        sl_price: slPrice.toString(),
        tp_price: tpPrice.toString(),
      });
      if (plannedRr) params.append('planned_rr', plannedRr.toString());
      if (exitDate) params.append('exit_date', exitDate);
      if (exitTime) params.append('exit_time', exitTime);
      if (result) params.append('result', result);
      if (exitReason) params.append('exit_reason', exitReason);
      if (apiKey.trim()) params.append('api_key', apiKey.trim());

      const res = await fetch(`/api/sandbox/post-exit-audit?${params.toString()}`);
      if (!res.ok) {
        throw new Error(`Audit error: ${res.status}`);
      }
      const data: PostExitAuditResult = await res.json();
      setAuditResult(data);
      const auditJsonStr = JSON.stringify(data);
      onAuditSaved?.(auditJsonStr);

      if (executionId) {
        try {
          await fetch('/api/sandbox/save-execution-audit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              execution_id: executionId,
              entry_price: entryPrice,
              sl_price: slPrice,
              tp_price: tpPrice,
              audit_json: auditJsonStr,
            }),
          });
        } catch (saveErr) {
          console.warn('Failed to auto-save audit to execution:', saveErr);
        }
      }
    } catch (err: any) {
      console.error('Audit failed:', err);
    } finally {
      setIsAuditing(false);
    }
  };

  const hasActivePosition = entryPrice > 0 && slPrice > 0 && tpPrice > 0;
  const isEligibleForAudit = Boolean(entryPrice > 0 && slPrice > 0);

  return (
    <div
      data-testid="execution-mini-chart"
      className="bg-[#0b0c10] border border-[#26282c] rounded-xl overflow-hidden shadow-md mt-2 transition-all"
    >
      {/* Mini Chart Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#121316] border-b border-[#212328] text-xs">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#18212e] border border-[#243a57] text-[#38bdf8] font-bold text-[11px]">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>{activeSymbol}</span>
          </div>

          <div className="flex items-center gap-1">
            {MINI_TIMEFRAMES.map((tf) => (
              <button
                key={tf.value}
                type="button"
                onClick={() => {
                  setTimeframe(tf.value);
                  fetchCandles(activeSymbol, tf.value);
                }}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold transition cursor-pointer border ${
                  timeframe === tf.value
                    ? 'bg-[#38bdf8] text-[#09090b] border-[#38bdf8] shadow-xs'
                    : 'bg-[#151619] border-[#26282c] text-[#8a8d93] hover:text-[#f4f4f5]'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          {lastPrice && (
            <span className="hidden sm:inline font-mono text-[10px] text-[#71717a]">
              Ціна: <b className="text-[#ededed]">{formatPrice(lastPrice)}</b>
            </span>
          )}

          {isHistoricalWindow && entryDate && (
            <span
              className="hidden md:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#142030] border border-[#233854] text-[#93c5fd] font-mono text-[9px]"
              title="Графік синхронізовано з історичною датою входу угоди"
            >
              📅 {entryDate}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Primary Button: Click-to-Place Position on Chart */}
          <button
            type="button"
            data-testid="place-position-btn"
            onClick={() => setIsPlacingPosition(!isPlacingPosition)}
            className={`flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold transition border cursor-pointer ${
              isPlacingPosition
                ? 'bg-[#38bdf8] text-[#09090b] border-[#38bdf8] shadow-[0_0_12px_rgba(56,189,248,0.45)] animate-pulse'
                : hasActivePosition
                ? 'bg-[#16202e] text-[#38bdf8] border-[#294366] hover:bg-[#1e2d42]'
                : 'bg-[#0f291e] text-[#4ade80] border-[#1f573c] hover:bg-[#153b2b] shadow-xs'
            }`}
            title="Натисніть і клікніть у точку входу на графіку, щоб виставити позицію"
          >
            {isPlacingPosition ? (
              <>
                <Crosshair className="w-3.5 h-3.5" />
                <span>Клікніть у точку входу...</span>
              </>
            ) : hasActivePosition ? (
              <>
                <Crosshair className="w-3 h-3" />
                <span>Переставити вхід</span>
              </>
            ) : (
              <>
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Додати позицію</span>
              </>
            )}
          </button>

          {/* OHLC Candle Magnet Toggle */}
          <button
            type="button"
            data-testid="toggle-chart-magnet"
            onClick={() => setIsMagnetEnabled(!isMagnetEnabled)}
            className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold transition border cursor-pointer ${
              isMagnetEnabled
                ? 'bg-[#182538] text-[#38bdf8] border-[#38bdf8]/70 shadow-xs'
                : 'bg-[#151619] text-[#8a8d93] border-[#26282c] hover:text-[#f4f4f5]'
            }`}
            title="Магніт до свічок (притягує Entry, SL, TP до точних High/Low/Open/Close свічки)"
          >
            <Magnet className="w-3 h-3" />
            <span className="hidden sm:inline">Магніт</span>
          </button>

          {hasActivePosition && (
            <>
              {/* Display Mode Toggle (Box vs Lines) */}
              <button
                type="button"
                data-testid="toggle-box-display-mode"
                onClick={() => setDisplayMode(displayMode === 'box' ? 'lines' : 'box')}
                className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold transition border cursor-pointer ${
                  displayMode === 'box'
                    ? 'bg-[#182538] text-[#38bdf8] border-[#38bdf8] shadow-xs'
                    : 'bg-[#151619] text-[#8a8d93] border-[#26282c] hover:text-[#f4f4f5]'
                }`}
                title={displayMode === 'box' ? 'Режим: Бокс TradingView' : 'Режим: Звичайні лінії'}
              >
                <Layers className="w-3 h-3" />
                <span>{displayMode === 'box' ? 'Бокс TV' : 'Лінії'}</span>
              </button>

              {/* Lock R:R Toggle */}
              <button
                type="button"
                data-testid="toggle-lock-rr"
                onClick={() => setIsRrLocked(!isRrLocked)}
                className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold transition border cursor-pointer ${
                  isRrLocked
                    ? 'bg-[#102319] text-[#4ade80] border-[#1b4329]'
                    : 'bg-[#151619] text-[#8a8d93] border-[#26282c] hover:text-[#f4f4f5]'
                }`}
                title="Фіксація R:R: при зміні Стопу або Входу автоматично підлаштовує Тейк-профіт"
              >
                {isRrLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                <span className="hidden sm:inline">Фікс R:R</span>
              </button>

              <div className="hidden sm:flex items-center gap-1">
                {[2, 3, 4].map((rrVal) => (
                  <button
                    key={rrVal}
                    type="button"
                    onClick={() => handleApplyPresetRr(rrVal)}
                    className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-[#141d2b] border border-[#23354d] text-[#93c5fd] hover:bg-[#202f45] transition cursor-pointer"
                    title={`Виставити тейк-профіт на рівень 1:${rrVal}R відносно стопу`}
                  >
                    1:{rrVal}
                  </button>
                ))}
              </div>

              {currentRr && (
                <div
                  data-testid="mini-chart-rr-badge"
                  className={`flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-xs font-bold border ${
                    currentRr >= 2.0
                      ? 'bg-[#102319] text-[#4ade80] border-[#1b4329]'
                      : currentRr >= 1.0
                      ? 'bg-[#242114] text-[#fcd34d] border-[#4a3f1d]'
                      : 'bg-[#291315] text-[#f87171] border-[#4d1f23]'
                  }`}
                  title="Розрахований R:R на графіку"
                >
                  <Target className="w-3 h-3" />
                  <span>1:{currentRr}R</span>
                </div>
              )}

              <button
                type="button"
                data-testid="clear-position-btn"
                onClick={handleClearPosition}
                className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-[#201416] border border-[#3d1f24] text-[#f87171] hover:bg-[#2e1a1e] transition cursor-pointer"
                title="Прибрати бокс позиції з графіка"
              >
                <Trash2 className="w-3 h-3" />
                <span className="hidden sm:inline">Скинути</span>
              </button>
            </>
          )}

          <button
            type="button"
            data-testid="take-chart-screenshot-btn"
            onClick={handleTakeScreenshot}
            className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#161719] border border-[#2b2d33] text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-[#202227] transition cursor-pointer"
            title="Зберегти скріншот графіка з боксом позиції"
          >
            {screenshotFeedback ? (
              <Check className="w-3 h-3 text-[#4ade80]" />
            ) : (
              <Camera className="w-3 h-3 text-[#38bdf8]" />
            )}
            <span>{screenshotFeedback || 'Скрін'}</span>
          </button>

          {isEligibleForAudit && (
            <button
              type="button"
              data-testid="run-post-exit-audit-btn"
              onClick={handleRunPostExitAudit}
              disabled={isAuditing}
              className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border transition cursor-pointer ${
                auditResult
                  ? auditResult.status_level === 'danger'
                    ? 'bg-[#2b1417] border-[#4d1e23] text-[#f87171]'
                    : 'bg-[#13231a] border-[#1f422b] text-[#4ade80]'
                  : 'bg-[#181d26] border-[#2b3545] text-[#93c5fd] hover:bg-[#202b3b]'
              }`}
              title="Перевірити рух ціни протягом 2 годин після закриття позиції"
            >
              <Sparkles className={`w-3 h-3 ${isAuditing ? 'animate-spin' : ''}`} />
              <span>
                {isAuditing ? 'Аналіз 2h...' : auditResult ? auditResult.badge_text : 'Аудит 2h'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => fetchCandles(activeSymbol, timeframe, true)}
            disabled={isLoading}
            className="p-1 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1c1d22] transition cursor-pointer"
            title="Оновити свічки з ринку"
          >
            <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded text-[#8a8d93] hover:text-[#f87171] hover:bg-[#201518] transition cursor-pointer"
              title="Згорнути графік"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* 2-Hour Post-Exit Audit Results Banner */}
      {showAuditPanel && auditResult && (
        <PostExitAuditBanner
          auditResult={auditResult}
          onClose={() => setShowAuditPanel(false)}
        />
      )}

      {/* Chart Canvas & Draggable Overlay */}
      <div className="relative p-0.5 select-none bg-[#090a0d]">
        {isPlacingPosition ? (
          <div className="absolute top-2 left-2 z-30 flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0c1928]/95 border border-[#38bdf8] text-[10px] font-semibold text-[#38bdf8] shadow-lg pointer-events-none animate-pulse">
            <Crosshair className="w-3.5 h-3.5" />
            <span>Клікніть лівою кнопкою миші в точку входу на свічці (Esc — скасувати)</span>
          </div>
        ) : hasActivePosition ? (
          <div className="absolute top-2 left-2 z-10 flex items-center gap-1 px-2 py-0.5 rounded bg-[#121316]/75 border border-[#212328] text-[9px] text-[#71717a] pointer-events-none">
            <Compass className="w-2.5 h-2.5 text-[#38bdf8]" />
            <span>Тягніть точку входу (2D), лінії SL/TP або двічі клікніть по свічці</span>
          </div>
        ) : (
          <div className="absolute top-2 left-2 z-10 flex items-center gap-1 px-2 py-0.5 rounded bg-[#121316]/75 border border-[#212328] text-[9px] text-[#71717a] pointer-events-none">
            <Compass className="w-2.5 h-2.5 text-[#4ade80]" />
            <span>Натисніть «Додати позицію» (або двічі клікніть по свічці), щоб виставити точку входу</span>
          </div>
        )}

        {/* Live Dragging Status HUD */}
        {draggingLine && (
          <div className="absolute top-2 right-16 z-30 flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#09090b]/90 border border-[#38bdf8] text-[10px] font-mono shadow-md backdrop-blur-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8] animate-ping" />
            <span className="text-[#a1a1aa]">
              {draggingLine === 'entry'
                ? 'Вхід'
                : draggingLine === 'sl'
                ? 'Стоп'
                : draggingLine === 'tp'
                ? 'Тейк'
                : draggingLine === 'startTime'
                ? 'Точка входу'
                : draggingLine === 'moveBox'
                ? 'Зміщення боксу'
                : 'Ширина'}
              :
            </span>
            <span
              className={`font-bold ${
                draggingLine === 'entry' ||
                draggingLine === 'startTime' ||
                draggingLine === 'moveBox'
                  ? 'text-[#38bdf8]'
                  : draggingLine === 'sl'
                  ? 'text-[#ef4444]'
                  : 'text-[#22c55e]'
              }`}
            >
              {draggingLine === 'startTime'
                ? `${draggedTimeBadge || '—'} @${formatPrice(entryPrice)}`
                : draggingLine === 'width'
                ? `${boxCoords.width}px`
                : formatPrice(
                    draggingLine === 'entry' || draggingLine === 'moveBox'
                      ? entryPrice
                      : draggingLine === 'sl'
                      ? slPrice
                      : tpPrice
                  )}
            </span>
            {snappedOhlcLabel && (
              <span className="px-1 py-0.1 rounded bg-[#38bdf8]/20 text-[#38bdf8] text-[9px]">
                🧲 {snappedOhlcLabel}
              </span>
            )}
          </div>
        )}

        {/* Chart Canvas */}
        <div
          ref={chartContainerRef}
          data-testid="execution-chart-container"
          onMouseMove={handleContainerMouseMove}
          onMouseDownCapture={handleContainerMouseDownCapture}
          onDoubleClick={handleContainerDoubleClick}
          style={{ height: `${chartHeight || (isSplitView ? 460 : 300)}px` }}
          className={`w-full rounded ${
            draggingLine || hoveredLine ? 'cursor-ns-resize' : 'cursor-crosshair'
          }`}
        />

        {/* TradingView Position Box Overlay */}
        {displayMode === 'box' && boxGeometry && (
          <TradingViewPositionBox
            direction={direction}
            boxGeometry={boxGeometry}
            boxCoords={boxCoords}
            entryPrice={entryPrice}
            slPrice={slPrice}
            tpPrice={tpPrice}
            currentRr={currentRr}
            draggingLine={draggingLine}
            hoveredLine={hoveredLine}
            draggedTimeBadge={draggedTimeBadge}
            boxStartTime={boxStartTime}
            snappedOhlcLabel={snappedOhlcLabel}
            formatPrice={formatPrice}
            startDrag={startDrag}
            onApplyPresetRr={handleApplyPresetRr}
          />
        )}

        {/* Alternative Individual Lines Mode */}
        {displayMode === 'lines' && (
          <>
            {lineCoords.entry !== null && (
              <div
                data-testid="mini-handle-entry"
                style={{ top: `${lineCoords.entry - 10}px` }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  startDrag('entry');
                }}
                className={`absolute right-12 z-20 flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-mono font-bold transition select-none cursor-ns-resize shadow-xs ${
                  draggingLine === 'entry' || hoveredLine === 'entry'
                    ? 'bg-[#38bdf8] text-[#09090b] scale-105'
                    : 'bg-[#0f2438] border border-[#38bdf8] text-[#38bdf8] hover:bg-[#163a5c]'
                }`}
                title="Перетягніть мишкою для зміни рівня Entry"
              >
                <MoveVertical className="w-2.5 h-2.5" />
                <span>ENTRY: {formatPrice(entryPrice)}</span>
              </div>
            )}

            {lineCoords.sl !== null && (
              <div
                data-testid="mini-handle-sl"
                style={{ top: `${lineCoords.sl - 10}px` }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  startDrag('sl');
                }}
                className={`absolute right-12 z-20 flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-mono font-bold transition select-none cursor-ns-resize shadow-xs ${
                  draggingLine === 'sl' || hoveredLine === 'sl'
                    ? 'bg-[#ef4444] text-[#09090b] scale-105'
                    : 'bg-[#291417] border border-[#ef4444] text-[#ef4444] hover:bg-[#3d191e]'
                }`}
                title="Перетягніть мишкою для зміни рівня Stop Loss"
              >
                <MoveVertical className="w-2.5 h-2.5" />
                <span>SL: {formatPrice(slPrice)}</span>
              </div>
            )}

            {lineCoords.tp !== null && (
              <div
                data-testid="mini-handle-tp"
                style={{ top: `${lineCoords.tp - 10}px` }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  startDrag('tp');
                }}
                className={`absolute right-12 z-20 flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] font-mono font-bold transition select-none cursor-ns-resize shadow-xs ${
                  draggingLine === 'tp' || hoveredLine === 'tp'
                    ? 'bg-[#22c55e] text-[#09090b] scale-105'
                    : 'bg-[#102319] border border-[#22c55e] text-[#22c55e] hover:bg-[#153823]'
                }`}
                title="Перетягніть мишкою для зміни рівня Take Profit"
              >
                <MoveVertical className="w-2.5 h-2.5" />
                <span>TP: {formatPrice(tpPrice)}</span>
              </div>
            )}
          </>
        )}
      </div>

      {errorMessage && (
        <div className="px-3 py-1.5 bg-[#261416] text-[#f87171] text-[11px] border-t border-[#3d1a1e]">
          {errorMessage}
        </div>
      )}
    </div>
  );
};

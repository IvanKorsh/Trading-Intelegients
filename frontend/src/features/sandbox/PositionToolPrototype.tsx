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
  Key,
  ShieldAlert,
  ArrowUpRight,
  ArrowDownRight,
  BarChart2,
  DollarSign,
  Percent,
  Compass,
  Eye,
  EyeOff,
  CheckCircle2,
  ChevronDown,
  Layers,
  MoveVertical,
} from 'lucide-react';
import { getSymbolPrecision } from '../editor/ExecutionMiniChart';

interface KlineResponseItem {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface SandboxKlinesApiResponse {
  symbol: string;
  timeframe: string;
  source: string;
  count?: number;
  candles_count?: number;
  data?: KlineResponseItem[];
  candles?: KlineResponseItem[];
}

interface InstrumentItem {
  id: number;
  symbol: string;
  display_name: string;
  category: string;
  is_favorite?: boolean;
}

const DEFAULT_TIMEFRAMES = [
  { label: '1m', value: '1m' },
  { label: '5m', value: '5m' },
  { label: '15m', value: '15m' },
  { label: '1H', value: '1h' },
  { label: '4H', value: '4h' },
  { label: '1D', value: '1d' },
];

export const PositionToolPrototype: React.FC = () => {
  // Chart and Series refs
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);

  // Price lines refs
  const entryLineRef = useRef<IPriceLine | null>(null);
  const slLineRef = useRef<IPriceLine | null>(null);
  const tpLineRef = useRef<IPriceLine | null>(null);

  // Market Data State
  const [symbol, setSymbol] = useState<string>('BTCUSDT');
  const [timeframe, setTimeframe] = useState<string>('1h');
  const [apiKey, setApiKey] = useState<string>(() => localStorage.getItem('twelvedata_api_key') || '');
  const [showApiKey, setShowApiKey] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<string>('binance');
  const [lastCandlePrice, setLastCandlePrice] = useState<number | null>(null);

  // Active instruments from Database
  const [dbInstruments, setDbInstruments] = useState<InstrumentItem[]>([]);
  const [isLoadingInstruments, setIsLoadingInstruments] = useState<boolean>(true);

  // Position Tool State
  const [direction, setDirection] = useState<'Long' | 'Short'>('Long');
  const [entryInput, setEntryInput] = useState<string>('');
  const [slInput, setSlInput] = useState<string>('');
  const [tpInput, setTpInput] = useState<string>('');

  // Interactive Drag & Drop State
  const [draggingLine, setDraggingLine] = useState<'entry' | 'sl' | 'tp' | null>(null);
  const [hoveredLine, setHoveredLine] = useState<'entry' | 'sl' | 'tp' | null>(null);
  const draggingLineRef = useRef<'entry' | 'sl' | 'tp' | null>(null);
  const [lineCoords, setLineCoords] = useState<{
    entry: number | null;
    sl: number | null;
    tp: number | null;
  }>({ entry: null, sl: null, tp: null });

  // Persist API key locally and in backend user_settings.json
  const handleApiKeyChange = (val: string) => {
    setApiKey(val);
    localStorage.setItem('twelvedata_api_key', val);
    fetch('/api/sandbox/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ twelvedata_api_key: val }),
    }).catch(() => {});
  };

  useEffect(() => {
    if (!apiKey) {
      fetch('/api/sandbox/settings')
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.twelvedata_api_key) {
            setApiKey(data.twelvedata_api_key);
            localStorage.setItem('twelvedata_api_key', data.twelvedata_api_key);
          }
        })
        .catch(() => {});
    }
  }, []);

  // Helper to format price based on asset precision
  const formatPrice = useCallback((val: number): string => {
    if (val === undefined || val === null || isNaN(val)) return '0.00';
    const { formatDecimals } = getSymbolPrecision(symbol, val);
    return val.toFixed(formatDecimals);
  }, [symbol]);

  // Update line Y-pixel coordinates for draggable badge overlay
  const updateLineCoords = useCallback(() => {
    if (!seriesRef.current || !chartContainerRef.current) return;
    const height = chartContainerRef.current.clientHeight || 520;

    const entryNum = parseFloat(entryInput.replace(',', '.'));
    const slNum = parseFloat(slInput.replace(',', '.'));
    const tpNum = parseFloat(tpInput.replace(',', '.'));

    const entryY = !isNaN(entryNum) && entryNum > 0 ? seriesRef.current.priceToCoordinate(entryNum) : null;
    const slY = !isNaN(slNum) && slNum > 0 ? seriesRef.current.priceToCoordinate(slNum) : null;
    const tpY = !isNaN(tpNum) && tpNum > 0 ? seriesRef.current.priceToCoordinate(tpNum) : null;

    setLineCoords({
      entry: entryY !== null && entryY >= 0 && entryY <= height ? entryY : null,
      sl: slY !== null && slY >= 0 && slY <= height ? slY : null,
      tp: tpY !== null && tpY >= 0 && tpY <= height ? tpY : null,
    });
  }, [entryInput, slInput, tpInput]);

  // Keep a ref to updateLineCoords for the chart timescale callback
  const updateLineCoordsRef = useRef(updateLineCoords);
  useEffect(() => {
    updateLineCoordsRef.current = updateLineCoords;
  }, [updateLineCoords]);

  // 1. Load active instruments from Database
  useEffect(() => {
    async function loadActiveInstruments() {
      try {
        setIsLoadingInstruments(true);
        const res = await fetch('/api/sandbox/instruments');
        if (res.ok) {
          const data: InstrumentItem[] = await res.json();
          if (Array.isArray(data) && data.length > 0) {
            setDbInstruments(data);
          }
        }
      } catch (err) {
        console.error('Failed to load instruments for sandbox:', err);
      } finally {
        setIsLoadingInstruments(false);
      }
    }
    loadActiveInstruments();
  }, []);

  // 2. Initialize Lightweight Chart
  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#0d0e12' },
        textColor: '#94a3b8',
        fontSize: 12,
      },
      grid: {
        vertLines: { color: 'rgba(30, 41, 59, 0.45)', style: LineStyle.Dotted },
        horzLines: { color: 'rgba(30, 41, 59, 0.45)', style: LineStyle.Dotted },
      },
      crosshair: {
        vertLine: { color: '#64748b', width: 1, style: LineStyle.Dashed },
        horzLine: { color: '#64748b', width: 1, style: LineStyle.Dashed },
      },
      rightPriceScale: {
        borderColor: '#1e293b',
        scaleMargins: {
          top: 0.15,
          bottom: 0.15,
        },
        autoScale: true,
      },
      timeScale: {
        borderColor: '#1e293b',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 12,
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

    // Subscribe to timescale range changes to keep drag handles perfectly positioned
    const onRangeChanged = () => {
      updateLineCoordsRef.current();
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(onRangeChanged);

    // Responsive container resize observer
    const handleResize = () => {
      if (chartContainerRef.current && chart) {
        chart.applyOptions({
          width: chartContainerRef.current.clientWidth,
          height: chartContainerRef.current.clientHeight || 520,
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

  // Update line coords whenever inputs change
  useEffect(() => {
    updateLineCoords();
  }, [updateLineCoords]);

  // 3. Fetch Klines Data
  const fetchKlines = useCallback(async (sym = symbol, tf = timeframe, key = apiKey) => {
    if (!sym.trim()) return;
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const params = new URLSearchParams({
        symbol: sym.trim(),
        timeframe: tf,
        limit: '300',
      });
      if (key.trim()) {
        params.append('api_key', key.trim());
      }

      const res = await fetch(`/api/sandbox/klines?${params.toString()}`);
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        throw new Error(errorData.detail || `Server error: ${res.status}`);
      }

      const json: SandboxKlinesApiResponse = await res.json();
      setDataSource(json.source || 'binance');

      const candleList = json.candles || json.data || [];

      if (candleList.length > 0 && seriesRef.current) {
        const latestCandle = candleList[candleList.length - 1];
        const { precision, minMove } = getSymbolPrecision(symbol, latestCandle.close);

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
            to: totalBars + 5,
          });
        }

        setLastCandlePrice(latestCandle.close);

        // If user switched to an instrument with a completely different price scale, reset lines
        if (entryInput) {
          const prevEntry = parseFloat(entryInput.replace(',', '.'));
          if (
            !isNaN(prevEntry) &&
            prevEntry > 0 &&
            Math.abs(prevEntry - latestCandle.close) / latestCandle.close > 0.45
          ) {
            setEntryInput('');
            setSlInput('');
            setTpInput('');
          }
        }

        setTimeout(() => {
          updateLineCoordsRef.current();
        }, 100);
      } else {
        setErrorMessage('Не вдалося отримати свічкові дані для вказаного символу.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Помилка завантаження даних свічок');
    } finally {
      setIsLoading(false);
    }
  }, [symbol, timeframe, apiKey, entryInput, formatPrice]);

  // Initial fetch on mount
  useEffect(() => {
    fetchKlines('BTCUSDT', '1h', apiKey);
  }, []);

  // 4. Dynamic Price Lines Update on Series
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;

    // Entry Line
    const entryNum = parseFloat(entryInput.replace(',', '.'));
    if (!isNaN(entryNum) && entryNum > 0) {
      const isHighlighted = hoveredLine === 'entry' || draggingLine === 'entry';
      if (entryLineRef.current) {
        entryLineRef.current.applyOptions({
          price: entryNum,
          title: `ENTRY: ${entryNum}`,
          lineWidth: isHighlighted ? 3 : 2,
        });
      } else {
        entryLineRef.current = series.createPriceLine({
          price: entryNum,
          color: '#38bdf8',
          lineWidth: isHighlighted ? 3 : 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: `ENTRY: ${entryNum}`,
        });
      }
    } else if (entryLineRef.current) {
      series.removePriceLine(entryLineRef.current);
      entryLineRef.current = null;
    }

    // Stop Loss Line
    const slNum = parseFloat(slInput.replace(',', '.'));
    if (!isNaN(slNum) && slNum > 0) {
      const isHighlighted = hoveredLine === 'sl' || draggingLine === 'sl';
      if (slLineRef.current) {
        slLineRef.current.applyOptions({
          price: slNum,
          title: `SL: ${slNum}`,
          lineWidth: isHighlighted ? 3 : 2,
        });
      } else {
        slLineRef.current = series.createPriceLine({
          price: slNum,
          color: '#ef4444',
          lineWidth: isHighlighted ? 3 : 2,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `SL: ${slNum}`,
        });
      }
    } else if (slLineRef.current) {
      series.removePriceLine(slLineRef.current);
      slLineRef.current = null;
    }

    // Take Profit Line
    const tpNum = parseFloat(tpInput.replace(',', '.'));
    if (!isNaN(tpNum) && tpNum > 0) {
      const isHighlighted = hoveredLine === 'tp' || draggingLine === 'tp';
      if (tpLineRef.current) {
        tpLineRef.current.applyOptions({
          price: tpNum,
          title: `TP: ${tpNum}`,
          lineWidth: isHighlighted ? 3 : 2,
        });
      } else {
        tpLineRef.current = series.createPriceLine({
          price: tpNum,
          color: '#22c55e',
          lineWidth: isHighlighted ? 3 : 2,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `TP: ${tpNum}`,
        });
      }
    } else if (tpLineRef.current) {
      series.removePriceLine(tpLineRef.current);
      tpLineRef.current = null;
    }

    updateLineCoords();
  }, [entryInput, slInput, tpInput, hoveredLine, draggingLine, updateLineCoords]);

  // 5. Drag & Drop Controls
  const startDrag = useCallback((target: 'entry' | 'sl' | 'tp') => {
    setDraggingLine(target);
    draggingLineRef.current = target;
    // Temporarily disable chart pan/scroll and scale auto-scale while dragging lines
    chartRef.current?.applyOptions({
      handleScroll: false,
      handleScale: false,
    });
    chartRef.current?.priceScale('right').applyOptions({
      autoScale: false,
    });
  }, []);

  const stopDrag = useCallback(() => {
    if (draggingLineRef.current) {
      setDraggingLine(null);
      draggingLineRef.current = null;
      // Re-enable chart pan/scroll and scale auto-scale
      chartRef.current?.applyOptions({
        handleScroll: true,
        handleScale: true,
      });
      chartRef.current?.priceScale('right').applyOptions({
        autoScale: true,
      });
      updateLineCoords();
    }
  }, [updateLineCoords]);

  // Global window listeners for mousemove and mouseup while dragging
  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (!draggingLineRef.current || !seriesRef.current || !chartContainerRef.current) return;
      e.preventDefault();

      const rect = chartContainerRef.current.getBoundingClientRect();
      const clientY = e.clientY - rect.top;
      const clampedY = Math.max(12, Math.min(rect.height - 12, clientY));
      const price = seriesRef.current.coordinateToPrice(clampedY);

      if (price !== null && !isNaN(price) && price > 0) {
        const formatted = formatPrice(price);
        const currentTarget = draggingLineRef.current;
        if (currentTarget === 'entry') {
          setEntryInput(formatted);
          entryLineRef.current?.applyOptions({
            price,
            title: `ENTRY: ${formatted}`,
            lineWidth: 3,
          });
        } else if (currentTarget === 'sl') {
          setSlInput(formatted);
          slLineRef.current?.applyOptions({
            price,
            title: `SL: ${formatted}`,
            lineWidth: 3,
          });
        } else if (currentTarget === 'tp') {
          setTpInput(formatted);
          tpLineRef.current?.applyOptions({
            price,
            title: `TP: ${formatted}`,
            lineWidth: 3,
          });
        }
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
  }, [formatPrice, stopDrag]);

  // Container hit testing: detect hovering near price lines
  const handleContainerMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (draggingLineRef.current || !seriesRef.current || !chartContainerRef.current) return;
    const rect = chartContainerRef.current.getBoundingClientRect();
    const y = e.clientY - rect.top;

    const entryNum = parseFloat(entryInput.replace(',', '.'));
    const slNum = parseFloat(slInput.replace(',', '.'));
    const tpNum = parseFloat(tpInput.replace(',', '.'));

    const entryY = !isNaN(entryNum) && entryNum > 0 ? seriesRef.current.priceToCoordinate(entryNum) : null;
    const slY = !isNaN(slNum) && slNum > 0 ? seriesRef.current.priceToCoordinate(slNum) : null;
    const tpY = !isNaN(tpNum) && tpNum > 0 ? seriesRef.current.priceToCoordinate(tpNum) : null;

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
    if (hoveredLine) {
      e.preventDefault();
      e.stopPropagation();
      startDrag(hoveredLine);
    }
  };

  // 6. Calculate Risk / Reward
  const rrCalculation = useMemo(() => {
    const entry = parseFloat(entryInput.replace(',', '.'));
    const sl = parseFloat(slInput.replace(',', '.'));
    const tp = parseFloat(tpInput.replace(',', '.'));

    if (isNaN(entry) || isNaN(sl) || isNaN(tp) || entry <= 0 || sl <= 0 || tp <= 0) {
      return null;
    }

    let risk = 0;
    let reward = 0;

    if (direction === 'Long') {
      risk = entry - sl;
      reward = tp - entry;
    } else {
      risk = sl - entry;
      reward = entry - tp;
    }

    if (risk <= 0 || reward <= 0) {
      return {
        isValid: false,
        riskPoints: Math.abs(risk),
        rewardPoints: Math.abs(reward),
        rrRatio: 0,
        riskPct: 0,
        rewardPct: 0,
      };
    }

    const ratio = reward / risk;
    const riskPct = (risk / entry) * 100;
    const rewardPct = (reward / entry) * 100;

    return {
      isValid: true,
      riskPoints: Number(risk.toFixed(4)),
      rewardPoints: Number(reward.toFixed(4)),
      rrRatio: Number(ratio.toFixed(2)),
      riskPct: Number(riskPct.toFixed(2)),
      rewardPct: Number(rewardPct.toFixed(2)),
    };
  }, [entryInput, slInput, tpInput, direction]);

  // Group DB instruments by category for clean dropdown
  const groupedDbInstruments = useMemo(() => {
    const map: Record<string, InstrumentItem[]> = {};
    for (const item of dbInstruments) {
      const cat = item.category || 'Other';
      if (!map[cat]) map[cat] = [];
      map[cat].push(item);
    }
    return map;
  }, [dbInstruments]);

  // Quick selection instruments from DB or fallback
  const quickInstruments = useMemo(() => {
    if (dbInstruments.length > 0) {
      return dbInstruments;
    }
    return [
      { id: 1, symbol: 'BTCUSDT', display_name: 'Bitcoin (BTC/USDT)', category: 'Crypto' },
      { id: 2, symbol: 'EURUSD', display_name: 'EUR/USD (Euro)', category: 'Forex' },
      { id: 3, symbol: 'NQ', display_name: 'NQ (Nasdaq 100)', category: 'Indices' },
    ];
  }, [dbInstruments]);

  const isNonCrypto = useMemo(() => {
    const s = symbol.toUpperCase();
    return s.includes('NQ') || s.includes('EUR') || s.includes('GBP') || s.includes('XAU') || s.includes('US30') || s.includes('ES') || s.includes('DOW');
  }, [symbol]);

  return (
    <div className="max-w-7xl mx-auto px-4 py-4 space-y-3">
      {/* Header & Controls Panel */}
      <div className="bg-[#151619] border border-[#26282c] rounded-xl p-3.5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-[#1b2333] border border-[#23354d] text-[#38bdf8] rounded-lg">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold text-[#ededed]">
                  Visual Position Tool (Прототип)
                </h1>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#1b2333] text-[#38bdf8] border border-[#23354d]">
                  Lightweight Charts
                </span>
                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#1e2024] text-[#a1a1aa] border border-[#2c2e33]">
                  Джерело: {dataSource.toUpperCase()}
                </span>
              </div>
              <p className="text-[11px] text-[#71717a]">
                Інтерактивний розрахунок ризику та прибутку (Risk/Reward) на ринкових даних
              </p>
            </div>
          </div>

          {lastCandlePrice && (
            <div className="flex items-center gap-1.5 px-3 py-1 bg-[#101114] border border-[#26282c] rounded-lg font-mono text-xs">
              <span className="text-[#71717a]">Ціна ({symbol}):</span>
              <span className="font-bold text-[#f4f4f5]">{lastCandlePrice}</span>
            </div>
          )}
        </div>

        {/* Toolbar: Instrument Dropdown + Quick Buttons + TF + Twelve Data Key + Refresh */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#24262b]">
          {/* Active Instruments Select Dropdown */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] font-semibold uppercase text-[#71717a] tracking-wider">
              Інструмент:
            </label>
            <div className="relative">
              <select
                data-testid="sandbox-instrument-select"
                value={symbol}
                onChange={(e) => {
                  const newSym = e.target.value;
                  setSymbol(newSym);
                  fetchKlines(newSym, timeframe, apiKey);
                }}
                disabled={isLoadingInstruments}
                className="bg-[#101114] border border-[#2b2d33] focus:border-[#38bdf8] rounded-lg px-2.5 py-1 text-xs font-bold text-[#f4f4f5] tracking-wide focus:outline-none appearance-none pr-7 cursor-pointer"
              >
                {Object.keys(groupedDbInstruments).length > 0 ? (
                  Object.entries(groupedDbInstruments).map(([cat, items]) => (
                    <optgroup key={cat} label={`── ${cat.toUpperCase()} ──`} className="bg-[#151619] text-[#71717a]">
                      {items.map((inst) => (
                        <option key={inst.id} value={inst.symbol} className="bg-[#101114] text-[#f4f4f5]">
                          {inst.symbol} {inst.display_name ? `(${inst.display_name})` : ''}
                        </option>
                      ))}
                    </optgroup>
                  ))
                ) : (
                  <option value={symbol}>{symbol}</option>
                )}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-[#71717a] absolute right-2 top-2 pointer-events-none" />
            </div>
          </div>

          {/* Quick Selection Chips */}
          <div className="hidden sm:flex items-center gap-1">
            <span className="text-[10px] text-[#52525b] uppercase font-semibold mr-0.5">Швидко:</span>
            <div className="flex items-center gap-1 flex-wrap">
              {quickInstruments.map((item) => (
                <button
                  key={item.symbol}
                  type="button"
                  onClick={() => {
                    setSymbol(item.symbol);
                    fetchKlines(item.symbol, timeframe, apiKey);
                  }}
                  className={`px-2 py-0.5 rounded text-[10px] font-medium transition cursor-pointer border ${
                    symbol === item.symbol
                      ? 'bg-[#1b2333] border-[#38bdf8]/60 text-[#38bdf8] shadow-xs'
                      : 'bg-[#101114] border-[#22242a] text-[#8a8d93] hover:text-[#f4f4f5] hover:border-[#383a42]'
                  }`}
                >
                  {item.symbol}
                </button>
              ))}
            </div>
          </div>

          {/* Timeframe Chips */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase text-[#71717a] tracking-wider mr-1">
              TF:
            </span>
            {DEFAULT_TIMEFRAMES.map((tf) => (
              <button
                key={tf.value}
                type="button"
                onClick={() => {
                  setTimeframe(tf.value);
                  fetchKlines(symbol, tf.value, apiKey);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer border ${
                  timeframe === tf.value
                    ? 'bg-[#38bdf8] text-[#09090b] border-[#38bdf8] shadow-sm'
                    : 'bg-[#101114] border-[#26282c] text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-[#18191d]'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          {/* Twelve Data API Key with Toggle Visibility & Status Indicator */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="relative flex items-center bg-[#101114] border border-[#2b2d33] focus-within:border-[#fbbf24] rounded-lg px-2 py-0.5 transition">
              <Key className="w-3.5 h-3.5 text-[#fbbf24] shrink-0 mr-1.5" />
              <input
                type={showApiKey ? 'text' : 'password'}
                data-testid="sandbox-apikey-input"
                value={apiKey}
                onChange={(e) => handleApiKeyChange(e.target.value)}
                placeholder="Twelve Data API Key"
                title="Twelve Data API Key використовується для Forex та індексів (NQ, EUR/USD). Crypto працює без ключа через Binance."
                className="bg-transparent text-xs text-[#f4f4f5] placeholder-[#52525b] w-40 focus:outline-none"
              />
              <button
                type="button"
                data-testid="toggle-apikey-visibility-btn"
                onClick={() => setShowApiKey(!showApiKey)}
                className="text-[#71717a] hover:text-[#f4f4f5] transition p-0.5 cursor-pointer ml-1"
                title={showApiKey ? 'Приховати ключ' : 'Показати ключ'}
              >
                {showApiKey ? (
                  <EyeOff className="w-3.5 h-3.5 text-[#94a3b8]" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-[#71717a]" />
                )}
              </button>
            </div>

            {/* Key Status Indicator */}
            {apiKey.trim() ? (
              <div
                data-testid="apikey-status-badge"
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#102319] border border-[#1b4329] text-[10px] text-[#4ade80] font-semibold shrink-0"
                title="API-ключ Twelve Data збережено локально"
              >
                <CheckCircle2 className="w-3 h-3 text-[#4ade80]" />
                <span>Підключено</span>
              </div>
            ) : isNonCrypto ? (
              <div
                data-testid="apikey-status-badge"
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#242114] border border-[#4a3f1d] text-[10px] text-[#fcd34d] font-medium shrink-0"
                title="Працює у режимі Demo (або введіть ключ для розширених лімітів)"
              >
                <span>Demo Режим</span>
              </div>
            ) : null}
          </div>

          {/* Fetch Button */}
          <button
            type="button"
            data-testid="sandbox-fetch-btn"
            onClick={() => fetchKlines(symbol, timeframe, apiKey)}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#f4f4f5] hover:bg-white text-[#09090b] rounded-lg text-xs font-bold transition disabled:opacity-50 cursor-pointer shadow-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? 'Завантаження...' : 'Завантажити'}</span>
          </button>
        </div>

        {errorMessage && (
          <div className="flex items-center gap-2 bg-[#2d1215] border border-[#521e23] px-3 py-2 rounded-lg text-xs text-[#f87171]">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      {/* Position Tool Controls & Realtime R:R Ratio */}
      <div className="bg-[#151619] border border-[#26282c] rounded-xl p-3.5 shadow-sm space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          {/* Direction */}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-[#71717a] block mb-1">
              Напрямок позиції:
            </label>
            <div className="flex items-center gap-1 bg-[#101114] p-0.5 rounded-lg border border-[#2b2d33]">
              <button
                type="button"
                onClick={() => setDirection('Long')}
                className={`flex-1 flex items-center justify-center gap-1 py-1 rounded text-xs font-bold transition cursor-pointer ${
                  direction === 'Long'
                    ? 'bg-[#102319] text-[#4ade80] border border-[#1b4329]'
                    : 'text-[#71717a] hover:text-[#ededed]'
                }`}
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Long</span>
              </button>
              <button
                type="button"
                onClick={() => setDirection('Short')}
                className={`flex-1 flex items-center justify-center gap-1 py-1 rounded text-xs font-bold transition cursor-pointer ${
                  direction === 'Short'
                    ? 'bg-[#291315] text-[#f87171] border border-[#4d1f23]'
                    : 'text-[#71717a] hover:text-[#ededed]'
                }`}
              >
                <ArrowDownRight className="w-3.5 h-3.5" />
                <span>Short</span>
              </button>
            </div>
          </div>

          {/* Entry Price Input */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-[#38bdf8] flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#38bdf8]" />
                <span>Entry (Вхід):</span>
              </label>
              {lastCandlePrice && (
                <button
                  type="button"
                  onClick={() => setEntryInput(formatPrice(lastCandlePrice))}
                  className="text-[10px] text-[#71717a] hover:text-[#38bdf8] transition underline cursor-pointer"
                >
                  Поточна
                </button>
              )}
            </div>
            <input
              type="text"
              inputMode="decimal"
              data-testid="sandbox-entry-input"
              value={entryInput}
              onChange={(e) => setEntryInput(e.target.value)}
              placeholder="Напр. 67500"
              className={`w-full bg-[#101114] border focus:ring-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#f4f4f5] focus:outline-none transition ${
                draggingLine === 'entry' || hoveredLine === 'entry'
                  ? 'border-[#38bdf8] ring-1 ring-[#38bdf8]/40 shadow-sm shadow-[#38bdf8]/10'
                  : 'border-[#2b2d33] focus:border-[#38bdf8] focus:ring-[#38bdf8]/30'
              }`}
            />
          </div>

          {/* Stop Loss Input */}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-[#ef4444] flex items-center gap-1 mb-1">
              <span className="w-2 h-2 rounded-full bg-[#ef4444]" />
              <span>Stop Loss:</span>
            </label>
            <input
              type="text"
              inputMode="decimal"
              data-testid="sandbox-sl-input"
              value={slInput}
              onChange={(e) => setSlInput(e.target.value)}
              placeholder="Напр. 66800"
              className={`w-full bg-[#101114] border focus:ring-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#f4f4f5] focus:outline-none transition ${
                draggingLine === 'sl' || hoveredLine === 'sl'
                  ? 'border-[#ef4444] ring-1 ring-[#ef4444]/40 shadow-sm shadow-[#ef4444]/10'
                  : 'border-[#2b2d33] focus:border-[#ef4444] focus:ring-[#ef4444]/30'
              }`}
            />
          </div>

          {/* Take Profit Input */}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-[#22c55e] flex items-center gap-1 mb-1">
              <span className="w-2 h-2 rounded-full bg-[#22c55e]" />
              <span>Take Profit:</span>
            </label>
            <input
              type="text"
              inputMode="decimal"
              data-testid="sandbox-tp-input"
              value={tpInput}
              onChange={(e) => setTpInput(e.target.value)}
              placeholder="Напр. 69200"
              className={`w-full bg-[#101114] border focus:ring-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#f4f4f5] focus:outline-none transition ${
                draggingLine === 'tp' || hoveredLine === 'tp'
                  ? 'border-[#22c55e] ring-1 ring-[#22c55e]/40 shadow-sm shadow-[#22c55e]/10'
                  : 'border-[#2b2d33] focus:border-[#22c55e] focus:ring-[#22c55e]/30'
              }`}
            />
          </div>
        </div>

        {/* Real-time R:R Ratio & Points Metric Badge */}
        {rrCalculation && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-[#24262b] text-xs">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5">
                <span className="text-[#71717a]">Ризик:</span>
                <span className="font-mono font-bold text-[#ef4444]">
                  {rrCalculation.riskPoints} pts ({rrCalculation.riskPct}%)
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[#71717a]">Тейк:</span>
                <span className="font-mono font-bold text-[#22c55e]">
                  {rrCalculation.rewardPoints} pts ({rrCalculation.rewardPct}%)
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[#a1a1aa] font-medium">Співвідношення R:R:</span>
              <div
                data-testid="sandbox-rr-badge"
                className={`px-3 py-1 rounded-lg border font-mono font-black text-sm tracking-wide ${
                  rrCalculation.isValid && rrCalculation.rrRatio >= 2.0
                    ? 'bg-[#102319] text-[#4ade80] border-[#1b4329]'
                    : rrCalculation.isValid && rrCalculation.rrRatio >= 1.0
                    ? 'bg-[#242114] text-[#fcd34d] border-[#4a3f1d]'
                    : 'bg-[#291315] text-[#f87171] border-[#4d1f23]'
                }`}
              >
                {rrCalculation.isValid ? `1 : ${rrCalculation.rrRatio} R` : 'Некоректні рівні'}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Chart Canvas with Interactive Draggable Lines and Overlay Badges */}
      <div className="bg-[#0d0e12] border border-[#26282c] rounded-xl overflow-hidden shadow-lg p-1 relative select-none">
        {/* Drag Hint Banner */}
        <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#16181d]/90 border border-[#26282c] text-[11px] text-[#94a3b8] backdrop-blur-xs pointer-events-none">
          <Compass className="w-3.5 h-3.5 text-[#38bdf8]" />
          <span>💡 <b>Інтерактивні рівні:</b> перетягуйте мишкою лінії або бічні бейджі <b>Entry</b>, <b>SL</b>, <b>TP</b> прямо на графіку</span>
        </div>

        {/* Live Dragging HUD Status Banner */}
        {draggingLine && (
          <div
            data-testid="dragging-hud-banner"
            className="absolute top-3 right-20 z-30 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#09090b]/95 border border-[#38bdf8] text-xs shadow-xl backdrop-blur-md"
          >
            <span className="w-2 h-2 rounded-full bg-[#38bdf8] animate-ping" />
            <span className="text-[#a1a1aa] font-medium">Перетягування:</span>
            <span
              className={`font-mono font-bold ${
                draggingLine === 'entry'
                  ? 'text-[#38bdf8]'
                  : draggingLine === 'sl'
                  ? 'text-[#ef4444]'
                  : 'text-[#22c55e]'
              }`}
            >
              {draggingLine === 'entry'
                ? `Entry: ${entryInput}`
                : draggingLine === 'sl'
                ? `Stop Loss: ${slInput}`
                : `Take Profit: ${tpInput}`}
            </span>
            {rrCalculation?.isValid && (
              <span className="text-[11px] font-bold text-[#4ade80] bg-[#102319] px-2 py-0.5 rounded border border-[#1b4329]">
                R:R 1:{rrCalculation.rrRatio}
              </span>
            )}
          </div>
        )}

        {/* Interactive Chart Container */}
        <div
          ref={chartContainerRef}
          data-testid="sandbox-chart-container"
          onMouseMove={handleContainerMouseMove}
          onMouseDownCapture={handleContainerMouseDownCapture}
          className={`w-full h-[520px] rounded-lg transition-colors ${
            draggingLine
              ? 'cursor-ns-resize'
              : hoveredLine
              ? 'cursor-ns-resize'
              : 'cursor-crosshair'
          }`}
        />

        {/* Draggable Entry Badge Handle */}
        {lineCoords.entry !== null && (
          <div
            data-testid="drag-handle-entry"
            style={{ top: `${lineCoords.entry - 11}px` }}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              startDrag('entry');
            }}
            className={`absolute right-14 z-20 flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold transition select-none cursor-ns-resize shadow-md ${
              draggingLine === 'entry' || hoveredLine === 'entry'
                ? 'bg-[#38bdf8] text-[#09090b] scale-105 shadow-[#38bdf8]/40 ring-2 ring-[#38bdf8]/50'
                : 'bg-[#0f2438] border border-[#38bdf8] text-[#38bdf8] hover:bg-[#163a5c]'
            }`}
            title="Перетягніть мишкою вгору/вниз для зміни рівня Entry"
          >
            <MoveVertical className="w-3 h-3" />
            <span>ENTRY: {entryInput}</span>
          </div>
        )}

        {/* Draggable Stop Loss Badge Handle */}
        {lineCoords.sl !== null && (
          <div
            data-testid="drag-handle-sl"
            style={{ top: `${lineCoords.sl - 11}px` }}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              startDrag('sl');
            }}
            className={`absolute right-14 z-20 flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold transition select-none cursor-ns-resize shadow-md ${
              draggingLine === 'sl' || hoveredLine === 'sl'
                ? 'bg-[#ef4444] text-[#09090b] scale-105 shadow-[#ef4444]/40 ring-2 ring-[#ef4444]/50'
                : 'bg-[#291417] border border-[#ef4444] text-[#ef4444] hover:bg-[#3d191e]'
            }`}
            title="Перетягніть мишкою вгору/вниз для зміни рівня Stop Loss"
          >
            <MoveVertical className="w-3 h-3" />
            <span>SL: {slInput}</span>
          </div>
        )}

        {/* Draggable Take Profit Badge Handle */}
        {lineCoords.tp !== null && (
          <div
            data-testid="drag-handle-tp"
            style={{ top: `${lineCoords.tp - 11}px` }}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              startDrag('tp');
            }}
            className={`absolute right-14 z-20 flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold transition select-none cursor-ns-resize shadow-md ${
              draggingLine === 'tp' || hoveredLine === 'tp'
                ? 'bg-[#22c55e] text-[#09090b] scale-105 shadow-[#22c55e]/40 ring-2 ring-[#22c55e]/50'
                : 'bg-[#102319] border border-[#22c55e] text-[#22c55e] hover:bg-[#153823]'
            }`}
            title="Перетягніть мишкою вгору/вниз для зміни рівня Take Profit"
          >
            <MoveVertical className="w-3 h-3" />
            <span>TP: {tpInput}</span>
          </div>
        )}
      </div>
    </div>
  );
};

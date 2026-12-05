import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { createChart, CandlestickSeries, ColorType, LineStyle, createSeriesMarkers } from 'lightweight-charts';
import { X, Info, AlertTriangle, Sparkles, CheckCircle2 } from 'lucide-react';
import type { PostExitDetailResponse } from '../../api/postExit';

interface PostExitChartModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: PostExitDetailResponse | null;
}

export const PostExitChartModal: React.FC<PostExitChartModalProps> = ({ isOpen, onClose, data }) => {
  const { i18n } = useTranslation(['review', 'common']);
  const isEn = i18n.language && i18n.language.startsWith('en');
  const chartContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen || !data || !chartContainerRef.current || !data.candles || data.candles.length === 0) {
      return;
    }

    const container = chartContainerRef.current;
    container.innerHTML = ''; // Clear previous instance

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 440,
      layout: {
        background: { type: ColorType.Solid, color: '#121315' },
        textColor: '#8a8d93',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#1a1c20' },
        horzLines: { color: '#1a1c20' },
      },
      timeScale: {
        timeVisible: true,
        secondsVisible: false,
        borderColor: '#26282c',
        rightOffset: 10,
        barSpacing: 6,
      },
      rightPriceScale: {
        borderColor: '#26282c',
        scaleMargins: {
          top: 0.12,
          bottom: 0.12,
        },
      },
      crosshair: {
        vertLine: {
          color: '#38bdf8',
          width: 1,
          style: LineStyle.Dotted,
        },
        horzLine: {
          color: '#38bdf8',
          width: 1,
          style: LineStyle.Dotted,
        },
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#34d399',
      downColor: '#f87171',
      borderVisible: false,
      wickUpColor: '#34d399',
      wickDownColor: '#f87171',
    });

    // Feed M1 candles
    candleSeries.setData(
      data.candles.map((c) => ({
        time: c.time as any,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    // 1. Entry Price Line
    if (data.entry_price) {
      candleSeries.createPriceLine({
        price: data.entry_price,
        color: '#38bdf8',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: `Entry (${data.entry_price})`,
      });
    }

    // 2. Initial Stop Loss Line
    if (data.initial_sl) {
      candleSeries.createPriceLine({
        price: data.initial_sl,
        color: '#f87171',
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `Initial SL (${data.initial_sl})`,
      });
    }

    // 3. Planned Take Profit Line
    if (data.planned_tp) {
      candleSeries.createPriceLine({
        price: data.planned_tp,
        color: '#34d399',
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `Planned TP (${data.planned_tp})`,
      });
    }

    // 4. Actual Exit Price Line (if provided)
    if (data.actual_exit_price && data.actual_exit_price !== data.entry_price) {
      candleSeries.createPriceLine({
        price: data.actual_exit_price,
        color: '#fbbf24',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: `Exit (${data.actual_exit_price})`,
      });
    }

    // 5. Marker at the moment of exit (Start of post-exit observation)
    if (data.window_start_utc) {
      const exitSec = Math.floor(new Date(data.window_start_utc).getTime() / 1000);
      const match = data.candles.find((c) => Math.abs(c.time - exitSec) <= 60);
      if (match) {
        createSeriesMarkers(candleSeries, [
          {
            time: match.time as any,
            position: 'aboveBar',
            color: '#fbbf24',
            shape: 'arrowDown',
            text: isEn ? 'Exit Timestamp (Window Start)' : 'Момент закриття (Початок вікна)',
          },
        ]);
      }
    }

    chart.timeScale().fitContent();

    const handleResize = () => {
      if (container) {
        chart.applyOptions({ width: container.clientWidth });
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
    };
  }, [isOpen, data, isEn]);

  if (!isOpen || !data) return null;

  const summary = isEn ? data.summary_en : data.summary_uk;

  // Format coverage window dates if available
  const formatTimeStr = (isoStr?: string | null) => {
    if (!isoStr) return null;
    try {
      const d = new Date(isoStr);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
    } catch {
      return null;
    }
  };

  const covStart = formatTimeStr(data.coverage_start_utc);
  const covEnd = formatTimeStr(data.coverage_end_utc);
  const r4hTime = formatTimeStr(data.r_at_4h_timestamp_utc);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        data-testid="post-exit-chart-modal"
        className="relative max-w-5xl w-full bg-[#161719] border border-[#26282c] rounded-xl shadow-2xl p-4 sm:p-5 my-auto max-h-[95vh] overflow-y-auto text-[#ededed] space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Demo Mode Notice Banner */}
        {data.is_demo && (
          <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#2a1b0a] border border-[#eab308]/40 text-[#fef08a] text-xs">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#eab308] shrink-0" />
              <span>
                <strong>DEMO DATA / ТЕСТОВИЙ РЕЖИМ:</strong> Цей графік є синтетичною демонстрацією для перевірки відображення Lightweight Charts. Дані не записуються в історію та не впливають на Performance.
              </span>
            </div>
          </div>
        )}

        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#26282c] pb-3">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="text-sm font-bold text-[#ededed]">
                {data.symbol} • {data.direction} {data.execution_id > 0 ? `#${data.execution_id}` : '(Demo Preview)'}
              </span>
              <span className="text-xs px-2 py-0.5 rounded bg-[#1c1d20] border border-[#26282c] text-[#8a8d93]">
                {data.account_name || 'Account'}
              </span>
              <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded border border-[#26282c] text-[#fbbf24]">
                {data.exit_reason || 'Exit'}
              </span>
              {data.realized_r !== null && data.realized_r !== undefined && (
                <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded border ${
                  data.realized_r > 0 ? 'bg-[#162319] border-[#284932] text-[#34d399]' :
                  data.realized_r < 0 ? 'bg-[#281719] border-[#4d2729] text-[#f87171]' :
                  'bg-[#1c1d20] border-[#26282c] text-[#8a8d93]'
                }`}>
                  Фактичний R: {data.realized_r > 0 ? `+${data.realized_r}` : data.realized_r}R
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#5a5d64] mt-0.5 flex items-center gap-2">
              <span>{data.provider_label || 'Binance Spot · BTCUSDT · 1m'}</span>
              {covStart && covEnd && (
                <>
                  <span>•</span>
                  <span>Покриття: {covStart} — {covEnd} ({data.coverage_candles_count ?? 240} M1 свічок)</span>
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            data-testid="close-post-exit-modal-btn"
            onClick={onClose}
            className="p-1 rounded-md text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1f2124] transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 4h Metrics Grid: Clear separation of Entry-Anchored vs Exit-Anchored */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {/* Box 1: Entry-Anchored Theoretical Trajectory */}
          <div className="bg-[#121315] border border-[#26282c] rounded-lg p-3 space-y-2">
            <div className="flex items-center justify-between border-b border-[#1c1d20] pb-1.5">
              <span className="text-[11px] font-bold text-[#60a5fa] uppercase tracking-wide">
                1. Від початкового Entry (Теоретична траєкторія)
              </span>
              <span className="text-[10px] text-[#5a5d64]">1R = {data.risk_distance}</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center pt-1">
              <div>
                <span className="text-[10px] text-[#8a8d93] block">Найкращий рівень</span>
                <span className="text-sm font-mono font-bold text-[#34d399]">
                  {data.best_r_from_entry !== null && data.best_r_from_entry !== undefined
                    ? `${data.best_r_from_entry > 0 ? '+' : ''}${data.best_r_from_entry}R`
                    : '—'}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-[#8a8d93] block">Найгірший рівень</span>
                <span className="text-sm font-mono font-bold text-[#f87171]">
                  {data.worst_r_from_entry !== null && data.worst_r_from_entry !== undefined
                    ? `${data.worst_r_from_entry > 0 ? '+' : ''}${data.worst_r_from_entry}R`
                    : '—'}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-[#8a8d93] block">Теоретичний R @ 4h</span>
                <span className="text-sm font-mono font-bold text-[#ededed]">
                  {data.r_at_4h_from_entry !== null && data.r_at_4h_from_entry !== undefined
                    ? `${data.r_at_4h_from_entry > 0 ? '+' : ''}${data.r_at_4h_from_entry}R`
                    : '—'}
                </span>
                {r4hTime && <span className="text-[9px] text-[#5a5d64] block">({r4hTime})</span>}
              </div>
            </div>
            <p className="text-[10px] text-[#5a5d64] italic pt-1">
              * Оцінка гіпотетичного утримання позиції від початкового входу, а не фактично отриманий результат.
            </p>
          </div>

          {/* Box 2: Post-Exit Movement from Actual Exit Price */}
          <div className="bg-[#121315] border border-[#26282c] rounded-lg p-3 space-y-2">
            <div className="flex items-center justify-between border-b border-[#1c1d20] pb-1.5">
              <span className="text-[11px] font-bold text-[#fbbf24] uppercase tracking-wide">
                2. Рух після виходу (від фактичної ціни закриття)
              </span>
              <span className="text-[10px] text-[#5a5d64]">
                {data.actual_exit_price ? `Exit: ${data.actual_exit_price}` : 'Ціну виходу не вказано'}
              </span>
            </div>
            {data.actual_exit_price ? (
              <div className="grid grid-cols-3 gap-2 text-center pt-1">
                <div>
                  <span className="text-[10px] text-[#8a8d93] block">Сприятливий (MFE)</span>
                  <span className="text-sm font-mono font-bold text-[#34d399]">
                    {data.post_exit_mfe_r !== null && data.post_exit_mfe_r !== undefined
                      ? `+${data.post_exit_mfe_r}R`
                      : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[#8a8d93] block">Несприятливий (MAE)</span>
                  <span className="text-sm font-mono font-bold text-[#f87171]">
                    {data.post_exit_mae_r !== null && data.post_exit_mae_r !== undefined
                      ? `${data.post_exit_mae_r}R`
                      : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[#8a8d93] block">Зміна через 4h</span>
                  <span className="text-sm font-mono font-bold text-[#ededed]">
                    {data.post_exit_change_at_4h_r !== null && data.post_exit_change_at_4h_r !== undefined
                      ? `${data.post_exit_change_at_4h_r > 0 ? '+' : ''}${data.post_exit_change_at_4h_r}R`
                      : '—'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="py-2.5 text-center text-[#5a5d64] text-[11px]">
                Фактичну ціну закриття не вказано — показники руху відносно точки виходу не розраховуються.
              </div>
            )}
            <div className="pt-1 flex items-center justify-between text-[11px] text-[#8a8d93] border-t border-[#1c1d20]/50">
              <span>Статус рівнів:</span>
              <span>
                {data.tp_reached ? (
                  <span className="text-[#34d399] font-semibold">Planned TP досягнуто</span>
                ) : data.sl_reached ? (
                  <span className="text-[#f87171] font-semibold">Initial SL досягнуто</span>
                ) : (
                  <span className="text-[#8a8d93]">У межах SL-TP діапазону</span>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Narrative Summary Callout */}
        {summary && (
          <div className="p-3 rounded-lg bg-[#141b24] border border-[#1e3a5f] text-xs text-[#93c5fd] leading-relaxed flex items-start gap-2.5">
            <Info className="w-4 h-4 text-[#60a5fa] shrink-0 mt-0.5" />
            <div>
              <strong className="text-[#bfdbfe] block mb-0.5">Фактичне спостереження ринкової поведінки:</strong>
              {summary}
            </div>
          </div>
        )}

        {/* Warning if any */}
        {(data.order_ambiguous || data.status === 'needs_review' || data.status === 'incomplete_data') && (
          <div className="p-2.5 rounded-lg bg-[#28251a] border border-[#443818] text-xs text-[#fbbf24] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#fbbf24] shrink-0" />
            <span>{data.status_reason || 'Порядок подій неоднозначний або дані котирувань неповні.'}</span>
          </div>
        )}

        {/* Lightweight Charts Candlestick Container */}
        <div className="bg-[#121315] border border-[#26282c] rounded-xl p-2 relative">
          <div ref={chartContainerRef} className="w-full h-[440px]" />
          <div className="flex flex-wrap items-center justify-between text-[10px] text-[#5a5d64] px-2 pt-1.5 border-t border-[#1c1d20]">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-[#38bdf8] inline-block" /> Entry ({data.entry_price})
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-[#f87171] inline-block" /> Initial SL ({data.initial_sl})
              </span>
              {data.planned_tp && (
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-0.5 bg-[#34d399] inline-block" /> Planned TP ({data.planned_tp})
                </span>
              )}
              {data.actual_exit_price && (
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-0.5 bg-[#fbbf24] inline-block" /> Actual Exit ({data.actual_exit_price})
                </span>
              )}
            </div>
            <span>Повністю охоплені M1-свічки після моменту закриття (240 хвилин)</span>
          </div>
        </div>
      </div>
    </div>
  );
};

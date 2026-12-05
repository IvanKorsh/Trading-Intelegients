import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EquityCurvePoint, MaxDrawdownInfo, SampleInfo } from '../../../api/analytics';
import { TrendingUp, AlertTriangle, ArrowUpRight, Calendar } from 'lucide-react';

interface PerformanceChartProps {
  curve: EquityCurvePoint[];
  maxDrawdown?: MaxDrawdownInfo | null;
  sampleInfo: SampleInfo;
  onTradeClick?: (ideaId: number) => void;
}

export const PerformanceChart: React.FC<PerformanceChartProps> = ({
  curve,
  maxDrawdown: _maxDrawdown,
  sampleInfo,
  onTradeClick,
}) => {
  const { t } = useTranslation(['analytics']);
  const [viewMode, setViewMode] = useState<'cum_r' | 'drawdown'>('cum_r');
  const [hoveredPoint, setHoveredPoint] = useState<EquityCurvePoint | null>(null);

  if (curve.length === 0) {
    const excludedCount = sampleInfo.excluded_no_date ?? sampleInfo.excluded_no_exit_date ?? 0;
    return (
      <div className="bg-[#161719] border border-[#26282c] rounded-lg p-6 text-center text-[#8a8d93]">
        <TrendingUp className="w-8 h-8 text-[#5a5d64] mx-auto mb-2" />
        <div className="font-semibold text-[#ededed] text-sm mb-1">Немає закритих угод у вибірці</div>
        <p className="text-xs text-[#5a5d64] max-w-sm mx-auto">
          Хронологічна крива накопиченого результату будується за підтвердженими датами закриття угод.
        </p>
        {excludedCount > 0 && (
          <div className="mt-3 inline-flex items-center gap-1.5 text-xs text-[#fbbf24] bg-[#1e1c14] border border-[#443818] px-2.5 py-1 rounded">
            <AlertTriangle className="w-3.5 h-3.5" />
            {t('analytics:chart.excluded_trades_badge', { count: excludedCount })}
          </div>
        )}
      </div>
    );
  }

  // Calculate SVG scales
  const values = curve.map((p) => (viewMode === 'cum_r' ? p.cum_r : p.drawdown_r));
  const minVal = Math.min(0, ...values);
  const maxVal = Math.max(0, ...values);
  const range = maxVal - minVal || 1;

  // Derive visible period range
  const startDate = curve.length > 0 ? curve[0].date : null;
  const endDate = curve.length > 0 ? curve[curve.length - 1].date : null;
  const periodStr =
    startDate && endDate
      ? startDate === endDate
        ? `Дата: ${startDate}`
        : `Період: ${startDate} → ${endDate}`
      : null;

  const width = 800;
  const height = 260;
  const paddingX = 40;
  const paddingY = 30;

  const getX = (index: number) => {
    if (curve.length === 1) return width / 2;
    return paddingX + (index / (curve.length - 1)) * (width - 2 * paddingX);
  };

  const getY = (val: number) => {
    return height - paddingY - ((val - minVal) / range) * (height - 2 * paddingY);
  };

  const pointsStr = curve
    .map((p, idx) => {
      const val = viewMode === 'cum_r' ? p.cum_r : p.drawdown_r;
      return `${getX(idx)},${getY(val)}`;
    })
    .join(' ');

  const zeroY = getY(0);

  return (
    <div className="bg-[#161719] border border-[#26282c] rounded-lg p-3.5 shadow-sm h-full flex flex-col justify-between">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5 pb-2 border-b border-[#26282c]/60">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
              {viewMode === 'cum_r' ? 'Cumulative Realized R' : 'Drawdown (Відхилення від піку)'}
            </h3>
            <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#121315] text-[#8a8d93] border border-[#26282c]">
              {curve.length} {curve.length === 1 ? 'угода' : curve.length < 5 ? 'угоди' : 'угод'}
            </span>
          </div>
          {periodStr && (
            <div className="text-[11px] text-[#8a8d93] mt-1 flex items-center gap-1.5 font-mono">
              <Calendar className="w-3 h-3 text-[#5a5d64] shrink-0" />
              <span>{periodStr}</span>
            </div>
          )}
        </div>

        {/* View Toggle */}
        <div className="flex items-center gap-2">
          {(sampleInfo.excluded_no_date ?? 0) > 0 && (
            <span className="text-[11px] text-[#fbbf24] bg-[#1e1c14] border border-[#443818] px-2 py-0.5 rounded flex items-center gap-1">
              <AlertTriangle className="w-3 h-3 text-[#fbbf24]" />
              {t('analytics:chart.excluded_trades_badge', { count: sampleInfo.excluded_no_date })}
            </span>
          )}

          <div className="flex items-center gap-0.5 bg-[#121315] border border-[#26282c] rounded-md p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('cum_r')}
              className={`px-3 py-1 rounded font-medium transition ${
                viewMode === 'cum_r'
                  ? 'bg-[#ededed] text-[#111213] font-semibold shadow-sm'
                  : 'text-[#8a8d93] hover:text-[#ededed]'
              }`}
            >
              {t('analytics:chart.cumulative_r_btn')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('drawdown')}
              className={`px-3 py-1 rounded font-medium transition ${
                viewMode === 'drawdown'
                  ? 'bg-[#ededed] text-[#111213] font-semibold shadow-sm'
                  : 'text-[#8a8d93] hover:text-[#ededed]'
              }`}
            >
              {t('analytics:chart.drawdown_btn')}
            </button>
          </div>
        </div>
      </div>

      {/* SVG Container */}
      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-56 select-none"
          onMouseLeave={() => setHoveredPoint(null)}
        >
          <defs>
            <linearGradient id="curveGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34d399" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#34d399" stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id="ddGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f87171" stopOpacity="0.0" />
              <stop offset="100%" stopColor="#f87171" stopOpacity="0.12" />
            </linearGradient>
          </defs>

          {/* Zero baseline */}
          <line
            x1={paddingX}
            y1={zeroY}
            x2={width - paddingX}
            y2={zeroY}
            stroke="#26282c"
            strokeDasharray="4 4"
            strokeWidth="1"
          />

          {/* Area fill */}
          {curve.length > 1 && (
            <polygon
              points={`${getX(0)},${zeroY} ${pointsStr} ${getX(curve.length - 1)},${zeroY}`}
              fill={viewMode === 'cum_r' ? 'url(#curveGradient)' : 'url(#ddGradient)'}
            />
          )}

          {/* Line stroke */}
          <polyline
            fill="none"
            stroke={viewMode === 'cum_r' ? '#34d399' : '#f87171'}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={pointsStr}
          />

          {/* Interactive point circles */}
          {curve.map((p, idx) => {
            const val = viewMode === 'cum_r' ? p.cum_r : p.drawdown_r;
            const cx = getX(idx);
            const cy = getY(val);
            const isHovered = hoveredPoint?.execution_id === p.execution_id;

            return (
              <g
                key={p.execution_id}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredPoint(p)}
                onClick={() => onTradeClick?.(p.idea_id)}
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={isHovered ? 5 : 3}
                  fill={isHovered ? '#ededed' : viewMode === 'cum_r' ? '#34d399' : '#f87171'}
                  stroke="#161719"
                  strokeWidth="2"
                  className="transition-all"
                />
              </g>
            );
          })}
        </svg>

        {/* Hovered Tooltip Card */}
        {hoveredPoint && (
          <div className="absolute top-2 right-4 bg-[#121315] border border-[#26282c] rounded-lg p-2.5 shadow-xl text-xs z-20">
            <div className="flex items-center justify-between gap-4 font-semibold text-[#ededed] mb-1">
              <span>Угода #{hoveredPoint.execution_id}</span>
              <span
                className={`font-mono font-medium ${
                  hoveredPoint.realized_r > 0
                    ? 'text-[#34d399]'
                    : hoveredPoint.realized_r < 0
                    ? 'text-[#f87171]'
                    : 'text-[#8a8d93]'
                }`}
              >
                {hoveredPoint.realized_r > 0 ? `+${hoveredPoint.realized_r}R` : `${hoveredPoint.realized_r}R`}
              </span>
            </div>
            <div className="text-[11px] text-[#8a8d93] space-y-0.5">
              <div>
                Дата: {hoveredPoint.date} {hoveredPoint.time || ''}{' '}
                {hoveredPoint.date_source === 'historical_trade_date' && (
                  <span className="text-[#60a5fa] text-[10px] font-mono">(дата угоди)</span>
                )}
              </div>
              <div>Накопичено: <span className="font-semibold text-[#ededed]">{hoveredPoint.cum_r}R</span></div>
              <div>Drawdown: <span className="text-[#f87171]">{hoveredPoint.drawdown_r}R</span></div>
            </div>
            {onTradeClick && (
              <button
                type="button"
                onClick={() => onTradeClick(hoveredPoint.idea_id)}
                className="mt-2 flex items-center gap-1 text-[10px] font-medium text-[#ededed] hover:underline"
              >
                Відкрити в журналі <ArrowUpRight className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

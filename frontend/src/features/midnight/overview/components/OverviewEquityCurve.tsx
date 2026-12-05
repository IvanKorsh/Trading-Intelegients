import React, { useState } from 'react';
import type { AnalyticsPerformanceResponse, EquityCurvePoint } from '../../../../api/analytics';
import { LineChart, AlertCircle, TrendingUp, Info } from 'lucide-react';

interface OverviewEquityCurveProps {
  performance: AnalyticsPerformanceResponse | null;
  isMultiAccount: boolean;
  onSelectTrade?: (ideaId: number) => void;
}

export const OverviewEquityCurve: React.FC<OverviewEquityCurveProps> = ({
  performance,
  isMultiAccount,
  onSelectTrade,
}) => {
  const [hoveredPoint, setHoveredPoint] = useState<EquityCurvePoint | null>(null);

  if (isMultiAccount) {
    return (
      <div className="liquid-glass rounded-2xl p-5 flex flex-col justify-between h-[340px]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <LineChart className="w-4 h-4 text-[#38BDF8]" />
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">
              Cumulative Equity Curve
            </h3>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/25">
            Multi-Account View
          </span>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h4 className="text-sm font-bold text-white">Select a Specific Account</h4>
          <p className="text-xs text-slate-400 max-w-md leading-relaxed">
            Per strict financial architecture rules, Realized R is calculated relative to each individual account's initial balance and risk baseline. Choose an account from the header to inspect its continuous R curve and drawdown depth.
          </p>
        </div>
      </div>
    );
  }

  const curveData = performance?.equity_curve || [];

  if (curveData.length === 0) {
    return (
      <div className="liquid-glass rounded-2xl p-5 flex flex-col justify-between h-[340px]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <LineChart className="w-4 h-4 text-[#38BDF8]" />
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">
              Cumulative Equity Curve (R)
            </h3>
          </div>
          <span className="text-[10px] font-mono text-slate-400">0 Executions</span>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-slate-800/80 border border-slate-700/60 flex items-center justify-center text-slate-500">
            <LineChart className="w-5 h-5" />
          </div>
          <p className="text-xs text-slate-400">
            No closed executions recorded for this account yet.
          </p>
        </div>
      </div>
    );
  }

  // Prepend baseline starting at 0R if not present
  const pointsData: Array<{ index: number; date: string; realized_r: number; cum_r: number; idea_id?: number }> = [
    { index: 0, date: 'Start', realized_r: 0, cum_r: 0 },
    ...curveData.map((pt, i) => ({
      index: i + 1,
      date: pt.date,
      realized_r: pt.realized_r,
      cum_r: pt.cum_r,
      idea_id: pt.idea_id,
    })),
  ];

  const activePoint = hoveredPoint || curveData[curveData.length - 1];
  const finalCumR = curveData[curveData.length - 1]?.cum_r ?? 0;
  const isNetPositive = finalCumR >= 0;

  // SVG Chart Geometry
  const width = 760;
  const height = 240;
  const padLeft = 45;
  const padRight = 20;
  const padTop = 25;
  const padBottom = 35;

  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const rValues = pointsData.map((p) => p.cum_r);
  let minR = Math.min(0, ...rValues);
  let maxR = Math.max(0, ...rValues);
  const rPadding = Math.max(1, (maxR - minR) * 0.15);
  minR = Math.floor(minR - rPadding);
  maxR = Math.ceil(maxR + rPadding);
  const rRange = maxR - minR || 1;

  const zeroY = padTop + chartH - ((0 - minR) / rRange) * chartH;

  const coordinates = pointsData.map((pt, i) => {
    const x = padLeft + (i / (pointsData.length - 1 || 1)) * chartW;
    const y = padTop + chartH - ((pt.cum_r - minR) / rRange) * chartH;
    return { x, y, pt };
  });

  // Construct SVG Bezier path
  let pathD = `M ${coordinates[0].x} ${coordinates[0].y}`;
  for (let i = 0; i < coordinates.length - 1; i++) {
    const p0 = coordinates[i];
    const p1 = coordinates[i + 1];
    const cpX = (p0.x + p1.x) / 2;
    pathD += ` C ${cpX} ${p0.y}, ${cpX} ${p1.y}, ${p1.x} ${p1.y}`;
  }

  const fillD = `${pathD} L ${coordinates[coordinates.length - 1].x} ${zeroY} L ${coordinates[0].x} ${zeroY} Z`;

  // Y-axis grid ticks (e.g. 4 ticks)
  const ticksCount = 4;
  const yTicks = Array.from({ length: ticksCount + 1 }, (_, i) => {
    const val = minR + (i / ticksCount) * (maxR - minR);
    const y = padTop + chartH - ((val - minR) / rRange) * chartH;
    return { val: Number(val.toFixed(1)), y };
  });

  return (
    <div className="liquid-glass rounded-2xl p-5 flex flex-col justify-between space-y-3">
      {/* Header Row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white uppercase tracking-wider">
            <LineChart className="w-4 h-4 text-[#38BDF8]" />
            <span>Cumulative Equity Curve (R)</span>
          </div>

          <div className="flex items-center gap-1 font-mono text-xs">
            <span
              className={`font-bold ${
                isNetPositive ? 'text-[#10D6A0]' : 'text-[#F65F72]'
              }`}
            >
              {isNetPositive ? '+' : ''}
              {finalCumR.toFixed(2)}R
            </span>
            <span className="text-slate-400 text-[11px]">
              ({curveData.length} closed trades)
            </span>
          </div>
        </div>

        {/* Hover inspector badge */}
        {hoveredPoint && (
          <div className="hidden sm:flex items-center gap-2 text-xs font-mono px-2.5 py-1 rounded-lg subtle-glass border border-blue-500/30 text-slate-200">
            <span>{hoveredPoint.date}</span>
            <span className="text-slate-500">|</span>
            <span>
              Realized:{' '}
              <strong
                className={
                  hoveredPoint.realized_r >= 0
                    ? 'text-[#10D6A0]'
                    : 'text-[#F65F72]'
                }
              >
                {hoveredPoint.realized_r >= 0 ? '+' : ''}
                {hoveredPoint.realized_r.toFixed(2)}R
              </strong>
            </span>
            <span className="text-slate-500">|</span>
            <span>
              Cum:{' '}
              <strong className="text-white">
                {hoveredPoint.cum_r.toFixed(2)}R
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Interactive SVG Chart */}
      <div className="relative w-full aspect-[21/9] sm:aspect-[2.6/1]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full overflow-visible select-none"
        >
          <defs>
            <linearGradient id="midnightEquityGrad" x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={isNetPositive ? '#10D6A0' : '#F65F72'}
                stopOpacity="0.30"
              />
              <stop
                offset="80%"
                stopColor={isNetPositive ? '#10D6A0' : '#F65F72'}
                stopOpacity="0.02"
              />
              <stop offset="100%" stopColor="transparent" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Grid lines */}
          {yTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={tick.y}
                x2={width - padRight}
                y2={tick.y}
                stroke="rgba(165, 193, 235, 0.10)"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 8}
                y={tick.y + 3.5}
                textAnchor="end"
                className="text-[10px] fill-slate-400 font-mono"
              >
                {tick.val}R
              </text>
            </g>
          ))}

          {/* Zero Line */}
          <line
            x1={padLeft}
            y1={zeroY}
            x2={width - padRight}
            y2={zeroY}
            stroke="rgba(148, 163, 184, 0.25)"
            strokeWidth="1.2"
          />

          {/* Gradient Area Fill */}
          <path d={fillD} fill="url(#midnightEquityGrad)" />

          {/* Main Stroke Path */}
          <path
            d={pathD}
            fill="none"
            stroke={isNetPositive ? '#10D6A0' : '#F65F72'}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Interactive Points */}
          {coordinates.slice(1).map((coord, i) => {
            const isHovered = hoveredPoint?.execution_id === curveData[i]?.execution_id;
            return (
              <g
                key={i}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredPoint(curveData[i])}
                onMouseLeave={() => setHoveredPoint(null)}
                onClick={() => {
                  if (curveData[i]?.idea_id && onSelectTrade) {
                    onSelectTrade(curveData[i].idea_id);
                  }
                }}
              >
                <circle
                  cx={coord.x}
                  cy={coord.y}
                  r={isHovered ? 5.5 : 3}
                  className={`transition-all ${
                    isHovered
                      ? 'fill-white stroke-[#3278F6] stroke-2'
                      : isNetPositive
                      ? 'fill-[#10D6A0]'
                      : 'fill-[#F65F72]'
                  }`}
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Footer Info */}
      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-[rgba(165,193,235,0.10)] font-mono">
        <div>
          Baseline:{' '}
          <span className="text-slate-300">
            {curveData[0]?.date || '—'}
          </span>
        </div>
        <div>
          Latest Trade:{' '}
          <span className="text-slate-300">
            {curveData[curveData.length - 1]?.date || '—'}
          </span>
        </div>
      </div>
    </div>
  );
};

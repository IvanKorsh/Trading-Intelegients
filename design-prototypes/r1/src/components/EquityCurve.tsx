import React, { useState } from 'react';
import { Info } from 'lucide-react';
import { EQUITY_CURVE_DATA } from '../data/mockData';

interface EquityCurveProps {
  onPointSelect?: (point: (typeof EQUITY_CURVE_DATA)[0]) => void;
}

export const EquityCurve: React.FC<EquityCurveProps> = () => {
  const [metricMode, setMetricMode] = useState<'balance' | 'pct' | 'r'>('balance');
  const [hoverIndex, setHoverIndex] = useState<number>(9); // Default to Sep 12 highlight as in mockup

  const data = EQUITY_CURVE_DATA;
  const activePoint = data[hoverIndex] || data[data.length - 1];

  // SVG dimensions
  const width = 640;
  const height = 230;
  const padLeft = 45;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 35;

  const chartWidth = width - padLeft - padRight;
  const chartHeight = height - padTop - padBottom;

  const getVal = (d: (typeof data)[0]) => {
    if (metricMode === 'pct') return d.pct;
    if (metricMode === 'r') return d.r;
    return d.balance;
  };

  const values = data.map(getVal);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const yPadding = (maxVal - minVal) * 0.1 || 1;
  const yMin = Math.floor(minVal - yPadding);
  const yMax = Math.ceil(maxVal + yPadding);
  const yRange = yMax - yMin || 1;

  const points = data.map((d, i) => {
    const x = padLeft + (i / (data.length - 1)) * chartWidth;
    const y = padTop + chartHeight - ((getVal(d) - yMin) / yRange) * chartHeight;
    return { x, y, d };
  });

  // Smooth bezier path
  let pathD = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cp1x = p0.x + (p1.x - p0.x) / 2;
    const cp1y = p0.y;
    const cp2x = p0.x + (p1.x - p0.x) / 2;
    const cp2y = p1.y;
    pathD += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p1.x} ${p1.y}`;
  }

  const fillD = `${pathD} L ${points[points.length - 1].x} ${padTop + chartHeight} L ${points[0].x} ${padTop + chartHeight} Z`;

  // Y-axis grid levels
  const yGridTicks = [9000, 10000, 11000, 12000, 13000];

  return (
    <div className="glass-panel rounded-2xl p-4 flex flex-col justify-between">
      {/* Chart Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
            <span>Equity Curve</span>
            <Info className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className="flex items-center gap-1.5 ml-2">
            <span className="text-xs font-bold text-[#10D6A0] font-mono">+12.4%</span>
            <span className="text-xs font-semibold text-[#10D6A0] font-mono">+$1,245.80</span>
          </div>
        </div>

        {/* View Toggle */}
        <div className="flex items-center gap-1 bg-[#17263D]/80 p-0.5 rounded-lg border border-slate-700/50 text-[11px]">
          <button
            onClick={() => setMetricMode('balance')}
            className={`px-2 py-0.5 rounded font-medium transition-all ${
              metricMode === 'balance' ? 'bg-[#3278F6] text-white shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            Balance
          </button>
          <button
            onClick={() => setMetricMode('pct')}
            className={`px-2 py-0.5 rounded font-medium transition-all ${
              metricMode === 'pct' ? 'bg-[#3278F6] text-white shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            % Return
          </button>
          <button
            onClick={() => setMetricMode('r')}
            className={`px-2 py-0.5 rounded font-medium transition-all ${
              metricMode === 'r' ? 'bg-[#3278F6] text-white shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            Cumulative R
          </button>
        </div>
      </div>

      {/* Interactive Chart Container */}
      <div className="relative w-full aspect-[21/9] sm:aspect-[2.4/1]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full overflow-visible select-none"
        >
          <defs>
            <linearGradient id="equityGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10D6A0" stopOpacity="0.32" />
              <stop offset="70%" stopColor="#10D6A0" stopOpacity="0.04" />
              <stop offset="100%" stopColor="#10D6A0" stopOpacity="0.0" />
            </linearGradient>
            <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Horizontal Grid lines and Y Labels */}
          {yGridTicks.map((tickVal) => {
            const yPos =
              padTop + chartHeight - ((tickVal - 9000) / 4000) * chartHeight;
            return (
              <g key={tickVal}>
                <line
                  x1={padLeft}
                  y1={yPos}
                  x2={width - padRight}
                  y2={yPos}
                  stroke="rgba(148, 163, 184, 0.08)"
                  strokeDasharray="4 4"
                />
                <text
                  x={padLeft - 8}
                  y={yPos + 3}
                  textAnchor="end"
                  className="text-[10px] fill-slate-400 font-mono"
                >
                  {tickVal >= 1000 ? `${tickVal / 1000}K` : tickVal}
                </text>
              </g>
            );
          })}

          {/* Area Fill */}
          <path d={fillD} fill="url(#equityGradient)" />

          {/* Curve Line */}
          <path
            d={pathD}
            fill="none"
            stroke="#10D6A0"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#glow)"
          />

          {/* Vertical tracker line for hover */}
          {points[hoverIndex] && (
            <line
              x1={points[hoverIndex].x}
              y1={padTop}
              x2={points[hoverIndex].x}
              y2={padTop + chartHeight}
              stroke="rgba(56, 189, 248, 0.4)"
              strokeDasharray="3 3"
              strokeWidth="1.2"
            />
          )}

          {/* Active Data Point Pin */}
          {points[hoverIndex] && (
            <g>
              <circle
                cx={points[hoverIndex].x}
                cy={points[hoverIndex].y}
                r="6"
                className="fill-[#10D6A0]/30 animate-ping"
              />
              <circle
                cx={points[hoverIndex].x}
                cy={points[hoverIndex].y}
                r="4.5"
                fill="#FFFFFF"
                stroke="#10D6A0"
                strokeWidth="2.5"
              />
            </g>
          )}

          {/* X Axis Labels */}
          {points
            .filter((_, idx) => idx % 2 === 0 || idx === points.length - 1)
            .map((p, idx) => (
              <text
                key={idx}
                x={p.x}
                y={height - 8}
                textAnchor="middle"
                className="text-[10px] fill-slate-400 font-mono"
              >
                {p.d.date}
              </text>
            ))}

          {/* Invisible interactive hover rects */}
          {points.map((p, idx) => (
            <rect
              key={idx}
              x={p.x - chartWidth / (data.length * 2)}
              y={padTop}
              width={chartWidth / data.length}
              height={chartHeight}
              fill="transparent"
              className="cursor-pointer"
              onMouseEnter={() => setHoverIndex(idx)}
            />
          ))}
        </svg>

        {/* Floating Tooltip Box */}
        {points[hoverIndex] && (
          <div
            className="absolute pointer-events-none transform -translate-x-1/2 -translate-y-full mb-3 bg-[#17263D]/95 border border-slate-600/50 shadow-xl px-2.5 py-1.5 rounded-lg text-center backdrop-blur-md transition-all duration-150"
            style={{
              left: `${(points[hoverIndex].x / width) * 100}%`,
              top: `${(points[hoverIndex].y / height) * 100}%`,
            }}
          >
            <div className="text-[10px] text-slate-400 font-medium">
              {activePoint.date}, 2024
            </div>
            <div className="text-xs font-bold text-white font-mono flex items-center justify-center gap-1.5 mt-0.5">
              <span>${activePoint.balance.toLocaleString()}</span>
              <span className="text-[#10D6A0] text-[11px]">+{activePoint.pct}%</span>
              <span className="text-[#A278F7] text-[10px] font-mono">({activePoint.r}R)</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

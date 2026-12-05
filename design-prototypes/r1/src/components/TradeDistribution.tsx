import React, { useState } from 'react';
import { Info, ChevronDown } from 'lucide-react';

export const TradeDistribution: React.FC = () => {
  const [filterMode, setFilterMode] = useState<'direction' | 'setup'>('direction');
  const [hoveredSlice, setHoveredSlice] = useState<number | null>(null);

  const directionData = [
    { label: 'Long', count: 8, pct: 61.5, color: '#10D6A0' },
    { label: 'Short', count: 3, pct: 23.1, color: '#F65F72' },
    { label: 'Breakout', count: 1, pct: 7.7, color: '#38BDF8' },
    { label: 'Pullback', count: 1, pct: 7.7, color: '#A278F7' },
  ];

  const setupData = [
    { label: 'Breakout', count: 5, pct: 38.5, color: '#38BDF8' },
    { label: 'Pullback', count: 3, pct: 23.1, color: '#A278F7' },
    { label: 'Trend Cont.', count: 3, pct: 23.1, color: '#10D6A0' },
    { label: 'Liquidity Grab', count: 2, pct: 15.3, color: '#F59E0B' },
  ];

  const currentData = filterMode === 'direction' ? directionData : setupData;
  const totalTrades = currentData.reduce((acc, curr) => acc + curr.count, 0);

  // Donut geometry (slightly more compact for dense dashboards)
  const size = 160;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let accumulatedPercent = 0;

  return (
    <div className="glass-panel rounded-2xl p-4 flex flex-col justify-between h-full">
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
          <span>Trade Distribution</span>
          <Info className="w-3.5 h-3.5 text-slate-400" />
        </div>
        <div className="relative">
          <button
            onClick={() => setFilterMode(filterMode === 'direction' ? 'setup' : 'direction')}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#17263D]/80 border border-slate-700/50 text-[11px] font-medium text-slate-300 hover:text-white transition-colors"
          >
            <span>{filterMode === 'direction' ? 'By Direction' : 'By Setup'}</span>
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>
        </div>
      </div>

      {/* Donut and Legend Flex */}
      <div className="flex flex-row items-center justify-center gap-3 sm:gap-5 my-auto py-1">
        {/* Donut SVG */}
        <div className="relative flex items-center justify-center shrink-0">
          <svg width={size} height={size} className="transform -rotate-90">
            {currentData.map((item, idx) => {
              const strokeDasharray = `${(item.pct / 100) * circumference} ${circumference}`;
              const strokeDashoffset = -((accumulatedPercent / 100) * circumference);
              accumulatedPercent += item.pct;

              const isHovered = hoveredSlice === idx;

              return (
                <circle
                  key={idx}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  stroke={item.color}
                  strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                  strokeDasharray={strokeDasharray}
                  strokeDashoffset={strokeDashoffset}
                  fill="transparent"
                  className="transition-all duration-300 cursor-pointer"
                  style={{
                    filter: isHovered ? 'drop-shadow(0 0 6px rgba(255,255,255,0.4))' : 'none',
                    opacity: hoveredSlice !== null && !isHovered ? 0.45 : 1,
                  }}
                  onMouseEnter={() => setHoveredSlice(idx)}
                  onMouseLeave={() => setHoveredSlice(null)}
                />
              );
            })}
          </svg>

          {/* Center Label */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
            <span className="text-xl font-bold text-white font-mono leading-none">
              {hoveredSlice !== null ? currentData[hoveredSlice].count : totalTrades}
            </span>
            <span className="text-[10px] text-slate-400 font-medium mt-0.5">
              {hoveredSlice !== null ? currentData[hoveredSlice].label : 'Trades'}
            </span>
          </div>
        </div>

        {/* Legend */}
        <div className="space-y-1.5 text-xs shrink-0">
          {currentData.map((item, idx) => {
            const isHovered = hoveredSlice === idx;
            return (
              <div
                key={idx}
                className={`flex items-center gap-2 cursor-pointer transition-opacity ${
                  hoveredSlice !== null && !isHovered ? 'opacity-40' : 'opacity-100'
                }`}
                onMouseEnter={() => setHoveredSlice(idx)}
                onMouseLeave={() => setHoveredSlice(null)}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm"
                  style={{ backgroundColor: item.color }}
                />
                <span className="text-slate-300 font-medium text-[11px] sm:text-xs">{item.label}</span>
                <span className="text-slate-400 font-mono text-[10px] sm:text-[11px] ml-1">
                  {item.count} ({item.pct}%)
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

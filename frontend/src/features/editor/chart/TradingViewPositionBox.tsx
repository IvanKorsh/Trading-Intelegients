import React from 'react';
import { Move, MoveHorizontal } from 'lucide-react';
import { formatUnixSecToKyivDateTime } from '../../../utils/dateTime';
import type { BoxGeometry, DragTargetType } from './chartTypes';

interface TradingViewPositionBoxProps {
  direction: 'Long' | 'Short';
  boxGeometry: BoxGeometry;
  boxCoords: { left: number; width: number };
  entryPrice: number;
  slPrice: number;
  tpPrice: number;
  currentRr: number | null;
  draggingLine: DragTargetType;
  hoveredLine: DragTargetType;
  draggedTimeBadge: string | null;
  boxStartTime: number | null;
  snappedOhlcLabel?: string | null;
  formatPrice: (val: number) => string;
  startDrag: (target: Exclude<DragTargetType, null>) => void;
  onApplyPresetRr: (presetRr: number) => void;
}

export const TradingViewPositionBox: React.FC<TradingViewPositionBoxProps> = ({
  direction,
  boxGeometry,
  boxCoords,
  entryPrice,
  slPrice,
  tpPrice,
  currentRr,
  draggingLine,
  hoveredLine,
  draggedTimeBadge,
  boxStartTime,
  snappedOhlcLabel,
  formatPrice,
  startDrag,
  onApplyPresetRr,
}) => {
  const isDraggingAny = draggingLine !== null;

  return (
    <div
      data-testid="tradingview-position-box"
      className="absolute inset-0 pointer-events-none select-none overflow-hidden"
    >
      {/* Vertical Guide Line on the Entry Candle when dragging entry point */}
      {draggingLine === 'startTime' && (
        <div
          data-testid="tv-entry-candle-guide"
          style={{ left: `${boxCoords.left}px` }}
          className="absolute top-0 bottom-0 pointer-events-none z-20 border-l border-dashed border-[#38bdf8]/85 shadow-[0_0_8px_rgba(56,189,248,0.5)]"
        />
      )}

      {/* 1. Target (Profit) Shaded Box */}
      <div
        data-testid="tv-box-target"
        style={{
          top: `${boxGeometry.targetTop}px`,
          height: `${boxGeometry.targetHeight}px`,
          left: `${boxCoords.left}px`,
          width: `${boxCoords.width}px`,
          backgroundColor: 'rgba(8, 153, 129, 0.16)',
          border: '1px solid rgba(8, 153, 129, 0.75)',
          zIndex: 10,
        }}
        className="absolute pointer-events-auto transition-colors"
      >
        {/* Target Edge Drag Handle */}
        <div
          data-testid="tv-handle-target"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            startDrag('tp');
          }}
          className={`absolute left-1/2 -translate-x-1/2 ${
            direction === 'Long' ? '-top-1.5' : '-bottom-1.5'
          } w-3 h-3 bg-white border-2 border-[#089981] rounded-xs cursor-ns-resize shadow-md hover:scale-125 transition-transform z-30`}
          title="Потягніть для зміни Take Profit"
        />

        {/* Target Floating Badge — placed OUTSIDE the outer border & translucent */}
        <div
          className={`absolute right-1.5 ${
            direction === 'Long' ? '-top-5' : '-bottom-5'
          } z-20 flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-mono font-semibold bg-[#089981]/55 hover:bg-[#089981]/90 text-white/95 border border-[#089981]/60 backdrop-blur-[2px] whitespace-nowrap select-none transition-opacity ${
            isDraggingAny && draggingLine !== 'tp' ? 'opacity-20 pointer-events-none' : 'opacity-85'
          }`}
        >
          <span>TP: {formatPrice(tpPrice)}</span>
          <span className="opacity-85 font-normal">
            (+{boxGeometry.targetPctCalc}%)
          </span>
        </div>
      </div>

      {/* 2. Stop Loss (Risk) Shaded Box */}
      <div
        data-testid="tv-box-stop"
        style={{
          top: `${boxGeometry.stopTop}px`,
          height: `${boxGeometry.stopHeight}px`,
          left: `${boxCoords.left}px`,
          width: `${boxCoords.width}px`,
          backgroundColor: 'rgba(242, 54, 69, 0.16)',
          border: '1px solid rgba(242, 54, 69, 0.75)',
          zIndex: 10,
        }}
        className="absolute pointer-events-auto transition-colors"
      >
        {/* Stop Edge Drag Handle */}
        <div
          data-testid="tv-handle-stop"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            startDrag('sl');
          }}
          className={`absolute left-1/2 -translate-x-1/2 ${
            direction === 'Long' ? '-bottom-1.5' : '-top-1.5'
          } w-3 h-3 bg-white border-2 border-[#f23645] rounded-xs cursor-ns-resize shadow-md hover:scale-125 transition-transform z-30`}
          title="Потягніть для зміни Stop Loss"
        />

        {/* Stop Floating Badge — placed OUTSIDE the outer border & translucent */}
        <div
          className={`absolute right-1.5 ${
            direction === 'Long' ? '-bottom-5' : '-top-5'
          } z-20 flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-mono font-semibold bg-[#f23645]/55 hover:bg-[#f23645]/90 text-white/95 border border-[#f23645]/60 backdrop-blur-[2px] whitespace-nowrap select-none transition-opacity ${
            isDraggingAny && draggingLine !== 'sl' ? 'opacity-20 pointer-events-none' : 'opacity-85'
          }`}
        >
          <span>SL: {formatPrice(slPrice)}</span>
          <span className="opacity-85 font-normal">
            (-{boxGeometry.stopPctCalc}%)
          </span>
        </div>
      </div>

      {/* 3. Entry Line Divider, 2D Entry Point Handle & Translucent Right-Side Pill */}
      <div
        data-testid="tv-box-entry-line"
        style={{
          top: `${boxGeometry.entryY}px`,
          left: `${boxCoords.left}px`,
          width: `${boxCoords.width}px`,
        }}
        className="absolute pointer-events-auto border-t-2 border-[#38bdf8]/90 z-20"
      >
        {/* Left 2D Entry Point Handle (Moves BOTH Horizontally for Candle Time AND Vertically for Entry Price!) */}
        <div
          data-testid="tv-handle-entry-left"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            startDrag('startTime');
          }}
          className="absolute -left-2 -top-2 w-4 h-4 bg-white border-2 border-[#38bdf8] rounded-full cursor-move shadow-[0_0_10px_rgba(56,189,248,0.8)] hover:scale-125 transition-transform z-30 flex items-center justify-center group"
          title="Точка входу (2D): тягніть у будь-який бік, щоб навести прямо на свічку і ціну входу"
        >
          <Move className="w-2.5 h-2.5 text-[#0284c7]" />

          {/* Floating Entry Time & Price Tooltip on Drag (Positioned high above so it never covers the candle) */}
          {(draggingLine === 'startTime' || hoveredLine === 'startTime') && (
            <div
              data-testid="entry-time-hud-badge"
              className="absolute -top-9 left-0 whitespace-nowrap px-2 py-0.5 rounded bg-[#090d16]/80 border border-[#38bdf8]/70 text-[#38bdf8] font-mono text-[9.5px] font-bold shadow-lg backdrop-blur-[2px] flex items-center gap-1.5 z-40 pointer-events-none"
            >
              <span>⏱️ {draggedTimeBadge || (boxStartTime ? `${formatUnixSecToKyivDateTime(boxStartTime).date} ${formatUnixSecToKyivDateTime(boxStartTime).time}` : '—')}</span>
              <span className="text-white/50">|</span>
              <span className="text-white">@{formatPrice(entryPrice)}</span>
              {snappedOhlcLabel && (
                <span className="px-1 py-0.1 rounded bg-[#38bdf8]/25 text-[#38bdf8] text-[8.5px]">
                  🧲 {snappedOhlcLabel}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Compact, Translucent Entry / R:R Pill — Shifted to the RIGHT side so the entry candles on the left/center are 100% clear! */}
        <div
          className={`absolute right-2 -top-6 z-30 flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#090d16]/45 hover:bg-[#090d16]/90 border border-[#38bdf8]/40 hover:border-[#38bdf8] text-white/90 shadow-sm backdrop-blur-[2px] font-mono text-[9.5px] whitespace-nowrap transition-all ${
            isDraggingAny && draggingLine !== 'moveBox'
              ? 'opacity-15 pointer-events-none'
              : 'opacity-80 hover:opacity-100'
          }`}
        >
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              startDrag('moveBox');
            }}
            className="flex items-center gap-1.5 cursor-move"
            title="Потягніть, щоб перемістити весь бокс позиції разом зі збереженням SL та TP"
          >
            <span className="text-[#38bdf8] font-bold">@{formatPrice(entryPrice)}</span>
            <span className="text-white/30">•</span>
            <span className="text-[#4ade80] font-bold">
              {currentRr ? `${currentRr.toFixed(2)}R` : '—'}
            </span>
          </div>

          {/* Quick Presets Inside Pill */}
          <div className="flex items-center gap-0.5 pl-1 border-l border-white/15">
            {[2, 3].map((val) => (
              <button
                key={val}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onApplyPresetRr(val);
                }}
                className="px-1 py-0.1 rounded text-[8.5px] bg-white/10 hover:bg-[#38bdf8]/30 text-[#93c5fd] hover:text-white transition cursor-pointer"
                title={`Встановити R:R 1:${val}`}
              >
                1:{val}
              </button>
            ))}
          </div>
        </div>

        {/* Right Entry Handle (Vertical Drag for Entry Price only) */}
        <div
          data-testid="tv-handle-entry-right"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            startDrag('entry');
          }}
          className="absolute -right-1.5 -top-1.5 w-3 h-3 bg-white border-2 border-[#38bdf8] rounded-xs cursor-ns-resize shadow-md hover:scale-125 transition-transform"
          title="Потягніть вгору/вниз для зміни тільки ціни Entry"
        />
      </div>

      {/* 4. Right Edge Horizontal Stretch Handle */}
      <div
        data-testid="tv-handle-width"
        style={{
          top: `${(boxGeometry.targetTop + boxGeometry.stopTop + boxGeometry.stopHeight) / 2 - 12}px`,
          left: `${boxCoords.left + boxCoords.width}px`,
        }}
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          startDrag('width');
        }}
        className="absolute z-30 pointer-events-auto -translate-x-1/2 flex items-center justify-center w-3.5 h-6 rounded-xs bg-[#0f172a]/80 border border-[#38bdf8]/70 text-[#38bdf8] cursor-ew-resize hover:bg-[#38bdf8] hover:text-black transition shadow-md"
        title="Потягніть вправо/вліво для зміни ширини боксу позиції"
      >
        <MoveHorizontal className="w-2.5 h-2.5" />
      </div>
    </div>
  );
};

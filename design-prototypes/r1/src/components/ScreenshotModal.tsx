import React, { useEffect, useState } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';

interface ScreenshotModalProps {
  isOpen: boolean;
  imageUrl: string;
  title: string;
  onClose: () => void;
}

export const ScreenshotModal: React.FC<ScreenshotModalProps> = ({
  isOpen,
  imageUrl,
  title,
  onClose,
}) => {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8 bg-black/85 backdrop-blur-lg animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative max-w-5xl w-full max-h-[90vh] flex flex-col rounded-2xl glass-panel-elevated overflow-hidden border border-slate-700/80 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-700/60 bg-[#101C31]/95">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#10D6A0]"></span>
            <span className="text-sm font-bold text-white tracking-wide">{title}</span>
            <span className="text-xs text-slate-400 font-mono">(High Resolution View)</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setZoom((z) => Math.min(z + 0.25, 2.5))}
              className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 transition-colors"
              title="Zoom In"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              onClick={() => setZoom((z) => Math.max(z - 0.25, 0.75))}
              className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 transition-colors"
              title="Zoom Out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              onClick={() => setZoom(1)}
              className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 transition-colors"
              title="Reset Zoom"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white hover:bg-rose-500/30 transition-colors ml-2"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Image Display Canvas */}
        <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-[#070D1B]">
          <div
            className="transition-transform duration-200 ease-out origin-center"
            style={{ transform: `scale(${zoom})` }}
          >
            {/* Embedded high-tech demo chart visual */}
            <div className="relative rounded-xl overflow-hidden border border-slate-700/50 shadow-2xl bg-[#0D1527] w-[860px] h-[480px] p-6 flex flex-col justify-between">
              {/* Chart top bar */}
              <div className="flex items-center justify-between text-xs text-slate-400 border-b border-slate-800 pb-3">
                <div className="flex items-center gap-3">
                  <span className="font-bold text-white text-sm">BINANCE:BTCUSDT · 15m</span>
                  <span className="text-emerald-400 font-mono font-semibold">O: 67,230 H: 69,920 L: 67,110 C: 69,850</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20 text-[10px]">
                    FVG + Breakout
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px]">
                    Target Hit +2.1R
                  </span>
                </div>
              </div>

              {/* Synthetic Candlestick Canvas SVG */}
              <div className="relative flex-1 py-4">
                <svg viewBox="0 0 800 320" className="w-full h-full">
                  {/* Grid lines */}
                  {[60, 120, 180, 240, 300].map((y) => (
                    <line key={y} x1="0" y1={y} x2="800" y2={y} stroke="rgba(148, 163, 184, 0.08)" strokeDasharray="3 3" />
                  ))}

                  {/* Entry Line */}
                  <line x1="120" y1="210" x2="720" y2="210" stroke="#38BDF8" strokeWidth="1.5" strokeDasharray="5 4" />
                  <text x="125" y="202" fill="#38BDF8" className="text-[11px] font-mono font-bold">
                    ENTRY: 67,230 (Risk 1.0%)
                  </text>

                  {/* Target Line */}
                  <line x1="280" y1="70" x2="720" y2="70" stroke="#10D6A0" strokeWidth="1.5" strokeDasharray="5 4" />
                  <text x="285" y="62" fill="#10D6A0" className="text-[11px] font-mono font-bold">
                    TAKE PROFIT: 69,850 (+2.1R)
                  </text>

                  {/* Stop Loss Line */}
                  <line x1="120" y1="270" x2="350" y2="270" stroke="#F65F72" strokeWidth="1.5" strokeDasharray="5 4" />
                  <text x="125" y="285" fill="#F65F72" className="text-[11px] font-mono font-bold">
                    STOP LOSS: 66,000 (-1.0R)
                  </text>

                  {/* Candlesticks sequence */}
                  {[
                    { x: 100, open: 220, close: 215, high: 210, low: 230, green: true },
                    { x: 140, open: 215, close: 210, high: 205, low: 225, green: true },
                    { x: 180, open: 210, close: 195, high: 190, low: 215, green: true },
                    { x: 220, open: 195, close: 200, high: 190, low: 205, green: false },
                    { x: 260, open: 200, close: 180, high: 175, low: 202, green: true },
                    { x: 300, open: 180, close: 165, high: 160, low: 185, green: true },
                    { x: 340, open: 165, close: 150, high: 145, low: 170, green: true },
                    { x: 380, open: 150, close: 155, high: 145, low: 160, green: false },
                    { x: 420, open: 155, close: 135, high: 130, low: 160, green: true },
                    { x: 460, open: 135, close: 120, high: 115, low: 140, green: true },
                    { x: 500, open: 120, close: 125, high: 110, low: 130, green: false },
                    { x: 540, open: 125, close: 100, high: 95, low: 130, green: true },
                    { x: 580, open: 100, close: 85, high: 80, low: 105, green: true },
                    { x: 620, open: 85, close: 70, high: 65, low: 90, green: true },
                  ].map((c, i) => (
                    <g key={i}>
                      {/* Wick */}
                      <line
                        x1={c.x}
                        y1={c.high}
                        x2={c.x}
                        y2={c.low}
                        stroke={c.green ? '#10D6A0' : '#F65F72'}
                        strokeWidth="1.5"
                      />
                      {/* Body */}
                      <rect
                        x={c.x - 7}
                        y={Math.min(c.open, c.close)}
                        width="14"
                        height={Math.max(Math.abs(c.close - c.open), 3)}
                        fill={c.green ? '#10D6A0' : '#F65F72'}
                        rx="1"
                      />
                    </g>
                  ))}
                </svg>
              </div>

              {/* Chart footer status */}
              <div className="flex items-center justify-between text-[11px] text-slate-400 border-t border-slate-800 pt-3 font-mono">
                <span>Execution Platform: Metatrader 5 / cTrader Synchronized</span>
                <span className="text-[#38BDF8]">Attachment ID: #att_69850_proof · Verified</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

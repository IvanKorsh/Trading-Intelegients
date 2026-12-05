import React, { useState, useEffect } from 'react';
import { X, CheckCircle2, Upload, AlertCircle, Camera } from 'lucide-react';
import { Execution, TradingIdea } from '../types';

interface QuickCloseModalProps {
  isOpen: boolean;
  idea: TradingIdea | null;
  executionId: string | null;
  onClose: () => void;
  onConfirmClose: (
    ideaId: string,
    executionId: string,
    closedData: {
      result: 'Win' | 'Lose' | 'BE';
      exitPrice: number;
      exitTime: string;
      realizedR: number;
      pnlUsd: number;
      exitReason: string;
      managementComment: string;
      exitScreenshotUrl: string;
    }
  ) => void;
}

export const QuickCloseModal: React.FC<QuickCloseModalProps> = ({
  isOpen,
  idea,
  executionId,
  onClose,
  onConfirmClose,
}) => {
  const [result, setResult] = useState<'Win' | 'Lose' | 'BE'>('Win');
  const [exitPrice, setExitPrice] = useState<number>(69850);
  const [realizedR, setRealizedR] = useState<number>(2.1);
  const [pnlUsd, setPnlUsd] = useState<number>(1850);
  const [exitReason, setExitReason] = useState('Take Profit Hit at 69,850');
  const [comment, setComment] = useState('Order flow absorption signaled full target hit ahead of NY close.');
  const [screenshotUrl, setScreenshotUrl] = useState('https://images.unsplash.com/photo-1642543492481-44e81e3914a7?auto=format&fit=crop&w=1200&q=80');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !idea) return null;

  const targetExec = idea.executions.find((e) => e.id === executionId) || idea.executions[0];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirmClose(idea.id, targetExec.id, {
      result,
      exitPrice: Number(exitPrice),
      exitTime: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
      realizedR: Number(realizedR),
      pnlUsd: Number(pnlUsd),
      exitReason,
      managementComment: comment,
      exitScreenshotUrl: screenshotUrl,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative max-w-lg w-full rounded-2xl liquid-glass-elevated overflow-hidden border border-slate-700/80 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-700/60 bg-[#101C31]/90">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
            <div>
              <h3 className="text-sm font-bold text-white tracking-wide">
                Quick Close Execution
              </h3>
              <div className="text-[10px] text-slate-400 font-mono">
                {idea.ticker} · {targetExec.accountName} ({targetExec.accountType})
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {/* Result Buttons */}
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
              Trade Outcome Result
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setResult('Win');
                  if (realizedR <= 0) setRealizedR(2.0);
                  if (pnlUsd <= 0) setPnlUsd(1500);
                }}
                className={`py-1.5 rounded-xl font-bold font-mono transition-all ${
                  result === 'Win'
                    ? 'bg-emerald-500/25 text-[#10D6A0] border border-emerald-500/40 shadow-sm'
                    : 'bg-[rgba(10,19,35,0.75)] text-slate-400 border border-[rgba(165,193,235,0.14)] hover:text-white'
                }`}
              >
                WIN
              </button>
              <button
                type="button"
                onClick={() => {
                  setResult('BE');
                  setRealizedR(0.0);
                  setPnlUsd(0);
                  setExitReason('Breakeven Stop Hit');
                }}
                className={`py-1.5 rounded-xl font-bold font-mono transition-all ${
                  result === 'BE'
                    ? 'bg-amber-500/25 text-amber-300 border border-amber-500/40 shadow-sm'
                    : 'bg-[rgba(10,19,35,0.75)] text-slate-400 border border-[rgba(165,193,235,0.14)] hover:text-white'
                }`}
              >
                BREAKEVEN
              </button>
              <button
                type="button"
                onClick={() => {
                  setResult('Lose');
                  if (realizedR >= 0) setRealizedR(-1.0);
                  if (pnlUsd >= 0) setPnlUsd(-500);
                  setExitReason('Stop Loss Hit');
                }}
                className={`py-1.5 rounded-xl font-bold font-mono transition-all ${
                  result === 'Lose'
                    ? 'bg-rose-500/25 text-[#F65F72] border border-rose-500/40 shadow-sm'
                    : 'bg-[rgba(10,19,35,0.75)] text-slate-400 border border-[rgba(165,193,235,0.14)] hover:text-white'
                }`}
              >
                LOSS
              </button>
            </div>
          </div>

          {/* Price, Realized R, PnL */}
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                Exit Price
              </label>
              <input
                type="number"
                step="any"
                value={exitPrice}
                onChange={(e) => setExitPrice(parseFloat(e.target.value) || 0)}
                required
                className="w-full bg-[rgba(10,19,35,0.75)] border border-[rgba(165,193,235,0.14)] rounded-xl px-2.5 py-1.5 font-mono text-white text-xs font-bold"
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                Realized R
              </label>
              <input
                type="number"
                step="0.1"
                value={realizedR}
                onChange={(e) => setRealizedR(parseFloat(e.target.value) || 0)}
                required
                className={`w-full bg-[rgba(10,19,35,0.75)] border border-[rgba(165,193,235,0.14)] rounded-xl px-2.5 py-1.5 font-mono text-xs font-bold ${
                  realizedR >= 0 ? 'text-[#10D6A0]' : 'text-[#F65F72]'
                }`}
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                Net PnL ($USD)
              </label>
              <input
                type="number"
                value={pnlUsd}
                onChange={(e) => setPnlUsd(parseFloat(e.target.value) || 0)}
                required
                className={`w-full bg-[rgba(10,19,35,0.75)] border border-[rgba(165,193,235,0.14)] rounded-xl px-2.5 py-1.5 font-mono text-xs font-bold ${
                  pnlUsd >= 0 ? 'text-[#10D6A0]' : 'text-[#F65F72]'
                }`}
              />
            </div>
          </div>

          {/* Exit Reason */}
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
              Exit Reason / Trigger
            </label>
            <input
              type="text"
              value={exitReason}
              onChange={(e) => setExitReason(e.target.value)}
              required
              className="w-full bg-[rgba(10,19,35,0.75)] border border-[rgba(165,193,235,0.14)] rounded-xl px-3 py-1.5 text-xs text-white"
              placeholder="e.g. Take Profit Hit, Trailed Stop, End of Session"
            />
          </div>

          {/* Quick Exit Comment */}
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
              Execution Exit Notes
            </label>
            <textarea
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="w-full bg-[rgba(10,19,35,0.75)] border border-[rgba(165,193,235,0.14)] rounded-xl p-2.5 text-xs text-white leading-relaxed resize-none focus:outline-none focus:border-[#3278F6]"
            />
          </div>

          {/* Screenshot attachment preview */}
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
              Exit Chart Screenshot Proof
            </label>
            <div className="flex items-center gap-2 p-2 rounded-xl bg-[rgba(10,19,35,0.75)] border border-[rgba(165,193,235,0.14)] text-slate-300">
              <Camera className="w-4 h-4 text-[#38BDF8] shrink-0" />
              <span className="truncate text-[11px] font-mono flex-1">
                exit_proof_69850_clean_fill.png
              </span>
              <span className="text-[10px] text-emerald-400 font-semibold px-1.5 py-0.2 rounded bg-emerald-500/10 border border-emerald-500/20">
                Attached
              </span>
            </div>
          </div>

          {/* Actions */}
          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#10D6A0] hover:bg-emerald-500 text-slate-950 font-extrabold shadow-lg shadow-emerald-500/25 transition-all"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Confirm Close Execution</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

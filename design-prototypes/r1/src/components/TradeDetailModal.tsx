import React, { useEffect } from 'react';
import { X, ExternalLink, Calendar, Shield, Maximize2, Layers } from 'lucide-react';
import { TradingIdea, Execution } from '../types';

interface TradeDetailModalProps {
  idea: TradingIdea | null;
  onClose: () => void;
  onOpenScreenshot: (url: string, title: string) => void;
}

export const TradeDetailModal: React.FC<TradeDetailModalProps> = ({
  idea,
  onClose,
  onOpenScreenshot,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!idea) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/75 backdrop-blur-md animate-fade-in">
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl glass-panel-elevated overflow-hidden border border-slate-700/60 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700/50 bg-[#101C31]/90">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#3278F6]/20 to-[#A278F7]/20 border border-blue-500/30 flex items-center justify-center font-bold text-white shadow-md">
              {idea.ticker.substring(0, 3)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white">{idea.ticker}</h2>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider font-mono ${
                    idea.direction === 'Long'
                      ? 'bg-emerald-500/15 text-[#10D6A0] border border-emerald-500/20'
                      : 'bg-rose-500/15 text-[#F65F72] border border-rose-500/20'
                  }`}
                >
                  {idea.direction}
                </span>
                <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-medium">
                  {idea.setup}
                </span>
                <span
                  className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                    idea.status === 'Closed'
                      ? 'bg-slate-700/50 text-slate-300'
                      : 'bg-amber-500/15 text-amber-300 border border-amber-500/20'
                  }`}
                >
                  {idea.status}
                </span>
              </div>
              <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" /> {idea.date}
                </span>
                <span>•</span>
                <span>Strategy: <strong className="text-slate-200">{idea.strategy}</strong></span>
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Idea Metrics Top Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-[#101C31]/70 border border-slate-700/40">
              <div className="text-[11px] text-slate-400 font-medium">Entry Price</div>
              <div className="text-sm font-bold text-white font-mono mt-0.5">
                {idea.entryPrice.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#101C31]/70 border border-slate-700/40">
              <div className="text-[11px] text-slate-400 font-medium">Exit / Target</div>
              <div className="text-sm font-bold text-white font-mono mt-0.5">
                {idea.exitPrice ? idea.exitPrice.toLocaleString() : 'Open Position'}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#101C31]/70 border border-slate-700/40">
              <div className="text-[11px] text-slate-400 font-medium">Aggregate P&L</div>
              <div
                className={`text-sm font-bold font-mono mt-0.5 ${
                  idea.pnlUsd >= 0 ? 'text-[#10D6A0]' : 'text-[#F65F72]'
                }`}
              >
                {idea.pnlUsd >= 0 ? `+$${idea.pnlUsd.toLocaleString()}` : `-$${Math.abs(idea.pnlUsd).toLocaleString()}`}
                <span className="text-[11px] ml-1">
                  ({idea.pnlPct >= 0 ? `+${idea.pnlPct}%` : `${idea.pnlPct}%`})
                </span>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#101C31]/70 border border-slate-700/40">
              <div className="text-[11px] text-slate-400 font-medium">Realized R</div>
              <div
                className={`text-sm font-bold font-mono mt-0.5 ${
                  idea.realizedR >= 0 ? 'text-[#10D6A0]' : 'text-[#F65F72]'
                }`}
              >
                {idea.realizedR >= 0 ? `+${idea.realizedR}R` : `${idea.realizedR}R`}
              </div>
            </div>
          </div>

          {/* Thesis & Notes */}
          <div className="p-4 rounded-xl bg-[#101C31]/60 border border-slate-700/30">
            <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              Trading Thesis & Execution Notes
            </h4>
            <p className="text-xs text-slate-300 leading-relaxed font-sans">{idea.notes}</p>
          </div>

          {/* Core Trading Intelligence Architecture: Multiple Executions */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#38BDF8]" />
                <h3 className="text-sm font-bold text-white">
                  Linked Executions ({idea.executions.length})
                </h3>
              </div>
              <span className="text-[11px] text-slate-400">
                1 Trading Idea ➔ Multiple Prop/Broker Accounts
              </span>
            </div>

            <div className="space-y-3">
              {idea.executions.map((exec, idx) => (
                <div
                  key={exec.id}
                  className="p-4 rounded-xl bg-[#13223A]/80 border border-slate-700/50 hover:border-blue-500/40 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-md bg-blue-500/20 text-[#38BDF8] flex items-center justify-center font-bold text-xs font-mono">
                        #{idx + 1}
                      </div>
                      <div>
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <span>{exec.accountName}</span>
                          <span className="text-[10px] font-normal text-slate-400">
                            ({exec.accountType})
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                        Size: {exec.lotSize} lots
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                        Risk: {exec.actualRiskPct}%
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-mono font-bold ${
                          (exec.realizedR || 0) >= 0 ? 'text-[#10D6A0]' : 'text-[#F65F72]'
                        }`}
                      >
                        {exec.realizedR !== null ? `${exec.realizedR}R` : 'Open'}
                      </span>
                    </div>
                  </div>

                  {/* Execution detail specs */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 text-xs">
                    <div>
                      <span className="text-slate-400 block text-[10px]">Entry Price</span>
                      <span className="font-mono text-white font-medium">
                        {exec.entryPrice.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Exit Price</span>
                      <span className="font-mono text-white font-medium">
                        {exec.exitPrice ? exec.exitPrice.toLocaleString() : 'In Progress'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">P&L</span>
                      <span
                        className={`font-mono font-semibold ${
                          (exec.pnlUsd || 0) >= 0 ? 'text-[#10D6A0]' : 'text-[#F65F72]'
                        }`}
                      >
                        {exec.pnlUsd !== null ? `$${exec.pnlUsd.toLocaleString()}` : '-'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Exit Reason</span>
                      <span className="text-slate-300 truncate block">
                        {exec.exitReason || 'Active / Trailing'}
                      </span>
                    </div>
                  </div>

                  {/* Exit Screenshot if present */}
                  {exec.exitScreenshotUrl && (
                    <div className="mt-3 pt-2 border-t border-slate-800/60 flex items-center justify-between">
                      <span className="text-[11px] text-slate-400">Exit Chart Screenshot:</span>
                      <button
                        onClick={() =>
                          onOpenScreenshot(
                            exec.exitScreenshotUrl!,
                            `${idea.ticker} Execution #${idx + 1} (${exec.accountName})`,
                          )
                        }
                        className="flex items-center gap-1.5 text-xs text-[#38BDF8] hover:text-white transition-colors"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>View Exit Chart</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 bg-[#101C31]/90 border-t border-slate-700/50 flex items-center justify-between text-xs">
          <div className="text-slate-400">
            Internal ID: <span className="font-mono text-slate-300">{idea.id}</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-medium transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

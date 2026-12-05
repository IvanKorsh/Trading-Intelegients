import React, { useMemo } from 'react';
import { ArrowLeft, Save, Loader2, Cloud, Check, Columns } from 'lucide-react';
import type { IdeaStatusType } from '../../../types/trade';

interface MidnightEditorHeaderProps {
  instrument: string;
  onInstrumentChange: (val: string) => void;
  status: IdeaStatusType;
  onToggleMissed: () => void;
  executionsCount: number;
  hasOpenExecution: boolean;
  hasUnspecifiedExecution?: boolean;
  isSyncing: boolean;
  serverConfirmedAt: string | null;
  isSubmitting: boolean;
  onSaveTrade: () => void;
  onCancel: () => void;
  editIdeaId?: number | null;
  isSplitView?: boolean;
  onToggleSplitView?: () => void;
}

const DEFAULT_QUICK_INSTRUMENTS = ['EURUSD', 'NQ', 'BTCUSDT', 'XAUUSD', 'GBPUSD', 'US30'];

export const MidnightEditorHeader: React.FC<MidnightEditorHeaderProps> = ({
  instrument,
  onInstrumentChange,
  status,
  onToggleMissed,
  executionsCount,
  hasOpenExecution,
  hasUnspecifiedExecution = false,
  isSyncing,
  serverConfirmedAt,
  isSubmitting,
  onSaveTrade,
  onCancel,
  editIdeaId,
  isSplitView = false,
  onToggleSplitView,
}) => {
  const isMissed = status === 'missed';

  const statusInfo = useMemo(() => {
    if (isMissed) {
      return {
        label: 'Missed',
        desc: 'Trade opportunity missed',
        badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        dot: 'bg-amber-400',
      };
    }
    if (executionsCount === 0) {
      return {
        label: 'Planned',
        desc: 'Awaiting execution',
        badge: 'bg-blue-950/40 text-blue-300 border-blue-800/40',
        dot: 'bg-blue-400',
      };
    }
    if (hasOpenExecution) {
      return {
        label: 'In Progress',
        desc: 'Active market position',
        badge: 'bg-sky-500/20 text-[#38BDF8] border-sky-500/30 shadow-[0_0_12px_rgba(56,189,248,0.25)]',
        dot: 'bg-[#38BDF8] animate-pulse',
      };
    }
    if (hasUnspecifiedExecution) {
      return {
        label: 'Incomplete',
        desc: 'Execution result unspecified',
        badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        dot: 'bg-amber-400',
      };
    }
    return {
      label: 'Closed',
      desc: 'All executions concluded',
      badge: 'bg-slate-800/80 text-slate-300 border-slate-700/80',
      dot: 'bg-slate-400',
    };
  }, [isMissed, executionsCount, hasOpenExecution, hasUnspecifiedExecution]);

  return (
    <div className="bg-[#081020]/95 rounded-xl px-3.5 py-2.5 sm:px-4 sm:py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-3 sticky top-0 z-40 backdrop-blur-xl border border-slate-700/80 shadow-xl">
      {/* Left side: Back button & Instrument input & Quick Symbols */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onCancel}
          className="p-1.5 rounded-lg subtle-glass border border-slate-700/60 hover:border-slate-500 text-slate-300 hover:text-white transition-all flex items-center justify-center shrink-0"
          title="Back to Journal"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono hidden sm:inline">
            Symbol:
          </span>
          <input
            type="text"
            data-testid="editor-instrument-input"
            value={instrument}
            onChange={(e) => onInstrumentChange(e.target.value.toUpperCase())}
            placeholder="e.g. BTC, EUR"
            className="glass-input px-2.5 py-1 rounded-lg text-sm font-black tracking-tight text-white placeholder-slate-500 w-28 sm:w-36 uppercase border border-[#38BDF8]/50 shadow-xs shadow-[#38BDF8]/20 focus:ring-2 focus:ring-[#38BDF8]/40 focus:border-[#38BDF8]"
            autoFocus={!editIdeaId}
          />
        </div>

        {/* Computed Status Badge */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold border transition-all ${statusInfo.badge}`}
          title={statusInfo.desc}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dot}`} />
          <span>{statusInfo.label}</span>
        </div>

        {/* Missed Trade Toggle */}
        <button
          type="button"
          onClick={onToggleMissed}
          className={`text-[11px] px-2 py-0.5 rounded-lg font-medium border transition-all ${
            isMissed
              ? 'bg-amber-500/25 border-amber-500 text-amber-200'
              : 'subtle-glass border-slate-700/60 text-slate-400 hover:text-slate-200 hover:border-slate-600'
          }`}
        >
          {isMissed ? 'Missed' : 'Mark Missed'}
        </button>

        {/* Quick Instrument chips */}
        <div className="hidden lg:flex items-center gap-1 ml-1 pl-2 border-l border-slate-800">
          {DEFAULT_QUICK_INSTRUMENTS.map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => onInstrumentChange(sym)}
              className={`text-[10px] font-mono px-1.5 py-0.5 rounded border transition-all ${
                instrument === sym
                  ? 'bg-[#3278F6]/25 border-[#3278F6] text-white font-bold'
                  : 'bg-slate-900/40 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {sym}
            </button>
          ))}
        </div>
      </div>

      {/* Right side: Autosave status & Action Buttons */}
      <div className="flex items-center gap-2.5 justify-end">
        {/* Autosave Sync Badge */}
        <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-400 px-2.5 py-1 rounded-lg bg-slate-900/40 border border-slate-800">
          {isSyncing ? (
            <>
              <Loader2 className="w-3 h-3 text-[#38BDF8] animate-spin" />
              <span className="text-[11px] text-slate-300">Syncing...</span>
            </>
          ) : serverConfirmedAt ? (
            <>
              <Check className="w-3 h-3 text-emerald-400" />
              <span className="text-[11px] text-slate-400">Auto-saved</span>
            </>
          ) : (
            <>
              <Cloud className="w-3 h-3 text-slate-500" />
              <span className="text-[11px] text-slate-500">Local draft</span>
            </>
          )}
        </div>

        {/* Split View Toggle */}
        {onToggleSplitView && (
          <button
            type="button"
            data-testid="toggle-split-view-btn"
            onClick={onToggleSplitView}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
              isSplitView
                ? 'bg-blue-600/20 border-blue-400 text-blue-300 shadow-[0_0_12px_rgba(56,189,248,0.25)]'
                : 'subtle-glass border-slate-700/60 hover:border-slate-500 text-slate-300 hover:text-white'
            }`}
            title={isSplitView ? 'Вимкнути Split View (1 колонка)' : 'Увімкнути Split View (Графік збоку)'}
          >
            <Columns className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isSplitView ? 'Split View' : '1 Колонка'}</span>
          </button>
        )}

        {/* Cancel Button */}
        <button
          type="button"
          onClick={onCancel}
          disabled={isSubmitting}
          className="px-3 py-1.5 rounded-lg subtle-glass border border-slate-700/60 hover:border-slate-500 text-slate-300 hover:text-white text-xs font-semibold transition-all"
        >
          Cancel
        </button>

        {/* Primary Save Button */}
        <button
          type="button"
          data-testid="save-trade-btn"
          onClick={onSaveTrade}
          disabled={isSubmitting || !instrument.trim()}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold shadow-md shadow-blue-500/25 transition-all disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-[0_0_16px_rgba(50,120,246,0.4)]"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Saving...</span>
            </>
          ) : (
            <>
              <Save className="w-3.5 h-3.5" />
              <span>{editIdeaId ? 'Update Trade' : 'Save Trade'}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};

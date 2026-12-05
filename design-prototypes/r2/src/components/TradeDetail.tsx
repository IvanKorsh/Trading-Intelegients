import React, { useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Layers,
  Edit3,
  Maximize2,
  Clock,
  CheckCircle2,
  AlertCircle,
  MessageSquare,
  ShieldCheck,
  Send,
  Camera,
  Star,
  ExternalLink,
} from 'lucide-react';
import { TradingIdea, TradeUpdate } from '../types';

interface TradeDetailProps {
  idea: TradingIdea;
  onBack: () => void;
  onEdit: (idea: TradingIdea) => void;
  onOpenScreenshot: (url: string, title: string) => void;
  onAddUpdate: (ideaId: string, update: TradeUpdate) => void;
}

export const TradeDetail: React.FC<TradeDetailProps> = ({
  idea,
  onBack,
  onEdit,
  onOpenScreenshot,
  onAddUpdate,
}) => {
  const [selectedBlockIndex, setSelectedBlockIndex] = useState(0);
  const [newUpdateText, setNewUpdateText] = useState('');
  const [newUpdateContext, setNewUpdateContext] = useState('Mid-Session Observation');

  const currentBlock = idea.analysisBlocks[selectedBlockIndex] || idea.analysisBlocks[0];

  // Financial Summary calculations (STRICTLY RESPECTING RULES: No summing R!)
  const totalPnlUsd = idea.executions.reduce((acc, curr) => acc + (curr.pnlUsd || 0), 0);
  const isAllClosed = idea.executions.every((e) => e.status === 'Closed');
  const isOpen = idea.status === 'Open';

  const handlePostUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUpdateText.trim()) return;

    const newUpdate: TradeUpdate = {
      id: `upd-${Date.now()}`,
      date: new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      context: newUpdateContext,
      text: newUpdateText.trim(),
    };

    onAddUpdate(idea.id, newUpdate);
    setNewUpdateText('');
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5 animate-fade-in">
      {/* 5.1. HEADER */}
      <div className="liquid-glass rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 sticky top-16 z-10 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
            title="Return to Journal"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-extrabold text-white tracking-tight">{idea.ticker}</h1>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider font-mono ${
                  idea.direction === 'Long'
                    ? 'bg-emerald-500/20 text-[#10D6A0] border border-emerald-500/30'
                    : 'bg-rose-500/20 text-[#F65F72] border border-rose-500/30'
                }`}
              >
                {idea.direction}
              </span>
              <span className="text-xs px-2.5 py-0.5 rounded-lg bg-slate-800 text-slate-300 font-semibold border border-slate-700/60">
                {idea.setup}
              </span>
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                  idea.status === 'Closed'
                    ? 'bg-slate-700/50 text-slate-300 border border-slate-600/30'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                }`}
              >
                {idea.status}
              </span>
            </div>

            <div className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" /> Opened: {idea.openDate}
              </span>
              {idea.closeDate && (
                <>
                  <span>•</span>
                  <span>Closed: {idea.closeDate}</span>
                </>
              )}
              <span>•</span>
              <span>Strategy: <strong className="text-slate-200">{idea.strategy}</strong></span>
              <span>•</span>
              <span>Session: <strong className="text-slate-200">{idea.session}</strong></span>
            </div>
          </div>
        </div>

        {/* Header Actions */}
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => onEdit(idea)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3278F6] hover:bg-blue-600 text-white text-xs font-bold shadow-lg shadow-blue-500/25 transition-all"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Edit Idea</span>
          </button>
        </div>
      </div>

      {/* 5.1. SETUP FACTORS CHIPS */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mr-1">
          Confluence Factors:
        </span>
        {idea.setupFactors.map((factor, idx) => (
          <span
            key={idx}
            className="px-2.5 py-1 rounded-lg bg-blue-500/10 text-[#38BDF8] border border-blue-500/20 text-xs font-medium"
          >
            {factor}
          </span>
        ))}
      </div>

      {/* 5.2. SUMMARY KPIS (FINANCIALLY ACCURATE — NO SUMMING R ACROSS ACCOUNTS!) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Metric 1: Aggregated Net PnL (USD clearly stated) */}
        <div className="subtle-glass rounded-2xl p-4">
          <div className="text-[11px] font-semibold text-slate-400 uppercase">
            Total Net PnL ($USD)
          </div>
          <div
            className={`text-2xl font-bold font-mono mt-1 ${
              totalPnlUsd >= 0 ? 'text-[#10D6A0]' : 'text-[#F65F72]'
            }`}
          >
            {totalPnlUsd >= 0 ? `+$${totalPnlUsd.toLocaleString()}` : `-$${Math.abs(totalPnlUsd).toLocaleString()}`}
          </div>
          <div className="text-[10px] text-slate-400 mt-1">
            Aggregated across all {idea.executions.length} accounts
          </div>
        </div>

        {/* Metric 2: Execution Results Breakdown (Individually stated) */}
        <div className="subtle-glass rounded-2xl p-4">
          <div className="text-[11px] font-semibold text-slate-400 uppercase">
            Execution Results (Per Account)
          </div>
          <div className="text-sm font-bold font-mono mt-1 text-white space-y-0.5">
            {idea.executions.map((e, i) => (
              <div key={i} className="flex items-center justify-between">
                <span className="text-slate-300 font-medium text-xs truncate max-w-[140px]">
                  {e.accountName}:
                </span>
                <span
                  className={
                    e.status === 'Closed'
                      ? (e.realizedR || 0) >= 0
                        ? 'text-[#10D6A0]'
                        : 'text-[#F65F72]'
                      : 'text-amber-400'
                  }
                >
                  {e.status === 'Closed' ? `+${e.realizedR}R` : `${e.plannedRR}R (Open)`}
                </span>
              </div>
            ))}
          </div>
          <div className="text-[9px] text-slate-400 mt-1">
            *R-multiples are never aggregated together
          </div>
        </div>

        {/* Metric 3: Total Risk Allocated */}
        <div className="subtle-glass rounded-2xl p-4">
          <div className="text-[11px] font-semibold text-slate-400 uppercase">
            Total Capital Risk
          </div>
          <div className="text-2xl font-bold font-mono text-white mt-1">
            {idea.executions.reduce((sum, e) => sum + e.actualRiskPct, 0).toFixed(1)}%
          </div>
          <div className="text-[10px] text-slate-400 mt-1">
            Combined portfolio allocation risk
          </div>
        </div>

        {/* Metric 4: Trade Status / Review Stage */}
        <div className="subtle-glass rounded-2xl p-4">
          <div className="text-[11px] font-semibold text-slate-400 uppercase">
            Lifecycle & Review Stage
          </div>
          <div className="flex items-center gap-2 mt-1">
            {idea.delayedReview?.isCompleted ? (
              <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#10D6A0]" />
                <span>Delayed Review Completed</span>
              </span>
            ) : idea.status === 'Closed' ? (
              <span className="text-xs font-bold text-blue-400 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#38BDF8]" />
                <span>Awaiting 48h Review</span>
              </span>
            ) : (
              <span className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-amber-400" />
                <span>Active Position In Market</span>
              </span>
            )}
          </div>
          <div className="text-[10px] text-slate-400 mt-1">
            Zero prop-firm drawdown violations
          </div>
        </div>
      </div>

      {/* 5.3. ANALYSIS VIEWER (DUAL PANE: TEXT & LARGE SCREENSHOT) */}
      <div className="liquid-glass rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-white tracking-wide">
              Shared Analysis View ({idea.analysisBlocks.length} Blocks)
            </span>
          </div>

          {/* Timeframe block switcher pills */}
          <div className="flex items-center gap-1.5 bg-[#0F1B2E] p-1 rounded-xl border border-slate-700/60 text-xs">
            {idea.analysisBlocks.map((block, idx) => (
              <button
                key={block.id}
                onClick={() => setSelectedBlockIndex(idx)}
                className={`px-3 py-1 rounded-lg font-medium transition-all ${
                  selectedBlockIndex === idx
                    ? 'bg-[#3278F6] text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {block.timeframe}
              </button>
            ))}
          </div>
        </div>

        {/* Dual Pane Display: Left Text, Right Large Image */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left Text */}
          <div className="lg:col-span-5 flex flex-col justify-between space-y-3 bg-[#111F36]/60 p-4 rounded-xl border border-slate-700/40">
            <div>
              <div className="text-[11px] font-bold text-[#38BDF8] uppercase tracking-wider mb-2 font-mono">
                {currentBlock.timeframe} Technical Thesis
              </div>
              <p className="text-xs text-slate-200 leading-relaxed font-sans whitespace-pre-wrap">
                {currentBlock.notes}
              </p>
            </div>

            <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
              <span>Block #{selectedBlockIndex + 1} of {idea.analysisBlocks.length}</span>
              <button
                onClick={() => onEdit(idea)}
                className="text-[#38BDF8] hover:underline flex items-center gap-1"
              >
                <span>Edit Analysis</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Right Large Image */}
          <div className="lg:col-span-7">
            <div className="relative rounded-xl overflow-hidden border border-slate-700/60 bg-[#0C1527] h-72 sm:h-80 group">
              {currentBlock.chartUrl ? (
                <>
                  <img
                    src={currentBlock.chartUrl}
                    alt="Analysis chart"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.01]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />
                  <button
                    onClick={() =>
                      onOpenScreenshot(
                        currentBlock.chartUrl!,
                        `${idea.ticker} · ${currentBlock.timeframe}`
                      )
                    }
                    className="absolute top-3 right-3 p-2 rounded-xl bg-black/60 hover:bg-black/90 text-white backdrop-blur-md border border-white/20 transition-all shadow-xl"
                    title="Enlarge Chart"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                  <div className="absolute bottom-3 left-4 text-xs font-mono text-white font-medium flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#10D6A0]"></span>
                    <span>{currentBlock.timeframe} Chart Attachment</span>
                  </div>
                </>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500 font-mono">
                  No image attached to this block
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 5.4. EXECUTIONS PER ACCOUNT */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#38BDF8]" />
            <h3 className="text-sm font-bold text-white tracking-wide">
              Executions Across Accounts ({idea.executions.length})
            </h3>
          </div>
          <span className="text-xs text-slate-400 font-mono">
            Independent risk & exit tracking
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {idea.executions.map((exec, idx) => (
            <div
              key={exec.id}
              className="subtle-glass rounded-2xl p-4 sm:p-5 border border-slate-700/60 space-y-3 relative overflow-hidden"
            >
              {/* Account Header */}
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-md bg-blue-500/20 text-[#38BDF8] flex items-center justify-center font-mono font-bold text-xs">
                    #{idx + 1}
                  </span>
                  <div>
                    <h4 className="text-xs font-bold text-white">{exec.accountName}</h4>
                    <span className="text-[10px] text-slate-400 font-mono">{exec.accountType}</span>
                  </div>
                </div>

                <div className="text-right">
                  <span
                    className={`text-xs font-extrabold font-mono ${
                      exec.status === 'Closed'
                        ? (exec.realizedR || 0) >= 0
                          ? 'text-[#10D6A0]'
                          : 'text-[#F65F72]'
                        : 'text-amber-400'
                    }`}
                  >
                    {exec.status === 'Closed' ? `+${exec.realizedR}R` : `${exec.plannedRR}R Planned`}
                  </span>
                  <div className="text-[10px] font-mono font-semibold text-slate-300">
                    {exec.pnlUsd !== null ? `+$${exec.pnlUsd.toLocaleString()}` : 'Active Open'}
                  </div>
                </div>
              </div>

              {/* Execution Data Grid */}
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="p-2 rounded-lg bg-[#0F1B2E]">
                  <span className="text-[10px] text-slate-400 block">Entry Price</span>
                  <span className="font-mono text-white font-bold">{exec.entryPrice.toLocaleString()}</span>
                </div>
                <div className="p-2 rounded-lg bg-[#0F1B2E]">
                  <span className="text-[10px] text-slate-400 block">Stop Loss</span>
                  <span className="font-mono text-rose-300 font-bold">{exec.stopLoss.toLocaleString()}</span>
                </div>
                <div className="p-2 rounded-lg bg-[#0F1B2E]">
                  <span className="text-[10px] text-slate-400 block">Take Profit</span>
                  <span className="font-mono text-emerald-300 font-bold">{exec.takeProfit.toLocaleString()}</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="p-2 rounded-lg bg-[#0F1B2E]">
                  <span className="text-[10px] text-slate-400 block">Position Size</span>
                  <span className="font-mono text-white font-medium">{exec.lotSize} lots</span>
                </div>
                <div className="p-2 rounded-lg bg-[#0F1B2E]">
                  <span className="text-[10px] text-slate-400 block">Risk %</span>
                  <span className="font-mono text-white font-medium">{exec.actualRiskPct}%</span>
                </div>
                <div className="p-2 rounded-lg bg-[#0F1B2E]">
                  <span className="text-[10px] text-slate-400 block">Exit Price</span>
                  <span className="font-mono text-white font-medium">
                    {exec.exitPrice ? exec.exitPrice.toLocaleString() : 'In Market'}
                  </span>
                </div>
              </div>

              {/* Management notes */}
              {exec.managementNotes && (
                <div className="text-[11px] text-slate-300 bg-[#0F1B2E]/60 p-2.5 rounded-lg border border-slate-800">
                  <span className="text-[10px] font-semibold text-slate-400 block uppercase">Management</span>
                  {exec.managementNotes}
                </div>
              )}

              {/* Exit Documentation & Screenshot link */}
              {exec.exitDocumentation.exitReason && (
                <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Exit Reason</span>
                    <span className="font-semibold text-white">{exec.exitDocumentation.exitReason}</span>
                  </div>
                  {exec.exitDocumentation.exitScreenshotUrl && (
                    <button
                      onClick={() =>
                        onOpenScreenshot(
                          exec.exitDocumentation.exitScreenshotUrl!,
                          `${idea.ticker} Exit Proof · ${exec.accountName}`
                        )
                      }
                      className="flex items-center gap-1 text-[11px] text-[#38BDF8] hover:text-white font-semibold transition-colors"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>View Exit Screenshot</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 5.5. TRADE UPDATES TIMELINE (SEPARATE POST-FACTUM OBSERVATIONS) */}
      <div className="liquid-glass rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#A278F7]" />
            <h3 className="text-sm font-bold text-white tracking-wide">
              Trade Updates & Retrospective Observations ({idea.tradeUpdates.length})
            </h3>
          </div>
          <span className="text-[11px] text-slate-400 font-mono">
            Separate timeline from Exit Documentation & Delayed Review
          </span>
        </div>

        {/* Form to append an update */}
        <form onSubmit={handlePostUpdate} className="flex flex-col sm:flex-row gap-2">
          <select
            value={newUpdateContext}
            onChange={(e) => setNewUpdateContext(e.target.value)}
            className="bg-[rgba(10,19,35,0.75)] border border-[rgba(165,193,235,0.14)] rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#3278F6] sm:w-56"
          >
            <option value="Mid-Session Observation">Mid-Session Observation</option>
            <option value="Risk Adjustment">Risk Adjustment</option>
            <option value="Macro Event Reaction">Macro Event Reaction</option>
            <option value="Post-Close Thought">Post-Close Thought</option>
          </select>

          <input
            type="text"
            value={newUpdateText}
            onChange={(e) => setNewUpdateText(e.target.value)}
            placeholder="Add a new thought, trailing update, or post-trade reflection..."
            className="flex-1 bg-[rgba(10,19,35,0.75)] border border-[rgba(165,193,235,0.14)] rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#3278F6]"
          />

          <button
            type="submit"
            className="flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#3278F6] hover:bg-blue-600 text-white text-xs font-bold transition-all shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Post Update</span>
          </button>
        </form>

        {/* Updates Feed */}
        <div className="space-y-2.5 pt-1">
          {idea.tradeUpdates.map((upd) => (
            <div
              key={upd.id}
              className="p-3 rounded-xl bg-[rgba(10,19,35,0.75)] border border-[rgba(165,193,235,0.14)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold px-2 py-0.2 rounded bg-purple-500/15 text-[#A278F7] border border-purple-500/20 font-mono">
                    {upd.context}
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono">{upd.date}</span>
                </div>
                <p className="text-slate-200 mt-1">{upd.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 5.6. DELAYED REVIEW SECTION (AFTER TRADE CLOSURE ONLY) */}
      <div className="liquid-glass rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#10D6A0]" />
            <h3 className="text-sm font-bold text-white tracking-wide">
              Delayed Review (48 Hours Cooldown Protocol)
            </h3>
          </div>
          <span className="text-[11px] text-slate-400 font-mono">
            Evaluates trade without emotional recency bias
          </span>
        </div>

        {idea.delayedReview ? (
          <div className="space-y-3 pt-1 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-[rgba(10,19,35,0.75)] border border-[rgba(165,193,235,0.14)]">
                <span className="text-[10px] text-slate-400 block mb-1">Status</span>
                <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Review Completed on {idea.delayedReview.completedDate}</span>
                </span>
              </div>

              <div className="p-3 rounded-xl bg-[rgba(10,19,35,0.75)] border border-[rgba(165,193,235,0.14)]">
                <span className="text-[10px] text-slate-400 block mb-1">Technical Execution</span>
                <div className="flex items-center gap-1 text-amber-400 font-mono font-bold text-sm">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={`w-3.5 h-3.5 fill-current ${
                        i < idea.delayedReview!.technicalExecutionScore ? 'text-amber-400' : 'text-slate-700'
                      }`}
                    />
                  ))}
                  <span className="ml-1 text-white">{idea.delayedReview.technicalExecutionScore}/5</span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[rgba(10,19,35,0.75)] border border-[rgba(165,193,235,0.14)]">
                <span className="text-[10px] text-slate-400 block mb-1">Psychology & Discipline</span>
                <div className="flex items-center gap-1 text-amber-400 font-mono font-bold text-sm">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={`w-3.5 h-3.5 fill-current ${
                        i < idea.delayedReview!.psychologyScore ? 'text-amber-400' : 'text-slate-700'
                      }`}
                    />
                  ))}
                  <span className="ml-1 text-white">{idea.delayedReview.psychologyScore}/5</span>
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[rgba(10,19,35,0.75)] border border-[rgba(165,193,235,0.14)] space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Retrospective Lessons Learned
              </span>
              <p className="text-slate-200 leading-relaxed font-sans">
                {idea.delayedReview.lessonsLearned}
              </p>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-[rgba(10,19,35,0.75)] border border-[rgba(165,193,235,0.14)] text-xs text-slate-400 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-400" />
              <span>Delayed Review will unlock 48 hours after position closure.</span>
            </div>
            <span className="font-mono text-[11px] text-blue-300">Cooldown Active</span>
          </div>
        )}
      </div>
    </div>
  );
};

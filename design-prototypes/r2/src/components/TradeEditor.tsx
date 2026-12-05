import React, { useState } from 'react';
import {
  Save,
  ArrowLeft,
  Plus,
  Trash2,
  Maximize2,
  Upload,
  CheckCircle2,
  Clock,
  Layers,
  Shield,
  ChevronDown,
  ChevronUp,
  Sliders,
  Sparkles,
  X,
  ExternalLink,
  ClipboardPaste,
} from 'lucide-react';
import {
  TradingIdea,
  AnalysisBlock,
  Execution,
  Direction,
  AssetCategory,
  TradeStatus,
} from '../types';
import { AVAILABLE_ACCOUNTS } from '../data/mockData';

interface TradeEditorProps {
  initialIdea?: TradingIdea | null;
  onSave: (savedIdea: TradingIdea) => void;
  onCancel: () => void;
  onOpenScreenshot: (url: string, title: string) => void;
  onTriggerQuickClose: (idea: TradingIdea, executionId: string) => void;
  variant?: 'A' | 'B' | 'C';
  onVariantChange?: (variant: 'A' | 'B' | 'C') => void;
}

export const TradeEditor: React.FC<TradeEditorProps> = ({
  initialIdea,
  onSave,
  onCancel,
  onOpenScreenshot,
  onTriggerQuickClose,
  variant = 'B',
  onVariantChange,
}) => {
  // Form State
  const [ticker, setTicker] = useState(initialIdea?.ticker || 'BTCUSDT');
  const [direction, setDirection] = useState<Direction>(initialIdea?.direction || 'Long');
  const [strategy, setStrategy] = useState(initialIdea?.strategy || 'HTF Trend Following');
  const [setup, setSetup] = useState(initialIdea?.setup || '4H Consolidation Breakout');
  const [category, setCategory] = useState<AssetCategory>(initialIdea?.category || 'Crypto');
  const [session, setSession] = useState(initialIdea?.session || 'NY Open');
  const [status, setStatus] = useState<TradeStatus>(initialIdea?.status || 'Open');

  // Setup Factors chips
  const [setupFactors, setSetupFactors] = useState<string[]>(
    initialIdea?.setupFactors || ['4H FVG Reclaim', 'NY Volume Spike', 'CVD Divergence']
  );
  const [newFactorInput, setNewFactorInput] = useState('');
  const [showAdvancedContext, setShowAdvancedContext] = useState(false);

  // Analysis Blocks (Left Text / Right Chart)
  const [analysisBlocks, setAnalysisBlocks] = useState<AnalysisBlock[]>(
    initialIdea?.analysisBlocks || [
      {
        id: 'block-1',
        timeframe: '4H HTF Context',
        notes:
          'Price swept the sell-side liquidity at 66,500 and aggressively displaced back into the value area. Bullish order flow intact with clean breaker block defense.',
        chartUrl: 'https://images.unsplash.com/photo-1642543492481-44e81e3914a7?auto=format&fit=crop&w=1200&q=80',
        order: 1,
      },
      {
        id: 'block-2',
        timeframe: '15m Entry Setup',
        notes:
          '15m market structure shift after clearing internal liquidity. Limit entry placed at 50% discount of the Fair Value Gap (67,230) with invalidation below 66,000.',
        chartUrl: 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=1200&q=80',
        order: 2,
      },
    ]
  );

  // Multiple Executions
  const [executions, setExecutions] = useState<Execution[]>(
    initialIdea?.executions || [
      {
        id: `exec-init-1`,
        accountId: 'acc-fp-100k',
        accountName: 'FundingPips 100K',
        accountType: '2-Step Challenge Phase 1',
        direction: 'Long',
        status: 'Open',
        lotSize: 1.5,
        actualRiskPct: 1.0,
        entryPrice: 67230,
        stopLoss: 66000,
        takeProfit: 69850,
        exitPrice: null,
        plannedRR: 2.1,
        realizedR: null,
        pnlUsd: null,
        entryTime: 'Oct 15, 2024 13:45',
        exitTime: null,
        managementNotes: 'Stop loss set below 66K breaker. Planning to trail at 1R.',
        discipline: {
          followedPlan: true,
          properRisk: true,
          noEarlyExit: true,
        },
        exitDocumentation: {
          exitReason: null,
          managementComment: null,
          exitScreenshotUrl: null,
        },
      },
      {
        id: `exec-init-2`,
        accountId: 'acc-ftmo-50k',
        accountName: 'FTMO 50K',
        accountType: 'Standard Challenge Phase 2',
        direction: 'Long',
        status: 'Open',
        lotSize: 0.75,
        actualRiskPct: 0.8,
        entryPrice: 67230,
        stopLoss: 66000,
        takeProfit: 69850,
        exitPrice: null,
        plannedRR: 2.1,
        realizedR: null,
        pnlUsd: null,
        entryTime: 'Oct 15, 2024 13:45',
        exitTime: null,
        managementNotes: 'Secondary challenge account allocation with 0.8% conservative risk.',
        discipline: {
          followedPlan: true,
          properRisk: true,
          noEarlyExit: true,
        },
        exitDocumentation: {
          exitReason: null,
          managementComment: null,
          exitScreenshotUrl: null,
        },
      },
    ]
  );

  const [expandedExecutions, setExpandedExecutions] = useState<Record<string, boolean>>({
    [executions[0]?.id || '']: true,
  });

  // Selected existing account for adding execution
  const [selectedAccountToAdd, setSelectedAccountToAdd] = useState<string>(
    AVAILABLE_ACCOUNTS[0].id
  );

  const toggleExecExpand = (id: string) => {
    setExpandedExecutions((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Setup Factor management
  const handleAddFactor = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && newFactorInput.trim()) {
      e.preventDefault();
      if (!setupFactors.includes(newFactorInput.trim())) {
        setSetupFactors([...setupFactors, newFactorInput.trim()]);
      }
      setNewFactorInput('');
    }
  };

  const handleRemoveFactor = (factor: string) => {
    setSetupFactors(setupFactors.filter((f) => f !== factor));
  };

  // Add Execution from existing accounts
  const handleAddExecution = () => {
    const acc = AVAILABLE_ACCOUNTS.find((a) => a.id === selectedAccountToAdd) || AVAILABLE_ACCOUNTS[0];
    const newExec: Execution = {
      id: `exec-${Date.now()}`,
      accountId: acc.id,
      accountName: acc.name,
      accountType: acc.accountType,
      direction,
      status: 'Open',
      lotSize: 1.0,
      actualRiskPct: 1.0,
      entryPrice: executions[0]?.entryPrice || 67230,
      stopLoss: executions[0]?.stopLoss || 66000,
      takeProfit: executions[0]?.takeProfit || 69850,
      exitPrice: null,
      plannedRR: executions[0]?.plannedRR || 2.1,
      realizedR: null,
      pnlUsd: null,
      entryTime: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
      exitTime: null,
      managementNotes: '',
      discipline: {
        followedPlan: true,
        properRisk: true,
        noEarlyExit: true,
      },
      exitDocumentation: {
        exitReason: null,
        managementComment: null,
        exitScreenshotUrl: null,
      },
    };
    setExecutions([...executions, newExec]);
    setExpandedExecutions((prev) => ({ ...prev, [newExec.id]: true }));
  };

  const handleRemoveExecution = (id: string) => {
    if (executions.length > 1) {
      setExecutions(executions.filter((e) => e.id !== id));
    }
  };

  // Analysis block management
  const handleAddAnalysisBlock = () => {
    const newBlock: AnalysisBlock = {
      id: `block-${Date.now()}`,
      timeframe: '5m Refinement',
      notes: 'Local liquidity purge and displacement into order block.',
      chartUrl: 'https://images.unsplash.com/photo-1642543492481-44e81e3914a7?auto=format&fit=crop&w=1200&q=80',
      order: analysisBlocks.length + 1,
    };
    setAnalysisBlocks([...analysisBlocks, newBlock]);
  };

  const handleRemoveAnalysisBlock = (id: string) => {
    if (analysisBlocks.length > 1) {
      setAnalysisBlocks(analysisBlocks.filter((b) => b.id !== id));
    }
  };

  // Save handler
  const handleSave = () => {
    const savedIdea: TradingIdea = {
      id: initialIdea?.id || `idea-${Date.now()}`,
      ticker: ticker.toUpperCase(),
      direction,
      strategy,
      setup,
      setupFactors,
      session,
      category,
      status,
      openDate: initialIdea?.openDate || 'Just now',
      closeDate: status === 'Closed' ? (initialIdea?.closeDate || 'Today') : null,
      saveStatus: 'Saved',
      lastSaved: 'Just now',
      analysisBlocks,
      executions,
      tradeUpdates: initialIdea?.tradeUpdates || [],
      delayedReview: initialIdea?.delayedReview || null,
      sparkline: initialIdea?.sparkline || [67000, 67200, 67500, 68100, 68450],
    };

    onSave(savedIdea);
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5 animate-fade-in relative">
      {/* R2.2 VISUAL EXPERIMENT SELECTOR */}
      <div className="p-3 rounded-2xl liquid-glass flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl border border-slate-700/60">
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
          <div>
            <div className="text-xs font-bold text-white tracking-wide flex items-center gap-2">
              <span>Liquid Glass Visual Experiment R2.2</span>
              <span className="text-[10px] px-2 py-0.2 rounded-full font-mono bg-blue-500/20 text-[#38BDF8] border border-blue-500/30">
                Active: Variant {variant}
              </span>
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              {variant === 'A' && 'Variant A: Dark #060A13 + Micro-Grain Noise + Crisp Specular Rim'}
              {variant === 'B' && 'Variant B: Layered Liquid Glass + Soft Gradient Under-plates + 175% Translucency'}
              {variant === 'C' && 'Variant C: Frosted Graphite #08090C + Achromatic Matte + Platinum Borders'}
            </div>
          </div>
        </div>

        {onVariantChange && (
          <div className="flex items-center gap-1.5 p-1 bg-black/40 rounded-xl border border-slate-700/60 shrink-0">
            <button
              type="button"
              onClick={() => onVariantChange('A')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                variant === 'A'
                  ? 'bg-[#3278F6] text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Variant A
            </button>
            <button
              type="button"
              onClick={() => onVariantChange('B')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                variant === 'B'
                  ? 'bg-[#3278F6] text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Variant B
            </button>
            <button
              type="button"
              onClick={() => onVariantChange('C')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                variant === 'C'
                  ? 'bg-slate-200 text-slate-950 shadow-md font-extrabold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Variant C
            </button>
          </div>
        )}
      </div>

      {/* 4.1. COMPACT HEADER */}
      <div className="liquid-glass rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 sticky top-16 z-10 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <button
            onClick={onCancel}
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
            title="Return to Journal"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          {/* Instrument & Direction */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={ticker}
              onChange={(e) => setTicker(e.target.value.toUpperCase())}
              className="w-28 sm:w-32 bg-[rgba(10,19,35,0.75)] border border-blue-500/30 rounded-xl px-2.5 py-1 text-sm font-bold font-mono text-white focus:outline-none focus:border-[#3278F6]"
              placeholder="BTCUSDT"
            />
            <div className="flex items-center bg-[#0F1B2E] p-0.5 rounded-xl border border-slate-700/60 text-xs">
              <button
                type="button"
                onClick={() => setDirection('Long')}
                className={`px-3 py-1 rounded-lg font-bold font-mono transition-all ${
                  direction === 'Long'
                    ? 'bg-emerald-500/25 text-[#10D6A0] border border-emerald-500/30 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                LONG
              </button>
              <button
                type="button"
                onClick={() => setDirection('Short')}
                className={`px-3 py-1 rounded-lg font-bold font-mono transition-all ${
                  direction === 'Short'
                    ? 'bg-rose-500/25 text-[#F65F72] border border-rose-500/30 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                SHORT
              </button>
            </div>
          </div>

          {/* Strategy & Status */}
          <div className="hidden lg:flex items-center gap-2 text-xs">
            <span className="text-slate-400">Strategy:</span>
            <span className="font-semibold text-white px-2 py-0.5 rounded-lg bg-slate-800/80 border border-slate-700/50">
              {strategy}
            </span>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-blue-500/10 border border-blue-500/20 text-[11px] font-mono text-[#38BDF8]">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#10D6A0]" />
            <span>Saved 2m ago</span>
          </div>
        </div>

        {/* Primary and Secondary Actions */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#3278F6] hover:bg-blue-600 text-white text-xs font-bold shadow-lg shadow-blue-500/30 transition-all hover:scale-[1.02]"
          >
            <Save className="w-4 h-4" />
            <span>Save Trading Idea</span>
          </button>
        </div>
      </div>

      {/* 4.2. TRADING CONTEXT ROW */}
      <div className="liquid-glass rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Trading Context & Confluence</span>
          </span>
          <button
            onClick={() => setShowAdvancedContext(!showAdvancedContext)}
            className="text-[11px] text-[#38BDF8] hover:underline flex items-center gap-1 font-medium"
          >
            <span>{showAdvancedContext ? 'Hide Details' : 'More Details'}</span>
            {showAdvancedContext ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        {/* Primary Context Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
              Strategy Playbook
            </label>
            <input
              type="text"
              value={strategy}
              onChange={(e) => setStrategy(e.target.value)}
              className="w-full bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#3278F6]"
            />
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
              Trading Session
            </label>
            <select
              value={session}
              onChange={(e) => setSession(e.target.value)}
              className="w-full bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#3278F6]"
            >
              <option value="London Open">London Open (08:00 - 12:00 GMT)</option>
              <option value="NY Open">NY Open (13:30 - 17:00 GMT)</option>
              <option value="London / NY Crossover">London / NY Crossover</option>
              <option value="Asian Range">Asian Range</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
              Setup Name
            </label>
            <input
              type="text"
              value={setup}
              onChange={(e) => setSetup(e.target.value)}
              className="w-full bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#3278F6]"
            />
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
              Asset Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as AssetCategory)}
              className="w-full bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#3278F6]"
            >
              <option value="Crypto">Crypto (BTC, ETH, SOL)</option>
              <option value="Forex">Forex (EUR, GBP, USD)</option>
              <option value="Indices">Indices / Equities</option>
              <option value="Commodities">Commodities (Gold, Oil)</option>
            </select>
          </div>
        </div>

        {/* Setup Factors Chips */}
        <div>
          <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1.5">
            Confluence Setup Factors
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            {setupFactors.map((factor) => (
              <span
                key={factor}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-blue-500/15 text-[#38BDF8] border border-blue-500/25 text-[11px] font-medium"
              >
                <span>{factor}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveFactor(factor)}
                  className="hover:text-rose-400 transition-colors ml-0.5"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            <input
              type="text"
              value={newFactorInput}
              onChange={(e) => setNewFactorInput(e.target.value)}
              onKeyDown={handleAddFactor}
              placeholder="+ Add factor & hit Enter"
              className="bg-transparent border border-dashed border-slate-700 rounded-lg px-2 py-0.5 text-xs text-slate-300 placeholder-slate-500 focus:outline-none focus:border-[#3278F6]"
            />
          </div>
        </div>

        {/* Collapsible Advanced Context */}
        {showAdvancedContext && (
          <div className="pt-3 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs animate-fade-in">
            <div>
              <span className="text-[10px] text-slate-400 block mb-1">Catalyst / Macro Event</span>
              <input
                type="text"
                defaultValue="CPI Pre-Market Core Release / FOMC Minutes"
                className="w-full bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-lg px-2.5 py-1 text-xs text-white"
              />
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block mb-1">Higher Timeframe Bias</span>
              <input
                type="text"
                defaultValue="Weekly Bullish Order Flow above 65.5K"
                className="w-full bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-lg px-2.5 py-1 text-xs text-white"
              />
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block mb-1">Confluence Confidence Score</span>
              <div className="flex items-center gap-2 mt-1">
                <span className="font-bold text-[#10D6A0] font-mono text-sm">4.8 / 5.0</span>
                <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div className="h-full bg-[#10D6A0] rounded-full" style={{ width: '96%' }} />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4.3. SHARED ANALYSIS (LEFT TEXT, RIGHT LARGE CHART SCREENSHOT) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-white tracking-wide">
              Shared Analysis Blocks ({analysisBlocks.length})
            </h2>
            <span className="text-xs text-slate-400">
              — Simultaneous dual-pane view (Text & Charts across all executions)
            </span>
          </div>

          <button
            type="button"
            onClick={handleAddAnalysisBlock}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 text-[#38BDF8] border border-blue-500/30 text-xs font-semibold transition-all"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Analysis Block</span>
          </button>
        </div>

        {analysisBlocks.map((block, idx) => (
          <div
            key={block.id}
            className="liquid-glass rounded-2xl p-4 sm:p-5 border border-slate-700/50 shadow-xl space-y-3"
          >
            {/* Block Sub-header */}
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-md bg-blue-500/20 text-[#38BDF8] font-bold text-xs flex items-center justify-center font-mono">
                  #{idx + 1}
                </span>
                <input
                  type="text"
                  value={block.timeframe}
                  onChange={(e) => {
                    const updated = [...analysisBlocks];
                    updated[idx].timeframe = e.target.value;
                    setAnalysisBlocks(updated);
                  }}
                  className="bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-lg px-2.5 py-1 text-xs font-bold text-white focus:outline-none focus:border-[#3278F6] w-48"
                  placeholder="e.g. 4H HTF Context"
                />
              </div>

              <div className="flex items-center gap-2">
                {analysisBlocks.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveAnalysisBlock(block.id)}
                    className="p-1 rounded text-slate-400 hover:text-rose-400 transition-colors"
                    title="Remove block"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* TWO-COLUMN LAYOUT: LEFT TEXT, RIGHT LARGE CHART */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Left Column: Text Notes */}
              <div className="lg:col-span-5 flex flex-col justify-between space-y-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 uppercase mb-1">
                    Technical Thesis & Market Structure Notes
                  </label>
                  <textarea
                    rows={7}
                    value={block.notes}
                    onChange={(e) => {
                      const updated = [...analysisBlocks];
                      updated[idx].notes = e.target.value;
                      setAnalysisBlocks(updated);
                    }}
                    className="w-full bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-xl p-3 text-xs text-white leading-relaxed focus:outline-none focus:border-[#3278F6] resize-none"
                    placeholder="Describe market structure, liquidity sweeps, imbalances, entry criteria..."
                  />
                </div>

                <div className="flex items-center gap-2 text-[11px] text-slate-400">
                  <ClipboardPaste className="w-3.5 h-3.5 text-[#38BDF8]" />
                  <span>Tip: You can paste screenshots directly via Ctrl+V</span>
                </div>
              </div>

              {/* Right Column: Large Chart Screenshot Canvas */}
              <div className="lg:col-span-7 flex flex-col justify-between">
                <div className="relative rounded-xl overflow-hidden border border-slate-700/60 bg-[#0C1527] group h-56 sm:h-64 flex items-center justify-center">
                  {block.chartUrl ? (
                    <>
                      <img
                        src={block.chartUrl}
                        alt="Chart analysis"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.01]"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />
                      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenScreenshot(
                              block.chartUrl!,
                              `${ticker} · ${block.timeframe}`
                            )
                          }
                          className="p-1.5 rounded-lg bg-black/60 hover:bg-black/90 text-white backdrop-blur-md border border-white/20 transition-all"
                          title="Enlarge Screenshot"
                        >
                          <Maximize2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="absolute bottom-2.5 left-3 text-xs text-white font-mono font-medium flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-[#10D6A0]"></span>
                        <span>{ticker} · {block.timeframe} Screenshot Attached</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center justify-center text-center p-6 text-slate-400">
                      <Upload className="w-8 h-8 text-slate-500 mb-2" />
                      <span className="text-xs font-semibold text-slate-300">
                        Drag & Drop or Paste Chart Image
                      </span>
                      <span className="text-[10px] text-slate-500 mt-0.5">
                        Supports PNG, JPG, TradingView links
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* 4.4. MULTIPLE EXECUTIONS SECTION */}
      <div className="space-y-4 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white tracking-wide flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#38BDF8]" />
              <span>Multiple Executions ({executions.length})</span>
            </h2>
            <p className="text-xs text-slate-400">
              Each execution tracks an independent prop or broker account without duplicating Shared Analysis.
            </p>
          </div>

          {/* Account Selector + Add Execution */}
          <div className="flex items-center gap-2">
            <select
              value={selectedAccountToAdd}
              onChange={(e) => setSelectedAccountToAdd(e.target.value)}
              className="bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#3278F6]"
            >
              {AVAILABLE_ACCOUNTS.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} (${acc.balance.toLocaleString()} {acc.currency})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleAddExecution}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#3278F6] hover:bg-blue-600 text-white text-xs font-bold transition-all shadow-md shadow-blue-500/20"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Execution</span>
            </button>
          </div>
        </div>

        {/* Executions List (Collapsed / Expanded states) */}
        <div className="space-y-3">
          {executions.map((exec, idx) => {
            const isExpanded = !!expandedExecutions[exec.id];

            return (
              <div
                key={exec.id}
                className="subtle-glass rounded-2xl border border-[rgba(165,193,235,0.14)] overflow-hidden shadow-lg transition-all"
              >
                {/* Collapsed Header / Summary Bar */}
                <div
                  onClick={() => toggleExecExpand(exec.id)}
                  className="p-3.5 sm:p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-6 h-6 rounded-md bg-blue-500/20 text-[#38BDF8] flex items-center justify-center font-mono font-bold text-xs">
                      #{idx + 1}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-2">
                        <span>{exec.accountName}</span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 font-mono">
                          {exec.accountType}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-3 font-mono">
                        <span>Risk: <strong className="text-white">{exec.actualRiskPct}%</strong></span>
                        <span>•</span>
                        <span>Size: <strong className="text-white">{exec.lotSize} lots</strong></span>
                        <span>•</span>
                        <span>Entry: <strong className="text-white">{exec.entryPrice.toLocaleString()}</strong></span>
                      </div>
                    </div>
                  </div>

                  {/* Right Status & Actions in Collapsed Bar */}
                  <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                    <div className="text-right">
                      {exec.status === 'Closed' ? (
                        <>
                          <div className="text-xs font-bold font-mono text-[#10D6A0]">
                            +{exec.realizedR}R
                          </div>
                          <div className="text-[10px] font-mono text-[#10D6A0]">
                            +${exec.pnlUsd?.toLocaleString()}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-xs font-bold font-mono text-[#F59E0B]">
                            {exec.plannedRR}R Planned
                          </div>
                          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 font-semibold">
                            ACTIVE OPEN
                          </span>
                        </>
                      )}
                    </div>

                    {/* Quick Close Button for Open Executions */}
                    {exec.status === 'Open' && (
                      <button
                        type="button"
                        onClick={() => onTriggerQuickClose(initialIdea || ({} as any), exec.id)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-[#10D6A0] border border-emerald-500/30 text-xs font-bold transition-all"
                      >
                        Quick Close
                      </button>
                    )}

                    {executions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveExecution(exec.id)}
                        className="p-1 rounded text-slate-400 hover:text-rose-400 transition-colors"
                        title="Delete execution"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleExecExpand(exec.id)}
                      className="p-1 text-slate-400 hover:text-white"
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Expanded Detailed Execution Form */}
                {isExpanded && (
                  <div className="p-4 sm:p-5 border-t border-slate-800/80 bg-[#0E1A30]/50 space-y-4 animate-fade-in">
                    {/* Execution Parameters Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                          Entry Price
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={exec.entryPrice}
                          onChange={(e) => {
                            const updated = [...executions];
                            updated[idx].entryPrice = parseFloat(e.target.value) || 0;
                            setExecutions(updated);
                          }}
                          className="w-full bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-xl px-2.5 py-1.5 font-mono text-white text-xs font-bold"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-rose-400 uppercase mb-1">
                          Stop Loss
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={exec.stopLoss}
                          onChange={(e) => {
                            const updated = [...executions];
                            updated[idx].stopLoss = parseFloat(e.target.value) || 0;
                            setExecutions(updated);
                          }}
                          className="w-full bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-xl px-2.5 py-1.5 font-mono text-rose-300 text-xs font-bold"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-emerald-400 uppercase mb-1">
                          Take Profit
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={exec.takeProfit}
                          onChange={(e) => {
                            const updated = [...executions];
                            updated[idx].takeProfit = parseFloat(e.target.value) || 0;
                            setExecutions(updated);
                          }}
                          className="w-full bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-xl px-2.5 py-1.5 font-mono text-emerald-300 text-xs font-bold"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                          Planned R:R
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={exec.plannedRR}
                          onChange={(e) => {
                            const updated = [...executions];
                            updated[idx].plannedRR = parseFloat(e.target.value) || 0;
                            setExecutions(updated);
                          }}
                          className="w-full bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-xl px-2.5 py-1.5 font-mono text-white text-xs font-bold"
                        />
                      </div>
                    </div>

                    {/* Risk & Lot Size Row */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                          Risk %
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={exec.actualRiskPct}
                          onChange={(e) => {
                            const updated = [...executions];
                            updated[idx].actualRiskPct = parseFloat(e.target.value) || 0;
                            setExecutions(updated);
                          }}
                          className="w-full bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-xl px-2.5 py-1.5 font-mono text-white text-xs"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                          Lot Size
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={exec.lotSize}
                          onChange={(e) => {
                            const updated = [...executions];
                            updated[idx].lotSize = parseFloat(e.target.value) || 0;
                            setExecutions(updated);
                          }}
                          className="w-full bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-xl px-2.5 py-1.5 font-mono text-white text-xs"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                          Entry Date & Time
                        </label>
                        <input
                          type="text"
                          value={exec.entryTime}
                          onChange={(e) => {
                            const updated = [...executions];
                            updated[idx].entryTime = e.target.value;
                            setExecutions(updated);
                          }}
                          className="w-full bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-xl px-2.5 py-1.5 text-xs text-slate-300 font-mono"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                          Execution Status
                        </label>
                        <select
                          value={exec.status}
                          onChange={(e) => {
                            const updated = [...executions];
                            updated[idx].status = e.target.value as TradeStatus;
                            setExecutions(updated);
                          }}
                          className="w-full bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-xl px-2.5 py-1.5 text-xs text-white"
                        >
                          <option value="Open">Open</option>
                          <option value="Closed">Closed</option>
                        </select>
                      </div>
                    </div>

                    {/* Management Notes */}
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                        Active Management Notes & Trailing Plan
                      </label>
                      <textarea
                        rows={2}
                        value={exec.managementNotes}
                        onChange={(e) => {
                          const updated = [...executions];
                          updated[idx].managementNotes = e.target.value;
                          setExecutions(updated);
                        }}
                        className="w-full bg-[rgba(10,19,35,0.75)] border border-slate-700/60 rounded-xl p-2.5 text-xs text-white leading-relaxed focus:outline-none focus:border-[#3278F6]"
                        placeholder="Log active trailing actions, scale outs, news risk mitigation..."
                      />
                    </div>

                    {/* 4.5. EXIT DOCUMENTATION (IF CLOSED) */}
                    {exec.status === 'Closed' && (
                      <div className="p-3.5 rounded-xl bg-[#14233D]/80 border border-slate-700/50 space-y-3">
                        <div className="flex items-center justify-between text-xs font-bold text-white">
                          <span>Exit Documentation</span>
                          <span className="text-[10px] font-mono text-emerald-400 font-semibold">
                            Closed Outcome Recorded
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                          <div>
                            <span className="text-[10px] text-slate-400 block mb-1">Exit Reason</span>
                            <input
                              type="text"
                              value={exec.exitDocumentation.exitReason || 'Take Profit Hit'}
                              onChange={(e) => {
                                const updated = [...executions];
                                updated[idx].exitDocumentation.exitReason = e.target.value;
                                setExecutions(updated);
                              }}
                              className="w-full bg-[#0F1B2E] border border-slate-700/60 rounded-lg px-2.5 py-1 text-xs text-white font-medium"
                            />
                          </div>

                          <div>
                            <span className="text-[10px] text-slate-400 block mb-1">Realized R</span>
                            <input
                              type="number"
                              step="0.1"
                              value={exec.realizedR || 2.1}
                              onChange={(e) => {
                                const updated = [...executions];
                                updated[idx].realizedR = parseFloat(e.target.value) || 0;
                                setExecutions(updated);
                              }}
                              className="w-full bg-[#0F1B2E] border border-slate-700/60 rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-[#10D6A0]"
                            />
                          </div>

                          <div>
                            <span className="text-[10px] text-slate-400 block mb-1">Net PnL ($USD)</span>
                            <input
                              type="number"
                              value={exec.pnlUsd || 1850}
                              onChange={(e) => {
                                const updated = [...executions];
                                updated[idx].pnlUsd = parseFloat(e.target.value) || 0;
                                setExecutions(updated);
                              }}
                              className="w-full bg-[#0F1B2E] border border-slate-700/60 rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-[#10D6A0]"
                            />
                          </div>
                        </div>

                        {/* Discipline Checklist */}
                        <div className="flex items-center gap-4 text-xs pt-1">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={exec.discipline.followedPlan}
                              onChange={(e) => {
                                const updated = [...executions];
                                updated[idx].discipline.followedPlan = e.target.checked;
                                setExecutions(updated);
                              }}
                              className="rounded border-slate-700 text-[#3278F6] focus:ring-0"
                            />
                            <span className="text-slate-300">Followed Trade Plan</span>
                          </label>

                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={exec.discipline.properRisk}
                              onChange={(e) => {
                                const updated = [...executions];
                                updated[idx].discipline.properRisk = e.target.checked;
                                setExecutions(updated);
                              }}
                              className="rounded border-slate-700 text-[#3278F6] focus:ring-0"
                            />
                            <span className="text-slate-300">Proper Risk Sizing</span>
                          </label>

                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={exec.discipline.noEarlyExit}
                              onChange={(e) => {
                                const updated = [...executions];
                                updated[idx].discipline.noEarlyExit = e.target.checked;
                                setExecutions(updated);
                              }}
                              className="rounded border-slate-700 text-[#3278F6] focus:ring-0"
                            />
                            <span className="text-slate-300">No Emotional Exit</span>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

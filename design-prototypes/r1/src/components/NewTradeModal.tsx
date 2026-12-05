import React, { useState } from 'react';
import { X, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { TradingIdea, Direction, AssetCategory, Execution } from '../types';

interface NewTradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveIdea: (newIdea: TradingIdea) => void;
}

export const NewTradeModal: React.FC<NewTradeModalProps> = ({
  isOpen,
  onClose,
  onSaveIdea,
}) => {
  const [ticker, setTicker] = useState('NVDA');
  const [setup, setSetup] = useState('Gap Fill & Go');
  const [direction, setDirection] = useState<Direction>('Long');
  const [category, setCategory] = useState<AssetCategory>('Indices');
  const [strategy, setStrategy] = useState('Equity Momentum');
  const [entryPrice, setEntryPrice] = useState(138.5);
  const [stopLoss, setStopLoss] = useState(135.0);
  const [takeProfit, setTakeProfit] = useState(145.5);
  const [notes, setNotes] = useState('Opening range breakout following heavy semiconductor volume and bullish market breadth.');

  // Allocations across accounts
  const [allocations, setAllocations] = useState([
    {
      accountName: 'FundingPips 100K',
      accountType: 'Phase 1 Challenge',
      riskPct: 1.0,
      lotSize: 20.0,
    },
    {
      accountName: 'FTMO 50K',
      accountType: 'Phase 2 Standard',
      riskPct: 0.8,
      lotSize: 15.0,
    },
  ]);

  if (!isOpen) return null;

  const handleAddAllocation = () => {
    setAllocations([
      ...allocations,
      {
        accountName: 'Personal Prop #3',
        accountType: 'Funded Account',
        riskPct: 0.5,
        lotSize: 10.0,
      },
    ]);
  };

  const handleRemoveAllocation = (index: number) => {
    if (allocations.length > 1) {
      setAllocations(allocations.filter((_, i) => i !== index));
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();

    const plannedRR = parseFloat(((takeProfit - entryPrice) / (entryPrice - stopLoss)).toFixed(1));

    const newExecutions: Execution[] = allocations.map((alloc, idx) => ({
      id: `exec-new-${Date.now()}-${idx}`,
      accountId: `acc-${idx}`,
      accountName: alloc.accountName,
      accountType: alloc.accountType,
      direction,
      entryPrice: Number(entryPrice),
      exitPrice: null,
      lotSize: alloc.lotSize,
      actualRiskPct: alloc.riskPct,
      plannedRR: isNaN(plannedRR) ? 2.0 : plannedRR,
      realizedR: null,
      pnlUsd: null,
      pnlPct: null,
      status: 'Open',
      exitReason: null,
    }));

    const newIdea: TradingIdea = {
      id: `idea-${Date.now()}`,
      ticker: ticker.toUpperCase(),
      setup,
      direction,
      category,
      status: 'Open',
      date: 'Today',
      entryPrice: Number(entryPrice),
      exitPrice: null,
      pnlUsd: 0,
      pnlPct: 0,
      realizedR: 0,
      strategy,
      notes,
      sparkline: [entryPrice * 0.99, entryPrice * 0.995, entryPrice, entryPrice * 1.004, entryPrice * 1.01],
      executions: newExecutions,
    };

    onSaveIdea(newIdea);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative max-w-2xl w-full max-h-[92vh] flex flex-col rounded-2xl glass-panel-elevated overflow-hidden border border-slate-700/70 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700/60 bg-[#101C31]/95">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#3278F6] animate-pulse"></span>
            <h2 className="text-base font-bold text-white tracking-wide">
              New Trading Idea & Executions
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Top Row: Symbol, Direction, Category */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Asset Ticker
              </label>
              <input
                type="text"
                value={ticker}
                onChange={(e) => setTicker(e.target.value)}
                required
                className="w-full bg-[#101C31] border border-slate-700/60 rounded-xl px-3 py-2 text-xs font-mono font-bold text-white focus:outline-none focus:border-[#3278F6]"
                placeholder="e.g. BTCUSDT, EURUSD"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Direction
              </label>
              <div className="grid grid-cols-2 gap-1.5 bg-[#101C31] p-1 rounded-xl border border-slate-700/60">
                <button
                  type="button"
                  onClick={() => setDirection('Long')}
                  className={`py-1 rounded-lg text-xs font-bold transition-all ${
                    direction === 'Long'
                      ? 'bg-emerald-500/20 text-[#10D6A0] border border-emerald-500/30 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Long
                </button>
                <button
                  type="button"
                  onClick={() => setDirection('Short')}
                  className={`py-1 rounded-lg text-xs font-bold transition-all ${
                    direction === 'Short'
                      ? 'bg-rose-500/20 text-[#F65F72] border border-rose-500/30 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Short
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AssetCategory)}
                className="w-full bg-[#101C31] border border-slate-700/60 rounded-xl px-3 py-2 text-xs font-medium text-white focus:outline-none focus:border-[#3278F6]"
              >
                <option value="Crypto">Crypto</option>
                <option value="Forex">Forex</option>
                <option value="Indices">Indices / Equities</option>
                <option value="Commodities">Commodities</option>
              </select>
            </div>
          </div>

          {/* Row 2: Setup Name & Strategy */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Setup Name
              </label>
              <input
                type="text"
                value={setup}
                onChange={(e) => setSetup(e.target.value)}
                required
                className="w-full bg-[#101C31] border border-slate-700/60 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#3278F6]"
                placeholder="e.g. Consolidation Breakout"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
                Strategy Playbook
              </label>
              <input
                type="text"
                value={strategy}
                onChange={(e) => setStrategy(e.target.value)}
                required
                className="w-full bg-[#101C31] border border-slate-700/60 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#3278F6]"
                placeholder="e.g. HTF Trend Following"
              />
            </div>
          </div>

          {/* Row 3: Price Levels */}
          <div className="grid grid-cols-3 gap-3 p-3 rounded-xl bg-[#101C31]/70 border border-slate-700/40">
            <div>
              <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                Planned Entry
              </label>
              <input
                type="number"
                step="any"
                value={entryPrice}
                onChange={(e) => setEntryPrice(parseFloat(e.target.value) || 0)}
                className="w-full bg-[#17263D] border border-slate-700/50 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-rose-400 uppercase mb-1">
                Stop Loss
              </label>
              <input
                type="number"
                step="any"
                value={stopLoss}
                onChange={(e) => setStopLoss(parseFloat(e.target.value) || 0)}
                className="w-full bg-[#17263D] border border-slate-700/50 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-rose-300"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-emerald-400 uppercase mb-1">
                Take Profit
              </label>
              <input
                type="number"
                step="any"
                value={takeProfit}
                onChange={(e) => setTakeProfit(parseFloat(e.target.value) || 0)}
                className="w-full bg-[#17263D] border border-slate-700/50 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-emerald-300"
              />
            </div>
          </div>

          {/* Row 4: Multi-Account Executions Allocation */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-200 uppercase tracking-wider">
                Account Allocations ({allocations.length})
              </span>
              <button
                type="button"
                onClick={handleAddAllocation}
                className="flex items-center gap-1 text-[11px] font-medium text-[#38BDF8] hover:text-white transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Account</span>
              </button>
            </div>

            <div className="space-y-2">
              {allocations.map((alloc, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#13223A] border border-slate-700/50 text-xs"
                >
                  <span className="font-mono text-slate-400 font-bold text-[10px] w-5">
                    #{idx + 1}
                  </span>
                  <div className="flex-1 font-medium text-white">{alloc.accountName}</div>
                  <div className="w-24">
                    <span className="text-[9px] text-slate-400 block">Risk %</span>
                    <input
                      type="number"
                      step="0.1"
                      value={alloc.riskPct}
                      onChange={(e) => {
                        const newAlloc = [...allocations];
                        newAlloc[idx].riskPct = parseFloat(e.target.value) || 0;
                        setAllocations(newAlloc);
                      }}
                      className="w-full bg-[#101C31] border border-slate-700/50 rounded px-1.5 py-0.5 text-xs font-mono text-white"
                    />
                  </div>
                  <div className="w-24">
                    <span className="text-[9px] text-slate-400 block">Size (Lots)</span>
                    <input
                      type="number"
                      step="0.1"
                      value={alloc.lotSize}
                      onChange={(e) => {
                        const newAlloc = [...allocations];
                        newAlloc[idx].lotSize = parseFloat(e.target.value) || 0;
                        setAllocations(newAlloc);
                      }}
                      className="w-full bg-[#101C31] border border-slate-700/50 rounded px-1.5 py-0.5 text-xs font-mono text-white"
                    />
                  </div>
                  {allocations.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveAllocation(idx)}
                      className="p-1 rounded text-slate-400 hover:text-rose-400 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Row 5: Notes */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1">
              Thesis & Observations
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-[#101C31] border border-slate-700/60 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#3278F6]"
            />
          </div>

          {/* Footer actions */}
          <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#3278F6] hover:bg-blue-600 text-white text-xs font-bold shadow-md shadow-blue-500/20 transition-all"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Register Trade Idea</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

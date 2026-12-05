import React, { useState, useEffect, useMemo } from 'react';
import {
  Tag,
  Plus,
  X,
  ChevronDown,
  ChevronUp,
  Bookmark,
  Sliders,
  Info,
  Check,
  Sparkles,
} from 'lucide-react';
import type {
  StrategyCatalogItem,
  SetupFactorCatalogItem,
  PlaybookType,
} from '../../../types/trade';
import {
  listStrategies,
  createStrategy,
  listSetupFactors,
  createSetupFactor,
} from '../../../api/catalogs';

interface MidnightTradingContextProps {
  strategyId?: number;
  onStrategyIdChange: (val?: number) => void;
  strategyVersion?: string;
  onStrategyVersionChange: (val: string) => void;
  factorIds: number[];
  onFactorIdsChange: (val: number[]) => void;
  title?: string;
  onTitleChange: (val: string) => void;
  isPlaybookExample?: boolean;
  onIsPlaybookExampleChange?: (val: boolean) => void;
  playbookType?: PlaybookType | null;
  onPlaybookTypeChange?: (val: PlaybookType | null) => void;
  playbookNotes?: string | null;
  onPlaybookNotesChange?: (val: string) => void;
}

const FACTOR_CATEGORIES_ORDER = [
  'Structure',
  'Liquidity',
  'Imbalance',
  'Confluence',
  'Custom',
  'Context',
  'Execution',
  'General',
];

export const MidnightTradingContext: React.FC<MidnightTradingContextProps> = ({
  strategyId,
  onStrategyIdChange,
  strategyVersion,
  onStrategyVersionChange,
  factorIds,
  onFactorIdsChange,
  title,
  onTitleChange,
  isPlaybookExample,
  onIsPlaybookExampleChange,
  playbookType,
  onPlaybookTypeChange,
  playbookNotes,
  onPlaybookNotesChange,
}) => {
  const [strategies, setStrategies] = useState<StrategyCatalogItem[]>([]);
  const [factors, setFactors] = useState<SetupFactorCatalogItem[]>([]);
  const [isCreatingStrategy, setIsCreatingStrategy] = useState(false);
  const [newStrategyName, setNewStrategyName] = useState('');
  const [isAddingFactor, setIsAddingFactor] = useState(false);
  const [newFactorName, setNewFactorName] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const loadCatalogs = async () => {
    try {
      const [strats, facts] = await Promise.all([
        listStrategies().catch(() => []),
        listSetupFactors().catch(() => []),
      ]);
      setStrategies(strats);
      setFactors(facts);
    } catch (err) {
      console.warn('Failed to load catalogs in MidnightTradingContext:', err);
    }
  };

  useEffect(() => {
    loadCatalogs();
  }, []);

  const handleAddStrategy = async () => {
    if (!newStrategyName.trim()) return;
    try {
      const created = await createStrategy({ name: newStrategyName.trim() });
      setStrategies((prev) => [...prev, created]);
      onStrategyIdChange(created.id);
      setNewStrategyName('');
      setIsCreatingStrategy(false);
    } catch (err) {
      console.error('Error creating strategy:', err);
    }
  };

  const handleAddFactor = async (factorName: string) => {
    const trimmed = factorName.trim();
    if (!trimmed) return;

    const existing = factors.find(
      (f) => f.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      if (!factorIds.includes(existing.id)) {
        onFactorIdsChange([...factorIds, existing.id]);
      }
      setNewFactorName('');
      setIsAddingFactor(false);
      return;
    }

    try {
      const created = await createSetupFactor({
        name: trimmed,
        category: 'Custom',
      });
      setFactors((prev) => [...prev, created]);
      onFactorIdsChange([...factorIds, created.id]);
      setNewFactorName('');
      setIsAddingFactor(false);
    } catch (err) {
      console.error('Error creating factor:', err);
    }
  };

  const toggleFactor = (id: number) => {
    if (factorIds.includes(id)) {
      onFactorIdsChange(factorIds.filter((fId) => fId !== id));
    } else {
      onFactorIdsChange([...factorIds, id]);
    }
  };

  const groupedFactors = useMemo(() => {
    const groups: { category: string; factors: SetupFactorCatalogItem[] }[] = [];
    const map: Record<string, SetupFactorCatalogItem[]> = {};

    factors
      .filter((f) => f.is_active || factorIds.includes(f.id))
      .forEach((f) => {
        const cat = f.category && f.category.trim() ? f.category.trim() : 'Custom';
        if (!map[cat]) map[cat] = [];
        map[cat].push(f);
      });

    const allCats = Array.from(new Set([...FACTOR_CATEGORIES_ORDER, ...Object.keys(map)]));
    allCats.forEach((cat) => {
      if (map[cat] && map[cat].length > 0) {
        groups.push({ category: cat, factors: map[cat] });
      }
    });

    return groups;
  }, [factors, factorIds]);

  return (
    <div className="space-y-3">
      {/* ========================================================================= */}
      {/* 1. HORIZONTAL MERGE: Strategy Configuration & Model                       */}
      {/* Container: grid grid-cols-1 lg:grid-cols-2 gap-3 md:gap-4                */}
      {/* ========================================================================= */}
      <div className="liquid-glass rounded-xl p-3 sm:p-3.5 border border-slate-700/60 shadow-lg space-y-2.5">
        <div className="flex items-center justify-between pb-2 border-b border-slate-800/70">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-slate-800/80 border border-slate-700/70 flex items-center justify-center text-[#38BDF8]">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <div>
              <h2 className="text-xs font-bold text-white tracking-wide uppercase">
                Trading Strategy & Model
              </h2>
              <p className="text-[10px] text-slate-400">
                Setup playbook and tactical rule nuances
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="text-[10px] text-slate-400 hover:text-slate-200 flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Sliders className="w-3 h-3 text-slate-500" />
            <span>{showAdvanced ? 'Hide Playbook' : 'Playbook & Advanced'}</span>
            {showAdvanced ? (
              <ChevronUp className="w-3 h-3" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 md:gap-4">
          {/* Strategy Picker */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                Primary Strategy
              </label>
              {!isCreatingStrategy ? (
                <button
                  type="button"
                  onClick={() => setIsCreatingStrategy(true)}
                  className="text-[10px] text-[#38BDF8] hover:underline flex items-center gap-0.5"
                >
                  <Plus className="w-2.5 h-2.5" /> New
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsCreatingStrategy(false)}
                  className="text-[10px] text-slate-400 hover:underline"
                >
                  Cancel
                </button>
              )}
            </div>

            {isCreatingStrategy ? (
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newStrategyName}
                  onChange={(e) => setNewStrategyName(e.target.value)}
                  placeholder="New Strategy name"
                  className="glass-input px-2.5 py-1 rounded-lg text-xs text-white placeholder-slate-500 flex-1"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddStrategy();
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddStrategy}
                  className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                >
                  Add
                </button>
              </div>
            ) : (
              <div className="relative">
                <select
                  data-testid="editor-strategy-select"
                  value={strategyId ?? ''}
                  onChange={(e) =>
                    onStrategyIdChange(e.target.value ? Number(e.target.value) : undefined)
                  }
                  className="glass-input appearance-none px-2.5 pr-7 py-1 rounded-lg text-xs text-white w-full cursor-pointer focus:ring-1 focus:ring-[#3278F6]/50"
                >
                  <option value="" className="bg-[#0A1020] text-slate-400">
                    — Select Strategy —
                  </option>
                  {strategies.map((s) => (
                    <option key={s.id} value={s.id} className="bg-[#0A1020] text-slate-200">
                      {s.name}
                    </option>
                  ))}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-slate-400">
                  <ChevronDown className="w-3.5 h-3.5" />
                </div>
              </div>
            )}
          </div>

          {/* Strategy Version / Nuance */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                Rule Variant / Nuance
              </label>
              <span
                className="text-slate-500 hover:text-slate-300 cursor-help"
                title="Specific rule variant or setup nuance (e.g. 15m MSS, aggressive retest)"
              >
                <Info className="w-3 h-3" />
              </span>
            </div>
            <input
              type="text"
              data-testid="strategy-version-input"
              value={strategyVersion || ''}
              onChange={(e) => onStrategyVersionChange(e.target.value)}
              placeholder="e.g. 15m MSS, conservative FVG retest, v2.1"
              className="glass-input px-3 py-1.5 rounded-lg text-xs text-white placeholder-slate-500 w-full focus:ring-1 focus:ring-[#3278F6]/50"
            />
          </div>
        </div>

        {/* Playbook Collapsible Sub-panel */}
        {showAdvanced && (
          <div className="pt-3 border-t border-slate-800/80 space-y-3 animate-fade-in">
            <div className="flex items-center gap-2">
              <Bookmark className="w-4 h-4 text-purple-400" />
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                Playbook & Learning Documentation
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(isPlaybookExample)}
                    onChange={(e) => onIsPlaybookExampleChange?.(e.target.checked)}
                    className="rounded bg-slate-900 border-slate-700 text-blue-600 focus:ring-blue-500 w-4 h-4"
                  />
                  <span className="text-xs font-semibold text-slate-200">
                    Save as Playbook Setup (Reference example)
                  </span>
                </label>

                {isPlaybookExample && (
                  <div className="space-y-1.5 pl-6">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                      Playbook Classification
                    </label>
                    <div className="relative">
                      <select
                        value={playbookType || 'reference_setup'}
                        onChange={(e) =>
                          onPlaybookTypeChange?.(e.target.value as PlaybookType)
                        }
                        className="glass-input appearance-none px-3 pr-8 py-1.5 rounded-xl text-xs text-white w-full cursor-pointer focus:outline-none"
                      >
                        <option value="reference_setup" className="bg-[#0A1020]">
                          A+ Reference Setup (Flawless Execution)
                        </option>
                        <option value="learning_mistake" className="bg-[#0A1020]">
                          Learning Mistake (Cautionary Example)
                        </option>
                        <option value="special_case" className="bg-[#0A1020]">
                          Special Market Condition / Edge Case
                        </option>
                      </select>
                      <div className="pointer-events-none absolute right-2.5 inset-y-0 flex items-center text-slate-400">
                        <ChevronDown className="w-3.5 h-3.5" />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {isPlaybookExample && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                    Playbook Notes / Takeaways
                  </label>
                  <textarea
                    value={playbookNotes || ''}
                    onChange={(e) => onPlaybookNotesChange?.(e.target.value)}
                    placeholder="Why is this trade a prime playbook model? What key rules or traps should future trades observe?"
                    rows={3}
                    className="glass-input px-3 py-2 rounded-xl text-xs text-white placeholder-slate-500 w-full focus:ring-2 focus:ring-[#3278F6]/50"
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 2. HORIZONTAL MERGE: Grouped Factors (Left) + Context (Right)            */}
      {/* Container: grid grid-cols-1 lg:grid-cols-2 gap-3 md:gap-4                */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 md:gap-4">
        {/* Left Column: Grouped Confluence & Setup Factors */}
        <div className="liquid-glass rounded-xl p-3 sm:p-3.5 border border-slate-700/60 shadow-lg space-y-2.5 flex flex-col justify-between">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800/70">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-md bg-slate-800/80 border border-slate-700/70 flex items-center justify-center text-[#10D6A0]">
                <Tag className="w-3.5 h-3.5" />
              </div>
              <div>
                <h2 className="text-xs font-bold text-white tracking-wide uppercase">
                  Setup Factors
                </h2>
                <p className="text-[10px] text-slate-400">
                  Categorized confluence triggers
                </p>
              </div>
            </div>

            {!isAddingFactor ? (
              <button
                type="button"
                onClick={() => setIsAddingFactor(true)}
                className="text-[10px] text-[#38BDF8] hover:underline flex items-center gap-0.5 font-semibold"
              >
                <Plus className="w-2.5 h-2.5" /> Custom
              </button>
            ) : null}
          </div>

          {/* Add Factor Inline Box */}
          {isAddingFactor && (
            <div className="flex items-center gap-1.5 bg-slate-900/60 p-1.5 rounded-lg border border-slate-700/60">
              <input
                type="text"
                value={newFactorName}
                onChange={(e) => setNewFactorName(e.target.value)}
                placeholder="Factor name..."
                className="glass-input px-2 py-0.5 rounded text-xs text-white placeholder-slate-500 flex-1"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddFactor(newFactorName);
                  if (e.key === 'Escape') setIsAddingFactor(false);
                }}
              />
              <button
                type="button"
                onClick={() => handleAddFactor(newFactorName)}
                className="px-2.5 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => setIsAddingFactor(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Factor Categories: Header -> Dense Tags -> Divider */}
          <div className="space-y-2 flex-1 bg-slate-900/50 border border-slate-800/80 rounded-xl p-2.5 max-h-[260px] overflow-y-auto">
            {groupedFactors.map(({ category: catName, factors: catFactors }, catIdx) => (
              <div key={catName} className="space-y-1">
                {/* 1. Category Header (small font) */}
                <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-wider text-slate-400 font-mono">
                  <span>{catName}</span>
                  <span className="text-[9px] text-slate-500">
                    {catFactors.filter((f) => factorIds.includes(f.id)).length}/{catFactors.length}
                  </span>
                </div>

                {/* 2. Dense Tags of this category */}
                <div className="flex flex-wrap gap-1">
                  {catFactors.map((f) => {
                    const isSelected = factorIds.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => toggleFactor(f.id)}
                        className={`text-[10px] px-2 py-0.5 rounded-lg border transition-all flex items-center gap-1 font-medium cursor-pointer ${
                          isSelected
                            ? 'bg-blue-500/20 border-blue-400/60 text-[#38BDF8] shadow-sm font-semibold'
                            : 'bg-slate-900/60 border-slate-700/60 text-slate-300 hover:text-white hover:border-slate-500'
                        }`}
                      >
                        {isSelected && <Check className="w-2.5 h-2.5 text-[#38BDF8]" />}
                        <span>{f.name}</span>
                        {!f.is_active && (
                          <span className="text-[8px] text-slate-500">[Archived]</span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* 3. Divider between categories */}
                {catIdx < groupedFactors.length - 1 && (
                  <hr className="border-t border-slate-800/70 my-1" />
                )}
              </div>
            ))}

            {groupedFactors.length === 0 && (
              <span className="text-[11px] text-slate-500 italic block py-1">
                No setup factors available. Click "+ Custom" to add one.
              </span>
            )}
          </div>
        </div>

        {/* Right Column: Setup Context Narrative (Always Visible Textarea) */}
        <div className="liquid-glass rounded-xl p-3 sm:p-3.5 border border-slate-700/60 shadow-lg space-y-2 flex flex-col justify-between">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800/70">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-md bg-slate-800/80 border border-slate-700/70 flex items-center justify-center text-[#F59E0B]">
                <Tag className="w-3.5 h-3.5" />
              </div>
              <div>
                <h2 className="text-xs font-bold text-white tracking-wide uppercase">
                  Context & Narrative
                </h2>
                <p className="text-[10px] text-slate-400">
                  Market structure narrative and setup thesis
                </p>
              </div>
            </div>

            <span
              className="text-slate-500 hover:text-slate-300 cursor-help"
              title="High-level market narrative or setup context (stored as trade title)"
            >
              <Info className="w-3.5 h-3.5" />
            </span>
          </div>

          <div className="space-y-1.5 flex-1 flex flex-col justify-between">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
              Market Context & Narrative (Trade Title)
            </label>

            <textarea
              data-testid="editor-title-input"
              rows={5}
              value={title || ''}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder="e.g. 4H Liquidity Sweep into 15m FVG reaction at London Open. Higher timeframe structure remains bullish, looking for continuation..."
              className="glass-input p-2.5 rounded-xl text-xs text-white placeholder-slate-500 w-full focus:ring-1 focus:ring-[#3278F6]/50 min-h-[110px] resize-y leading-relaxed flex-1"
            />

            <p className="text-[9px] text-slate-500 leading-tight">
              High-level market context and narrative background (saved as trade title and shown across the journal).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

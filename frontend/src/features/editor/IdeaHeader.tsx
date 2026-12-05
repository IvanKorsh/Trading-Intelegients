import React, { useEffect, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { categorizeInstrumentClient } from '../../utils/helpers';
import type { IdeaStatusType, StrategyCatalogItem, SetupFactorCatalogItem, InstrumentCatalogItem, PlaybookType } from '../../types/trade';
import { listStrategies, createStrategy, listSetupFactors, createSetupFactor, listInstruments } from '../../api/catalogs';
import {
  Tag,
  Sparkles,
  Check,
  Plus,
  SlidersHorizontal,
  TrendingUp,
  AlertCircle,
  Bookmark,
  Info,
  ChevronDown,
} from 'lucide-react';

interface IdeaHeaderProps {
  instrument: string;
  onInstrumentChange: (val: string) => void;
  status: IdeaStatusType;
  executionsCount: number;
  hasOpenExecution: boolean;
  hasUnspecifiedExecution?: boolean;
  onToggleMissed: () => void;
  strategyId?: number;
  onStrategyIdChange: (val?: number) => void;
  strategyVersion?: string;
  onStrategyVersionChange: (val: string) => void;
  isPlaybookExample?: boolean;
  onIsPlaybookExampleChange?: (val: boolean) => void;
  playbookType?: PlaybookType | null;
  onPlaybookTypeChange?: (val: PlaybookType | null) => void;
  playbookNotes?: string | null;
  onPlaybookNotesChange?: (val: string) => void;
  factorIds: number[];
  onFactorIdsChange: (val: number[]) => void;
  title?: string;
  onTitleChange: (val: string) => void;
}

const DEFAULT_QUICK_INSTRUMENTS = ['EURUSD', 'NQ', 'BTCUSDT', 'XAUUSD', 'GBPUSD', 'US30'];

const CONFLUENCE_KEYWORDS = [
  'SWEEP',
  'FVG',
  'BOS',
  'MSS',
  'CHOCH',
  'OB',
  'ORDER BLOCK',
  'LIQUIDITY',
  'IMBALANCE',
  'FAIR VALUE GAP',
  'BREAKER',
  'SMT',
];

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

export const IdeaHeader: React.FC<IdeaHeaderProps> = ({
  instrument,
  onInstrumentChange,
  status,
  executionsCount,
  hasOpenExecution,
  hasUnspecifiedExecution = false,
  onToggleMissed,
  strategyId,
  onStrategyIdChange,
  strategyVersion,
  onStrategyVersionChange,
  isPlaybookExample,
  onIsPlaybookExampleChange,
  playbookType,
  onPlaybookTypeChange,
  playbookNotes,
  onPlaybookNotesChange,
  factorIds,
  onFactorIdsChange,
  title,
  onTitleChange,
}) => {
  const { t, i18n } = useTranslation(['editor', 'common']);
  const isEn = i18n.language && i18n.language.startsWith('en');

  const isMissed = status === 'missed';
  const autoStatusInfo = useMemo(() => {
    if (isMissed) {
      return {
        label: 'Missed',
        description: isEn ? 'Missed opportunity' : 'Пропущена ідея',
        badgeClass: 'bg-[#291e13] border-[#4a341b] text-[#fcd34d]',
        dotClass: 'bg-[#f59e0b]',
      };
    }
    if (executionsCount === 0) {
      return {
        label: 'Planned',
        description: isEn ? 'Awaiting execution' : 'Очікує виконання',
        badgeClass: 'bg-[#121c29] border-[#1e344d] text-[#93c5fd]',
        dotClass: 'bg-[#3b82f6]',
      };
    }
    if (hasOpenExecution) {
      return {
        label: 'In Progress',
        description: isEn ? 'Position active in market' : 'Позиція у ринку',
        badgeClass: 'bg-[#10232c] border-[#164457] text-[#7dd3fc]',
        dotClass: 'bg-[#38bdf8] animate-pulse',
      };
    }
    if (hasUnspecifiedExecution) {
      return {
        label: isEn ? 'Incomplete' : 'Не завершено',
        description: isEn ? 'Execution result unspecified' : 'Результат виконання не вказано',
        badgeClass: 'bg-[#1e1c14] border-[#443818] text-[#fbbf24]',
        dotClass: 'bg-[#f59e0b]',
      };
    }
    return {
      label: 'Closed',
      description: isEn ? 'All executions completed' : 'Всі виконання завершено',
      badgeClass: 'bg-[#1a1b1f] border-[#2c2e35] text-[#a1a1aa]',
      dotClass: 'bg-[#71717a]',
    };
  }, [isMissed, executionsCount, hasOpenExecution, hasUnspecifiedExecution, isEn]);

  const category = instrument ? categorizeInstrumentClient(instrument) : 'Forex';

  const [strategies, setStrategies] = useState<StrategyCatalogItem[]>([]);
  const [factors, setFactors] = useState<SetupFactorCatalogItem[]>([]);
  const [instrumentsCatalog, setInstrumentsCatalog] = useState<InstrumentCatalogItem[]>([]);
  const [isCreatingStrategy, setIsCreatingStrategy] = useState(false);
  const [newStrategyName, setNewStrategyName] = useState('');
  const [isCreatingFactor, setIsCreatingFactor] = useState(false);
  const [newFactorName, setNewFactorName] = useState('');

  // Check if input looks like confluence factors instead of a ticker
  const detectedConfluence = useMemo(() => {
    const raw = (instrument || '').trim().toUpperCase();
    if (!raw) return null;
    const tokens = raw.split(/[\s,/\-_]+/);
    return tokens.find((t) => CONFLUENCE_KEYWORDS.includes(t)) || (CONFLUENCE_KEYWORDS.includes(raw) ? raw : null);
  }, [instrument]);

  const loadCatalogs = async () => {
    listStrategies()
      .then((strats) => setStrategies(strats))
      .catch((err) => console.warn('Failed to load strategies:', err));

    listSetupFactors()
      .then((facts) => setFactors(facts))
      .catch((err) => console.warn('Failed to load factors:', err));

    listInstruments()
      .then((insts) => setInstrumentsCatalog(insts))
      .catch((err) => console.warn('Failed to load instruments:', err));
  };

  useEffect(() => {
    loadCatalogs();
    const handleFocus = () => {
      loadCatalogs();
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, []);

  const visibleStrategies = useMemo(() => {
    return strategies.filter((s) => s.is_active || s.id === strategyId);
  }, [strategies, strategyId]);

  const visibleFactors = useMemo(() => {
    return factors.filter((f) => f.is_active || factorIds.includes(f.id));
  }, [factors, factorIds]);

  const groupedFactors = useMemo(() => {
    const groups: { category: string; factors: SetupFactorCatalogItem[] }[] = [];
    const map: Record<string, SetupFactorCatalogItem[]> = {};

    visibleFactors.forEach((f) => {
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
  }, [visibleFactors]);

  const quickInstruments = useMemo(() => {
    const inactiveSymbols = new Set(
      instrumentsCatalog
        .filter((i) => !i.is_active)
        .map((i) => i.symbol.toUpperCase())
    );
    const activeFavorites = instrumentsCatalog
      .filter((i) => i.is_active && i.is_favorite)
      .map((i) => i.symbol.toUpperCase());
    const combined = Array.from(new Set([...DEFAULT_QUICK_INSTRUMENTS, ...activeFavorites]));
    return combined.filter((sym) => !inactiveSymbols.has(sym));
  }, [instrumentsCatalog]);

  const handleAddStrategy = async () => {
    if (!newStrategyName.trim()) return;
    try {
      const created = await createStrategy({ name: newStrategyName.trim() });
      setStrategies((prev) => {
        if (prev.some((s) => s.id === created.id)) return prev;
        return [...prev, created];
      });
      onStrategyIdChange(created.id);
      setNewStrategyName('');
      setIsCreatingStrategy(false);
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddFactor = async () => {
    if (!newFactorName.trim()) return;
    try {
      const created = await createSetupFactor({ name: newFactorName.trim(), category: 'Custom' });
      setFactors((prev) => {
        if (prev.some((f) => f.id === created.id)) return prev;
        return [...prev, created];
      });
      onFactorIdsChange([...factorIds, created.id]);
      setNewFactorName('');
      setIsCreatingFactor(false);
    } catch (err) {
      console.error(err);
    }
  };

  const toggleFactor = (fId: number) => {
    if (factorIds.includes(fId)) {
      onFactorIdsChange(factorIds.filter((id) => id !== fId));
    } else {
      onFactorIdsChange([...factorIds, fId]);
    }
  };

  const categoryColors: Record<string, string> = {
    Forex: 'bg-[#142033] text-[#93c5fd] border-[#1d3557]',
    Crypto: 'bg-[#291f13] text-[#fcd34d] border-[#4d3a1b]',
    Indices: 'bg-[#261933] text-[#d8b4fe] border-[#472266]',
    Commodities: 'bg-[#2b2413] text-[#fef08a] border-[#574418]',
    Other: 'bg-[#1a1b1f] text-[#8a8d93] border-[#2c2e35]',
  };

  return (
    <div className="space-y-3 md:space-y-3.5">
      {/* ========================================================================= */}
      {/* 1. HORIZONTAL MERGE: Section A (Instrument) + Section B (Strategy)        */}
      {/* Container: grid grid-cols-1 lg:grid-cols-2 gap-3 md:gap-4                */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 md:gap-4">
        {/* Left Column: Section A - Instrument & Status */}
        <section className="bg-[#151619] border border-[#26282c] rounded-xl p-3 md:p-3.5 shadow-sm space-y-2.5 flex flex-col justify-between">
          {/* Section A Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#24262b] pb-2">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-md bg-[#1c1d22] border border-[#2b2d35] flex items-center justify-center text-[#38bdf8] shadow-inner">
                <TrendingUp className="w-3.5 h-3.5" />
              </div>
              <div>
                <h2 className="text-xs font-semibold text-[#f4f4f5] tracking-wide uppercase flex items-center gap-1.5">
                  <span>{isEn ? 'Instrument & Status' : 'Інструмент і статус'}</span>
                  <span className="text-[10px] font-medium text-[#52525b] normal-case tracking-normal">
                    (Section A)
                  </span>
                </h2>
                <p className="text-[10px] text-[#71717a]">
                  {isEn ? 'Select asset ticker and execution status' : 'Вибір торгового активу та статус угоди'}
                </p>
              </div>
            </div>

            {/* Status Controls */}
            <div className="flex items-center gap-1.5">
              <div
                data-testid="idea-status-badge"
                title={autoStatusInfo.description}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold tracking-wide ${autoStatusInfo.badgeClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${autoStatusInfo.dotClass}`} />
                <span>{autoStatusInfo.label}</span>
              </div>

              <button
                type="button"
                data-testid="toggle-missed-btn"
                onClick={onToggleMissed}
                className={`px-2 py-0.5 rounded-md border text-[11px] font-medium transition cursor-pointer ${
                  isMissed
                    ? 'bg-[#27231c] border-[#523d24] text-[#fcd34d] hover:bg-[#332b1f]'
                    : 'bg-[#121316] border-[#26282c] text-[#8a8d93] hover:text-[#ededed] hover:border-[#383a42]'
                }`}
                title={isMissed ? (isEn ? 'Restore from Missed' : 'Відновити ідею зі статусу Missed') : (isEn ? 'Mark as Missed' : 'Позначити ідею як пропущену (Missed)')}
              >
                {isMissed ? (isEn ? 'Restore' : 'Відновити') : 'Missed'}
              </button>
            </div>
          </div>

          {/* Section A Body */}
          <div className="space-y-2 flex-1 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-1 gap-2">
                <label className="text-[10px] font-medium uppercase tracking-wider text-[#a1a1aa] flex items-center gap-1.5">
                  <span>{isEn ? 'Asset (Instrument / Ticker)' : 'Торговий актив (Instrument / Ticker)'}</span>
                </label>
                {instrument && (
                  <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded border shrink-0 font-medium ${categoryColors[category] || 'bg-[#1a1b1f] text-[#8a8d93] border-[#2c2e35]'}`}>
                    {category}
                  </span>
                )}
              </div>
              <input
                type="text"
                data-testid="idea-instrument-input"
                value={instrument}
                onChange={(e) => onInstrumentChange(e.target.value.toUpperCase())}
                placeholder="e.g. EURUSD, NQ, BTC"
                className="w-full max-w-[200px] bg-[#10131a] border-2 border-[#38bdf8]/60 focus:border-[#38bdf8] focus:ring-2 focus:ring-[#38bdf8]/30 shadow-xs shadow-[#38bdf8]/10 rounded-lg px-2.5 py-1 text-xs font-bold text-[#f4f4f5] tracking-wide placeholder-[#52525b] uppercase transition"
                autoFocus
              />
            </div>

            {/* Confluence keyword warning banner */}
            {detectedConfluence && (
              <div data-testid="confluence-warning-banner" className="flex items-start gap-1.5 text-xs text-[#fbbf24] bg-[#221c13] border border-[#4d3a1a] px-2.5 py-1.5 rounded-lg">
                <AlertCircle className="w-3.5 h-3.5 text-[#fbbf24] shrink-0 mt-0.5" />
                <div className="leading-snug text-[10px]">
                  <span>{isEn ? 'Value' : 'Значення'} <strong>«{instrument}»</strong> {isEn ? 'looks like a factor rather than a ticker.' : 'схоже на фактор сетапу замість назви активу.'}</span>
                </div>
              </div>
            )}

            {/* Quick Instrument Chips */}
            <div className="flex items-center gap-1 flex-wrap pt-0.5">
              <span className="text-[9px] font-medium text-[#71717a] shrink-0 mr-1">
                {isEn ? 'Quick:' : 'Швидко:'}
              </span>
              {quickInstruments.map((inst) => {
                const isSelected = instrument === inst;
                return (
                  <button
                    key={inst}
                    type="button"
                    onClick={() => onInstrumentChange(inst)}
                    className={`text-[10px] px-1.5 py-0.5 rounded border font-medium transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#242833] border-[#38bdf8]/60 text-[#38bdf8] ring-1 ring-[#38bdf8]/20 shadow-xs'
                        : 'bg-[#121316] border-[#26282c] text-[#8a8d93] hover:text-[#f4f4f5] hover:border-[#383a42] hover:bg-[#18191d]'
                    }`}
                  >
                    {inst}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right Column: Section B - Strategy */}
        <section className="bg-[#151619] border border-[#26282c] rounded-xl p-3 md:p-3.5 shadow-sm space-y-2.5 flex flex-col justify-between">
          {/* Section B Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#24262b] pb-2">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-md bg-[#1c1d22] border border-[#2b2d35] flex items-center justify-center text-[#a78bfa] shadow-inner">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <div>
                <h2 className="text-xs font-semibold text-[#f4f4f5] tracking-wide uppercase flex items-center gap-1.5">
                  <span>{isEn ? 'Trading Strategy' : 'Торгова стратегія'}</span>
                  <span className="text-[10px] font-medium text-[#52525b] normal-case tracking-normal">
                    (Section B)
                  </span>
                </h2>
                <p className="text-[10px] text-[#71717a]">
                  {isEn ? 'Model, rule variant and playbook classification' : 'Модель, підтип сетапу та класифікація Playbook'}
                </p>
              </div>
            </div>

            <button
              type="button"
              data-testid="add-inline-strategy-btn"
              onClick={() => setIsCreatingStrategy(!isCreatingStrategy)}
              className="text-[10px] text-[#a1a1aa] hover:text-[#ffffff] bg-[#1a1b1f] hover:bg-[#22242a] border border-[#2b2d33] hover:border-[#3e424c] rounded-md px-1.5 py-0.5 font-medium flex items-center gap-1 transition cursor-pointer"
            >
              <Plus className="w-3 h-3 text-[#38bdf8]" />
              <span>{isCreatingStrategy ? (isEn ? 'Cancel' : 'Скасувати') : (isEn ? '+ Strategy' : '+ Стратегія')}</span>
            </button>
          </div>

          {/* Section B Body */}
          <div className="space-y-2 flex-1">
            {isCreatingStrategy ? (
              <div className="flex items-center gap-1.5 bg-[#121316] border border-[#2d3038] p-2 rounded-lg">
                <input
                  type="text"
                  value={newStrategyName}
                  onChange={(e) => setNewStrategyName(e.target.value)}
                  placeholder={isEn ? 'Enter strategy name...' : 'Введіть назву стратегії...'}
                  className="flex-1 bg-[#101114] border border-[#383a42] rounded-md px-2 py-1 text-xs text-[#f4f4f5] focus:outline-none focus:border-[#38bdf8]"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddStrategy();
                    if (e.key === 'Escape') setIsCreatingStrategy(false);
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddStrategy}
                  className="px-2.5 py-1 bg-[#f4f4f5] hover:bg-white rounded-md text-xs font-semibold text-[#09090b] transition shadow-sm cursor-pointer"
                >
                  {isEn ? 'Save' : 'Зберегти'}
                </button>
              </div>
            ) : (
              <div className="space-y-1">
                <label className="block text-[10px] font-medium text-[#a1a1aa] uppercase tracking-wider">
                  {isEn ? 'Primary Strategy' : 'Основна стратегія'}
                </label>
                <div className="relative">
                  <select
                    data-testid="strategy-select"
                    value={strategyId ?? ''}
                    onFocus={loadCatalogs}
                    onChange={(e) => onStrategyIdChange(e.target.value ? Number(e.target.value) : undefined)}
                    className="w-full appearance-none bg-[#101114] border border-[#2b2d33] focus:border-[#38bdf8] focus:ring-1 focus:ring-[#38bdf8]/30 rounded-lg pl-2.5 pr-7 py-1 text-xs text-[#f4f4f5] font-medium focus:outline-none transition cursor-pointer"
                  >
                    <option value="" className="bg-[#121316] text-[#a1a1aa]">{isEn ? '— No strategy —' : '— Без стратегії —'}</option>
                    {visibleStrategies.map((st) => (
                      <option key={st.id} value={st.id} className="bg-[#121316] text-[#ededed]">
                        {st.name}{!st.is_active ? (isEn ? ' [Archived]' : ' [Архів]') : ''}
                      </option>
                    ))}
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
                    <ChevronDown className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-medium text-[#a1a1aa] uppercase tracking-wider">
                  {isEn ? 'Rule Variant / Nuance' : 'Підмодель / Варіант правила'}
                </label>
                <span
                  className="text-[#71717a] hover:text-[#a1a1aa] cursor-help"
                  title={isEn ? 'Specific rule variant or sub-model (e.g. 15m MSS, aggressive retest). Saved as strategy_version.' : 'Технічний підтип або варіант правила стратегії (напр. 15m MSS, агресивний ретест). Зберігається як strategy_version.'}
                >
                  <Info className="w-3 h-3" />
                </span>
              </div>
              <input
                type="text"
                data-testid="strategy-version-input"
                value={strategyVersion || ''}
                onChange={(e) => onStrategyVersionChange(e.target.value)}
                placeholder={isEn ? 'e.g. 15m MSS, conservative FVG retest' : 'Напр. 15m MSS, консервативний ретест FVG'}
                className="w-full bg-[#101114] border border-[#2b2d33] focus:border-[#38bdf8] rounded-lg px-2.5 py-1 text-xs text-[#f4f4f5] placeholder-[#52525b] focus:outline-none transition"
              />
            </div>

            {/* Playbook Example Toggle */}
            {strategyId && onIsPlaybookExampleChange && (
              <div className="pt-1.5 border-t border-[#24262b] space-y-1.5">
                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    data-testid="playbook-example-toggle"
                    checked={Boolean(isPlaybookExample)}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      onIsPlaybookExampleChange(checked);
                      if (checked && !playbookType && onPlaybookTypeChange) {
                        onPlaybookTypeChange('reference_setup');
                      }
                    }}
                    className="w-3 h-3 rounded border-[#3e424c] bg-[#101114] text-[#38bdf8] focus:ring-0 focus:ring-offset-0 cursor-pointer"
                  />
                  <span className="text-[10px] font-medium text-[#ededed] flex items-center gap-1">
                    <Bookmark className={`w-3 h-3 ${isPlaybookExample ? 'text-[#38bdf8]' : 'text-[#71717a]'}`} />
                    <span>{isEn ? 'Add to Strategy Playbook' : 'Додати до Playbook'}</span>
                  </span>
                </label>

                {isPlaybookExample && (
                  <div data-testid="playbook-example-fields" className="pl-4 space-y-1.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-[#121316] border border-[#24262b] p-2 rounded-lg">
                      <div>
                        <label className="block text-[9px] font-medium uppercase tracking-wider text-[#a1a1aa] mb-0.5">
                          {isEn ? 'Example Type' : 'Тип прикладу'}
                        </label>
                        <div className="relative">
                          <select
                            data-testid="playbook-type-select"
                            value={playbookType || 'reference_setup'}
                            onChange={(e) => onPlaybookTypeChange && onPlaybookTypeChange(e.target.value as PlaybookType)}
                            className="w-full appearance-none bg-[#101114] border border-[#2b2d33] rounded px-2 pr-6 py-0.5 text-xs text-[#f4f4f5] focus:outline-none focus:border-[#38bdf8] cursor-pointer"
                          >
                            <option value="reference_setup" className="bg-[#121316] text-[#ededed]">{isEn ? 'Reference' : 'Еталон'}</option>
                            <option value="learning_mistake" className="bg-[#121316] text-[#ededed]">{isEn ? 'Mistake' : 'Помилка'}</option>
                            <option value="special_case" className="bg-[#121316] text-[#ededed]">{isEn ? 'Special Case' : 'Особливий випадок'}</option>
                          </select>
                          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-1.5 text-[#71717a]">
                            <ChevronDown className="w-3 h-3" />
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[9px] font-medium uppercase tracking-wider text-[#a1a1aa] mb-0.5">
                          {isEn ? 'Notes' : 'Примітка'}
                        </label>
                        <input
                          type="text"
                          data-testid="playbook-notes-input"
                          value={playbookNotes || ''}
                          onChange={(e) => onPlaybookNotesChange && onPlaybookNotesChange(e.target.value)}
                          placeholder={isEn ? 'Why valuable...' : 'Коментар...'}
                          className="w-full bg-[#101114] border border-[#2b2d33] rounded px-2 py-0.5 text-xs text-[#f4f4f5] placeholder-[#52525b] focus:outline-none focus:border-[#38bdf8]"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* ========================================================================= */}
      {/* 2. HORIZONTAL MERGE: Section C (Factors) + Section D (Context)            */}
      {/* Container: grid grid-cols-1 lg:grid-cols-2 gap-3 md:gap-4                */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 md:gap-4">
        {/* Left Column: Section C - Grouped Setup Factors */}
        <section className="bg-[#151619] border border-[#26282c] rounded-xl p-3 md:p-3.5 shadow-sm space-y-2.5 flex flex-col justify-between">
          {/* Section C Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#24262b] pb-2">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-md bg-[#1c1d22] border border-[#2b2d35] flex items-center justify-center text-[#34d399] shadow-inner">
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </div>
              <div>
                <h2 className="text-xs font-semibold text-[#f4f4f5] tracking-wide uppercase flex items-center gap-1.5">
                  <span>{isEn ? 'Setup Factors' : 'Фактори сетапу'}</span>
                  <span className="text-[10px] font-medium text-[#52525b] normal-case tracking-normal">
                    (Section C)
                  </span>
                </h2>
                <p className="text-[10px] text-[#71717a]">
                  {isEn
                    ? 'Categorized technical confirmation factors'
                    : 'Технічні фактори входу, згруповані за категоріями'}
                </p>
              </div>
            </div>

            <button
              type="button"
              data-testid="add-inline-factor-btn"
              onClick={() => setIsCreatingFactor(!isCreatingFactor)}
              className="text-[10px] text-[#a1a1aa] hover:text-[#ffffff] bg-[#1a1b1f] hover:bg-[#22242a] border border-[#2b2d33] hover:border-[#3e424c] rounded-md px-2 py-0.5 font-medium flex items-center gap-1 transition cursor-pointer"
            >
              <Plus className="w-3 h-3 text-[#34d399]" />
              <span>{isCreatingFactor ? (isEn ? 'Cancel' : 'Скасувати') : (isEn ? '+ Factor' : '+ Фактор')}</span>
            </button>
          </div>

          {/* Inline Factor Creation Bar */}
          {isCreatingFactor && (
            <div className="flex items-center gap-1.5 bg-[#121316] border border-[#2d3038] p-2 rounded-lg">
              <input
                type="text"
                value={newFactorName}
                onChange={(e) => setNewFactorName(e.target.value)}
                placeholder="e.g. SMT Divergence, Asian High Raid"
                className="flex-1 bg-[#101114] border border-[#383a42] rounded-md px-2.5 py-1 text-xs text-[#f4f4f5] focus:outline-none focus:border-[#34d399]"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddFactor();
                  if (e.key === 'Escape') setIsCreatingFactor(false);
                }}
              />
              <button
                type="button"
                onClick={handleAddFactor}
                className="px-2.5 py-1 bg-[#f4f4f5] hover:bg-white rounded-md text-xs font-semibold text-[#09090b] transition cursor-pointer"
              >
                {isEn ? 'Add' : 'Додати'}
              </button>
            </div>
          )}

          {/* Section C Grouped Factors List: Category Header -> Dense Tags -> Divider */}
          <div className="space-y-2 flex-1 bg-[#111215] border border-[#23252b] rounded-lg p-2.5 max-h-[260px] overflow-y-auto">
            {groupedFactors.map(({ category: catName, factors: catFactors }, catIdx) => (
              <div key={catName} className="space-y-1">
                {/* 1. Category Header (small font) */}
                <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-wider text-[#71717a] font-mono">
                  <span>{catName}</span>
                  <span className="text-[9px] text-[#52555e] font-normal">
                    {catFactors.filter((f) => factorIds.includes(f.id)).length}/{catFactors.length}
                  </span>
                </div>

                {/* 2. Dense Tags of this Category */}
                <div className="flex flex-wrap gap-1">
                  {catFactors.map((f) => {
                    const isSelected = factorIds.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => toggleFactor(f.id)}
                        className={`text-[10px] px-2 py-0.5 rounded border transition flex items-center gap-1 cursor-pointer leading-tight ${
                          isSelected
                            ? 'bg-[#182333] border-[#38bdf8]/50 text-[#7dd3fc] font-semibold ring-1 ring-[#38bdf8]/20 shadow-xs'
                            : 'bg-[#141518] border-[#26282c] text-[#8a8d93] hover:text-[#f4f4f5] hover:border-[#383a42] hover:bg-[#1c1d22]'
                        }`}
                      >
                        {isSelected && <Check className="w-2.5 h-2.5 text-[#38bdf8]" />}
                        <span>{f.name}</span>
                        {!f.is_active && (
                          <span className="text-[8px] text-[#71717a] font-normal">
                            {isEn ? '[Archived]' : '[Архів]'}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* 3. Horizontal Divider between Categories */}
                {catIdx < groupedFactors.length - 1 && (
                  <hr className="border-t border-[#1f2127] my-1" />
                )}
              </div>
            ))}

            {visibleFactors.length === 0 && (
              <span className="text-[11px] text-[#52525b] italic block py-1">
                {isEn
                  ? 'No setup factors available. Click "+ Factor" above to add one.'
                  : 'Немає факторів сетапу. Натисніть "+ Фактор" вгорі для додавання.'}
              </span>
            )}
          </div>
        </section>

        {/* Right Column: Section D - Context & Narrative (Always Expanded Textarea) */}
        <section className="bg-[#151619] border border-[#26282c] rounded-xl p-3 md:p-3.5 shadow-sm space-y-2 flex flex-col justify-between">
          {/* Section D Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#24262b] pb-2">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-md bg-[#1c1d22] border border-[#2b2d35] flex items-center justify-center text-[#fbbf24] shadow-inner">
                <Tag className="w-3.5 h-3.5" />
              </div>
              <div>
                <h2 className="text-xs font-semibold text-[#f4f4f5] tracking-wide uppercase flex items-center gap-1.5">
                  <span>{isEn ? 'Context & Narrative' : 'Контекст та наратив'}</span>
                  <span className="text-[10px] font-medium text-[#52525b] normal-case tracking-normal">
                    (Section D)
                  </span>
                </h2>
                <p className="text-[10px] text-[#71717a]">
                  {isEn ? 'Market situation thesis, HTF premise, and trade title' : 'Опис ринкової ситуації, передумови входу та заголовок'}
                </p>
              </div>
            </div>

            <span
              className="text-[#71717a] hover:text-[#a1a1aa] cursor-help"
              title={isEn
                ? 'High-level market background or narrative summary (e.g. "Asia High sweep into D1 OB"). Saved as trade title.'
                : 'Короткий заголовок ситуації на ринку або опис сетапу (напр. "Зняття Asia High у D1 OB"). Зберігається як заголовок ідеї.'}
            >
              <Info className="w-3.5 h-3.5" />
            </span>
          </div>

          {/* Section D Body: ALWAYS VISIBLE Textarea (Compact) */}
          <div className="space-y-1.5 flex-1 flex flex-col justify-between">
            <label className="text-[10px] font-medium uppercase tracking-wider text-[#a1a1aa] block">
              {isEn ? 'Market Context / Narrative Title' : 'Опис ринкового контексту (Заголовок ідеї)'}
            </label>

            <textarea
              data-testid="idea-title-input"
              rows={5}
              value={title || ''}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder={isEn
                ? 'e.g. 4H Liquidity Sweep into 15m FVG reaction at London Open. Higher timeframe order flow remains bullish, targeting key swing highs...'
                : 'Наприклад: Зняття Asia High, реакція від 15m FVG на відкритті Лондона. Старший таймфрейм зберігає висхідний ордерфлоу, ціль — ліквідність попереднього дня...'}
              className="w-full flex-1 bg-[#101114] border border-[#2b2d33] focus:border-[#fbbf24] focus:ring-1 focus:ring-[#fbbf24]/30 rounded-lg p-2.5 text-xs text-[#f4f4f5] placeholder-[#52525b] focus:outline-none transition resize-y min-h-[110px] leading-relaxed"
            />

            <p className="text-[10px] text-[#71717a] leading-tight">
              {isEn
                ? 'Saved as trade idea title and displayed across Journal & Analytics.'
                : 'Зберігається як заголовок торгової ідеї та відображається у Журналі й Аналітиці.'}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};

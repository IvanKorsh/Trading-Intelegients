import React, { useState, useEffect } from 'react';
import type { StrategyCatalogItem } from '../../types/trade';
import { listStrategies, createStrategy, updateStrategy } from '../../api/catalogs';
import { listJournal, updateTradeIdea, type JournalItem } from '../../api/journal';
import { TradeDetailModal } from '../journal/TradeDetailModal';
import { ImageModal } from '../../components/ImageModal';
import {
  Sparkles,
  Plus,
  Search,
  Edit2,
  X,
  Clock,
  Globe,
  Layers,
  Archive,
  RotateCcw,
  AlertCircle,
  Bookmark,
  Eye,
  Loader2,
  ChevronRight,
} from 'lucide-react';

const MARKET_PRESETS = ['Forex', 'Crypto', 'Indices', 'Commodities'];
const SESSION_PRESETS = ['Asia', 'Frankfurt', 'London', 'New York AM', 'New York PM'];
const TIMEFRAME_PRESETS = ['1D', '4H', '1H', '15m', '5m', '1m'];

const toggleToken = (currentStr: string, token: string): string => {
  const tokens = currentStr
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  const exists = tokens.some((t) => t.toLowerCase() === token.toLowerCase());
  let nextTokens: string[];
  if (exists) {
    nextTokens = tokens.filter((t) => t.toLowerCase() !== token.toLowerCase());
  } else {
    nextTokens = [...tokens, token];
  }
  return nextTokens.join(', ');
};

interface StrategiesWorkspaceTabProps {
  onEditTrade?: (id: number) => void;
}

export const StrategiesWorkspaceTab: React.FC<StrategiesWorkspaceTabProps> = ({ onEditTrade }) => {
  const [strategies, setStrategies] = useState<StrategyCatalogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterActive, setFilterActive] = useState<'all' | 'active' | 'archived'>('active');

  // Playbook examples modal state
  const [selectedPlaybookStrategy, setSelectedPlaybookStrategy] = useState<StrategyCatalogItem | null>(null);
  const [playbookExamples, setPlaybookExamples] = useState<JournalItem[]>([]);
  const [isLoadingExamples, setIsLoadingExamples] = useState(false);
  const [playbookFilterType, setPlaybookFilterType] = useState<string>('All');
  const [selectedDetailId, setSelectedDetailId] = useState<number | null>(null);
  const [modalImage, setModalImage] = useState<{
    src: string;
    alt: string;
    images?: Array<{ src: string; alt?: string; section?: string }>;
    initialIndex?: number;
  } | null>(null);

  // Form state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingStrategy, setEditingStrategy] = useState<StrategyCatalogItem | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    target_markets: '',
    target_sessions: '',
    timeframes: '',
    rules_notes: '',
    is_active: true,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadStrategies = async () => {
    setIsLoading(true);
    try {
      const data = await listStrategies(); // load all
      setStrategies(data);
    } catch (err) {
      console.error('Failed to load strategies:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const loadPlaybookExamples = async (strategyId: number, filterType: string = 'All') => {
    setIsLoadingExamples(true);
    try {
      const res = await listJournal({
        strategy_id: strategyId,
        is_playbook_example: true,
        playbook_type: filterType !== 'All' ? filterType : undefined,
      });
      setPlaybookExamples(res.items || []);
    } catch (err) {
      console.error('Failed to load playbook examples:', err);
    } finally {
      setIsLoadingExamples(false);
    }
  };

  const handleOpenPlaybook = (strat: StrategyCatalogItem) => {
    setSelectedPlaybookStrategy(strat);
    setPlaybookFilterType('All');
    loadPlaybookExamples(strat.id, 'All');
  };

  const handleRemoveFromPlaybook = async (ideaId: number) => {
    if (!selectedPlaybookStrategy) return;
    try {
      await updateTradeIdea(ideaId, { is_playbook_example: false });
      loadPlaybookExamples(selectedPlaybookStrategy.id, playbookFilterType);
    } catch (err: any) {
      alert(`Помилка видалення з прикладів: ${err?.message || 'Невідома помилка'}`);
    }
  };

  useEffect(() => {
    loadStrategies();
  }, []);

  const handleOpenCreate = () => {
    setEditingStrategy(null);
    setFormData({
      name: '',
      description: '',
      target_markets: '',
      target_sessions: '',
      timeframes: '',
      rules_notes: '',
      is_active: true,
    });
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (strat: StrategyCatalogItem) => {
    setEditingStrategy(strat);
    setFormData({
      name: strat.name,
      description: strat.description || '',
      target_markets: strat.target_markets || '',
      target_sessions: strat.target_sessions || '',
      timeframes: strat.timeframes || '',
      rules_notes: strat.rules_notes || '',
      is_active: strat.is_active,
    });
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleToggleArchive = async (strat: StrategyCatalogItem) => {
    try {
      await updateStrategy(strat.id, { is_active: !strat.is_active });
      loadStrategies();
    } catch (err: any) {
      alert(`Помилка оновлення статусу: ${err?.message || 'Невідома помилка'}`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setFormError('Назва стратегії є обов’язковою');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      if (editingStrategy) {
        await updateStrategy(editingStrategy.id, formData);
      } else {
        await createStrategy(formData);
      }
      setIsFormOpen(false);
      loadStrategies();
    } catch (err: any) {
      setFormError(err?.message || 'Не вдалося зберегти стратегію');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredStrategies = strategies.filter((st) => {
    const matchesSearch =
      st.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (st.description && st.description.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (st.target_markets && st.target_markets.toLowerCase().includes(searchTerm.toLowerCase()));

    if (!matchesSearch) return false;
    if (filterActive === 'active') return st.is_active;
    if (filterActive === 'archived') return !st.is_active;
    return true;
  });

  return (
    <div className="space-y-4">
      {/* Action and Filter Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#161719] border border-[#26282c] rounded-lg p-3.5 shadow-sm">
        <div className="flex items-center gap-3 flex-1 min-w-[240px]">
          {/* Search */}
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-[#5a5d64] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Пошук стратегії або ринку..."
              className="w-full bg-[#121315] border border-[#26282c] rounded-md pl-8 pr-2.5 py-1.5 text-xs text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#4b4e57]"
            />
          </div>

          {/* Active Filter */}
          <div className="flex items-center rounded-md border border-[#26282c] bg-[#121315] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setFilterActive('active')}
              className={`px-2.5 py-1 rounded transition ${
                filterActive === 'active'
                  ? 'bg-[#1c1d20] text-[#ededed] font-medium'
                  : 'text-[#8a8d93] hover:text-[#ededed]'
              }`}
            >
              Активні
            </button>
            <button
              type="button"
              onClick={() => setFilterActive('all')}
              className={`px-2.5 py-1 rounded transition ${
                filterActive === 'all'
                  ? 'bg-[#1c1d20] text-[#ededed] font-medium'
                  : 'text-[#8a8d93] hover:text-[#ededed]'
              }`}
            >
              Всі
            </button>
            <button
              type="button"
              onClick={() => setFilterActive('archived')}
              className={`px-2.5 py-1 rounded transition ${
                filterActive === 'archived'
                  ? 'bg-[#1c1d20] text-[#ededed] font-medium'
                  : 'text-[#8a8d93] hover:text-[#ededed]'
              }`}
            >
              Архів
            </button>
          </div>
        </div>

        <button
          type="button"
          data-testid="add-strategy-btn"
          onClick={handleOpenCreate}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#ededed] hover:bg-white text-[#111213] font-semibold text-xs shadow-sm transition"
        >
          <Plus className="w-3.5 h-3.5 text-[#111213]" />
          <span>Нова стратегія</span>
        </button>
      </div>

      {/* Strategies Grid */}
      {isLoading ? (
        <div className="py-12 text-center text-xs text-[#8a8d93]">Завантаження стратегій...</div>
      ) : filteredStrategies.length === 0 ? (
        <div className="py-12 text-center bg-[#161719] border border-[#26282c] rounded-lg p-6 space-y-2">
          <Sparkles className="w-8 h-8 mx-auto text-[#5a5d64]" />
          <p className="text-xs font-semibold text-[#ededed]">Стратегій не знайдено</p>
          <p className="text-[11px] text-[#8a8d93] max-w-sm mx-auto">
            Створіть свою першу торгову стратегію з описом методології, ринків та сесій.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredStrategies.map((strat) => (
            <div
              key={strat.id}
              data-testid={`strategy-card-${strat.id}`}
              className={`bg-[#161719] border rounded-lg p-4 shadow-sm space-y-3 transition flex flex-col justify-between ${
                strat.is_active ? 'border-[#26282c]' : 'border-[#26282c] opacity-60'
              }`}
            >
              <div className="space-y-2.5">
                {/* 1. Header: Title + Status + Actions */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-[#ededed] truncate flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
                      <span>{strat.name}</span>
                    </h4>
                    <span className="text-[10px] text-[#5a5d64]">
                      {strat.is_active ? 'Активна стратегія' : 'В архіві'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      data-testid={`edit-strategy-btn-${strat.id}`}
                      onClick={() => handleOpenEdit(strat)}
                      className="p-1.5 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1f2124] transition"
                      title="Редагувати"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleArchive(strat)}
                      className="p-1.5 rounded text-[#8a8d93] hover:text-[#fbbf24] hover:bg-[#1f2124] transition"
                      title={strat.is_active ? 'Архівувати' : 'Відновити'}
                    >
                      {strat.is_active ? <Archive className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* 2. Scope Matrix: Markets, Sessions, Timeframes */}
                <div className="grid grid-cols-1 gap-1.5 text-xs bg-[#121315] p-2.5 rounded-md border border-[#26282c]">
                  <div className="flex items-center justify-between text-[11px] gap-2">
                    <span className="flex items-center gap-1.5 text-[#8a8d93] shrink-0">
                      <Globe className="w-3 h-3 text-[#5a5d64]" /> Ринки:
                    </span>
                    <span className="font-mono text-[#ededed] truncate text-right font-medium" title={strat.target_markets}>
                      {strat.target_markets || <span className="text-[#5a5d64] italic">—</span>}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] gap-2">
                    <span className="flex items-center gap-1.5 text-[#8a8d93] shrink-0">
                      <Clock className="w-3 h-3 text-[#5a5d64]" /> Сесії:
                    </span>
                    <span className="text-[#b4b7bd] truncate text-right font-medium" title={strat.target_sessions}>
                      {strat.target_sessions || <span className="text-[#5a5d64] italic">—</span>}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] gap-2">
                    <span className="flex items-center gap-1.5 text-[#8a8d93] shrink-0">
                      <Layers className="w-3 h-3 text-[#5a5d64]" /> Таймфрейми:
                    </span>
                    <span className="font-mono text-[#38bdf8] truncate text-right font-medium" title={strat.timeframes}>
                      {strat.timeframes || <span className="text-[#5a5d64] italic">—</span>}
                    </span>
                  </div>
                </div>

                {/* 3. Methodology Preview */}
                {strat.description && (
                  <p className="text-xs text-[#8a8d93] leading-relaxed line-clamp-2 pt-1 border-t border-[#26282c]">
                    {strat.description}
                  </p>
                )}

                {/* 4. Playbook Rules Preview */}
                {strat.rules_notes && (
                  <div className="text-[11px] text-[#8a8d93] bg-[#121315] p-2 rounded border border-[#26282c] line-clamp-2">
                    <strong className="text-[#ededed] font-semibold">Playbook:</strong> {strat.rules_notes}
                  </div>
                )}
              </div>

              {/* 5. Card Footer: Playbook Examples Action */}
              <div className="pt-2.5 mt-2.5 border-t border-[#26282c] flex items-center justify-between">
                <button
                  type="button"
                  data-testid={`open-playbook-btn-${strat.id}`}
                  onClick={() => handleOpenPlaybook(strat)}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#121315] hover:bg-[#1a1c20] border border-[#26282c] hover:border-[#3e4147] text-xs font-medium text-[#ededed] transition"
                >
                  <Bookmark className="w-3.5 h-3.5 text-[#38bdf8]" />
                  <span>Приклади угод (Playbook)</span>
                  <ChevronRight className="w-3.5 h-3.5 text-[#5a5d64]" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {isFormOpen && (
        <div
          data-testid="strategy-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto"
        >
          <div className="bg-[#161719] border border-[#26282c] rounded-xl max-w-2xl w-full p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#26282c] pb-2.5">
              <h3 className="text-sm font-semibold text-[#ededed] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#38bdf8]" />
                {editingStrategy ? 'Редагувати торгову стратегію' : 'Створити торгову стратегію'}
              </h3>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="text-[#8a8d93] hover:text-[#ededed] p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-2.5 rounded bg-[#281719] border border-[#4d2729] text-xs text-[#f87171] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              {/* Row 1: Name + Timeframes */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-[#8a8d93] mb-1">
                    Назва стратегії *
                  </label>
                  <input
                    type="text"
                    data-testid="strategy-name-input"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. EURUSD London Sweep, BTC NYSE Trend"
                    className="w-full bg-[#121315] border border-[#26282c] rounded-md px-3 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-[#8a8d93] mb-1">
                    Робочі таймфрейми
                  </label>
                  <input
                    type="text"
                    data-testid="strategy-timeframes-input"
                    value={formData.timeframes}
                    onChange={(e) => setFormData({ ...formData, timeframes: e.target.value })}
                    placeholder="1D, 4H, 1H, 15m, 5m"
                    className="w-full bg-[#121315] border border-[#26282c] rounded-md px-3 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57]"
                  />
                  <div className="flex flex-wrap gap-1 mt-1">
                    {TIMEFRAME_PRESETS.map((p) => {
                      const active = formData.timeframes.toLowerCase().includes(p.toLowerCase());
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setFormData((prev) => ({ ...prev, timeframes: toggleToken(prev.timeframes, p) }))}
                          className={`text-[9px] px-1.5 py-0.2 rounded border transition-colors ${
                            active
                              ? 'bg-[#26282c] text-[#ededed] border-[#4b4e57]'
                              : 'bg-[#161719] text-[#6b6e76] border-[#26282c] hover:text-[#8a8d93] hover:border-[#383a42]'
                          }`}
                        >
                          {p}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Row 2: Markets + Sessions */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-[#8a8d93] mb-1">
                    Цільові ринки / активи
                  </label>
                  <input
                    type="text"
                    data-testid="strategy-markets-input"
                    value={formData.target_markets}
                    onChange={(e) => setFormData({ ...formData, target_markets: e.target.value })}
                    placeholder="Forex, Crypto, Indices"
                    className="w-full bg-[#121315] border border-[#26282c] rounded-md px-3 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57]"
                  />
                  <div className="flex flex-wrap gap-1 mt-1">
                    {MARKET_PRESETS.map((p) => {
                      const active = formData.target_markets.toLowerCase().includes(p.toLowerCase());
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setFormData((prev) => ({ ...prev, target_markets: toggleToken(prev.target_markets, p) }))}
                          className={`text-[9px] px-1.5 py-0.2 rounded border transition-colors ${
                            active
                              ? 'bg-[#26282c] text-[#ededed] border-[#4b4e57]'
                              : 'bg-[#161719] text-[#6b6e76] border-[#26282c] hover:text-[#8a8d93] hover:border-[#383a42]'
                          }`}
                        >
                          {p}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-[#8a8d93] mb-1">
                    Торгові сесії
                  </label>
                  <input
                    type="text"
                    data-testid="strategy-sessions-input"
                    value={formData.target_sessions}
                    onChange={(e) => setFormData({ ...formData, target_sessions: e.target.value })}
                    placeholder="London, New York AM"
                    className="w-full bg-[#121315] border border-[#26282c] rounded-md px-3 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57]"
                  />
                  <div className="flex flex-wrap gap-1 mt-1">
                    {SESSION_PRESETS.map((p) => {
                      const active = formData.target_sessions.toLowerCase().includes(p.toLowerCase());
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setFormData((prev) => ({ ...prev, target_sessions: toggleToken(prev.target_sessions, p) }))}
                          className={`text-[9px] px-1.5 py-0.2 rounded border transition-colors ${
                            active
                              ? 'bg-[#26282c] text-[#ededed] border-[#4b4e57]'
                              : 'bg-[#161719] text-[#6b6e76] border-[#26282c] hover:text-[#8a8d93] hover:border-[#383a42]'
                          }`}
                        >
                          {p}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Row 3: Description + Playbook Rules */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-[#8a8d93] mb-1">
                    Опис методології
                  </label>
                  <textarea
                    rows={2}
                    data-testid="strategy-desc-input"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Опис контексту, фаз..."
                    className="w-full bg-[#121315] border border-[#26282c] rounded-md px-3 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] leading-relaxed resize-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-[#8a8d93] mb-1">
                    Playbook правила та примітки
                  </label>
                  <textarea
                    rows={2}
                    data-testid="strategy-rules-input"
                    value={formData.rules_notes}
                    onChange={(e) => setFormData({ ...formData, rules_notes: e.target.value })}
                    placeholder="Чекліст входу, критерії інвалідації..."
                    className="w-full bg-[#121315] border border-[#26282c] rounded-md px-3 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] leading-relaxed resize-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="strategy-active"
                  checked={formData.is_active}
                  onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                  className="rounded border-[#26282c] bg-[#121315] text-[#38bdf8] focus:ring-0"
                />
                <label htmlFor="strategy-active" className="text-xs text-[#ededed] cursor-pointer">
                  Активна стратегія (відображати в Trade Editor)
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#26282c]">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-3 py-1.5 rounded-md border border-[#26282c] text-xs text-[#8a8d93] hover:text-[#ededed] transition"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  data-testid="save-strategy-btn"
                  className="px-4 py-1.5 rounded-md bg-[#ededed] hover:bg-white text-[#111213] text-xs font-semibold shadow-sm transition disabled:opacity-50"
                >
                  {isSubmitting ? 'Збереження...' : editingStrategy ? 'Зберегти зміни' : 'Створити стратегію'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Playbook Examples Modal / Drawer */}
      {selectedPlaybookStrategy && (
        <div
          data-testid="playbook-examples-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={() => setSelectedPlaybookStrategy(null)}
        >
          <div
            className="bg-[#161719] border border-[#26282c] rounded-xl max-w-4xl w-full p-5 space-y-4 shadow-2xl my-auto max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#26282c] pb-3 shrink-0">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Bookmark className="w-4 h-4 text-[#38bdf8]" />
                  <h3 className="text-sm font-semibold text-[#ededed]">
                    Playbook Приклади: {selectedPlaybookStrategy.name}
                  </h3>
                  {!selectedPlaybookStrategy.is_active && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1c1d20] border border-[#26282c] text-[#717680]">
                      Архівна
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#8a8d93]">
                  Бібліотека реальних прикладів виконання стратегії: еталонні входи, розбір помилок та нестандартні сценарії.
                </p>
              </div>

              <button
                type="button"
                data-testid="close-playbook-modal-btn"
                onClick={() => setSelectedPlaybookStrategy(null)}
                className="text-[#8a8d93] hover:text-[#ededed] p-1.5 rounded hover:bg-[#26282c] transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-1.5 shrink-0 overflow-x-auto pb-1">
              {[
                { key: 'All', label: 'Всі приклади' },
                { key: 'reference_setup', label: 'Еталонні сетапи' },
                { key: 'learning_mistake', label: 'Повчальні помилки' },
                { key: 'special_case', label: 'Особливі випадки' },
              ].map((f) => {
                const isActive = playbookFilterType === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    data-testid={`playbook-filter-${f.key}`}
                    onClick={() => {
                      setPlaybookFilterType(f.key);
                      loadPlaybookExamples(selectedPlaybookStrategy.id, f.key);
                    }}
                    className={`text-xs px-3 py-1 rounded-md border transition whitespace-nowrap ${
                      isActive
                        ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed] font-medium'
                        : 'bg-[#121315] border-[#26282c] text-[#8a8d93] hover:text-[#ededed]'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            {/* Examples List */}
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 min-h-[200px]">
              {isLoadingExamples ? (
                <div className="py-16 text-center text-xs text-[#8a8d93] flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#8a8d93]" />
                  <span>Завантаження прикладів Playbook...</span>
                </div>
              ) : playbookExamples.length === 0 ? (
                <div className="py-16 text-center bg-[#121315] border border-[#26282c] rounded-lg p-6 space-y-2">
                  <Bookmark className="w-7 h-7 mx-auto text-[#5a5d64]" />
                  <p className="text-xs font-semibold text-[#ededed]">У цій стратегії немає збережених прикладів</p>
                  <p className="text-[11px] text-[#8a8d93] max-w-sm mx-auto">
                    Відкрийте потрібну угоду в Журналі або Trade Editor та позначте прапорець «Додати до прикладів стратегії (Playbook)».
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {playbookExamples.map((item) => {
                    const typeLabel =
                      item.playbook_type === 'reference_setup'
                        ? 'Еталонний сетап'
                        : item.playbook_type === 'learning_mistake'
                        ? 'Повчальна помилка'
                        : item.playbook_type === 'special_case'
                        ? 'Особливий випадок'
                        : 'Приклад';

                    const typeBadgeClass =
                      item.playbook_type === 'reference_setup'
                        ? 'bg-[#122017] border-[#1c3624] text-[#4ade80]'
                        : item.playbook_type === 'learning_mistake'
                        ? 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                        : 'bg-[#1e1c14] border-[#443818] text-[#fbbf24]';

                    return (
                      <div
                        key={item.idea_id}
                        data-testid={`playbook-item-${item.idea_id}`}
                        className="bg-[#121315] border border-[#26282c] rounded-lg p-3 hover:border-[#383b42] transition flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-xs text-[#ededed] tracking-wide">
                              {item.instrument}
                            </span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#161719] border border-[#26282c] text-[#8a8d93]">
                              {item.entry_date}
                            </span>
                            <span className={`text-[10px] font-medium px-2 py-0.5 rounded border ${typeBadgeClass}`}>
                              {typeLabel}
                            </span>
                            <span className="text-[10px] text-[#717680]">
                              {item.executions_count} {item.executions_count === 1 ? 'виконання' : 'виконань'}
                            </span>
                          </div>

                          {item.title && (
                            <p className="text-xs text-[#b4b7bd] truncate">
                              {item.title}
                            </p>
                          )}

                          {item.playbook_notes && (
                            <p className="text-[11px] text-[#8a8d93] italic line-clamp-2">
                              "{item.playbook_notes}"
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                          <button
                            type="button"
                            data-testid={`view-playbook-idea-${item.idea_id}`}
                            onClick={() => setSelectedDetailId(item.idea_id)}
                            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#1c1d20] hover:bg-[#26282c] border border-[#2d3036] text-xs font-medium text-[#ededed] transition"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#8a8d93]" />
                            <span>Деталі</span>
                          </button>

                          <button
                            type="button"
                            data-testid={`remove-playbook-idea-${item.idea_id}`}
                            onClick={() => handleRemoveFromPlaybook(item.idea_id)}
                            className="px-2.5 py-1 rounded bg-[#1c1d20] hover:bg-[#281719] border border-[#2d3036] hover:border-[#4d2729] text-xs font-medium text-[#8a8d93] hover:text-[#f87171] transition"
                            title="Прибрати з прикладів стратегії (угода залишиться в журналі)"
                          >
                            Прибрати
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="pt-3 border-t border-[#26282c] flex items-center justify-between text-xs text-[#717680] shrink-0">
              <span>Всього прикладів: {playbookExamples.length}</span>
              <button
                type="button"
                onClick={() => setSelectedPlaybookStrategy(null)}
                className="px-3.5 py-1.5 rounded-md bg-[#ededed] hover:bg-white text-[#111213] font-semibold text-xs transition shadow-sm"
              >
                Закрити
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Trade Detail Modal (reused from Journal) */}
      {selectedDetailId && (
        <TradeDetailModal
          ideaId={selectedDetailId}
          onClose={() => setSelectedDetailId(null)}
          onEdit={(id) => {
            setSelectedDetailId(null);
            setSelectedPlaybookStrategy(null);
            if (onEditTrade) onEditTrade(id);
          }}
          onDelete={async () => {
            setSelectedDetailId(null);
            if (selectedPlaybookStrategy) {
              loadPlaybookExamples(selectedPlaybookStrategy.id, playbookFilterType);
            }
          }}
          onImageClick={(src, alt, gallery, index) => {
            setModalImage({
              src,
              alt,
              images: gallery?.map((g) => ({ src: g.src, alt: g.alt })),
              initialIndex: index,
            });
          }}
        />
      )}

      {/* Image Gallery Modal */}
      {modalImage && (
        <ImageModal
          src={modalImage.src}
          alt={modalImage.alt}
          images={modalImage.images}
          initialIndex={modalImage.initialIndex}
          onClose={() => setModalImage(null)}
        />
      )}
    </div>
  );
};

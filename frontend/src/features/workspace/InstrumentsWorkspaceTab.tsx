import React, { useState, useEffect } from 'react';
import type { InstrumentCatalogItem } from '../../types/trade';
import { listInstruments, createInstrument, updateInstrument, deleteInstrument, checkInstrumentUsage } from '../../api/catalogs';
import {
  Globe,
  Plus,
  Search,
  Star,
  Archive,
  RotateCcw,
  Edit2,
  Trash2,
  X,
  AlertCircle,
  AlertTriangle,
  Loader2,
  ChevronDown
} from 'lucide-react';

const MARKET_CATEGORIES = ['Forex', 'Crypto', 'Indices', 'Commodities'];

export const InstrumentsWorkspaceTab: React.FC = () => {
  const [instruments, setInstruments] = useState<InstrumentCatalogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('active');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InstrumentCatalogItem | null>(null);
  const [symbol, setSymbol] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [category, setCategory] = useState('Forex');
  const [isFavorite, setIsFavorite] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Delete / Archive Modal State
  const [deleteTarget, setDeleteTarget] = useState<{
    item: InstrumentCatalogItem;
    usageCount: number | null;
    isLoadingUsage: boolean;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadInstruments = async () => {
    setIsLoading(true);
    try {
      const data = await listInstruments(); // load all
      setInstruments(data);
    } catch (err) {
      console.error('Failed to load instruments:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadInstruments();
  }, []);

  const handleOpenCreate = () => {
    setEditingItem(null);
    setSymbol('');
    setDisplayName('');
    setCategory('Forex');
    setIsFavorite(false);
    setIsActive(true);
    setDescription('');
    setError(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: InstrumentCatalogItem) => {
    setEditingItem(item);
    setSymbol(item.symbol);
    setDisplayName(item.display_name || '');
    setCategory(item.category || 'Forex');
    setIsFavorite(item.is_favorite);
    setIsActive(item.is_active);
    setDescription(item.description || '');
    setError(null);
    setIsModalOpen(true);
  };

  const handleToggleFavorite = async (item: InstrumentCatalogItem) => {
    try {
      await updateInstrument(item.id, { is_favorite: !item.is_favorite });
      loadInstruments();
    } catch (err: any) {
      alert(`Помилка: ${err?.message || 'Не вдалося змінити статус'}`);
    }
  };

  const handleToggleArchive = async (item: InstrumentCatalogItem) => {
    try {
      await updateInstrument(item.id, { is_active: !item.is_active });
      loadInstruments();
    } catch (err: any) {
      alert(`Помилка: ${err?.message || 'Не вдалося змінити статус'}`);
    }
  };

  const handleInitiateDelete = async (item: InstrumentCatalogItem) => {
    setDeleteError(null);
    setDeleteTarget({ item, usageCount: null, isLoadingUsage: true });
    try {
      const usage = await checkInstrumentUsage(item.id);
      setDeleteTarget({ item, usageCount: usage.usage_count, isLoadingUsage: false });
    } catch {
      // Fallback: allow backend deletion check to validate
      setDeleteTarget({ item, usageCount: 0, isLoadingUsage: false });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!symbol.trim()) {
      setError('Символ інструменту є обов’язковим');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      if (editingItem) {
        await updateInstrument(editingItem.id, {
          display_name: displayName.trim() || undefined,
          category,
          is_favorite: isFavorite,
          is_active: isActive,
          description: description.trim() || undefined,
        });
      } else {
        await createInstrument({
          symbol: symbol.trim().toUpperCase(),
          display_name: displayName.trim() || undefined,
          category,
          is_favorite: isFavorite,
          is_active: isActive,
          description: description.trim() || undefined,
        });
      }
      setIsModalOpen(false);
      loadInstruments();
    } catch (err: any) {
      setError(err?.message || 'Не вдалося зберегти інструмент');
    } finally {
      setIsSubmitting(false);
    }
  };

  const categoryBadgeColors: Record<string, string> = {
    Forex: 'bg-[#1a202c] text-[#93c5fd] border-[#2b3a4a]',
    Crypto: 'bg-[#262016] text-[#fcd34d] border-[#443818]',
    Indices: 'bg-[#221c2a] text-[#d8b4fe] border-[#3d274e]',
    Commodities: 'bg-[#262016] text-[#fef08a] border-[#4b3e1c]',
    Other: 'bg-[#1c1d20] text-[#8a8d93] border-[#26282c]',
  };

  const filtered = instruments.filter((item) => {
    const term = searchTerm.toLowerCase();
    const matchesSearch =
      item.symbol.toLowerCase().includes(term) ||
      (item.display_name && item.display_name.toLowerCase().includes(term));
    if (!matchesSearch) return false;
    if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
    if (statusFilter === 'active') return item.is_active;
    if (statusFilter === 'archived') return !item.is_active;
    return true;
  });

  return (
    <div className="space-y-4">
      {/* Top Filter and Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#161719] border border-[#26282c] rounded-lg p-3.5 shadow-sm">
        <div className="flex items-center gap-3 flex-1 min-w-[260px]">
          {/* Search */}
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-[#5a5d64] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Пошук інструменту (EURUSD, NQ, BTC...)"
              className="w-full bg-[#121315] border border-[#26282c] rounded-md pl-8 pr-2.5 py-1.5 text-xs text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#4b4e57] uppercase"
            />
          </div>

          {/* Category Filter */}
          <div className="w-40 relative">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full appearance-none bg-[#101114] border border-[#2b2d33] rounded-md pl-2.5 pr-7 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] cursor-pointer"
            >
              <option value="All" className="bg-[#121316] text-[#ededed]">Всі ринки</option>
              {MARKET_CATEGORIES.map((c) => (
                <option key={c} value={c} className="bg-[#121316] text-[#ededed]">
                  {c}
                </option>
              ))}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
              <ChevronDown className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* Status Filter */}
          <div className="flex items-center rounded-md border border-[#26282c] bg-[#121315] p-0.5 text-xs">
            <button
              type="button"
              data-testid="filter-status-active"
              onClick={() => setStatusFilter('active')}
              className={`px-2.5 py-1 rounded transition ${
                statusFilter === 'active'
                  ? 'bg-[#1c1d20] text-[#ededed] font-medium'
                  : 'text-[#8a8d93] hover:text-[#ededed]'
              }`}
            >
              Активні
            </button>
            <button
              type="button"
              data-testid="filter-status-all"
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1 rounded transition ${
                statusFilter === 'all'
                  ? 'bg-[#1c1d20] text-[#ededed] font-medium'
                  : 'text-[#8a8d93] hover:text-[#ededed]'
              }`}
            >
              Всі
            </button>
            <button
              type="button"
              data-testid="filter-status-archived"
              onClick={() => setStatusFilter('archived')}
              className={`px-2.5 py-1 rounded transition ${
                statusFilter === 'archived'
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
          data-testid="add-instrument-btn"
          onClick={handleOpenCreate}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#ededed] hover:bg-white text-[#111213] font-semibold text-xs shadow-sm transition"
        >
          <Plus className="w-3.5 h-3.5 text-[#111213]" />
          <span>Додати інструмент</span>
        </button>
      </div>

      {/* Instruments Table */}
      <div className="bg-[#161719] border border-[#26282c] rounded-lg overflow-hidden shadow-sm">
        {isLoading ? (
          <div className="py-12 text-center text-xs text-[#8a8d93]">Завантаження інструментів...</div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-[#5a5d64] space-y-1.5">
            <Globe className="w-8 h-8 mx-auto text-[#5a5d64]" />
            <p className="text-xs font-semibold text-[#ededed]">Інструментів не знайдено</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#26282c] bg-[#121315] text-[10px] font-semibold text-[#8a8d93] uppercase tracking-wider">
                  <th className="py-2.5 px-3 w-8 text-center">★</th>
                  <th className="py-2.5 px-3">Тікер (Symbol)</th>
                  <th className="py-2.5 px-3">Повна назва / Опис</th>
                  <th className="py-2.5 px-3">Категорія ринку</th>
                  <th className="py-2.5 px-3">Статус</th>
                  <th className="py-2.5 px-3 text-right">Дії</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#26282c]">
                {filtered.map((item) => (
                  <tr
                    key={item.id}
                    data-testid={`instrument-row-${item.id}`}
                    className={`hover:bg-[#121315] transition ${!item.is_active ? 'opacity-50' : ''}`}
                  >
                    {/* Favorite star */}
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleFavorite(item)}
                        className={`transition ${
                          item.is_favorite
                            ? 'text-[#fcd34d] hover:text-[#fbbf24]'
                            : 'text-[#3e4147] hover:text-[#8a8d93]'
                        }`}
                        title={item.is_favorite ? 'Прибрати з обраних' : 'Додати в обрані'}
                      >
                        <Star className={`w-3.5 h-3.5 ${item.is_favorite ? 'fill-[#fcd34d]' : ''}`} />
                      </button>
                    </td>

                    {/* Symbol */}
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="font-mono font-bold text-sm text-[#ededed]">
                        {item.symbol}
                      </span>
                    </td>

                    {/* Display Name & Description */}
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#ededed]">
                        {item.display_name || <span className="text-[#5a5d64] italic">—</span>}
                      </div>
                      {item.description && (
                        <div className="text-[11px] text-[#8a8d93] line-clamp-1">{item.description}</div>
                      )}
                    </td>

                    {/* Category */}
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded border font-medium ${
                          categoryBadgeColors[item.category] || categoryBadgeColors.Other
                        }`}
                      >
                        {item.category}
                      </span>
                    </td>

                    {/* Active Status */}
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-medium border ${
                          item.is_active
                            ? 'bg-[#122017] border-[#1c3624] text-[#4ade80]'
                            : 'bg-[#1c1d20] border-[#26282c] text-[#8a8d93]'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${item.is_active ? 'bg-[#22c55e]' : 'bg-[#717680]'}`} />
                        {item.is_active ? 'Активний' : 'В архіві'}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          data-testid={`edit-instrument-btn-${item.id}`}
                          onClick={() => handleOpenEdit(item)}
                          className="p-1.5 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1f2124] transition"
                          title="Редагувати"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          data-testid={`archive-instrument-btn-${item.id}`}
                          onClick={() => handleToggleArchive(item)}
                          className="p-1.5 rounded text-[#8a8d93] hover:text-[#fbbf24] hover:bg-[#1f2124] transition"
                          title={item.is_active ? 'Архівувати' : 'Відновити'}
                        >
                          {item.is_active ? <Archive className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          data-testid={`delete-instrument-btn-${item.id}`}
                          onClick={() => handleInitiateDelete(item)}
                          className="p-1.5 rounded text-[#8a8d93] hover:text-[#f87171] hover:bg-[#281719] transition"
                          title="Видалити"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div
          data-testid="instrument-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto"
        >
          <div className="bg-[#161719] border border-[#26282c] rounded-xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#26282c] pb-3">
              <h3 className="text-sm font-semibold text-[#ededed] flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#38bdf8]" />
                {editingItem ? 'Редагувати інструмент' : 'Додати інструмент'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-[#8a8d93] hover:text-[#ededed] p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="p-2.5 rounded bg-[#281719] border border-[#4d2729] text-xs text-[#f87171] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-[#8a8d93] mb-1">
                    Символ / Тікер *
                  </label>
                  <input
                    type="text"
                    data-testid="instrument-symbol-input"
                    value={symbol}
                    onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                    placeholder="e.g. EURUSD, NQ, ES, BTCUSDT"
                    disabled={Boolean(editingItem)}
                    className="w-full bg-[#121315] border border-[#26282c] rounded-md px-3 py-1.5 text-xs text-[#ededed] uppercase font-mono font-semibold focus:outline-none focus:border-[#4b4e57] disabled:opacity-60"
                    autoFocus
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-[#8a8d93] mb-1">
                    Категорія ринку
                  </label>
                  <div className="relative">
                    <select
                      data-testid="instrument-category-select"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full appearance-none bg-[#101114] border border-[#2b2d33] rounded-md pl-3 pr-7 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] cursor-pointer"
                    >
                      {MARKET_CATEGORIES.map((c) => (
                        <option key={c} value={c} className="bg-[#121316] text-[#ededed]">
                          {c}
                        </option>
                      ))}
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
                      <ChevronDown className="w-3.5 h-3.5" />
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-[#8a8d93] mb-1">
                  Повна назва (Display Name)
                </label>
                <input
                  type="text"
                  data-testid="instrument-display-name-input"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Nasdaq 100 Futures, Gold Spot"
                  className="w-full bg-[#121315] border border-[#26282c] rounded-md px-3 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-[#8a8d93] mb-1">
                  Примітки / Опис
                </label>
                <textarea
                  rows={2}
                  data-testid="instrument-desc-input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Робочі години, специфіка маржі або волатильності..."
                  className="w-full bg-[#121315] border border-[#26282c] rounded-md px-3 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] resize-none"
                />
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="instrument-fav"
                    checked={isFavorite}
                    onChange={(e) => setIsFavorite(e.target.checked)}
                    className="rounded border-[#26282c] bg-[#121315] text-[#38bdf8] focus:ring-0"
                  />
                  <label htmlFor="instrument-fav" className="text-xs text-[#ededed] cursor-pointer">
                    Додати в обрані (швидкий доступ)
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="instrument-active"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded border-[#26282c] bg-[#121315] text-[#38bdf8] focus:ring-0"
                  />
                  <label htmlFor="instrument-active" className="text-xs text-[#ededed] cursor-pointer">
                    Активний інструмент (відображати в селекторі)
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#26282c]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-1.5 rounded-md border border-[#26282c] text-xs text-[#8a8d93] hover:text-[#ededed] transition"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  data-testid="save-instrument-btn"
                  className="px-4 py-1.5 rounded-md bg-[#ededed] hover:bg-white text-[#111213] text-xs font-semibold shadow-sm transition disabled:opacity-50"
                >
                  {isSubmitting ? 'Збереження...' : editingItem ? 'Зберегти' : 'Створити'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete / Archive Confirmation Modal */}
      {deleteTarget && (
        <div
          data-testid="delete-instrument-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
        >
          <div className="bg-[#161719] border border-[#26282c] rounded-xl max-w-md w-full p-5 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center border ${
                    deleteTarget.usageCount && deleteTarget.usageCount > 0
                      ? 'bg-[#241a12] border-[#3d2b1b] text-[#fbbf24]'
                      : 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                  }`}
                >
                  {deleteTarget.usageCount && deleteTarget.usageCount > 0 ? (
                    <AlertTriangle className="w-4 h-4 text-[#fbbf24]" />
                  ) : (
                    <Trash2 className="w-4 h-4 text-[#f87171]" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#ededed]">
                    {deleteTarget.isLoadingUsage
                      ? 'Перевірка використання...'
                      : deleteTarget.usageCount && deleteTarget.usageCount > 0
                      ? `Неможливо видалити ${deleteTarget.item.symbol}`
                      : `Видалити інструмент ${deleteTarget.item.symbol}?`}
                  </h3>
                  <span className="text-[11px] text-[#8a8d93]">{deleteTarget.item.category}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="text-[#8a8d93] hover:text-[#ededed] p-1 rounded-md transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {deleteTarget.isLoadingUsage ? (
              <div className="py-6 flex flex-col items-center justify-center text-xs text-[#8a8d93] gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-[#8a8d93]" />
                <span>Перевірка зв'язків з журналом угод...</span>
              </div>
            ) : deleteTarget.usageCount && deleteTarget.usageCount > 0 ? (
              <div className="space-y-3">
                <p className="text-xs text-[#b4b7bd] leading-relaxed">
                  Інструмент <strong className="text-[#ededed]">{deleteTarget.item.symbol}</strong> використовується у{' '}
                  <strong className="text-[#fbbf24]">{deleteTarget.usageCount}</strong> угодах у вашому журналі.
                </p>
                <div className="p-3 rounded-lg bg-[#121315] border border-[#26282c] text-[11px] text-[#8a8d93] space-y-1">
                  <div className="font-medium text-[#ededed] flex items-center gap-1.5">
                    <Archive className="w-3.5 h-3.5 text-[#fbbf24]" />
                    <span>Рекомендована дія: Архівування</span>
                  </div>
                  <p>
                    Фізичне видалення заблоковано для збереження цілісності історії угод. Ви можете перемістити
                    інструмент в архів: він більше не пропонуватиметься для нових угод, а в історичних залишиться незмінним.
                  </p>
                </div>
                {deleteError && (
                  <div className="text-xs text-[#f87171] bg-[#281719] border border-[#4d2729] p-2.5 rounded-md">
                    {deleteError}
                  </div>
                )}
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#26282c]">
                  <button
                    type="button"
                    data-testid="cancel-delete-modal-btn"
                    onClick={() => setDeleteTarget(null)}
                    className="px-3 py-1.5 rounded-md border border-[#26282c] text-xs text-[#8a8d93] hover:text-[#ededed] transition"
                  >
                    Закрити
                  </button>
                  {deleteTarget.item.is_active ? (
                    <button
                      type="button"
                      data-testid="confirm-archive-btn"
                      onClick={async () => {
                        await handleToggleArchive(deleteTarget.item);
                        setDeleteTarget(null);
                      }}
                      className="px-3.5 py-1.5 rounded-md bg-[#241a12] border border-[#3d2b1b] hover:bg-[#2d2016] text-[#fcd34d] text-xs font-semibold transition"
                    >
                      Перемістити в архів
                    </button>
                  ) : (
                    <span className="text-[11px] text-[#8a8d93] italic px-2 py-1">Вже в архіві</span>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-[#b4b7bd] leading-relaxed">
                  Інструмент <strong className="text-[#ededed]">{deleteTarget.item.symbol}</strong> не використовується в
                  жодній угоді.
                </p>
                <p className="text-[11px] text-[#8a8d93]">
                  Ви впевнені, що хочете остаточно видалити його з довідника? Цю дію неможливо буде скасувати.
                </p>
                {deleteError && (
                  <div className="text-xs text-[#f87171] bg-[#281719] border border-[#4d2729] p-2.5 rounded-md">
                    {deleteError}
                  </div>
                )}
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#26282c]">
                  <button
                    type="button"
                    data-testid="cancel-delete-modal-btn"
                    onClick={() => setDeleteTarget(null)}
                    className="px-3 py-1.5 rounded-md border border-[#26282c] text-xs text-[#8a8d93] hover:text-[#ededed] transition"
                  >
                    Скасувати
                  </button>
                  <button
                    type="button"
                    data-testid="confirm-delete-btn"
                    disabled={isDeleting}
                    onClick={async () => {
                      setIsDeleting(true);
                      setDeleteError(null);
                      try {
                        await deleteInstrument(deleteTarget.item.id);
                        setDeleteTarget(null);
                        loadInstruments();
                      } catch (err: any) {
                        setDeleteError(err?.message || 'Помилка видалення інструмента');
                      } finally {
                        setIsDeleting(false);
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-md bg-[#dc2626] hover:bg-[#b91c1c] text-white text-xs font-semibold transition shadow-sm disabled:opacity-50"
                  >
                    {isDeleting ? 'Видалення...' : 'Видалити назавжди'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

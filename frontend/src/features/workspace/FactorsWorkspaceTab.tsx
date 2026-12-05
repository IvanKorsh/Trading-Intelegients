import React, { useState, useEffect } from 'react';
import type { SetupFactorCatalogItem } from '../../types/trade';
import { listSetupFactors, createSetupFactor, updateSetupFactor } from '../../api/catalogs';
import {
  SlidersHorizontal,
  Plus,
  Search,
  Edit2,
  X,
  Archive,
  RotateCcw,
  Tag,
  AlertCircle,
  ChevronDown
} from 'lucide-react';

const FACTOR_CATEGORIES = [
  'Structure',
  'Liquidity',
  'Imbalance',
  'Context',
  'Execution',
  'General',
  'Custom',
];

export const FactorsWorkspaceTab: React.FC = () => {
  const [factors, setFactors] = useState<SetupFactorCatalogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  // Modal / Form state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingFactor, setEditingFactor] = useState<SetupFactorCatalogItem | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Structure');
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadFactors = async () => {
    setIsLoading(true);
    try {
      const data = await listSetupFactors(); // load all factors
      setFactors(data);
    } catch (err) {
      console.error('Failed to load setup factors:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadFactors();
  }, []);

  const handleOpenCreate = (cat?: string) => {
    setEditingFactor(null);
    setName('');
    setCategory(cat && cat !== 'All' ? cat : 'Structure');
    setIsActive(true);
    setError(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (f: SetupFactorCatalogItem) => {
    setEditingFactor(f);
    setName(f.name);
    setCategory(f.category || 'General');
    setIsActive(f.is_active);
    setError(null);
    setIsModalOpen(true);
  };

  const handleToggleArchive = async (f: SetupFactorCatalogItem) => {
    try {
      await updateSetupFactor(f.id, { is_active: !f.is_active });
      loadFactors();
    } catch (err: any) {
      alert(`Помилка: ${err?.message || 'Не вдалося змінити статус фактора'}`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Назва фактора є обов’язковою');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      if (editingFactor) {
        await updateSetupFactor(editingFactor.id, {
          name: name.trim(),
          category: category.trim(),
          is_active: isActive,
        });
      } else {
        await createSetupFactor({
          name: name.trim(),
          category: category.trim(),
          is_active: isActive,
        });
      }
      setIsModalOpen(false);
      loadFactors();
    } catch (err: any) {
      setError(err?.message || 'Не вдалося зберегти фактор');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Group factors by category
  const categoriesList = Array.from(
    new Set([...FACTOR_CATEGORIES, ...factors.map((f) => f.category || 'General')])
  );

  const filteredFactors = factors.filter((f) => {
    const matchesSearch =
      f.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (f.category && f.category.toLowerCase().includes(searchTerm.toLowerCase()));
    if (!matchesSearch) return false;
    if (selectedCategory !== 'All' && f.category !== selectedCategory) return false;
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
              placeholder="Пошук фактора (SMT, FVG, MSS...)"
              className="w-full bg-[#121315] border border-[#26282c] rounded-md pl-8 pr-2.5 py-1.5 text-xs text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#4b4e57]"
            />
          </div>

          {/* Category Dropdown */}
          <div className="w-44 relative">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full appearance-none bg-[#101114] border border-[#2b2d33] rounded-md pl-2.5 pr-7 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] cursor-pointer"
            >
              <option value="All" className="bg-[#121316] text-[#ededed]">Всі категорії ({factors.length})</option>
              {categoriesList.map((cat) => (
                <option key={cat} value={cat} className="bg-[#121316] text-[#ededed]">
                  {cat} ({factors.filter((f) => f.category === cat).length})
                </option>
              ))}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
              <ChevronDown className="w-3.5 h-3.5" />
            </div>
          </div>
        </div>

        <button
          type="button"
          data-testid="add-factor-btn"
          onClick={() => handleOpenCreate(selectedCategory)}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#ededed] hover:bg-white text-[#111213] font-semibold text-xs shadow-sm transition"
        >
          <Plus className="w-3.5 h-3.5 text-[#111213]" />
          <span>Новий фактор</span>
        </button>
      </div>

      {/* Factors by Category Sections */}
      {isLoading ? (
        <div className="py-12 text-center text-xs text-[#8a8d93]">Завантаження бібліотеки факторів...</div>
      ) : filteredFactors.length === 0 ? (
        <div className="py-12 text-center bg-[#161719] border border-[#26282c] rounded-lg p-6 space-y-2">
          <SlidersHorizontal className="w-8 h-8 mx-auto text-[#5a5d64]" />
          <p className="text-xs font-semibold text-[#ededed]">Факторів не знайдено</p>
          <p className="text-[11px] text-[#8a8d93] max-w-sm mx-auto">
            Додайте технічні фактори контектсу, ліквідності або дисбалансу до бібліотеки.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {categoriesList
            .filter((cat) => selectedCategory === 'All' || selectedCategory === cat)
            .map((cat) => {
              const catFactors = filteredFactors.filter((f) => (f.category || 'General') === cat);
              if (catFactors.length === 0) return null;

              return (
                <div
                  key={cat}
                  className="bg-[#161719] border border-[#26282c] rounded-lg p-4 space-y-3 shadow-sm"
                >
                  <div className="flex items-center justify-between border-b border-[#26282c] pb-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#8a8d93] flex items-center gap-2">
                      <Tag className="w-3.5 h-3.5 text-[#38bdf8]" />
                      <span>{cat}</span>
                      <span className="text-[11px] font-mono text-[#5a5d64]">
                        ({catFactors.length})
                      </span>
                    </h4>

                    <button
                      type="button"
                      onClick={() => handleOpenCreate(cat)}
                      className="text-[11px] text-[#8a8d93] hover:text-[#ededed] flex items-center gap-1 transition"
                    >
                      <Plus className="w-3 h-3" />
                      <span>додати в {cat}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {catFactors.map((f) => (
                      <div
                        key={f.id}
                        data-testid={`factor-pill-${f.id}`}
                        className={`group inline-flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs transition ${
                          f.is_active
                            ? 'bg-[#121315] border-[#26282c] text-[#ededed] hover:border-[#3e4147]'
                            : 'bg-[#121315] border-[#26282c] opacity-50 text-[#8a8d93]'
                        }`}
                      >
                        <span className="font-medium">{f.name}</span>

                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(f)}
                            className="text-[#8a8d93] hover:text-[#ededed] p-0.5 rounded"
                            title="Редагувати"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleArchive(f)}
                            className="text-[#8a8d93] hover:text-[#fbbf24] p-0.5 rounded"
                            title={f.is_active ? 'Архівувати' : 'Відновити'}
                          >
                            {f.is_active ? <Archive className="w-3 h-3" /> : <RotateCcw className="w-3 h-3" />}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {/* Factor Modal */}
      {isModalOpen && (
        <div
          data-testid="factor-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto"
        >
          <div className="bg-[#161719] border border-[#26282c] rounded-xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#26282c] pb-3">
              <h3 className="text-sm font-semibold text-[#ededed] flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#38bdf8]" />
                {editingFactor ? 'Редагувати фактор сетапу' : 'Додати фактор сетапу'}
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
                    Назва фактора *
                  </label>
                  <input
                    type="text"
                    data-testid="factor-name-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. SMT Divergence, Asian High Raid"
                    className="w-full bg-[#121315] border border-[#26282c] rounded-md px-3 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57]"
                    autoFocus
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-[#8a8d93] mb-1">
                    Категорія фактора
                  </label>
                  <div className="relative">
                    <select
                      data-testid="factor-category-select"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full appearance-none bg-[#101114] border border-[#2b2d33] rounded-md pl-3 pr-7 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] cursor-pointer"
                    >
                      {FACTOR_CATEGORIES.map((c) => (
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

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="factor-active"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="rounded border-[#26282c] bg-[#121315] text-[#38bdf8] focus:ring-0"
                />
                <label htmlFor="factor-active" className="text-xs text-[#ededed] cursor-pointer">
                  Активний фактор (відображати в Trade Editor)
                </label>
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
                  data-testid="save-factor-btn"
                  className="px-4 py-1.5 rounded-md bg-[#ededed] hover:bg-white text-[#111213] text-xs font-semibold shadow-sm transition disabled:opacity-50"
                >
                  {isSubmitting ? 'Збереження...' : editingFactor ? 'Зберегти' : 'Створити'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { Account } from '../../types/trade';
import type { JournalFilterParams } from '../../api/journal';
import { Search, RotateCcw, ArrowDownWideNarrow, ArrowUpNarrowWide, ChevronDown } from 'lucide-react';
import { formatAccountDisplayName } from '../../utils/helpers';
import { ClassicDatePicker } from '../../components/ClassicDatePicker';

interface JournalFiltersProps {
  filters: JournalFilterParams;
  accounts: Account[];
  onChange: (updated: JournalFilterParams) => void;
  onReset: () => void;
}

type DatePreset = 'all' | '7d' | '30d' | 'quarter' | 'year' | 'custom';

function computePresetDates(preset: DatePreset): { start_date?: string; end_date?: string } {
  const now = new Date();
  const format = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const end_date = format(now);

  if (preset === '7d') {
    const start = new Date(now);
    start.setDate(now.getDate() - 7);
    return { start_date: format(start), end_date };
  }
  if (preset === '30d') {
    const start = new Date(now);
    start.setDate(now.getDate() - 30);
    return { start_date: format(start), end_date };
  }
  if (preset === 'quarter') {
    const currentMonth = now.getMonth();
    const quarterStartMonth = Math.floor(currentMonth / 3) * 3;
    const start = new Date(now.getFullYear(), quarterStartMonth, 1);
    return { start_date: format(start), end_date };
  }
  if (preset === 'year') {
    const start = new Date(now.getFullYear(), 0, 1);
    return { start_date: format(start), end_date };
  }
  return { start_date: undefined, end_date: undefined };
}

export const JournalFilters: React.FC<JournalFiltersProps> = ({
  filters,
  accounts,
  onChange,
  onReset,
}) => {
  const { t, i18n } = useTranslation(['journal', 'common']);
  const isEn = i18n.language && i18n.language.startsWith('en');
  const [activePreset, setActivePreset] = useState<DatePreset>(() => {
    if (!filters.start_date && !filters.end_date) return 'all';
    return 'custom';
  });

  // Sync preset if external reset happens
  useEffect(() => {
    if (!filters.start_date && !filters.end_date && activePreset !== 'all') {
      setActivePreset('all');
    }
  }, [filters.start_date, filters.end_date]);

  const handlePresetChange = (preset: DatePreset) => {
    setActivePreset(preset);
    if (preset === 'custom') {
      return;
    }
    const { start_date, end_date } = computePresetDates(preset);
    onChange({
      ...filters,
      start_date,
      end_date,
      offset: 0,
    });
  };

  const handleResetClick = () => {
    setActivePreset('all');
    onReset();
  };

  return (
    <div className="bg-[#161719] border border-[#26282c] rounded-lg p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Search by Instrument */}
        <div className="relative flex-1 min-w-[170px]">
          <Search className="w-3.5 h-3.5 text-[#5a5d64] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filters.instrument || ''}
            onChange={(e) => onChange({ ...filters, instrument: e.target.value, offset: 0 })}
            placeholder={isEn ? "Search symbol (EURUSD, NQ...)" : "Пошук інструменту (EURUSD, NQ...)"}
            className="w-full bg-[#121315] border border-[#26282c] rounded-md pl-8 pr-2.5 py-1.5 text-xs text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#4b4e57] uppercase"
          />
        </div>

        {/* Account Filter */}
        <div className="relative w-40 sm:w-44">
          <select
            value={filters.account_id || ''}
            onChange={(e) =>
              onChange({
                ...filters,
                account_id: e.target.value ? Number(e.target.value) : undefined,
                offset: 0,
              })
            }
            className="w-full appearance-none bg-[#101114] border border-[#2b2d33] rounded-lg pl-2.5 pr-7 py-1 text-xs font-medium text-[#ededed] focus:outline-none focus:border-[#4b4e57] cursor-pointer"
          >
            <option value="" className="bg-[#121316] text-[#a1a1aa]">{t('common:account.all_accounts')}</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id} className="bg-[#121316] text-[#ededed]">
                {formatAccountDisplayName(acc, accounts)}
              </option>
            ))}
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
            <ChevronDown className="w-3.5 h-3.5" />
          </div>
        </div>

        {/* Direction Filter */}
        <div className="relative w-28 sm:w-32">
          <select
            value={filters.direction || 'All'}
            onChange={(e) => onChange({ ...filters, direction: e.target.value, offset: 0 })}
            className="w-full appearance-none bg-[#101114] border border-[#2b2d33] rounded-lg pl-2.5 pr-7 py-1 text-xs font-medium text-[#ededed] focus:outline-none focus:border-[#4b4e57] cursor-pointer"
          >
            <option value="All" className="bg-[#121316] text-[#ededed]">{isEn ? 'All Directions' : 'Всі напрямки'}</option>
            <option value="Long" className="bg-[#121316] text-emerald-400 font-semibold">LONG</option>
            <option value="Short" className="bg-[#121316] text-rose-400 font-semibold">SHORT</option>
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
            <ChevronDown className="w-3.5 h-3.5" />
          </div>
        </div>

        {/* Result Filter */}
        <div className="relative w-32 sm:w-36">
          <select
            value={filters.result || 'All'}
            onChange={(e) => onChange({ ...filters, result: e.target.value, offset: 0 })}
            className={`w-full appearance-none bg-[#101114] border rounded-lg pl-2.5 pr-7 py-1 text-xs font-semibold focus:outline-none cursor-pointer ${
              filters.result === 'Win'
                ? 'border-emerald-500/50 text-emerald-400'
                : filters.result === 'Lose'
                ? 'border-rose-500/50 text-rose-400'
                : filters.result === 'BE'
                ? 'border-amber-500/50 text-amber-400'
                : 'border-[#2b2d33] text-[#ededed]'
            }`}
          >
            <option value="All" className="bg-[#121316] text-[#ededed]">{isEn ? 'All Results' : 'Всі результати'}</option>
            <option value="Win" className="bg-[#121316] text-emerald-400">Win</option>
            <option value="Lose" className="bg-[#121316] text-rose-400">Lose</option>
            <option value="BE" className="bg-[#121316] text-amber-400">BE (0R)</option>
            <option value="Open" className="bg-[#121316] text-blue-400">Open</option>
            <option value="Missed" className="bg-[#121316] text-zinc-400">Missed</option>
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
            <ChevronDown className="w-3.5 h-3.5" />
          </div>
        </div>

        {/* Date Filter: Presets Selector (BUG-007) */}
        <div className="flex items-center gap-1.5">
          <div className="relative">
            <select
              data-testid="date-preset-select"
              value={activePreset}
              onChange={(e) => handlePresetChange(e.target.value as DatePreset)}
              className="appearance-none bg-[#101114] border border-[#2b2d33] rounded-lg pl-2.5 pr-7 py-1 text-xs text-[#ededed] focus:outline-none focus:border-[#4b4e57] font-medium cursor-pointer"
            >
              <option value="all" className="bg-[#121316] text-[#ededed]">{isEn ? 'All Time' : 'Увесь час'}</option>
              <option value="7d" className="bg-[#121316] text-[#ededed]">{isEn ? 'Last 7 Days' : 'Останні 7 днів'}</option>
              <option value="30d" className="bg-[#121316] text-[#ededed]">{isEn ? 'Last 30 Days' : 'Останні 30 днів'}</option>
              <option value="quarter" className="bg-[#121316] text-[#ededed]">{isEn ? 'Current Quarter' : 'Поточний квартал'}</option>
              <option value="year" className="bg-[#121316] text-[#ededed]">{isEn ? 'Current Year' : 'Поточний рік'}</option>
              <option value="custom" className="bg-[#121316] text-[#ededed]">{isEn ? 'Custom Range...' : 'Власний період...'}</option>
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
              <ChevronDown className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* Custom Date Pickers (visible if custom or if dates are explicitly populated) */}
          {(activePreset === 'custom' || (activePreset === 'all' && (filters.start_date || filters.end_date))) && (
            <div className="flex items-center gap-1.5">
              <ClassicDatePicker
                value={filters.start_date || ''}
                placeholder={isEn ? "From date" : "Дата від"}
                title={isEn ? "From date" : "Дата від"}
                dataTestId="filter-start-date"
                className="w-32 sm:w-36"
                onChange={(newVal) => {
                  setActivePreset('custom');
                  onChange({ ...filters, start_date: newVal || undefined, offset: 0 });
                }}
              />
              <span className="text-[#5a5d64] text-xs">—</span>
              <ClassicDatePicker
                value={filters.end_date || ''}
                placeholder={isEn ? "To date" : "Дата до"}
                title={isEn ? "To date" : "Дата до"}
                dataTestId="filter-end-date"
                className="w-32 sm:w-36"
                onChange={(newVal) => {
                  setActivePreset('custom');
                  onChange({ ...filters, end_date: newVal || undefined, offset: 0 });
                }}
              />
            </div>
          )}
        </div>

        {/* Sort Order Segmented Toggle (Newest / Oldest) */}
        <div className="flex items-center rounded-md border border-[#26282c] bg-[#121315] p-0.5 text-xs shrink-0">
          <button
            type="button"
            data-testid="sort-newest-btn"
            title={isEn ? "Sort newest to oldest" : "Сортувати від найновіших до найстаріших"}
            onClick={() => onChange({ ...filters, sort_order: 'desc', offset: 0 })}
            className={`px-2.5 py-1 rounded text-xs font-medium transition flex items-center gap-1.5 cursor-pointer ${
              (filters.sort_order || 'desc') === 'desc'
                ? 'bg-[#26282c] text-[#ededed] shadow-sm font-semibold'
                : 'text-[#8a8d93] hover:text-[#ededed]'
            }`}
          >
            <ArrowDownWideNarrow className="w-3.5 h-3.5" />
            <span>{isEn ? "Newest First" : "Спочатку нові"}</span>
          </button>
          <button
            type="button"
            data-testid="sort-oldest-btn"
            title={isEn ? "Sort oldest to newest" : "Сортувати від найстаріших до найновіших"}
            onClick={() => onChange({ ...filters, sort_order: 'asc', offset: 0 })}
            className={`px-2.5 py-1 rounded text-xs font-medium transition flex items-center gap-1.5 cursor-pointer ${
              filters.sort_order === 'asc'
                ? 'bg-[#26282c] text-[#ededed] shadow-sm font-semibold'
                : 'text-[#8a8d93] hover:text-[#ededed]'
            }`}
          >
            <ArrowUpNarrowWide className="w-3.5 h-3.5" />
            <span>{isEn ? "Oldest First" : "Спочатку старі"}</span>
          </button>
        </div>

        {/* Reset button */}
        <button
          type="button"
          onClick={handleResetClick}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#26282c] text-xs font-medium text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1c1d20] transition shrink-0 ml-auto"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Скинути
        </button>
      </div>
    </div>
  );
};

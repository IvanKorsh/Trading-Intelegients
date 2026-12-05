import React, { useState, useEffect } from 'react';
import type { Account } from '../../../../types/trade';
import type { JournalFilterParams } from '../../../../api/journal';
import { Search, RotateCcw, Calendar, Wallet, Filter, X, ChevronDown } from 'lucide-react';
import { formatAccountDisplayName } from '../../../../utils/helpers';

interface MidnightJournalFiltersProps {
  filters: JournalFilterParams;
  accounts: Account[];
  onChange: (updated: JournalFilterParams) => void;
  onReset: () => void;
  globalAccountId?: number | null;
  onSyncWithGlobal?: () => void;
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

export const MidnightJournalFilters: React.FC<MidnightJournalFiltersProps> = ({
  filters,
  accounts,
  onChange,
  onReset,
  globalAccountId,
  onSyncWithGlobal,
}) => {
  const [activePreset, setActivePreset] = useState<DatePreset>(() => {
    if (!filters.start_date && !filters.end_date) return 'all';
    return 'custom';
  });

  useEffect(() => {
    if (!filters.start_date && !filters.end_date && activePreset !== 'all') {
      setActivePreset('all');
    }
  }, [filters.start_date, filters.end_date]);

  const handlePresetChange = (preset: DatePreset) => {
    setActivePreset(preset);
    if (preset === 'custom') return;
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
    <div className="subtle-glass rounded-2xl p-3 border border-slate-700/60 shadow-lg">
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Search by Instrument */}
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filters.instrument || ''}
            onChange={(e) => onChange({ ...filters, instrument: e.target.value, offset: 0 })}
            placeholder="Search symbol (BTC, EUR, NQ)..."
            className="w-full glass-input rounded-xl pl-9 pr-7 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none uppercase font-semibold tracking-wider"
          />
          {filters.instrument && (
            <button
              type="button"
              onClick={() => onChange({ ...filters, instrument: undefined, offset: 0 })}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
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
            className="w-full glass-input appearance-none rounded-xl pl-3 pr-7 py-1.5 text-xs text-white focus:outline-none cursor-pointer font-medium"
          >
            <option value="" className="bg-[#0A1020] text-slate-200">
              All Accounts
            </option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id} className="bg-[#0A1020] text-white">
                {formatAccountDisplayName(acc, accounts)}
              </option>
            ))}
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-slate-400">
            <ChevronDown className="w-3.5 h-3.5" />
          </div>
        </div>

        {/* Global Account Sync indicator */}
        {globalAccountId !== undefined &&
          (globalAccountId === null ? filters.account_id !== undefined : filters.account_id !== globalAccountId) && (
            <button
              type="button"
              onClick={onSyncWithGlobal}
              className="px-2.5 py-1 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-300 hover:text-white text-[11px] font-mono flex items-center gap-1 transition"
              title="Click to sync Journal filter with Header Account"
            >
              <span>Sync with Header</span>
            </button>
          )}

        {/* Direction Filter */}
        <div className="relative w-28 sm:w-32">
          <select
            value={filters.direction || 'All'}
            onChange={(e) => onChange({ ...filters, direction: e.target.value, offset: 0 })}
            className="w-full glass-input appearance-none rounded-xl pl-3 pr-7 py-1.5 text-xs text-white focus:outline-none cursor-pointer font-medium"
          >
            <option value="All" className="bg-[#0A1020] text-slate-200">
              All Directions
            </option>
            <option value="Long" className="bg-[#0A1020] text-[#10D6A0]">
              LONG
            </option>
            <option value="Short" className="bg-[#0A1020] text-[#F65F72]">
              SHORT
            </option>
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-slate-400">
            <ChevronDown className="w-3.5 h-3.5" />
          </div>
        </div>

        {/* Result Filter */}
        <div className="relative w-32 sm:w-36">
          <select
            value={filters.result || 'All'}
            onChange={(e) => onChange({ ...filters, result: e.target.value, offset: 0 })}
            className="w-full glass-input appearance-none rounded-xl pl-3 pr-7 py-1.5 text-xs text-white focus:outline-none cursor-pointer font-medium"
          >
            <option value="All" className="bg-[#0A1020] text-slate-200">
              All Results
            </option>
            <option value="Win" className="bg-[#0A1020] text-[#10D6A0]">
              Win (Profit)
            </option>
            <option value="Lose" className="bg-[#0A1020] text-[#F65F72]">
              Lose (Loss)
            </option>
            <option value="BE" className="bg-[#0A1020] text-amber-300">
              BE (0R)
            </option>
            <option value="Open" className="bg-[#0A1020] text-sky-300">
              Open
            </option>
            <option value="Missed" className="bg-[#0A1020] text-amber-400">
              Missed
            </option>
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-slate-400">
            <ChevronDown className="w-3.5 h-3.5" />
          </div>
        </div>

        {/* Date Filter: Presets Selector */}
        <div className="flex items-center gap-1.5">
          <div className="relative">
            <select
              data-testid="date-preset-select"
              value={activePreset}
              onChange={(e) => handlePresetChange(e.target.value as DatePreset)}
              className="glass-input appearance-none rounded-xl pl-3 pr-7 py-1.5 text-xs text-white focus:outline-none cursor-pointer font-medium"
            >
              <option value="all" className="bg-[#0A1020] text-slate-200">
                All Time
              </option>
              <option value="7d" className="bg-[#0A1020] text-white">
                Last 7 Days
              </option>
              <option value="30d" className="bg-[#0A1020] text-white">
                Last 30 Days
              </option>
              <option value="quarter" className="bg-[#0A1020] text-white">
                Current Quarter
              </option>
              <option value="year" className="bg-[#0A1020] text-white">
                Current Year
              </option>
              <option value="custom" className="bg-[#0A1020] text-white">
                Custom Range...
              </option>
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-slate-400">
              <ChevronDown className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* Custom Date Pickers */}
          {(activePreset === 'custom' || (activePreset === 'all' && (filters.start_date || filters.end_date))) && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={filters.start_date || ''}
                onChange={(e) => {
                  setActivePreset('custom');
                  onChange({ ...filters, start_date: e.target.value || undefined, offset: 0 });
                }}
                className="w-32 sm:w-36 glass-input rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none font-mono"
                title="Start Date"
              />
              <span className="text-slate-400 text-xs">—</span>
              <input
                type="date"
                value={filters.end_date || ''}
                onChange={(e) => {
                  setActivePreset('custom');
                  onChange({ ...filters, end_date: e.target.value || undefined, offset: 0 });
                }}
                className="w-32 sm:w-36 glass-input rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none font-mono"
                title="End Date"
              />
            </div>
          )}
        </div>

        {/* Reset button */}
        <button
          type="button"
          onClick={handleResetClick}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl subtle-glass border border-slate-700/60 text-xs font-semibold text-slate-300 hover:text-white hover:border-slate-500/80 transition-all shrink-0 ml-auto cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
          <span>Reset</span>
        </button>
      </div>
    </div>
  );
};

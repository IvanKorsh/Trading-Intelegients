import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AnalyticsFilterParams } from '../../../api/analytics';
import type { Account } from '../../../types/trade';
import { listInstruments } from '../../../api/catalogs';
import { Calendar, CreditCard, Layers, X, ChevronDown } from 'lucide-react';
import { formatAccountDisplayName } from '../../../utils/helpers';
import { TradeSourceFilter } from '../../../components/common/TradeSourceFilter';
import type { TradeSource } from '../../../components/common/TradeSourceFilter';

interface AnalyticsFiltersProps {
  filters: AnalyticsFilterParams;
  onChange: (filters: AnalyticsFilterParams) => void;
  accounts: Account[];
  isSmallSample?: boolean;
  sampleCount?: number;
}

export const AnalyticsFilters: React.FC<AnalyticsFiltersProps> = ({
  filters,
  onChange,
  accounts,
  isSmallSample,
  sampleCount,
}) => {
  const { t } = useTranslation(['common']);
  const [instruments, setInstruments] = useState<string[]>([]);

  useEffect(() => {
    async function loadCatalogs() {
      try {
        const instList = await listInstruments();
        setInstruments(instList.map((i) => i.symbol));
      } catch (err) {
        console.error('Failed to load instruments for filter:', err);
      }
    }
    loadCatalogs();
  }, []);

  const handleAccountChange = (val: string) => {
    if (val === 'ALL') {
      onChange({ ...filters, account_id: null });
    } else {
      onChange({ ...filters, account_id: Number(val) });
    }
  };

  const handleInstrumentChange = (val: string) => {
    onChange({ ...filters, instrument: val || undefined });
  };

  const handleDatePreset = (preset: 'all' | '30d' | '90d' | 'ytd') => {
    if (preset === 'all') {
      onChange({ ...filters, start_date: undefined, end_date: undefined });
      return;
    }
    const today = new Date();
    const endStr = today.toISOString().split('T')[0];
    let startStr = '';

    if (preset === '30d') {
      const d = new Date();
      d.setDate(d.getDate() - 30);
      startStr = d.toISOString().split('T')[0];
    } else if (preset === '90d') {
      const d = new Date();
      d.setDate(d.getDate() - 90);
      startStr = d.toISOString().split('T')[0];
    } else if (preset === 'ytd') {
      startStr = `${today.getFullYear()}-01-01`;
    }

    onChange({ ...filters, start_date: startStr, end_date: endStr });
  };

  const clearFilters = () => {
    // Reset to all accounts, preserving chosen trade source
    onChange({
      account_id: null,
      trade_source: filters.trade_source || 'native',
      instrument: undefined,
      strategy_id: undefined,
      factor_id: undefined,
      direction: undefined,
      trading_session: undefined,
      start_date: undefined,
      end_date: undefined,
    });
  };

  const hasActiveFilters = Boolean(
    filters.instrument ||
      filters.strategy_id ||
      filters.factor_id ||
      filters.direction ||
      filters.trading_session ||
      filters.start_date ||
      filters.end_date
  );

  return (
    <div className="bg-[#161719] border border-[#26282c] rounded-lg p-3 mb-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Selectors */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Trade Source Provenance Filter */}
          <TradeSourceFilter
            value={(filters.trade_source as TradeSource) || 'native'}
            onChange={(source) => onChange({ ...filters, trade_source: source })}
            isSmallSample={isSmallSample}
            sampleCount={sampleCount}
          />

          <div className="h-4 w-px bg-[#26282c] hidden sm:block" />

          {/* Account Selector */}
          <div className="relative flex items-center gap-1.5 bg-[#101114] border border-[#2b2d33] rounded-lg px-2.5 py-1 focus-within:border-[#4b4e57]">
            <CreditCard className="w-3.5 h-3.5 text-[#8a8d93]" />
            <span className="text-[11px] font-medium text-[#8a8d93]">{t('common:account.selector_label')}</span>
            <select
              value={filters.account_id ?? 'ALL'}
              onChange={(e) => handleAccountChange(e.target.value)}
              className="appearance-none bg-transparent text-xs font-semibold text-[#ededed] focus:outline-none cursor-pointer pr-5"
            >
              <option value="ALL" className="bg-[#161719] text-[#fbbf24] font-medium">
                {t('common:account.all_accounts')}
              </option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id} className="bg-[#161719] text-[#ededed]">
                  {formatAccountDisplayName(acc, accounts)} ({acc.currency})
                </option>
              ))}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
              <ChevronDown className="w-3 h-3" />
            </div>
          </div>

          {/* Instrument Selector */}
          <div className="relative flex items-center gap-1.5 bg-[#101114] border border-[#2b2d33] rounded-lg px-2.5 py-1 focus-within:border-[#4b4e57]">
            <Layers className="w-3.5 h-3.5 text-[#8a8d93]" />
            <span className="text-[11px] font-medium text-[#8a8d93]">Символ:</span>
            <select
              value={filters.instrument ?? ''}
              onChange={(e) => handleInstrumentChange(e.target.value)}
              className="appearance-none bg-transparent text-xs font-semibold text-[#ededed] focus:outline-none cursor-pointer pr-5"
            >
              <option value="" className="bg-[#161719] text-[#8a8d93]">
                {t('common:account.all_instruments')}
              </option>
              {instruments.map((inst) => (
                <option key={inst} value={inst} className="bg-[#161719] text-[#ededed]">
                  {inst}
                </option>
              ))}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
              <ChevronDown className="w-3 h-3" />
            </div>
          </div>

          {/* Date Presets */}
          <div className="flex items-center gap-0.5 bg-[#121315] border border-[#26282c] rounded-md p-0.5 text-[11px]">
            <Calendar className="w-3.5 h-3.5 text-[#8a8d93] ml-1 mr-0.5" />
            <button
              type="button"
              data-testid="date-preset-all"
              onClick={() => handleDatePreset('all')}
              className={`px-2 py-0.5 rounded font-medium transition ${
                !filters.start_date && !filters.end_date
                  ? 'bg-[#ededed] text-[#111213] font-semibold'
                  : 'text-[#8a8d93] hover:text-[#ededed]'
              }`}
            >
              {t('common:time_filter.all_time')}
            </button>
            <button
              type="button"
              data-testid="date-preset-30d"
              onClick={() => handleDatePreset('30d')}
              className={`px-2 py-0.5 rounded font-medium transition ${
                filters.start_date && !filters.end_date?.includes('-01-01')
                  ? 'bg-[#ededed] text-[#111213] font-semibold'
                  : 'text-[#8a8d93] hover:text-[#ededed]'
              }`}
            >
              {t('common:time_filter.days_30')}
            </button>
            <button
              type="button"
              data-testid="date-preset-90d"
              onClick={() => handleDatePreset('90d')}
              className="px-2 py-0.5 rounded font-medium text-[#8a8d93] hover:text-[#ededed] transition"
            >
              {t('common:time_filter.days_90')}
            </button>
            <button
              type="button"
              data-testid="date-preset-ytd"
              onClick={() => handleDatePreset('ytd')}
              className="px-2 py-0.5 rounded font-medium text-[#8a8d93] hover:text-[#ededed] transition"
            >
              {t('common:time_filter.ytd')}
            </button>
          </div>
        </div>

        {/* Right: Mode Badge & Reset */}
        <div className="flex items-center gap-2">
          {filters.account_id === null && (
            <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#1e1c14] text-[#fbbf24] border border-[#443818]">
              Порівняльний режим (сума R не є дохідністю)
            </span>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="flex items-center gap-1 text-[11px] font-medium text-[#8a8d93] hover:text-[#f87171] transition px-2 py-1 rounded border border-[#26282c] hover:border-[#4d2729]"
            >
              <X className="w-3 h-3" />
              Скинути фільтри
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

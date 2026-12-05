import React from 'react';
import { useTranslation } from 'react-i18next';
import { Database, Filter, Info, AlertTriangle } from 'lucide-react';

export type TradeSource = 'native' | 'all' | 'imported';

export const TRADE_SOURCE_STORAGE_KEY = 'trading_v2_trade_source';

export function getStoredTradeSource(): TradeSource {
  try {
    const stored = localStorage.getItem(TRADE_SOURCE_STORAGE_KEY);
    if (stored === 'native' || stored === 'all' || stored === 'imported') {
      return stored;
    }
  } catch (e) {
    // Ignore storage errors in restricted contexts
  }
  return 'native';
}

export function setStoredTradeSource(source: TradeSource): void {
  try {
    localStorage.setItem(TRADE_SOURCE_STORAGE_KEY, source);
  } catch (e) {
    // Ignore storage errors
  }
}

interface TradeSourceFilterProps {
  value: TradeSource;
  onChange: (source: TradeSource) => void;
  showLabel?: boolean;
  size?: 'sm' | 'md';
  isSmallSample?: boolean;
  sampleCount?: number;
}

export const TradeSourceFilter: React.FC<TradeSourceFilterProps> = ({
  value,
  onChange,
  showLabel = true,
  size = 'sm',
  isSmallSample = false,
  sampleCount,
}) => {
  const { t } = useTranslation(['common']);

  const handleSelect = (source: TradeSource) => {
    setStoredTradeSource(source);
    onChange(source);
  };

  const isSmall = size === 'sm';

  return (
    <div
      data-testid="trade-source-filter"
      className="inline-flex items-center gap-2"
    >
      {showLabel && (
        <div className="flex items-center gap-1.5 text-[#8a8d93] text-[11px] font-medium select-none">
          <Database className="w-3.5 h-3.5 text-[#3b82f6]" />
          <span>{t('common:trade_source.label')}:</span>
        </div>
      )}

      {/* Segmented Pill Switcher */}
      <div className="inline-flex items-center bg-[#121315] border border-[#26282c] rounded-md p-0.5">
        <button
          type="button"
          data-testid="trade-source-native"
          onClick={() => handleSelect('native')}
          title={t('common:trade_source.native_hint')}
          className={`relative px-2.5 ${isSmall ? 'py-1 text-xs' : 'py-1.5 text-sm'} font-medium rounded transition flex items-center gap-1 ${
            value === 'native'
              ? 'bg-[#2563eb] text-white font-semibold shadow-sm'
              : 'text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1a1b1e]'
          }`}
        >
          <span>{t('common:trade_source.native')}</span>
          {value === 'native' && (
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse ml-0.5" />
          )}
        </button>

        <button
          type="button"
          data-testid="trade-source-all"
          onClick={() => handleSelect('all')}
          title={t('common:trade_source.all_hint')}
          className={`px-2.5 ${isSmall ? 'py-1 text-xs' : 'py-1.5 text-sm'} font-medium rounded transition ${
            value === 'all'
              ? 'bg-[#3b4252] text-white font-semibold shadow-sm'
              : 'text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1a1b1e]'
          }`}
        >
          {t('common:trade_source.all')}
        </button>

        <button
          type="button"
          data-testid="trade-source-imported"
          onClick={() => handleSelect('imported')}
          title={t('common:trade_source.imported_hint')}
          className={`px-2.5 ${isSmall ? 'py-1 text-xs' : 'py-1.5 text-sm'} font-medium rounded transition ${
            value === 'imported'
              ? 'bg-[#7c3aed] text-white font-semibold shadow-sm'
              : 'text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1a1b1e]'
          }`}
        >
          {t('common:trade_source.imported')}
        </button>
      </div>

      {/* Small sample warning badge if applicable */}
      {value === 'native' && isSmallSample && (
        <div
          data-testid="small-sample-warning"
          title={
            sampleCount !== undefined
              ? t('common:trade_source.small_sample_warning', { count: sampleCount })
              : t('common:trade_source.small_sample_warning')
          }
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-[#2b2414] text-[#fbbf24] border border-[#523e13] transition hover:bg-[#3d3319] cursor-help"
        >
          <AlertTriangle className="w-3 h-3 text-[#f59e0b] shrink-0" />
          <span>{t('common:trade_source.small_sample_badge')}</span>
          {sampleCount !== undefined && <span className="opacity-75">({sampleCount})</span>}
        </div>
      )}
    </div>
  );
};

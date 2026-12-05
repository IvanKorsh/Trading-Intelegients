import React from 'react';
import { useTranslation } from 'react-i18next';
import type { BreakdownItem } from '../../../api/analytics';
import { BarChart3, Clock } from 'lucide-react';
import { formatMonthYear } from '../../../i18n/formatters';

interface MonthlyPerformanceProps {
  months: BreakdownItem[];
  onMonthClick?: (year: number, month: number) => void;
}

export const MonthlyPerformance: React.FC<MonthlyPerformanceProps> = ({
  months,
  onMonthClick,
}) => {
  const { t } = useTranslation(['analytics', 'common']);
  const currentMonthKey = new Date().toISOString().slice(0, 7); // e.g. "2026-10"

  if (!months || months.length === 0) {
    return (
      <div className="bg-[#161719] border border-[#26282c] rounded-lg p-6 text-center text-[#8a8d93] mb-5">
        <BarChart3 className="w-8 h-8 text-[#5a5d64] mx-auto mb-2" />
        <div className="font-semibold text-[#ededed] text-sm mb-1">{t('analytics:monthly.empty_title')}</div>
        <p className="text-xs text-[#5a5d64]">
          {t('analytics:monthly.empty_desc')}
        </p>
      </div>
    );
  }

  // Sort chronologically ascending
  const sortedMonths = [...months].sort((a, b) => a.key.localeCompare(b.key));
  const maxNetR = Math.max(1, ...sortedMonths.map((m) => Math.abs(m.net_r)));

  return (
    <div className="bg-[#161719] border border-[#26282c] rounded-lg p-3.5 shadow-sm mb-5">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-[#8a8d93]" />
          <h3 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider">
            {t('analytics:monthly.title')}
          </h3>
        </div>
        <span className="text-[11px] text-[#8a8d93]">
          {t('analytics:monthly.months_count', { count: sortedMonths.length })}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
        {sortedMonths.map((m) => {
          const isOngoing = m.key === currentMonthKey;
          const isPositive = m.net_r > 0;
          const isNegative = m.net_r < 0;

          const barWidth = Math.min(100, Math.round((Math.abs(m.net_r) / maxNetR) * 100));

          const [yStr, mStr] = m.key.split('-');
          const year = parseInt(yStr, 10);
          const month = parseInt(mStr, 10);
          const localizedLabel = !isNaN(year) && !isNaN(month) ? formatMonthYear(year, month) : (m.label || m.key);

          return (
            <div
              key={m.key}
              onClick={() => onMonthClick?.(year, month)}
              className="rounded-md border p-3 bg-[#121315] border-[#26282c] hover:border-[#3e4147] transition cursor-pointer flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="font-semibold text-xs text-[#ededed]">
                  {localizedLabel}
                </span>
                {isOngoing && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#161719] text-[#8a8d93] border border-[#26282c]">
                    <Clock className="w-2.5 h-2.5" /> {t('analytics:monthly.in_progress')}
                  </span>
                )}
              </div>

              {/* Net R Bar Visual */}
              <div className="my-2">
                <div className="flex items-baseline justify-between text-xs mb-1">
                  <span className="text-[11px] text-[#8a8d93] font-normal">Net R:</span>
                  <span
                    className={`font-mono font-semibold ${
                      isPositive
                        ? 'text-[#34d399]'
                        : isNegative
                        ? 'text-[#f87171]'
                        : 'text-[#ededed]'
                    }`}
                  >
                    {isPositive ? `+${m.net_r}R` : `${m.net_r}R`}
                  </span>
                </div>
                <div className="h-1 w-full bg-[#161719] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      isPositive ? 'bg-[#34d399]' : isNegative ? 'bg-[#f87171]' : 'bg-[#5a5d64]'
                    }`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
              </div>

              {/* Stats footer */}
              <div className="flex items-center justify-between text-[11px] text-[#8a8d93] pt-2 border-t border-[#26282c]">
                <span>{m.closed_trades} {t('common:metrics.trades_count').toLowerCase()}</span>
                {m.winrate !== null && m.winrate !== undefined ? (
                  <span>WR: <strong className="text-[#ededed] font-medium">{m.winrate}%</strong></span>
                ) : (
                  <span>WR: N/A</span>
                )}
                {m.expectancy !== null && m.expectancy !== undefined && (
                  <span>Exp: <strong className="text-[#ededed] font-medium">{m.expectancy}R</strong></span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

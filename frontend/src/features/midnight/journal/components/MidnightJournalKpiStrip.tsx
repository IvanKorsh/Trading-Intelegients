import React from 'react';
import {
  BookOpen,
  Percent,
  TrendingUp,
  Scale,
  AlertTriangle,
  Award,
  Layers,
} from 'lucide-react';

interface MidnightJournalKpiStripProps {
  summary: {
    total_ideas: number;
    closed_count: number;
    open_count: number;
    missed_count: number;
    wins_count: number;
    losses_count: number;
    be_count: number;
    winrate?: number | null;
    expectancy?: number | null;
    net_r: number;
    null_r_count: number;
  } | null;
  totalCount: number;
  selectedAccountId?: number;
}

export const MidnightJournalKpiStrip: React.FC<MidnightJournalKpiStripProps> = ({
  summary,
  totalCount,
  selectedAccountId,
}) => {
  const isSingleAccount = Boolean(selectedAccountId);
  const netR = summary?.net_r ?? 0;
  const isNetRPositive = netR >= 0;

  return (
    <div data-testid="midnight-journal-kpi-strip" className="space-y-3">
      {/* 4 Primary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Card 1: Total Ideas / Volume */}
        <div className="liquid-glass rounded-2xl p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              Total In Journal
            </span>
            <div className="w-6 h-6 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-[#38BDF8]">
              <BookOpen className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="my-1">
            <div className="text-xl font-bold font-mono text-white">
              {summary ? summary.total_ideas : totalCount}{' '}
              <span className="text-xs font-normal text-slate-400">ideas</span>
            </div>
            <div className="text-[11px] text-slate-300 font-mono mt-0.5">
              {summary ? `${summary.closed_count} closed · ${summary.open_count} open` : `${totalCount} total`}
            </div>
          </div>
          <div className="pt-1.5 border-t border-[rgba(165,193,235,0.10)] text-[10px] text-slate-400 flex items-center justify-between font-mono">
            <span>Missed Setups:</span>
            <span className="text-amber-300 font-semibold">{summary?.missed_count ?? 0}</span>
          </div>
        </div>

        {/* Card 2: Winrate */}
        <div className="liquid-glass rounded-2xl p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              Win Rate (excl. BE)
            </span>
            <div className="w-6 h-6 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-[#10D6A0]">
              <Percent className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="my-1">
            <div className="text-xl font-bold font-mono text-emerald-400">
              {summary && summary.winrate !== null && summary.winrate !== undefined
                ? `${summary.winrate}%`
                : '—'}
            </div>
            <div className="text-[11px] text-slate-300 font-mono mt-0.5">
              {summary ? `${summary.wins_count} Wins / ${summary.losses_count} Losses` : '—'}
            </div>
          </div>
          <div className="pt-1.5 border-t border-[rgba(165,193,235,0.10)] text-[10px] text-slate-400 flex items-center justify-between font-mono">
            <span>Formula:</span>
            <span className="text-slate-300 font-semibold">{summary?.be_count ?? 0} BE excluded</span>
          </div>
        </div>

        {/* Card 3: Expectancy */}
        <div className="liquid-glass rounded-2xl p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              Expectancy (Avg R)
            </span>
            <div className="w-6 h-6 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-[#A278F7]">
              <Scale className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="my-1">
            <div className="text-xl font-bold font-mono text-white">
              {summary && summary.expectancy !== null && summary.expectancy !== undefined
                ? `${summary.expectancy > 0 ? `+${summary.expectancy}` : summary.expectancy}R`
                : '—'}
            </div>
            <div className="text-[11px] text-slate-300 font-mono mt-0.5">
              Expected value per trade
            </div>
          </div>
          <div className="pt-1.5 border-t border-[rgba(165,193,235,0.10)] text-[10px] text-slate-400 flex items-center justify-between font-mono">
            <span>Status:</span>
            <span className="text-blue-300 font-semibold">Active Sample</span>
          </div>
        </div>

        {/* Card 4: Net Realized R */}
        <div className="liquid-glass rounded-2xl p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              {isSingleAccount ? 'Net Realized R' : 'Account Net R'}
            </span>
            <div className="w-6 h-6 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-[#10D6A0]">
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="my-1">
            {isSingleAccount ? (
              <div>
                <div
                  className={`text-xl font-bold font-mono ${
                    isNetRPositive ? 'text-[#10D6A0]' : 'text-[#F65F72]'
                  }`}
                >
                  {isNetRPositive ? '+' : ''}
                  {netR}R
                </div>
                <div className="text-[11px] text-slate-300 font-mono mt-0.5">
                  Single Account Filtered
                </div>
              </div>
            ) : (
              <div>
                <div className="text-sm font-semibold font-mono text-amber-400 leading-tight">
                  Select Specific Account
                </div>
                <div className="text-[10px] text-slate-400 font-medium mt-1">
                  R is isolated per account
                </div>
              </div>
            )}
          </div>
          <div className="pt-1.5 border-t border-[rgba(165,193,235,0.10)] text-[10px] text-slate-400 flex items-center justify-between font-mono">
            <span>Rule:</span>
            <span className="text-slate-300 font-semibold">No cross-account R summing</span>
          </div>
        </div>
      </div>

      {/* Null R Warning in Subtle Amber Glass */}
      {summary && summary.null_r_count > 0 && (
        <div className="p-3 rounded-xl subtle-glass border border-amber-500/30 flex items-center justify-between text-xs text-amber-300">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Увага: у <strong>{summary.null_r_count}</strong> закритих угодах не вказано числовий результат (Realized R = NULL). Вони не враховані у Net R та Expectancy.
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

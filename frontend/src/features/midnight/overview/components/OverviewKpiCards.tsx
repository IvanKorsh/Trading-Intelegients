import React from 'react';
import type { AnalyticsOverviewResponse } from '../../../../api/analytics';
import {
  TrendingUp,
  Percent,
  Scale,
  Layers,
  AlertCircle,
  ShieldAlert,
  Award,
} from 'lucide-react';

interface OverviewKpiCardsProps {
  overview: AnalyticsOverviewResponse | null;
  isMultiAccount: boolean;
  accountName?: string;
}

export const OverviewKpiCards: React.FC<OverviewKpiCardsProps> = ({
  overview,
  isMultiAccount,
  accountName,
}) => {
  if (!overview) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="liquid-glass rounded-2xl p-4 h-24 animate-pulse">
            <div className="h-3 w-20 bg-slate-700/50 rounded mb-3"></div>
            <div className="h-6 w-28 bg-slate-700/60 rounded"></div>
          </div>
        ))}
      </div>
    );
  }

  const { core_metrics, sample_info } = overview;
  const isNetRPositive = (core_metrics.net_r ?? 0) >= 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
      {/* Card 1: Net Result / Portfolio */}
      <div className="liquid-glass rounded-2xl p-4 flex flex-col justify-between relative overflow-hidden group">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            {isMultiAccount ? 'Portfolio Volume' : 'Net Realized R'}
          </span>
          <div className="w-7 h-7 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-[#38BDF8]">
            <TrendingUp className="w-3.5 h-3.5" />
          </div>
        </div>

        <div className="my-1.5">
          {isMultiAccount ? (
            <div>
              <div className="text-2xl font-bold font-mono text-white tracking-tight">
                {sample_info.closed_executions} <span className="text-sm font-normal text-slate-400">closed</span>
              </div>
              <div className="text-xs text-amber-300/90 font-medium flex items-center gap-1 mt-0.5" title="Financial rule: Realized R is calculated per account only. Select a specific account to view Net R.">
                <AlertCircle className="w-3 h-3 text-amber-400 shrink-0" />
                <span className="truncate">R not summed across accounts</span>
              </div>
            </div>
          ) : (
            <div>
              <div
                className={`text-2xl font-extrabold font-mono tracking-tight ${
                  core_metrics.net_r === null
                    ? 'text-slate-400'
                    : isNetRPositive
                    ? 'text-[#10D6A0]'
                    : 'text-[#F65F72]'
                }`}
              >
                {core_metrics.net_r !== null
                  ? `${isNetRPositive ? '+' : ''}${core_metrics.net_r.toFixed(2)}R`
                  : '—'}
              </div>
              <div className="text-xs text-slate-400 font-mono mt-0.5 flex items-center gap-2">
                <span>{accountName || 'Selected Account'}</span>
                {core_metrics.win_streak > 0 && (
                  <span className="text-emerald-400 text-[11px]">
                    🔥 {core_metrics.win_streak} win streak
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-[rgba(165,193,235,0.12)] text-[11px] text-slate-400 flex items-center justify-between font-mono">
          <span>Total Executions:</span>
          <span className="text-white font-semibold">{sample_info.total_executions}</span>
        </div>
      </div>

      {/* Card 2: Win Rate */}
      <div className="liquid-glass rounded-2xl p-4 flex flex-col justify-between relative overflow-hidden group">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Win Rate
          </span>
          <div className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-[#10D6A0]">
            <Percent className="w-3.5 h-3.5" />
          </div>
        </div>

        <div className="my-1.5">
          <div className="text-2xl font-extrabold font-mono text-white tracking-tight">
            {core_metrics.winrate !== null ? `${core_metrics.winrate.toFixed(1)}%` : '—'}
          </div>
          <div className="text-xs text-slate-300 font-mono mt-0.5">
            {core_metrics.total_wins} Wins / {core_metrics.total_losses} Losses {core_metrics.total_be > 0 ? `· ${core_metrics.total_be} BE` : ''}
          </div>
        </div>

        <div className="pt-2 border-t border-[rgba(165,193,235,0.12)] text-[11px] text-slate-400 flex items-center justify-between font-mono">
          <span>Break-Even Rate:</span>
          <span className="text-white font-semibold">
            {core_metrics.be_rate !== null ? `${core_metrics.be_rate.toFixed(1)}%` : '—'}
          </span>
        </div>
      </div>

      {/* Card 3: Profit Factor & Expectancy */}
      <div className="liquid-glass rounded-2xl p-4 flex flex-col justify-between relative overflow-hidden group">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Profit Factor
          </span>
          <div className="w-7 h-7 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-[#A278F7]">
            <Scale className="w-3.5 h-3.5" />
          </div>
        </div>

        <div className="my-1.5">
          <div className="text-2xl font-extrabold font-mono text-white tracking-tight">
            {core_metrics.profit_factor_status === 'infinite_zero_losses' ? (
              <span className="text-emerald-400">∞ (No Losses)</span>
            ) : core_metrics.profit_factor !== null ? (
              core_metrics.profit_factor.toFixed(2)
            ) : (
              '—'
            )}
          </div>
          <div className="text-xs text-slate-300 font-mono mt-0.5">
            Expectancy: {core_metrics.expectancy !== null ? `${core_metrics.expectancy >= 0 ? '+' : ''}${core_metrics.expectancy.toFixed(2)}R` : '—'}
          </div>
        </div>

        <div className="pt-2 border-t border-[rgba(165,193,235,0.12)] text-[11px] text-slate-400 flex items-center justify-between font-mono">
          <span>Avg Win / Loss:</span>
          <span className="text-white font-semibold">
            {core_metrics.avg_win_r ? `+${core_metrics.avg_win_r.toFixed(2)}` : '0'} / {core_metrics.avg_loss_r ? `${core_metrics.avg_loss_r.toFixed(2)}` : '0'}R
          </span>
        </div>
      </div>

      {/* Card 4: Active Open Risk & Drawdown */}
      <div className="liquid-glass rounded-2xl p-4 flex flex-col justify-between relative overflow-hidden group">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Active Risk & Open
          </span>
          <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
            <Layers className="w-3.5 h-3.5" />
          </div>
        </div>

        <div className="my-1.5">
          <div className="text-2xl font-extrabold font-mono text-amber-400 tracking-tight">
            {sample_info.open_executions} <span className="text-xs font-normal text-slate-300">open trades</span>
          </div>
          <div className="text-xs text-slate-300 font-mono mt-0.5">
            Avg Risk: {core_metrics.avg_risk_pct !== null ? `${core_metrics.avg_risk_pct.toFixed(1)}%` : '—'}
          </div>
        </div>

        <div className="pt-2 border-t border-[rgba(165,193,235,0.12)] text-[11px] text-slate-400 flex items-center justify-between font-mono">
          <span>Max Drawdown:</span>
          <span className="text-rose-400 font-semibold">
            {core_metrics.max_drawdown_formatted || (core_metrics.max_drawdown_r !== null ? `${core_metrics.max_drawdown_r.toFixed(2)}R` : '—')}
          </span>
        </div>
      </div>
    </div>
  );
};

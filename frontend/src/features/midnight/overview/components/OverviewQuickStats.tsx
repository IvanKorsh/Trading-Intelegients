import React from 'react';
import type { AnalyticsOverviewResponse } from '../../../../api/analytics';
import { Target, Zap, Shield, Flame, Activity } from 'lucide-react';

interface OverviewQuickStatsProps {
  overview: AnalyticsOverviewResponse | null;
}

export const OverviewQuickStats: React.FC<OverviewQuickStatsProps> = ({ overview }) => {
  if (!overview) {
    return (
      <div className="liquid-glass rounded-2xl p-5 space-y-3 animate-pulse h-[340px]">
        <div className="h-4 w-28 bg-slate-700/50 rounded mb-4"></div>
        <div className="grid grid-cols-2 gap-2">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-16 bg-slate-800/60 rounded-xl"></div>
          ))}
        </div>
      </div>
    );
  }

  const { core_metrics, edge_concentration, progress_metric, sample_info } = overview;

  return (
    <div className="liquid-glass rounded-2xl p-5 space-y-4 flex flex-col justify-between">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-[#A278F7]" />
          <h3 className="text-xs font-bold text-white uppercase tracking-wider">
            Edge Intelligence
          </h3>
        </div>
        <span className="text-[10px] font-mono text-slate-400">
          Sample: {sample_info.eligible_closed_with_r} trades
        </span>
      </div>

      {/* Grid of Key Edge Stats */}
      <div className="grid grid-cols-2 gap-2.5 text-xs">
        {/* Win Streak */}
        <div className="p-2.5 rounded-xl subtle-glass border border-slate-700/50">
          <span className="text-slate-400 block text-[10px] uppercase font-semibold">
            Max Win Streak
          </span>
          <span className="font-bold font-mono text-[#10D6A0] text-sm mt-0.5 block">
            {core_metrics.win_streak} trades
          </span>
        </div>

        {/* Loss Streak */}
        <div className="p-2.5 rounded-xl subtle-glass border border-slate-700/50">
          <span className="text-slate-400 block text-[10px] uppercase font-semibold">
            Max Loss Streak
          </span>
          <span className="font-bold font-mono text-[#F65F72] text-sm mt-0.5 block">
            {core_metrics.loss_streak} trades
          </span>
        </div>

        {/* Best Execution */}
        <div className="p-2.5 rounded-xl subtle-glass border border-slate-700/50">
          <span className="text-slate-400 block text-[10px] uppercase font-semibold">
            Best Trade (R)
          </span>
          <span className="font-bold font-mono text-[#10D6A0] text-sm mt-0.5 block">
            {core_metrics.best_execution_r !== null ? `+${core_metrics.best_execution_r.toFixed(2)}R` : '—'}
          </span>
        </div>

        {/* Worst Execution */}
        <div className="p-2.5 rounded-xl subtle-glass border border-slate-700/50">
          <span className="text-slate-400 block text-[10px] uppercase font-semibold">
            Worst Trade (R)
          </span>
          <span className="font-bold font-mono text-[#F65F72] text-sm mt-0.5 block">
            {core_metrics.worst_execution_r !== null ? `${core_metrics.worst_execution_r.toFixed(2)}R` : '—'}
          </span>
        </div>

        {/* Recovery Factor */}
        <div className="p-2.5 rounded-xl subtle-glass border border-slate-700/50">
          <span className="text-slate-400 block text-[10px] uppercase font-semibold">
            Recovery Factor
          </span>
          <span className="font-bold font-mono text-white text-sm mt-0.5 block">
            {core_metrics.recovery_factor !== null ? core_metrics.recovery_factor.toFixed(2) : '—'}
          </span>
        </div>

        {/* Trend Momentum */}
        <div className="p-2.5 rounded-xl subtle-glass border border-slate-700/50">
          <span className="text-slate-400 block text-[10px] uppercase font-semibold">
            Expectancy Trend
          </span>
          <span
            className={`font-bold font-mono text-xs mt-0.5 block capitalize ${
              progress_metric.trend === 'improving'
                ? 'text-[#10D6A0]'
                : progress_metric.trend === 'deteriorating'
                ? 'text-[#F65F72]'
                : 'text-slate-300'
            }`}
          >
            {progress_metric.trend ? progress_metric.trend.replace('_', ' ') : 'Neutral'}
          </span>
        </div>
      </div>

      {/* Edge Concentration Card */}
      {edge_concentration && (
        <div className="p-3 rounded-xl subtle-glass border border-slate-700/60 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-[#38BDF8]" />
              Edge Concentration (Top 5%)
            </span>
            {edge_concentration.top_5_pct_wins_share !== null && (
              <span className="text-xs font-mono font-bold text-white">
                {(edge_concentration.top_5_pct_wins_share * 100).toFixed(0)}%
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            {edge_concentration.interpretation ||
              (edge_concentration.eligible
                ? `Top ${edge_concentration.top_trades_count} wins generate ${((edge_concentration.top_5_pct_wins_share ?? 0) * 100).toFixed(0)}% of total gross profit.`
                : 'Requires at least 20 closed winning trades for reliable concentration analytics.')}
          </p>
        </div>
      )}
    </div>
  );
};

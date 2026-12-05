import React from 'react';
import type { JournalItem } from '../../../../api/journal';
import { ArrowUpRight, ArrowRight, Layers, Clock, CheckCircle2, XCircle, MinusCircle } from 'lucide-react';

interface OverviewRecentTradesProps {
  trades: JournalItem[];
  onOpenTrade: (ideaId: number) => void;
  onViewAllJournal: () => void;
  isLoading?: boolean;
}

export const OverviewRecentTrades: React.FC<OverviewRecentTradesProps> = ({
  trades,
  onOpenTrade,
  onViewAllJournal,
  isLoading = false,
}) => {
  return (
    <div className="liquid-glass rounded-2xl p-5 space-y-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-[#38BDF8]" />
          <h3 className="text-xs font-bold text-white uppercase tracking-wider">
            Recent Executions & Trade Ideas
          </h3>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
            {trades.length} items
          </span>
        </div>

        <button
          type="button"
          onClick={onViewAllJournal}
          className="text-xs text-[#38BDF8] hover:text-blue-300 font-medium flex items-center gap-1 group transition-colors cursor-pointer"
        >
          <span>View all in Journal</span>
          <ArrowUpRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-2 py-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-10 bg-slate-800/40 rounded-xl animate-pulse"></div>
          ))}
        </div>
      ) : trades.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-400">
          No trading activity found for the selected filter.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[rgba(165,193,235,0.14)] text-[11px] font-semibold text-slate-400">
                <th className="py-2.5 px-3">Instrument</th>
                <th className="py-2.5 px-3">Account</th>
                <th className="py-2.5 px-3">Direction</th>
                <th className="py-2.5 px-3">Strategy / Setup</th>
                <th className="py-2.5 px-3">Entry Date</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Realized R</th>
                <th className="py-2.5 px-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgba(165,193,235,0.08)]">
              {trades.map((item) => {
                const isWin = item.result === 'Win';
                const isLoss = item.result === 'Lose';
                const isBE = item.result === 'BE';
                const hasR = item.realized_r !== undefined && item.realized_r !== null;

                return (
                  <tr
                    key={item.idea_id}
                    onClick={() => onOpenTrade(item.idea_id)}
                    className="hover:bg-blue-500/10 cursor-pointer transition-colors group"
                  >
                    <td className="py-3 px-3">
                      <div className="font-bold text-white text-xs tracking-wide">
                        {item.instrument}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {item.instrument_category}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-slate-300 font-medium">
                      {item.account_name || '—'}
                    </td>

                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                          item.direction === 'Long'
                            ? 'bg-emerald-500/15 text-[#10D6A0] border border-emerald-500/25'
                            : 'bg-rose-500/15 text-[#F65F72] border border-rose-500/25'
                        }`}
                      >
                        {item.direction}
                      </span>
                    </td>

                    <td className="py-3 px-3 text-slate-300">
                      <div className="font-medium text-xs">
                        {item.strategy_name || item.title || 'Discretionary'}
                      </div>
                      {item.is_playbook_example && (
                        <span className="text-[9px] text-[#A278F7] font-semibold">
                          ★ Playbook Example
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-3 font-mono text-slate-400 text-[11px] whitespace-nowrap">
                      {item.entry_date} {item.entry_time ? `· ${item.entry_time.slice(0, 5)}` : ''}
                    </td>

                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                          isWin
                            ? 'bg-emerald-500/15 text-[#10D6A0] border border-emerald-500/25'
                            : isLoss
                            ? 'bg-rose-500/15 text-[#F65F72] border border-rose-500/25'
                            : isBE
                            ? 'bg-slate-700/50 text-slate-300 border border-slate-600/50'
                            : 'bg-amber-500/15 text-amber-300 border border-amber-500/25'
                        }`}
                      >
                        {isWin && <CheckCircle2 className="w-3 h-3 text-[#10D6A0]" />}
                        {isLoss && <XCircle className="w-3 h-3 text-[#F65F72]" />}
                        {isBE && <MinusCircle className="w-3 h-3 text-slate-400" />}
                        <span>{item.result || item.status}</span>
                      </span>
                    </td>

                    <td className="py-3 px-3 text-right font-mono font-bold">
                      {hasR ? (
                        <span
                          className={
                            item.realized_r! >= 0 ? 'text-[#10D6A0]' : 'text-[#F65F72]'
                          }
                        >
                          {item.realized_r! >= 0 ? '+' : ''}
                          {item.realized_r!.toFixed(2)}R
                        </span>
                      ) : (
                        <span className="text-slate-500 font-normal">Open</span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-center">
                      <span className="text-[#38BDF8] opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-0.5 font-semibold text-[11px]">
                        <span>Edit</span>
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

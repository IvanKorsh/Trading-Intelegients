import React from 'react';
import type { JournalExecutionItem } from '../../../../api/journal';
import type { Account } from '../../../../types/trade';
import {
  TrendingUp,
  TrendingDown,
  CheckCircle2,
  AlertTriangle,
  Eye,
  Edit3,
  Layers,
  Sparkles,
} from 'lucide-react';
import { formatAccountDisplayName } from '../../../../utils/helpers';
import { isFinancialResultInconsistent } from '../../../../utils/financialClassification';

interface MidnightExecutionSubTableProps {
  ideaId: number;
  executions: JournalExecutionItem[];
  accounts: Account[];
  onOpenTradeDetail: (ideaId: number) => void;
  onEditTrade: (ideaId: number) => void;
  onQuickCloseExecution: (ideaId: number, executionId: number) => void;
}

export const MidnightExecutionSubTable: React.FC<MidnightExecutionSubTableProps> = ({
  ideaId,
  executions,
  accounts,
  onOpenTradeDetail,
  onEditTrade,
  onQuickCloseExecution,
}) => {
  return (
    <div className="py-3 px-4 sm:px-6 subtle-glass border-l-2 border-[#38BDF8] space-y-2">
      <div className="text-[11px] font-semibold text-slate-300 flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-mono">
          <Layers className="w-3.5 h-3.5 text-[#38BDF8]" />
          Виконання ідеї #{ideaId} ({executions.length})
        </span>
        <span className="text-[10px] text-slate-400 font-normal">
          Кожне виконання прив'язане до окремого рахунку з незалежним обліком ризику, цін та 2h аудиту.
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl subtle-glass border border-slate-700/60 shadow-inner">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-700/60 bg-[rgba(10,18,36,0.65)] text-[10px] uppercase font-bold text-slate-400 font-mono tracking-wider">
              <th className="py-2 px-2.5">#ID</th>
              <th className="py-2 px-2.5">Account</th>
              <th className="py-2 px-2.5">Direction</th>
              <th className="py-2 px-2.5">Entry / SL / TP</th>
              <th className="py-2 px-2.5">Risk / Plan</th>
              <th className="py-2 px-2.5">Realized R</th>
              <th className="py-2 px-2.5">PnL %</th>
              <th className="py-2 px-2.5">Result</th>
              <th className="py-2 px-2.5">Exit / Audit 2h</th>
              <th className="py-2 px-2.5">Exit Date</th>
              <th className="py-2 px-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {executions.map((ex, idx) => {
              const isAnomaly =
                ex.is_inconsistent ?? isFinancialResultInconsistent(ex.realized_r, ex.result);
              const matchedAcc =
                accounts.find((a) => a.id === ex.account_id) ||
                accounts.find((a) => a.name === ex.account_name);
              const displayName = matchedAcc
                ? formatAccountDisplayName(matchedAcc, accounts)
                : ex.account_name;

              const isWin = ex.result === 'Win';
              const isLoss = ex.result === 'Lose';
              const isBE = ex.result === 'BE';
              const isOpen = ex.result === 'Open';

              let auditInfo: { badge: string; level: string; headline: string } | null = null;
              if (ex.post_exit_audit_json) {
                try {
                  const p = JSON.parse(ex.post_exit_audit_json);
                  if (p && p.status === 'success') {
                    auditInfo = {
                      badge: p.badge_text || p.classification,
                      level: p.status_level || 'info',
                      headline: p.headline || '',
                    };
                  }
                } catch {
                  auditInfo = null;
                }
              }

              return (
                <tr
                  key={ex.id || idx}
                  data-testid={`execution-row-${ex.id}`}
                  className="hover:bg-blue-500/10 transition text-[11px] group"
                >
                  {/* Execution ID */}
                  <td className="py-2 px-2.5 text-slate-400 font-mono font-bold text-[10px]">
                    #{ex.id}
                  </td>

                  {/* Account Name */}
                  <td className="py-2 px-2.5 font-semibold text-white whitespace-nowrap">
                    {displayName}
                  </td>

                  {/* Direction */}
                  <td className="py-2 px-2.5 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                        ex.direction === 'Long'
                          ? 'bg-emerald-500/15 text-[#10D6A0] border border-emerald-500/25'
                          : 'bg-rose-500/15 text-[#F65F72] border border-rose-500/25'
                      }`}
                    >
                      {ex.direction === 'Long' ? (
                        <TrendingUp className="w-2.5 h-2.5" />
                      ) : (
                        <TrendingDown className="w-2.5 h-2.5" />
                      )}
                      {ex.direction}
                    </span>
                  </td>

                  {/* Entry / SL / TP Prices */}
                  <td className="py-2 px-2.5 font-mono text-[10px] whitespace-nowrap">
                    {ex.entry_price ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[#38BDF8] font-bold" title="Entry Price">
                          @{ex.entry_price}
                        </span>
                        {ex.sl_price && (
                          <span className="text-rose-400/90" title="Stop Loss">
                            SL:{ex.sl_price}
                          </span>
                        )}
                        {ex.tp_price && (
                          <span className="text-emerald-400/90" title="Take Profit">
                            TP:{ex.tp_price}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-500">—</span>
                    )}
                  </td>

                  {/* Risk % & Plan RR */}
                  <td className="py-2 px-2.5 font-mono whitespace-nowrap">
                    <span className="font-semibold text-amber-400">{ex.actual_risk_pct}%</span>
                    {ex.planned_rr ? (
                      <span className="text-slate-400 ml-1.5">• 1:{ex.planned_rr}R</span>
                    ) : null}
                  </td>

                  {/* Realized R */}
                  <td className="py-2 px-2.5 whitespace-nowrap font-mono font-bold">
                    {ex.realized_r !== null && ex.realized_r !== undefined ? (
                      <span
                        className={
                          ex.realized_r > 0
                            ? 'text-[#10D6A0]'
                            : ex.realized_r < 0
                            ? 'text-[#F65F72]'
                            : 'text-amber-400'
                        }
                      >
                        {ex.realized_r > 0 ? '+' : ''}
                        {ex.realized_r}R
                      </span>
                    ) : (
                      <span className="text-slate-500 font-normal">Open</span>
                    )}
                  </td>

                  {/* PnL % */}
                  <td className="py-2 px-2.5 whitespace-nowrap font-mono">
                    {ex.calculated_pnl_pct !== null && ex.calculated_pnl_pct !== undefined ? (
                      <span
                        className={`font-semibold ${
                          ex.calculated_pnl_pct > 0
                            ? 'text-[#10D6A0]'
                            : ex.calculated_pnl_pct < 0
                            ? 'text-[#F65F72]'
                            : 'text-slate-300'
                        }`}
                      >
                        {ex.calculated_pnl_pct > 0 ? '+' : ''}
                        {ex.calculated_pnl_pct}%
                      </span>
                    ) : (
                      <span className="text-slate-500">—</span>
                    )}
                  </td>

                  {/* Result & Anomaly Badge */}
                  <td className="py-2 px-2.5 whitespace-nowrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          isWin
                            ? 'bg-emerald-500/15 text-[#10D6A0] border border-emerald-500/25'
                            : isLoss
                            ? 'bg-rose-500/15 text-[#F65F72] border border-rose-500/25'
                            : isBE
                            ? 'bg-amber-500/15 text-amber-300 border border-amber-500/25'
                            : isOpen
                            ? 'bg-blue-500/15 text-blue-300 border border-blue-500/25'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {isWin && <CheckCircle2 className="w-2.5 h-2.5" />}
                        {ex.result}
                      </span>
                      {isAnomaly && (
                        <span
                          data-testid={`anomaly-badge-${ex.id}`}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[9px] font-bold"
                          title="Financial result contradicts Realized R. Requires review!"
                        >
                          <AlertTriangle className="w-2.5 h-2.5 text-amber-400" />
                          Needs Review
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Exit Reason & 2h Audit */}
                  <td className="py-2 px-2.5 text-slate-300 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      {ex.exit_reason ? (
                        <span className="px-2 py-0.5 rounded-lg subtle-glass text-[10px] text-slate-300 border border-slate-700/60 font-medium">
                          {ex.exit_reason}
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                      {auditInfo && (
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border ${
                            auditInfo.level === 'danger'
                              ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                              : auditInfo.level === 'success'
                              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                              : 'bg-blue-500/15 border-blue-500/35 text-blue-300'
                          }`}
                          title={auditInfo.headline}
                        >
                          <Sparkles className="w-2.5 h-2.5" />
                          <span>{auditInfo.badge}</span>
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Exit Date */}
                  <td className="py-2 px-2.5 text-slate-400 whitespace-nowrap font-mono text-[10px]">
                    {ex.exit_date ? (
                      <span className="inline-flex items-center gap-1">
                        {ex.exit_date}
                        {ex.exit_date_source === 'inferred_import_same_day' && (
                          <span
                            className="inline-block text-[9px] px-1 py-0.2 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30 cursor-help"
                            title="Орієнтовна дата закриття, встановлена за датою входу під час імпорту"
                          >
                            орієнтовна*
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="text-slate-500">—</span>
                    )}
                  </td>

                  {/* Actions for Execution */}
                  <td className="py-2 px-2.5 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5">
                      {isOpen && (
                        <button
                          type="button"
                          data-testid={`quick-close-btn-${ex.id}`}
                          onClick={() => onQuickCloseExecution(ideaId, ex.id)}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-[#10D6A0] border border-emerald-500/30 text-[10px] font-bold transition cursor-pointer"
                          title="Close this execution"
                        >
                          <CheckCircle2 className="w-3 h-3 text-[#10D6A0]" />
                          Close
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenTradeDetail(ideaId)}
                        className="p-1.5 rounded-lg subtle-glass text-slate-400 hover:text-white border border-slate-700/60 hover:border-blue-400/50 transition cursor-pointer"
                        title="View trade detail"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditTrade(ideaId)}
                        className="p-1.5 rounded-lg subtle-glass text-slate-400 hover:text-white border border-slate-700/60 hover:border-blue-400/50 transition cursor-pointer"
                        title="Edit idea"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

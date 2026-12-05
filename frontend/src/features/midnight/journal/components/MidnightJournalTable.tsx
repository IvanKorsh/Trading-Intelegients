import React from 'react';
import type { JournalItem } from '../../../../api/journal';
import type { Account } from '../../../../types/trade';
import {
  TrendingUp,
  TrendingDown,
  ChevronDown,
  Eye,
  Edit3,
  Trash2,
  Image as ImageIcon,
  CheckCircle2,
  Layers,
  Sparkles,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Bookmark,
  FileText,
  Shield,
} from 'lucide-react';
import { MidnightExecutionSubTable } from './MidnightExecutionSubTable';

interface MidnightJournalTableProps {
  items: JournalItem[];
  totalCount: number;
  limit: number;
  offset: number;
  isLoading: boolean;
  expandedIdeaIds: Set<number>;
  accounts: Account[];
  onToggleExpand: (ideaId: number, e?: React.MouseEvent) => void;
  onOpenTradeDetail: (ideaId: number) => void;
  onEditTrade: (ideaId: number) => void;
  onDeleteTrade: (ideaId: number) => void;
  onQuickClose: (ideaId: number, executionId?: number) => void;
  onPageChange: (newOffset: number) => void;
}

export const MidnightJournalTable: React.FC<MidnightJournalTableProps> = ({
  items,
  totalCount,
  limit,
  offset,
  isLoading,
  expandedIdeaIds,
  accounts,
  onToggleExpand,
  onOpenTradeDetail,
  onEditTrade,
  onDeleteTrade,
  onQuickClose,
  onPageChange,
}) => {
  const getAssetBadge = (ticker: string) => {
    if (ticker.startsWith('BTC'))
      return {
        bg: 'bg-[#F7931A]/20',
        border: 'border-[#F7931A]/30',
        text: 'text-[#F7931A]',
        symbol: '₿',
      };
    if (ticker.startsWith('ETH'))
      return {
        bg: 'bg-[#627EEA]/20',
        border: 'border-[#627EEA]/30',
        text: 'text-[#627EEA]',
        symbol: 'Ξ',
      };
    if (ticker.startsWith('SOL'))
      return {
        bg: 'bg-[#14F195]/20',
        border: 'border-[#14F195]/30',
        text: 'text-[#14F195]',
        symbol: '◎',
      };
    if (ticker.startsWith('EUR'))
      return {
        bg: 'bg-[#3B82F6]/20',
        border: 'border-[#3B82F6]/30',
        text: 'text-[#38BDF8]',
        symbol: '€',
      };
    if (ticker.startsWith('GBP'))
      return {
        bg: 'bg-[#8B5CF6]/20',
        border: 'border-[#8B5CF6]/30',
        text: 'text-[#A278F7]',
        symbol: '£',
      };
    if (ticker.startsWith('XAU') || ticker.startsWith('GOLD'))
      return {
        bg: 'bg-[#EAB308]/20',
        border: 'border-[#EAB308]/30',
        text: 'text-amber-300',
        symbol: 'Au',
      };
    if (ticker.startsWith('NQ') || ticker.startsWith('NAS'))
      return {
        bg: 'bg-indigo-500/20',
        border: 'border-indigo-500/30',
        text: 'text-indigo-300',
        symbol: 'NQ',
      };
    if (ticker.startsWith('ES') || ticker.startsWith('SPX'))
      return {
        bg: 'bg-emerald-500/20',
        border: 'border-emerald-500/30',
        text: 'text-emerald-300',
        symbol: 'ES',
      };
    return {
      bg: 'bg-blue-500/15',
      border: 'border-blue-500/25',
      text: 'text-blue-300',
      symbol: '●',
    };
  };

  const getCategoryBadgeColor = (category: string) => {
    switch (category) {
      case 'Crypto':
        return 'bg-amber-500/15 text-amber-300 border-amber-500/25';
      case 'Forex':
        return 'bg-blue-500/15 text-[#38BDF8] border-blue-500/25';
      case 'Indices':
        return 'bg-purple-500/15 text-[#A278F7] border-purple-500/25';
      case 'Commodities':
        return 'bg-yellow-500/15 text-yellow-300 border-yellow-500/25';
      default:
        return 'bg-slate-800 text-slate-300 border-slate-700';
    }
  };

  return (
    <div className="liquid-glass rounded-2xl overflow-hidden border border-slate-700/60 shadow-xl">
      {isLoading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin text-[#38BDF8]" />
          <span className="text-xs font-medium">Завантаження записів журналу...</span>
        </div>
      ) : items.length === 0 ? (
        <div className="py-16 text-center text-slate-400 space-y-2">
          <Layers className="w-10 h-10 mx-auto opacity-30 text-[#38BDF8]" />
          <p className="text-sm font-bold text-white">Записів угод не знайдено</p>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            Спробуйте змінити параметри фільтрів або створіть нову торгову ідею в Редакторі.
          </p>
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-700/60 bg-[rgba(10,18,36,0.75)] text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                <th className="py-2.5 px-2 w-7 text-center"></th>
                <th className="py-2.5 px-2.5">Date / Session</th>
                <th className="py-2.5 px-2.5">Instrument</th>
                <th className="py-2.5 px-2.5">Strategy / Setup & Factors</th>
                <th className="py-2.5 px-2.5">Account / Risk</th>
                <th className="py-2.5 px-2.5">Result & Realized R</th>
                <th className="py-2.5 px-2.5">Exit / Status</th>
                <th className="py-2.5 px-2 text-center">Media</th>
                <th className="py-2.5 px-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {items.map((item) => {
                const execs =
                  item.executions && item.executions.length > 0
                    ? item.executions
                    : item.executions_count === 0 || item.execution_id === null
                    ? []
                    : [
                        {
                          id: item.execution_id || 0,
                          account_id: item.account_id,
                          account_name: item.account_name,
                          direction: item.direction,
                          entry_date: item.entry_date,
                          entry_time: item.entry_time,
                          trading_session: item.trading_session,
                          actual_risk_pct: item.actual_risk_pct,
                          planned_rr: item.planned_rr,
                          realized_r: item.realized_r,
                          calculated_pnl_pct: item.calculated_pnl_pct,
                          result: item.result,
                          exit_reason: item.exit_reason,
                        },
                      ];

                const isExpanded = expandedIdeaIds.has(item.idea_id);
                const assetBadge = getAssetBadge(item.instrument);

                const directions = Array.from(new Set(execs.map((e) => e.direction)));
                const directionLabel =
                  directions.length > 1 ? 'Mixed' : directions[0] || 'Long';

                const hasOpen = execs.some((e) => e.result === 'Open');
                const hasUnspecified = execs.some((e) => e.result === 'Unspecified');
                const isAllMissed =
                  execs.length > 0 && execs.every((e) => e.result === 'Missed');
                const isPlanned = execs.length === 0 && item.status !== 'missed';
                const isMissed = item.status === 'missed' || isAllMissed;
                const isInProgress =
                  !isMissed && !isPlanned && (hasOpen || item.status === 'in_progress');
                const isUnspecified =
                  !isMissed &&
                  !isPlanned &&
                  !hasOpen &&
                  (hasUnspecified || item.status === 'unspecified');

                const hasNumericR = execs.some(
                  (e) => e.realized_r !== null && e.realized_r !== undefined
                );
                const netR = Number(
                  execs
                    .reduce(
                      (sum, e) =>
                        sum +
                        (e.realized_r !== null && e.realized_r !== undefined
                          ? Number(e.realized_r)
                          : 0),
                      0
                    )
                    .toFixed(2)
                );

                let rowTintClass = '';
                let chevronBorderClass = 'border-l-2 border-l-transparent';

                if (hasOpen) {
                  rowTintClass = isExpanded
                    ? 'bg-blue-500/[0.09]'
                    : 'bg-blue-500/[0.05] hover:bg-blue-500/[0.09]';
                  chevronBorderClass = 'border-l-2 border-l-blue-400/70';
                } else if (
                  (hasNumericR && netR > 0) ||
                  (execs.length > 0 && execs.every((e) => e.result === 'Win'))
                ) {
                  rowTintClass = isExpanded
                    ? 'bg-emerald-500/[0.09]'
                    : 'bg-emerald-500/[0.05] hover:bg-emerald-500/[0.09]';
                  chevronBorderClass = 'border-l-2 border-l-emerald-400/70';
                } else if (
                  (hasNumericR && netR < 0) ||
                  (execs.length > 0 && execs.every((e) => e.result === 'Lose'))
                ) {
                  rowTintClass = isExpanded
                    ? 'bg-rose-500/[0.09]'
                    : 'bg-rose-500/[0.05] hover:bg-rose-500/[0.09]';
                  chevronBorderClass = 'border-l-2 border-l-rose-400/70';
                } else {
                  rowTintClass = isExpanded
                    ? 'bg-[rgba(18,32,60,0.4)]'
                    : 'hover:bg-blue-500/10';
                  chevronBorderClass = 'border-l-2 border-l-transparent';
                }

                // Unique account names across executions
                const uniqueAccounts = Array.from(
                  new Set(execs.map((e) => e.account_name).filter(Boolean))
                );
                const primaryEx = execs[0];

                // Check if any execution has a 2h Post-Exit Audit
                const auditedExec = execs.find((e) => Boolean(e.post_exit_audit_json));
                let auditBadge: { text: string; level: string } | null = null;
                if (auditedExec?.post_exit_audit_json) {
                  try {
                    const p = JSON.parse(auditedExec.post_exit_audit_json);
                    if (p && p.status === 'success') {
                      auditBadge = {
                        text: p.badge_text || p.classification,
                        level: p.status_level || 'info',
                      };
                    }
                  } catch {
                    auditBadge = null;
                  }
                }

                const factorsList = item.factors || [];

                return (
                  <React.Fragment key={item.idea_id}>
                    {/* Primary Trading Idea Row */}
                    <tr
                      data-testid={`journal-idea-row-${item.idea_id}`}
                      onClick={() => onOpenTradeDetail(item.idea_id)}
                      className={`transition-colors group cursor-pointer ${rowTintClass}`}
                    >
                      {/* 1. Expand Chevron Toggle */}
                      <td
                        className={`py-2.5 px-2 text-center whitespace-nowrap ${chevronBorderClass}`}
                        onClick={(e) => onToggleExpand(item.idea_id, e)}
                      >
                        <button
                          type="button"
                          aria-label={`Toggle idea #${item.idea_id}`}
                          onClick={(e) => onToggleExpand(item.idea_id, e)}
                          className={`p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700/40 transition-transform cursor-pointer ${
                            isExpanded ? 'rotate-180 text-[#38BDF8]' : ''
                          }`}
                        >
                          <ChevronDown className="w-4 h-4" />
                        </button>
                      </td>

                      {/* 2. Date / Session */}
                      <td className="py-2.5 px-2.5 font-medium whitespace-nowrap">
                        <div className="font-semibold text-white text-xs">{item.entry_date}</div>
                        <div className="text-[10px] text-slate-400 flex items-center gap-1 font-mono">
                          {item.entry_time && <span>{item.entry_time.slice(0, 5)}</span>}
                          {item.trading_session && (
                            <span className="text-[#38BDF8] font-medium truncate max-w-[95px]">
                              • {item.trading_session}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 3. Instrument & Category */}
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs ${assetBadge.bg} ${assetBadge.border} ${assetBadge.text} border shrink-0`}
                          >
                            {assetBadge.symbol}
                          </div>
                          <div>
                            <div className="font-bold text-white text-xs tracking-wide">
                              {item.instrument}
                            </div>
                            <span
                              className={`text-[9px] px-1.5 py-0.2 rounded border font-mono font-semibold ${getCategoryBadgeColor(
                                item.instrument_category
                              )}`}
                            >
                              {item.instrument_category}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* 4. Strategy / Setup & Factors */}
                      <td className="py-2.5 px-2.5 max-w-[240px]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border shrink-0 ${
                              directionLabel === 'Mixed'
                                ? 'bg-slate-800 border-slate-700 text-slate-300'
                                : directionLabel === 'Long'
                                ? 'bg-emerald-500/15 border-emerald-500/25 text-[#10D6A0]'
                                : 'bg-rose-500/15 border-rose-500/25 text-[#F65F72]'
                            }`}
                          >
                            {directionLabel === 'Long' ? (
                              <TrendingUp className="w-2.5 h-2.5" />
                            ) : directionLabel === 'Short' ? (
                              <TrendingDown className="w-2.5 h-2.5" />
                            ) : (
                              <Layers className="w-2.5 h-2.5" />
                            )}
                            {directionLabel}
                          </span>
                          {item.strategy_name ? (
                            <span className="text-xs font-semibold text-slate-200 truncate max-w-[140px]">
                              {item.strategy_name}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-500 italic">Без стратегії</span>
                          )}
                          {item.strategy_version && (
                            <span className="text-[10px] font-mono text-slate-400 truncate max-w-[90px]">
                              ({item.strategy_version})
                            </span>
                          )}
                        </div>

                        {item.title && (
                          <div
                            className="text-[11px] text-slate-400 truncate max-w-[230px] mt-0.5"
                            title={item.title}
                          >
                            {item.title}
                          </div>
                        )}

                        {/* Setup Factors Pills */}
                        {factorsList.length > 0 && (
                          <div className="flex items-center gap-1 flex-wrap mt-1">
                            {factorsList.slice(0, 3).map((f) => (
                              <span
                                key={f.id}
                                className="px-1.5 py-0.2 rounded bg-slate-800/90 border border-slate-700/70 text-[9px] text-slate-300 font-mono truncate max-w-[85px]"
                                title={f.name}
                              >
                                {f.name}
                              </span>
                            ))}
                            {factorsList.length > 3 && (
                              <span
                                className="px-1 py-0.2 rounded bg-blue-500/15 border border-blue-500/25 text-[9px] text-[#38BDF8] font-mono"
                                title={factorsList.map((f) => f.name).join(', ')}
                              >
                                +{factorsList.length - 3}
                              </span>
                            )}
                          </div>
                        )}

                        {item.is_playbook_example && (
                          <span className="inline-flex items-center gap-1 text-[9px] text-[#A278F7] font-semibold mt-0.5">
                            <Bookmark className="w-2.5 h-2.5" />
                            Playbook
                          </span>
                        )}
                      </td>

                      {/* 5. Account(s) & Risk / Planned R:R */}
                      <td className="py-2.5 px-2.5">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => onToggleExpand(item.idea_id, e)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg subtle-glass border border-slate-700/60 hover:border-blue-400/50 text-[11px] text-slate-200 font-medium transition-all cursor-pointer truncate max-w-[155px]"
                              title={uniqueAccounts.join(', ') || 'Клікніть для розгортання рахунків'}
                            >
                              <Shield className="w-3 h-3 text-[#38BDF8] shrink-0" />
                              <span className="truncate">
                                {uniqueAccounts.length === 1
                                  ? uniqueAccounts[0]
                                  : uniqueAccounts.length > 1
                                  ? `${uniqueAccounts[0]} +${uniqueAccounts.length - 1}`
                                  : `${execs.length} exec`}
                              </span>
                            </button>
                            {execs.length > 1 && (
                              <span className="px-1.5 py-0.2 rounded bg-blue-500/15 border border-blue-500/30 text-[9px] font-mono font-bold text-[#38BDF8] shrink-0">
                                {execs.length}x
                              </span>
                            )}
                          </div>

                          {/* Risk % & Planned R:R */}
                          {primaryEx && (
                            <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400">
                              <span>
                                Ризик: <b className="text-amber-300">{primaryEx.actual_risk_pct}%</b>
                              </span>
                              {primaryEx.planned_rr ? (
                                <span>
                                  План: <b className="text-slate-200">1:{primaryEx.planned_rr}R</b>
                                </span>
                              ) : null}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* 6. Result & Realized R / PnL % */}
                      <td className="py-2.5 px-2.5">
                        {execs.length === 0 ? (
                          <span className="text-[11px] text-slate-500 font-mono">—</span>
                        ) : execs.length === 1 ? (
                          <div className="flex flex-col gap-0.5">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-bold border ${
                                  primaryEx.result === 'Win'
                                    ? 'bg-emerald-500/15 border-emerald-500/30 text-[#10D6A0]'
                                    : primaryEx.result === 'Lose'
                                    ? 'bg-rose-500/15 border-rose-500/30 text-[#F65F72]'
                                    : primaryEx.result === 'BE'
                                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                                    : primaryEx.result === 'Open'
                                    ? 'bg-sky-500/15 border-sky-500/30 text-[#38BDF8]'
                                    : 'bg-slate-800 border-slate-700 text-slate-300'
                                }`}
                              >
                                {primaryEx.realized_r !== null &&
                                primaryEx.realized_r !== undefined
                                  ? `${primaryEx.realized_r > 0 ? '+' : ''}${primaryEx.realized_r}R`
                                  : primaryEx.result}
                              </span>
                              <span className="text-[10px] font-bold text-slate-300">
                                {primaryEx.result}
                              </span>
                            </div>
                            {primaryEx.calculated_pnl_pct !== null &&
                              primaryEx.calculated_pnl_pct !== undefined && (
                                <span
                                  className={`text-[10px] font-mono ${
                                    primaryEx.calculated_pnl_pct > 0
                                      ? 'text-emerald-400'
                                      : primaryEx.calculated_pnl_pct < 0
                                      ? 'text-rose-400'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  PnL: {primaryEx.calculated_pnl_pct > 0 ? '+' : ''}
                                  {primaryEx.calculated_pnl_pct}%
                                </span>
                              )}
                          </div>
                        ) : (
                          /* Multi-execution compact grid of R pills (max-w-[180px] with flex-wrap so it never overflows!) */
                          <div className="flex flex-wrap items-center gap-1 max-w-[185px]">
                            {execs.map((ex, idx) => (
                              <span
                                key={ex.id || idx}
                                className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold border ${
                                  ex.result === 'Win'
                                    ? 'bg-emerald-500/15 border-emerald-500/30 text-[#10D6A0]'
                                    : ex.result === 'Lose'
                                    ? 'bg-rose-500/15 border-rose-500/30 text-[#F65F72]'
                                    : ex.result === 'BE'
                                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                                    : ex.result === 'Open'
                                    ? 'bg-sky-500/15 border-sky-500/30 text-[#38BDF8]'
                                    : 'bg-slate-800 border-slate-700 text-slate-300'
                                }`}
                                title={`${ex.account_name}: ${
                                  ex.realized_r !== null && ex.realized_r !== undefined
                                    ? `${ex.realized_r > 0 ? '+' : ''}${ex.realized_r}R (${ex.result})`
                                    : ex.result
                                }`}
                              >
                                {ex.realized_r !== null && ex.realized_r !== undefined
                                  ? `${ex.realized_r > 0 ? '+' : ''}${ex.realized_r}R`
                                  : ex.result}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      {/* 7. Exit Reason, Lifecycle Status & 2h Audit */}
                      <td className="py-2.5 px-2.5">
                        <div className="flex flex-col items-start gap-1">
                          {isMissed ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 border border-amber-500/25 text-amber-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                              Missed
                            </span>
                          ) : isPlanned ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-950/40 border border-blue-800/40 text-blue-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-blue-400"></span>
                              Planned
                            </span>
                          ) : isInProgress ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 border border-sky-500/25 text-[#38BDF8]">
                              <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse"></span>
                              In Progress
                            </span>
                          ) : isUnspecified ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 border border-amber-500/25 text-amber-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                              Incomplete
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800/80 border border-slate-700/80 text-slate-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                              Closed
                            </span>
                          )}

                          {/* Exit Reason if available */}
                          {primaryEx?.exit_reason && (
                            <span className="text-[10px] text-slate-400 font-mono truncate max-w-[120px]">
                              {primaryEx.exit_reason}
                            </span>
                          )}

                          {/* 2h Audit Badge if present */}
                          {auditBadge && (
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9px] font-mono font-bold border ${
                                auditBadge.level === 'danger'
                                  ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                                  : auditBadge.level === 'success'
                                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                                  : 'bg-blue-500/15 border-blue-500/35 text-blue-300'
                              }`}
                            >
                              <Sparkles className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate max-w-[105px]">{auditBadge.text}</span>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 8. Media Attachments Count */}
                      <td className="py-2.5 px-2 text-center whitespace-nowrap">
                        {item.attachments_count > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg subtle-glass text-[11px] text-blue-300 font-mono font-medium border border-blue-500/25">
                            <ImageIcon className="w-3 h-3 text-[#38BDF8]" />
                            {item.attachments_count}
                          </span>
                        ) : (
                          <span className="text-slate-500 font-mono text-xs">—</span>
                        )}
                      </td>

                      {/* 9. Action Buttons (Compact & always visible) */}
                      <td
                        className="py-2.5 px-2.5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          {hasOpen && (
                            <button
                              type="button"
                              data-testid={`quick-close-btn-${item.idea_id}`}
                              onClick={() =>
                                onQuickClose(item.idea_id, execs[0]?.id || item.execution_id)
                              }
                              className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-[#10D6A0] border border-emerald-500/30 text-[11px] font-bold transition cursor-pointer"
                              title="Close Trade (Quick Close)"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#10D6A0]" />
                              <span className="hidden xl:inline">Close</span>
                            </button>
                          )}
                          <button
                            type="button"
                            data-testid={`view-details-btn-${item.idea_id}`}
                            onClick={() => onOpenTradeDetail(item.idea_id)}
                            className="flex items-center gap-1 px-2 py-1 rounded-xl subtle-glass text-slate-300 hover:text-white border border-slate-700/60 hover:border-blue-400/50 transition cursor-pointer text-[11px] font-medium"
                            title="Переглянути деталі угоди"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#38BDF8]" />
                            <span className="hidden 2xl:inline">View</span>
                          </button>
                          <button
                            type="button"
                            data-testid={`edit-trade-btn-${item.idea_id}`}
                            onClick={() => onEditTrade(item.idea_id)}
                            className="flex items-center gap-1 px-2 py-1 rounded-xl subtle-glass text-slate-300 hover:text-white border border-slate-700/60 hover:border-blue-400/50 transition cursor-pointer text-[11px] font-medium"
                            title="Редагувати угоду та відкрити графік"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-slate-300" />
                            <span className="hidden xl:inline">Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (
                                confirm(`Видалити ідею #${item.idea_id} (${item.instrument})?`)
                              ) {
                                onDeleteTrade(item.idea_id);
                              }
                            }}
                            className="p-1.5 rounded-xl subtle-glass text-slate-400 hover:text-rose-400 border border-slate-700/60 hover:border-rose-500/40 hover:bg-rose-500/10 transition cursor-pointer"
                            title="Видалити угоду"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Expandable Nested Executions Row */}
                    {isExpanded && (
                      <tr className="border-b border-slate-700/60">
                        <td colSpan={9} className="p-0">
                          <div className="space-y-2 pb-3">
                            <MidnightExecutionSubTable
                              ideaId={item.idea_id}
                              executions={execs}
                              accounts={accounts}
                              onOpenTradeDetail={onOpenTradeDetail}
                              onEditTrade={onEditTrade}
                              onQuickCloseExecution={(id, exId) => onQuickClose(id, exId)}
                            />

                            {/* Macro Post-Exit Note (Trading Idea Conclusion) */}
                            {item.post_exit_note && item.post_exit_note.trim() && (
                              <div
                                data-testid={`midnight-journal-post-exit-note-${item.idea_id}`}
                                className="mx-4 sm:mx-6 p-3 rounded-xl subtle-glass border border-slate-700/60 text-xs space-y-1.5"
                              >
                                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#38BDF8]">
                                  <FileText className="w-3.5 h-3.5 text-[#38BDF8]" />
                                  <span>Висновок по ідеї (Post-Exit Note)</span>
                                </div>
                                <p className="text-slate-200 whitespace-pre-wrap break-words leading-relaxed text-xs">
                                  {item.post_exit_note}
                                </p>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination Footer */}
      {totalCount > limit && (
        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-700/60 text-xs text-slate-400 bg-[rgba(10,18,36,0.6)] font-mono">
          <div>
            Showing <strong className="text-white">{items.length}</strong> of{' '}
            <strong className="text-white">{totalCount}</strong> ideas
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => onPageChange(Math.max(0, offset - limit))}
              className="p-1.5 rounded-lg subtle-glass border border-slate-700/60 hover:border-blue-400/50 text-white disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span>
              Page {Math.floor(offset / limit) + 1} of {Math.ceil(totalCount / limit)}
            </span>
            <button
              type="button"
              disabled={offset + items.length >= totalCount}
              onClick={() => onPageChange(offset + limit)}
              className="p-1.5 rounded-lg subtle-glass border border-slate-700/60 hover:border-blue-400/50 text-white disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

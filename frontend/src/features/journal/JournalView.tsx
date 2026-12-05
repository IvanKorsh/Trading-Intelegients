import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { listJournal, deleteTradeIdea } from '../../api/journal';
import type { JournalItem, JournalFilterParams } from '../../api/journal';
import { fetchAccounts } from '../../api/accounts';
import type { Account } from '../../types/trade';
import { JournalFilters } from './JournalFilters';
import { TradeDetailModal } from './TradeDetailModal';
import { ImageModal } from '../../components/ImageModal';
import {
  TrendingUp,
  TrendingDown,
  Eye,
  Edit3,
  Trash2,
  Image as ImageIcon,
  Loader2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Layers,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  NotebookPen,
  FileText,
} from 'lucide-react';
import { QuickCloseModal } from './QuickCloseModal';
import { DailyNotesDrawer } from './DailyNotesDrawer';
import { formatAccountDisplayName } from '../../utils/helpers';
import { isFinancialResultInconsistent } from '../../utils/financialClassification';

interface JournalViewProps {
  onEditTrade: (ideaId: number) => void;
  onOpenNewTrade: () => void;
}

export const JournalView: React.FC<JournalViewProps> = ({ onEditTrade, onOpenNewTrade }) => {
  const { t, i18n } = useTranslation(['journal', 'common']);
  const isEn = i18n.language && i18n.language.startsWith('en');
  const [items, setItems] = useState<JournalItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [globalSummary, setGlobalSummary] = useState<any>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedDetailId, setSelectedDetailId] = useState<number | null>(null);
  const [quickCloseTarget, setQuickCloseTarget] = useState<{ ideaId: number; executionId?: number } | null>(null);
  const [modalImage, setModalImage] = useState<{
    src: string;
    alt: string;
    images?: Array<{ src: string; alt?: string; section?: string }>;
    initialIndex?: number;
  } | null>(null);
  const [expandedIdeaIds, setExpandedIdeaIds] = useState<Set<number>>(new Set());
  const [isDailyNotesDrawerOpen, setIsDailyNotesDrawerOpen] = useState(false);

  const toggleExpand = (ideaId: number, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setExpandedIdeaIds((prev) => {
      const next = new Set(prev);
      if (next.has(ideaId)) {
        next.delete(ideaId);
      } else {
        next.add(ideaId);
      }
      return next;
    });
  };

  const [filters, setFilters] = useState<JournalFilterParams>({
    limit: 20,
    offset: 0,
    sort_order: 'desc',
  });

  const loadData = async () => {
    try {
      setIsLoading(true);
      const res = await listJournal(filters);
      setItems(res.items);
      setTotalCount(res.total_count);
      setGlobalSummary(res.summary || null);
    } catch (err: any) {
      console.error('Error fetching journal:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    async function loadAccountsList() {
      try {
        const accs = await fetchAccounts();
        setAccounts(accs);
      } catch {}
    }
    loadAccountsList();
  }, []);

  useEffect(() => {
    loadData();
  }, [filters]);

  const handleDelete = async (ideaId: number) => {
    try {
      await deleteTradeIdea(ideaId);
      loadData();
    } catch (err: any) {
      alert(`Помилка видалення: ${err.message}`);
    }
  };


  const categoryBadgeColors: Record<string, string> = {
    Forex: 'bg-[#1a202c] text-[#93c5fd] border-[#2b3a4a]',
    Crypto: 'bg-[#262016] text-[#fcd34d] border-[#443818]',
    Indices: 'bg-[#221c2a] text-[#d8b4fe] border-[#3d274e]',
    Commodities: 'bg-[#262016] text-[#fef08a] border-[#4b3e1c]',
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-5 space-y-4">
      {/* Top Header Bar & Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-sm font-semibold text-[#ededed] tracking-wide flex items-center gap-2">
            Торговий журнал <span className="text-xs font-normal text-[#5a5d64]">/ Core Journal</span>
          </h1>
          <p className="text-xs text-[#8a8d93] mt-0.5">
            Збережено {totalCount} торгових ідей. Швидкий пошук, аналіз та детальний перегляд.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="daily-notes-btn"
            onClick={() => setIsDailyNotesDrawerOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#161719] hover:bg-[#1f2124] border border-[#26282c] text-[#ededed] font-medium text-xs shadow-sm transition cursor-pointer"
          >
            <NotebookPen className="w-3.5 h-3.5 text-[#38bdf8]" />
            <span>{t('journal:actions.daily_notes', 'Нотатки днів')}</span>
          </button>

          <button
            type="button"
            data-testid="new-trade-btn"
            onClick={onOpenNewTrade}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#ededed] hover:bg-white text-[#111213] font-semibold text-xs shadow-sm transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#111213]" />
            + {t('journal:actions.new_trade')}
          </button>
        </div>
      </div>

      {/* Summary Stats Strip */}
      <div className="bg-[#161719] border border-[#26282c] rounded-lg p-3 shadow-sm space-y-2">
        <div className="flex items-center justify-between text-[11px] text-[#8a8d93] pb-1 border-b border-[#26282c]">
          <span className="font-semibold uppercase tracking-wider text-[#ededed]">
            {isEn ? 'Closed Ideas Metrics (Trading Ideas)' : 'Метрики закритих ідей (Trading Ideas)'}
          </span>
          <span className="text-[10px] text-[#5a5d64]">
            {isEn ? 'Aggregated across primary execution per idea • For account metrics see Analytics' : 'Підсумок за первинним виконанням кожної ідеї • Для аналітики за рахунками див. вкладку Analytics'}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="flex flex-col">
          <span className="text-[10px] uppercase font-medium text-[#8a8d93]">{isEn ? 'Total in Journal' : 'Всього у журналі'}</span>
          <span className="text-sm font-semibold text-[#ededed] mt-0.5">
            {globalSummary ? globalSummary.total_ideas : totalCount} <span className="text-[10px] text-[#5a5d64] font-normal">({globalSummary ? globalSummary.closed_count : 0} {isEn ? 'closed' : 'закритих'})</span>
          </span>
        </div>
        <div className="flex flex-col">
          <span className="text-[10px] uppercase font-medium text-[#8a8d93]">Winrate (Win/Loss)</span>
          <span className="text-sm font-semibold text-[#34d399] mt-0.5">
            {globalSummary && globalSummary.winrate !== null ? `${globalSummary.winrate}%` : '—'}
          </span>
        </div>
        <div className="flex flex-col">
          <span className="text-[10px] uppercase font-medium text-[#8a8d93]">{isEn ? 'Expectancy (Avg R)' : 'Expectancy (середній R)'}</span>
          <span className="text-sm font-semibold text-[#ededed] mt-0.5">
            {globalSummary && globalSummary.expectancy !== null ? `${globalSummary.expectancy > 0 ? `+${globalSummary.expectancy}` : globalSummary.expectancy}R` : '—'}
          </span>
        </div>
        <div className="flex flex-col">
          <span className="text-[10px] uppercase font-medium text-[#8a8d93]">{isEn ? 'Net Realized R' : 'Сумарний Net R'}</span>
          <span
            className={`text-sm font-semibold mt-0.5 ${
              (globalSummary?.net_r || 0) > 0
                ? 'text-[#34d399]'
                : (globalSummary?.net_r || 0) < 0
                ? 'text-[#f87171]'
                : 'text-[#8a8d93]'
            }`}
          >
            {(globalSummary?.net_r || 0) > 0 ? '+' : ''}
            {globalSummary ? globalSummary.net_r : 0}R
          </span>
        </div>
        </div>
      </div>

      {/* Incomplete Data / Null R Warning in Journal */}
      {globalSummary && globalSummary.null_r_count > 0 && (
        <div className="p-2.5 rounded-md bg-[#1e1c14] border border-[#443818] flex items-center justify-between text-xs text-[#fbbf24]">
          <span>
            Увага: у <strong>{globalSummary.null_r_count}</strong> закритих угодах не вказано числовий результат (Realized R = NULL). Вони не враховані у Net R та Expectancy.
          </span>
        </div>
      )}

      {/* Filters Bar */}
      <JournalFilters
        filters={filters}
        accounts={accounts}
        onChange={(upd) => setFilters(upd)}
        onReset={() => setFilters({ limit: 20, offset: 0, sort_order: 'desc' })}
      />

      {/* Journal Table */}
      <div className="bg-[#161719] border border-[#26282c] rounded-lg overflow-hidden shadow-sm">
        {isLoading ? (
          <div className="py-16 flex items-center justify-center gap-2.5 text-[#8a8d93]">
            <Loader2 className="w-5 h-5 animate-spin text-[#8a8d93]" />
            <span className="text-xs">{t('journal:table.loading')}</span>
          </div>
        ) : items.length === 0 ? (
          <div className="py-14 text-center text-[#5a5d64] space-y-1.5">
            <Layers className="w-8 h-8 mx-auto opacity-30 text-[#8a8d93]" />
            <p className="text-xs font-semibold text-[#8a8d93]">{t('journal:table.no_trades')}</p>
            <p className="text-[11px] text-[#5a5d64]">
              {isEn ? 'Try adjusting your filters or record your first trade via Trade Editor.' : 'Спробуйте змінити фільтри або створіть свою першу угоду через Trade Editor.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#26282c] bg-[#121315] text-[10px] font-semibold text-[#8a8d93] uppercase tracking-wider">
                  <th className="py-2.5 px-3 w-8 text-center"></th>
                  <th className="py-2.5 px-3 whitespace-nowrap">{t('journal:table.col_date')}</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">{t('journal:table.col_symbol')}</th>
                  <th className="py-2.5 px-3 min-w-[180px] max-w-[320px]">{t('journal:table.col_strategy')} / {t('journal:table.col_direction')}</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Executions</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Media</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">{t('journal:table.col_actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#26282c]">
                {items.map((item) => {
                  const execs = item.executions && item.executions.length > 0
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
                        },
                      ];

                  const isExpanded = expandedIdeaIds.has(item.idea_id);

                  // Determine unique directions
                  const directions = Array.from(new Set(execs.map((e) => e.direction)));
                  const directionLabel = directions.length > 1 ? 'Mixed' : directions[0] || 'Long';

                  // Determine idea status lifecycle:
                  const hasOpen = execs.some((e) => e.result === 'Open');
                  const hasUnspecified = execs.some((e) => e.result === 'Unspecified');
                  const isAllMissed = execs.length > 0 && execs.every((e) => e.result === 'Missed');
                  const isPlanned = execs.length === 0 && item.status !== 'missed';
                  const isMissed = item.status === 'missed' || isAllMissed;
                  const isInProgress = !isMissed && !isPlanned && (hasOpen || item.status === 'in_progress');
                  const isUnspecified = !isMissed && !isPlanned && !hasOpen && (hasUnspecified || item.status === 'unspecified');

                  // Subtle Row Tinting:
                  // Priority:
                  // 1. Any execution Open -> subtle Blue
                  // 2. Net Realized R > 0 (or all Win) -> subtle Green
                  // 3. Net Realized R < 0 (or all Lose) -> subtle Red
                  // 4. BE (0R) / Planned / Unspecified -> Neutral standard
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
                    rowTintClass = isExpanded ? 'bg-blue-500/[0.09]' : 'bg-blue-500/[0.05] hover:bg-blue-500/[0.09]';
                    chevronBorderClass = 'border-l-2 border-l-blue-500/70';
                  } else if (
                    (hasNumericR && netR > 0) ||
                    (execs.length > 0 && execs.every((e) => e.result === 'Win'))
                  ) {
                    rowTintClass = isExpanded ? 'bg-emerald-500/[0.09]' : 'bg-emerald-500/[0.05] hover:bg-emerald-500/[0.09]';
                    chevronBorderClass = 'border-l-2 border-l-emerald-500/70';
                  } else if (
                    (hasNumericR && netR < 0) ||
                    (execs.length > 0 && execs.every((e) => e.result === 'Lose'))
                  ) {
                    rowTintClass = isExpanded ? 'bg-rose-500/[0.09]' : 'bg-rose-500/[0.05] hover:bg-rose-500/[0.09]';
                    chevronBorderClass = 'border-l-2 border-l-rose-500/70';
                  } else {
                    rowTintClass = isExpanded ? 'bg-[#18191c]' : 'hover:bg-[#1c1d20]/70';
                    chevronBorderClass = 'border-l-2 border-l-transparent';
                  }

                  return (
                    <React.Fragment key={item.idea_id}>
                      {/* Trading Idea Main Row */}
                      <tr
                        data-testid={`journal-idea-row-${item.idea_id}`}
                        className={`transition group cursor-pointer ${rowTintClass}`}
                        onClick={() => setSelectedDetailId(item.idea_id)}
                      >
                        {/* Expand Chevron Toggle */}
                        <td
                          className={`py-2.5 px-3 text-center whitespace-nowrap ${chevronBorderClass}`}
                          onClick={(e) => toggleExpand(item.idea_id, e)}
                        >
                          <button
                            type="button"
                            aria-label={`Toggle idea #${item.idea_id}`}
                            onClick={(e) => toggleExpand(item.idea_id, e)}
                            className={`p-1 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#26282c] transition transform ${
                              isExpanded ? 'rotate-180 text-[#ededed]' : ''
                            }`}
                          >
                            <ChevronDown className="w-4 h-4" />
                          </button>
                        </td>

                        {/* Date / Time */}
                        <td className="py-2.5 px-3 font-medium text-[#ededed] whitespace-nowrap">
                          <div>{item.entry_date}</div>
                          <div className="text-[10px] text-[#5a5d64] flex items-center gap-1">
                            {item.entry_time && <span>{item.entry_time.slice(0, 5)}</span>}
                            {item.trading_session && (
                              <span className="text-[#8a8d93] font-medium">• {item.trading_session}</span>
                            )}
                          </div>
                        </td>

                        {/* Instrument & Category */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-semibold text-[#ededed] text-sm">
                            {item.instrument}
                          </div>
                          <span
                            className={`text-[10px] px-1.5 py-0.2 rounded border font-medium ${
                              categoryBadgeColors[item.instrument_category] || 'text-[#8a8d93]'
                            }`}
                          >
                            {item.instrument_category}
                          </span>
                        </td>

                        {/* Strategy / Setup & Direction */}
                        <td className="py-2.5 px-3 min-w-[180px] max-w-[320px] align-top">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border shrink-0 ${
                                directionLabel === 'Mixed'
                                  ? 'bg-[#1c1d20] border-[#26282c] text-[#8a8d93]'
                                  : directionLabel === 'Long'
                                  ? 'bg-[#162319] border-[#284932] text-[#34d399]'
                                  : 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                              }`}
                            >
                              {directionLabel === 'Long' ? (
                                <TrendingUp className="w-3 h-3" />
                              ) : directionLabel === 'Short' ? (
                                <TrendingDown className="w-3 h-3" />
                              ) : (
                                <Layers className="w-3 h-3" />
                              )}
                              {directionLabel}
                            </span>
                            {item.strategy_name && (
                              <span className="text-xs font-semibold text-[#ededed] truncate max-w-[160px]" title={item.strategy_name}>
                                {item.strategy_name}
                              </span>
                            )}
                            {item.strategy_version && (
                              <span className="text-xs font-medium text-[#8a8d93] truncate max-w-[140px]" title={item.strategy_version}>
                                {item.strategy_version}
                              </span>
                            )}
                          </div>
                          {item.title && (
                            <div className="mt-1 max-w-[300px]">
                              <p
                                className="text-[11px] text-[#8a8d93] leading-snug line-clamp-2 break-words break-all"
                                title={item.title}
                              >
                                {item.title}
                              </p>
                            </div>
                          )}
                        </td>

                        {/* Executions count */}
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => toggleExpand(item.idea_id, e)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#121315] border border-[#26282c] hover:border-[#3e4147] text-[11px] text-[#8a8d93] font-medium transition"
                            title="Натисніть для перегляду виконань"
                          >
                            <Layers className="w-3 h-3 text-[#8a8d93]" />
                            <span>{execs.length} {execs.length === 1 ? 'exec' : 'execs'}</span>
                          </button>
                        </td>

                        {/* Idea Status Badge */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {isMissed ? (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-[#241a12] border border-[#3d2b1b] text-[#fbbf24]">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#d97706]"></span>
                              Missed
                            </span>
                          ) : isPlanned ? (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-[#131b26] border border-[#1d2d42] text-[#93c5fd]">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#3b82f6]"></span>
                              Planned
                            </span>
                          ) : isInProgress ? (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-[#131b26] border border-[#1d2d42] text-[#7dd3fc]">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8] animate-pulse"></span>
                                In Progress
                              </span>
                              {execs.filter(e => e.result !== 'Open').map((ex, idx) => (
                                <span
                                  key={ex.id || idx}
                                  className={`px-1.5 py-0.2 rounded text-[10px] font-medium border ${
                                    ex.result === 'Win'
                                      ? 'bg-[#162319] border-[#284932] text-[#34d399]'
                                      : ex.result === 'Lose'
                                      ? 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                                      : ex.result === 'BE'
                                      ? 'bg-[#1e1c14] border-[#443818] text-[#fbbf24]'
                                      : 'bg-[#121315] border-[#26282c] text-[#8a8d93]'
                                  }`}
                                  title={ex.realized_r !== null && ex.realized_r !== undefined ? `${ex.realized_r > 0 ? '+' : ''}${ex.realized_r}R ${ex.result}` : ex.result}
                                >
                                  {ex.realized_r !== null && ex.realized_r !== undefined
                                    ? `${ex.realized_r > 0 ? '+' : ''}${ex.realized_r}R ${ex.result}`
                                    : ex.result}
                                </span>
                              ))}
                            </div>
                          ) : isUnspecified ? (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-[#1e1c14] border border-[#443818] text-[#fbbf24]">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#f59e0b]"></span>
                                {isEn ? 'Incomplete' : 'Не завершено'}
                              </span>
                              {execs.map((ex, idx) => (
                                <span
                                  key={ex.id || idx}
                                  className={`px-1.5 py-0.2 rounded text-[10px] font-medium border ${
                                    ex.result === 'Win'
                                      ? 'bg-[#162319] border-[#284932] text-[#34d399]'
                                      : ex.result === 'Lose'
                                      ? 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                                      : ex.result === 'BE'
                                      ? 'bg-[#1e1c14] border-[#443818] text-[#fbbf24]'
                                      : 'bg-[#121315] border-[#26282c] text-[#8a8d93]'
                                  }`}
                                  title={ex.realized_r !== null && ex.realized_r !== undefined ? `${ex.realized_r > 0 ? '+' : ''}${ex.realized_r}R ${ex.result}` : ex.result}
                                >
                                  {ex.realized_r !== null && ex.realized_r !== undefined
                                    ? `${ex.realized_r > 0 ? '+' : ''}${ex.realized_r}R ${ex.result}`
                                    : ex.result}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-[#1c1d20] border border-[#2d3036] text-[#9ca3af]">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#6b7280]"></span>
                                Closed
                              </span>
                              {execs.length === 1 ? (
                                <span
                                  className={`px-1.5 py-0.2 rounded text-[10px] font-medium border ${
                                    execs[0].result === 'Win'
                                      ? 'bg-[#162319] border-[#284932] text-[#34d399]'
                                      : execs[0].result === 'Lose'
                                      ? 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                                      : execs[0].result === 'BE'
                                      ? 'bg-[#1e1c14] border-[#443818] text-[#fbbf24]'
                                      : 'bg-[#121315] border-[#26282c] text-[#8a8d93]'
                                  }`}
                                >
                                  {execs[0].realized_r !== null && execs[0].realized_r !== undefined
                                    ? `${execs[0].realized_r > 0 ? '+' : ''}${execs[0].realized_r}R ${execs[0].result}`
                                    : execs[0].result}
                                </span>
                              ) : execs.length > 1 ? (
                                <div className="flex items-center gap-1">
                                  {execs.map((ex, idx) => (
                                    <span
                                      key={ex.id || idx}
                                      className={`px-1.5 py-0.2 rounded text-[10px] font-medium border ${
                                        ex.result === 'Win'
                                          ? 'bg-[#162319] border-[#284932] text-[#34d399]'
                                          : ex.result === 'Lose'
                                          ? 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                                          : ex.result === 'BE'
                                          ? 'bg-[#1e1c14] border-[#443818] text-[#fbbf24]'
                                          : 'bg-[#121315] border-[#26282c] text-[#8a8d93]'
                                      }`}
                                      title={ex.realized_r !== null && ex.realized_r !== undefined ? `${ex.realized_r > 0 ? '+' : ''}${ex.realized_r}R ${ex.result}` : ex.result}
                                    >
                                      {ex.realized_r !== null && ex.realized_r !== undefined
                                        ? `${ex.realized_r > 0 ? '+' : ''}${ex.realized_r}R ${ex.result}`
                                        : ex.result}
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          )}
                        </td>

                        {/* Media count */}
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          {item.attachments_count > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#121315] border border-[#26282c] text-[11px] text-[#8a8d93] font-medium">
                              <ImageIcon className="w-3 h-3 text-[#8a8d93]" />
                              {item.attachments_count}
                            </span>
                          ) : (
                            <span className="text-[#5a5d64]">—</span>
                          )}
                        </td>

                        {/* Actions */}
                        <td
                          className="py-2.5 px-3 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center justify-end gap-1">
                            {hasOpen && (
                              <button
                                type="button"
                                data-testid={`quick-close-btn-${item.idea_id}`}
                                onClick={() => setQuickCloseTarget({ ideaId: item.idea_id, executionId: execs[0]?.id || item.execution_id })}
                                className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#162319] hover:bg-[#1e2c22] text-[#34d399] border border-[#284932] text-[10px] font-medium transition mr-1"
                                title="Швидке закриття (Close Trade)"
                              >
                                <CheckCircle2 className="w-3 h-3 text-[#34d399]" />
                                Close Trade
                              </button>
                            )}
                            <button
                              type="button"
                              data-testid={`view-details-btn-${item.idea_id}`}
                              onClick={() => setSelectedDetailId(item.idea_id)}
                              className="p-1.5 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#26282c] transition"
                              title="Переглянути деталі"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              data-testid={`edit-trade-btn-${item.idea_id}`}
                              onClick={() => onEditTrade(item.idea_id)}
                              className="p-1.5 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#26282c] transition"
                              title="Редагувати ідею"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (confirm(`Видалити угоду #${item.idea_id} (${item.instrument})?`)) {
                                  handleDelete(item.idea_id);
                                }
                              }}
                              className="p-1.5 rounded text-[#8a8d93] hover:text-[#f87171] hover:bg-[#281719] transition"
                              title="Видалити ідею"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Nested Executions Panel */}
                      {isExpanded && (
                        <tr className="bg-[#121315]/80 border-b border-[#26282c]">
                          <td colSpan={8} className="p-0">
                            <div className="py-3 px-4 pl-10 bg-[#121315] border-l-2 border-[#3e4147] space-y-3">
                              {/* Full Setup Context & Notes Card */}
                              {item.title && (
                                <div className="p-3 rounded-lg bg-[#161719] border border-[#26282c] text-xs">
                                  <div className="flex items-center justify-between text-[10px] uppercase font-semibold text-[#8a8d93] mb-1">
                                    <span>{isEn ? 'Setup Context & Notes' : 'Контекст сетапу та коментар'}</span>
                                    <span className="text-[10px] text-[#5a5d64] normal-case">{item.title.length} {isEn ? 'chars' : 'симв.'}</span>
                                  </div>
                                  <p className="text-[#ededed] whitespace-pre-wrap break-words leading-relaxed text-xs">
                                    {item.title}
                                  </p>
                                </div>
                              )}

                              <div className="text-[11px] font-semibold text-[#8a8d93] flex items-center justify-between">
                                <span className="flex items-center gap-1.5">
                                  <Layers className="w-3.5 h-3.5 text-[#8a8d93]" />
                                  Виконання ідеї #{item.idea_id} ({execs.length})
                                </span>
                                <span className="text-[10px] text-[#5a5d64] font-normal">
                                  Кожне виконання належить окремому рахунку та має власний фінансовий результат
                                </span>
                              </div>

                              <div className="overflow-x-auto rounded border border-[#26282c] bg-[#161719]">
                                <table className="w-full text-left text-xs">
                                  <thead>
                                    <tr className="border-b border-[#26282c] text-[10px] uppercase font-semibold text-[#8a8d93] bg-[#121315]">
                                      <th className="py-2 px-3 whitespace-nowrap">#</th>
                                      <th className="py-2 px-3 whitespace-nowrap">Рахунок</th>
                                      <th className="py-2 px-3 whitespace-nowrap">Напрямок</th>
                                      <th className="py-2 px-3 whitespace-nowrap">Ризик %</th>
                                      <th className="py-2 px-3 whitespace-nowrap">Plan RR</th>
                                      <th className="py-2 px-3 whitespace-nowrap">Realized R</th>
                                      <th className="py-2 px-3 whitespace-nowrap">PnL %</th>
                                      <th className="py-2 px-3 whitespace-nowrap">Результат</th>
                                      <th className="py-2 px-3 min-w-[140px] max-w-[260px]">Exit Reason / {isEn ? 'Notes' : 'Примітка'}</th>
                                      <th className="py-2 px-3 whitespace-nowrap">Exit Date</th>
                                      <th className="py-2 px-3 text-right whitespace-nowrap">Дії</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[#26282c]">
                                    {execs.map((ex, idx) => {
                                      // Check for financial inconsistency
                                      const isAnomaly = ex.is_inconsistent ?? isFinancialResultInconsistent(ex.realized_r, ex.result);

                                      const matchedAcc =
                                        accounts.find((a) => a.id === ex.account_id) ||
                                        accounts.find((a) => a.name === ex.account_name);
                                      const displayName = matchedAcc
                                        ? formatAccountDisplayName(matchedAcc, accounts)
                                        : ex.account_name;

                                      return (
                                        <tr
                                          key={ex.id || idx}
                                          data-testid={`execution-row-${ex.id}`}
                                          className="hover:bg-[#1c1d20]/50 transition text-[11px]"
                                        >
                                          {/* Index */}
                                          <td className="py-2 px-3 text-[#5a5d64] font-mono text-[10px] whitespace-nowrap">
                                            #{ex.id}
                                          </td>

                                          {/* Account */}
                                          <td className="py-2 px-3 font-medium text-[#ededed] whitespace-nowrap">
                                            {displayName}
                                          </td>

                                          {/* Direction */}
                                          <td className="py-2 px-3 whitespace-nowrap">
                                            <span
                                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                                ex.direction === 'Long'
                                                  ? 'bg-[#162319] border-[#284932] text-[#34d399]'
                                                  : 'bg-[#281719] border-[#4d2729] text-[#f87171]'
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

                                          {/* Risk % */}
                                          <td className="py-2 px-3 font-medium text-[#fbbf24] whitespace-nowrap">
                                            {ex.actual_risk_pct}%
                                          </td>

                                          {/* Planned RR */}
                                          <td className="py-2 px-3 text-[#8a8d93] whitespace-nowrap">
                                            {ex.planned_rr ? `1:${ex.planned_rr} RR` : '—'}
                                          </td>

                                          {/* Realized R */}
                                          <td className="py-2 px-3 whitespace-nowrap">
                                            {ex.realized_r !== null && ex.realized_r !== undefined ? (
                                              <span
                                                className={`font-semibold ${
                                                  ex.realized_r > 0
                                                    ? 'text-[#34d399]'
                                                    : ex.realized_r < 0
                                                    ? 'text-[#f87171]'
                                                    : 'text-[#fbbf24]'
                                                }`}
                                              >
                                                {ex.realized_r > 0 ? '+' : ''}{ex.realized_r}R
                                              </span>
                                            ) : (
                                              <span className="text-[#5a5d64]">—</span>
                                            )}
                                          </td>

                                          {/* PnL % */}
                                          <td className="py-2 px-3 whitespace-nowrap">
                                            {ex.calculated_pnl_pct !== null && ex.calculated_pnl_pct !== undefined ? (
                                              <span
                                                className={`font-medium ${
                                                  ex.calculated_pnl_pct > 0
                                                    ? 'text-[#34d399]'
                                                    : ex.calculated_pnl_pct < 0
                                                    ? 'text-[#f87171]'
                                                    : 'text-[#8a8d93]'
                                                }`}
                                              >
                                                {ex.calculated_pnl_pct > 0 ? '+' : ''}{ex.calculated_pnl_pct}%
                                              </span>
                                            ) : (
                                              <span className="text-[#5a5d64]">—</span>
                                            )}
                                          </td>

                                          {/* Result Badge & Anomaly */}
                                          <td className="py-2 px-3 whitespace-nowrap">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              <span
                                                className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                                                  ex.result === 'Win'
                                                    ? 'bg-[#162319] border-[#284932] text-[#34d399]'
                                                    : ex.result === 'Lose'
                                                    ? 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                                                    : ex.result === 'BE'
                                                    ? 'bg-[#1e1c14] border-[#443818] text-[#fbbf24]'
                                                    : ex.result === 'Open'
                                                    ? 'bg-[#121315] border-[#26282c] text-[#8a8d93]'
                                                    : 'bg-[#121315] border-[#26282c] text-[#5a5d64]'
                                                }`}
                                              >
                                                {ex.result}
                                              </span>
                                              {isAnomaly && (
                                                <span
                                                  data-testid={`anomaly-badge-${ex.id}`}
                                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#1e1c14] text-[#fbbf24] border border-[#443818] text-[9px] font-medium"
                                                  title="Фінансовий результат суперечить Realized R. Потребує перевірки!"
                                                >
                                                  <AlertTriangle className="w-2.5 h-2.5 text-[#fbbf24]" />
                                                  Потребує перевірки
                                                </span>
                                              )}
                                            </div>
                                          </td>

                                          {/* Exit Reason & Management Comment */}
                                          <td className="py-2 px-3 text-[#8a8d93] min-w-[140px] max-w-[260px] align-top">
                                            {ex.exit_reason && (
                                              <span className="inline-block px-1.5 py-0.5 rounded bg-[#121315] border border-[#26282c] text-[10px] text-[#8a8d93] mb-0.5 font-medium">
                                                {ex.exit_reason}
                                              </span>
                                            )}
                                            {ex.management_comment && (
                                              <div className="text-[10px] text-[#8a8d93] leading-snug break-words break-all line-clamp-2 mt-0.5" title={ex.management_comment}>
                                                <span className="text-[#5a5d64] font-medium">{isEn ? 'Note: ' : 'Коментар: '}</span>
                                                {ex.management_comment}
                                              </div>
                                            )}
                                            {!ex.exit_reason && !ex.management_comment && (
                                              <span className="text-[#5a5d64]">—</span>
                                            )}
                                          </td>

                                          {/* Exit Date */}
                                          <td className="py-2 px-3 text-[#8a8d93] whitespace-nowrap">
                                            {ex.exit_date ? (
                                              <span>{ex.exit_date}</span>
                                            ) : (
                                              <span className="text-[#5a5d64]">—</span>
                                            )}
                                          </td>

                                          {/* Actions for Execution */}
                                          <td className="py-2 px-3 text-right whitespace-nowrap">
                                            <div className="flex items-center justify-end gap-1">
                                              {ex.result === 'Open' && (
                                                <button
                                                  type="button"
                                                  data-testid={`quick-close-btn-${ex.id}`}
                                                  onClick={() => setQuickCloseTarget({ ideaId: item.idea_id, executionId: ex.id })}
                                                  className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#162319] hover:bg-[#1e2c22] text-[#34d399] border border-[#284932] text-[10px] font-medium transition"
                                                  title="Швидке закриття цього виконання"
                                                >
                                                  <CheckCircle2 className="w-3 h-3 text-[#34d399]" />
                                                  Close Trade
                                                </button>
                                              )}
                                              <button
                                                type="button"
                                                onClick={() => setSelectedDetailId(item.idea_id)}
                                                className="p-1 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#26282c] transition"
                                                title="Деталі ідеї"
                                              >
                                                <Eye className="w-3.5 h-3.5" />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => onEditTrade(item.idea_id)}
                                                className="p-1 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#26282c] transition"
                                                title="Редагувати ідею"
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

                              {/* Macro Post-Exit Note (Trading Idea Conclusion) */}
                              {item.post_exit_note && item.post_exit_note.trim() && (
                                <div
                                  data-testid={`journal-post-exit-note-${item.idea_id}`}
                                  className="p-3 rounded-lg bg-[#141d2b] border border-[#1e344d] text-xs space-y-1.5"
                                >
                                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#93c5fd]">
                                    <FileText className="w-3.5 h-3.5 text-[#38bdf8]" />
                                    <span>{isEn ? 'Idea Conclusion (Post-Exit Note)' : 'Висновок по ідеї (Post-Exit Note)'}</span>
                                  </div>
                                  <p className="text-[#e2e8f0] whitespace-pre-wrap break-words leading-relaxed text-xs">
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

        {/* Pagination Bar */}
        {totalCount > (filters.limit || 20) && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-[#26282c] text-xs text-[#8a8d93] bg-[#121315]">
            <div>
              {t('journal:pagination.shown_info', { from: (filters.offset || 0) + 1, to: Math.min((filters.offset || 0) + items.length, totalCount), total: totalCount })}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="pagination-prev-btn"
                aria-label="Попередня сторінка"
                disabled={(filters.offset || 0) === 0}
                onClick={() =>
                  setFilters({
                    ...filters,
                    offset: Math.max(0, (filters.offset || 0) - (filters.limit || 20)),
                  })
                }
                className="p-1.5 rounded border border-[#26282c] hover:bg-[#1c1d20] text-[#ededed] disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                data-testid="pagination-next-btn"
                aria-label="Наступна сторінка"
                disabled={(filters.offset || 0) + items.length >= totalCount}
                onClick={() =>
                  setFilters({
                    ...filters,
                    offset: (filters.offset || 0) + (filters.limit || 20),
                  })
                }
                className="p-1.5 rounded border border-[#26282c] hover:bg-[#1c1d20] text-[#ededed] disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Trade Detail Modal */}
      <TradeDetailModal
        ideaId={selectedDetailId}
        onClose={() => setSelectedDetailId(null)}
        onEdit={(id) => onEditTrade(id)}
        onDelete={(id) => handleDelete(id)}
        onQuickClose={(id, exId) => setQuickCloseTarget({ ideaId: id, executionId: exId })}
        onImageClick={(src, alt, gallery, idx) => setModalImage({ src, alt, images: gallery, initialIndex: idx })}
      />

      {/* Quick Close Modal */}
      <QuickCloseModal
        isOpen={!!quickCloseTarget}
        ideaId={quickCloseTarget?.ideaId || null}
        initialExecutionId={quickCloseTarget?.executionId || null}
        onClose={() => setQuickCloseTarget(null)}
        onSuccess={() => {
          setQuickCloseTarget(null);
          loadData();
        }}
        onImageClick={(src, alt) => setModalImage({ src, alt })}
      />

      {/* Full-screen Image Modal */}
      <ImageModal
        src={modalImage?.src || null}
        alt={modalImage?.alt}
        images={modalImage?.images}
        initialIndex={modalImage?.initialIndex}
        onClose={() => setModalImage(null)}
      />

      {/* Daily Notes Drawer */}
      <DailyNotesDrawer
        isOpen={isDailyNotesDrawerOpen}
        onClose={() => setIsDailyNotesDrawerOpen(false)}
        onTradeClick={(id) => setSelectedDetailId(id)}
      />
    </div>
  );
};

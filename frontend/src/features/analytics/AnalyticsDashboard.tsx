import React, { useEffect, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  AnalyticsOverviewResponse,
  AnalyticsPerformanceResponse,
  AnalyticsCalendarResponse,
  AnalyticsBreakdownsResponse,
  AnalyticsFilterParams,
} from '../../api/analytics';
import {
  fetchAnalyticsOverview,
  fetchAnalyticsPerformance,
  fetchAnalyticsCalendar,
  fetchAnalyticsBreakdowns,
} from '../../api/analytics';
import { fetchAccounts } from '../../api/accounts';
import type { Account } from '../../types/trade';
import { KpiCard } from './components/KpiCard';
import { AnalyticsFilters } from './components/AnalyticsFilters';
import { PerformanceChart } from './components/PerformanceChart';
import { DailyCalendar } from './components/DailyCalendar';
import { MonthlyPerformance } from './components/MonthlyPerformance';
import { PostExitAuditSummaryCard } from './components/PostExitAuditSummaryCard';
import {
  AlertTriangle,
  AlertCircle,
  Info,
  Loader2,
  Compass,
  LayoutDashboard,
  LineChart,
  Layers,
  Target,
  CreditCard,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import { ExplorerPerformanceTab } from './explorer/ExplorerPerformanceTab';
import { ExplorerMarketsTab } from './explorer/ExplorerMarketsTab';
import { ExplorerStrategiesTab } from './explorer/ExplorerStrategiesTab';
import { ExplorerTimeTab } from './explorer/ExplorerTimeTab';
import { ExplorerRiskTab } from './explorer/ExplorerRiskTab';
import { ExplorerAccountsTab } from './explorer/ExplorerAccountsTab';
import { HistoricalDataNoticeModal } from './components/HistoricalDataNoticeModal';
import { DataIssuesModal } from './components/DataIssuesModal';
import { getStoredTradeSource, setStoredTradeSource } from '../../components/common/TradeSourceFilter';

interface AnalyticsDashboardProps {
  onOpenTradeInJournal?: (ideaId: number) => void;
}

export const AnalyticsDashboard: React.FC<AnalyticsDashboardProps> = ({
  onOpenTradeInJournal,
}) => {
  const { t } = useTranslation(['analytics', 'common']);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [filters, setFilters] = useState<AnalyticsFilterParams>({
    trade_source: getStoredTradeSource(),
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Analytics responses
  const [overview, setOverview] = useState<AnalyticsOverviewResponse | null>(null);
  const [performance, setPerformance] = useState<AnalyticsPerformanceResponse | null>(null);
  const [calendar, setCalendar] = useState<AnalyticsCalendarResponse | null>(null);
  const [breakdowns, setBreakdowns] = useState<AnalyticsBreakdownsResponse | null>(null);

  // Calendar Year & Month
  const today = new Date();
  const [calYear, setCalYear] = useState<number>(today.getFullYear());
  const [calMonth, setCalMonth] = useState<number>(today.getMonth() + 1);

  // Active view: Overview | Performance | Markets | Strategies | Time | Risk | Progress | Accounts
  const [activeSubView, setActiveSubView] = useState<
    | 'overview'
    | 'explorer-performance'
    | 'explorer-markets'
    | 'explorer-strategies'
    | 'explorer-time'
    | 'explorer-risk'
    | 'explorer-progress'
    | 'explorer-accounts'
  >('overview');

  // Modal for historical data & date methodology notice
  const [isHistoricalModalOpen, setIsHistoricalModalOpen] = useState(false);
  // Modal for actionable data quality issues
  const [isDataIssuesOpen, setIsDataIssuesOpen] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Load accounts
  const refreshAccounts = async () => {
    try {
      const accList = await fetchAccounts();
      setAccounts(accList);
      // Also refresh breakdowns so that new accounts appear in Explorer
      const bkData = await fetchAnalyticsBreakdowns(filters);
      setBreakdowns(bkData);
    } catch (err: any) {
      console.error('Failed to load accounts:', err);
    }
  };

  useEffect(() => {
    async function init() {
      try {
        const accList = await fetchAccounts();
        setAccounts(accList);
      } catch (err: any) {
        console.error('Failed to load accounts:', err);
      }
    }
    init();
  }, []);

  // Fetch all analytics datasets on filter/calendar change
  useEffect(() => {
    let isCancelled = false;

    async function loadAnalytics() {
      setIsLoading(true);
      setError(null);
      try {
        const [ovData, pfData, calData, bkData] = await Promise.all([
          fetchAnalyticsOverview(filters),
          fetchAnalyticsPerformance(filters),
          fetchAnalyticsCalendar(calYear, calMonth, filters),
          fetchAnalyticsBreakdowns(filters),
        ]);

        if (!isCancelled) {
          setOverview(ovData);
          setPerformance(pfData);
          setCalendar(calData);
          setBreakdowns(bkData);
        }
      } catch (err: any) {
        if (!isCancelled) {
          setError(err?.message || 'Не вдалося завантажити аналітичні дані');
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    loadAnalytics();

    return () => {
      isCancelled = true;
    };
  }, [filters, calYear, calMonth, refreshTrigger]);

  const handleCalendarMonthChange = (year: number, month: number) => {
    setCalYear(year);
    setCalMonth(month);
  };

  const handleMonthCardClick = (year: number, month: number) => {
    setCalYear(year);
    setCalMonth(month);
  };

  if (isLoading && !overview) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-[#8a8d93]">
        <Loader2 className="w-7 h-7 animate-spin text-[#8a8d93] mb-3" />
        <span className="text-xs font-medium tracking-wide">Розрахунок аналітичних показників...</span>
      </div>
    );
  }

  if (error && !overview) {
    return (
      <div className="max-w-4xl mx-auto p-6 bg-[#281719] border border-[#4d2729] rounded-xl text-center text-[#f87171] mt-8">
        <AlertTriangle className="w-8 h-8 text-[#f87171] mx-auto mb-3" />
        <h3 className="text-sm font-semibold text-[#ededed] mb-1">Помилка завантаження Analytics</h3>
        <p className="text-xs text-[#f87171] mb-4">{error}</p>
        <button
          type="button"
          onClick={() => setFilters({ ...filters })}
          className="px-4 py-1.5 bg-[#1c1d20] hover:bg-[#26282c] text-[#ededed] rounded-md text-xs font-medium border border-[#26282c] transition"
        >
          Спробувати знову
        </button>
      </div>
    );
  }

  const core = overview?.core_metrics;
  const sample = overview?.sample_info;
  const edge = overview?.edge_concentration;
  const progress = overview?.progress_metric;

  // Formatting helpers
  const formatR = (val: number | null | undefined) => {
    if (val === null || val === undefined) return 'N/A';
    return val > 0 ? `+${val}R` : `${val}R`;
  };

  const formatPct = (val: number | null | undefined) => {
    if (val === null || val === undefined) return 'N/A';
    return `${val}%`;
  };

  const formatPf = (val: number | null | undefined, status: string | undefined) => {
    if (status === 'infinite_zero_losses') return 'MAX (0 Losses)';
    if (status === 'zero_wins') return '0.0 (0 Wins)';
    if (status === 'no_data' || val === null || val === undefined) return 'N/A';
    return String(val);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 pt-6">
      {/* 1. Internal Analytics Navigation Tabs: Overview | Performance | Markets | Strategies | Time | Risk | Accounts */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26282c] pb-3 mb-4">
        <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => setActiveSubView('overview')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
            activeSubView === 'overview'
              ? 'bg-[#ededed] text-[#111213] font-semibold shadow-sm'
              : 'text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1c1d20]'
          }`}
        >
          <LayoutDashboard className="w-3.5 h-3.5" />
          <span>{t('analytics:subnav.overview')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubView('explorer-performance')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
            activeSubView === 'explorer-performance'
              ? 'bg-[#ededed] text-[#111213] font-semibold shadow-sm'
              : 'text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1c1d20]'
          }`}
        >
          <LineChart className="w-3.5 h-3.5" />
          <span>{t('analytics:subnav.performance')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubView('explorer-markets')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
            activeSubView === 'explorer-markets'
              ? 'bg-[#ededed] text-[#111213] font-semibold shadow-sm'
              : 'text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1c1d20]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>{t('analytics:subnav.markets')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubView('explorer-strategies')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
            activeSubView === 'explorer-strategies'
              ? 'bg-[#ededed] text-[#111213] font-semibold shadow-sm'
              : 'text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1c1d20]'
          }`}
        >
          <Target className="w-3.5 h-3.5" />
          <span>{t('analytics:subnav.strategies')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubView('explorer-time')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
            activeSubView === 'explorer-time'
              ? 'bg-[#ededed] text-[#111213] font-semibold shadow-sm'
              : 'text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1c1d20]'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>{t('analytics:subnav.time')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubView('explorer-risk')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
            activeSubView === 'explorer-risk'
              ? 'bg-[#ededed] text-[#111213] font-semibold shadow-sm'
              : 'text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1c1d20]'
          }`}
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>{t('analytics:subnav.risk')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubView('explorer-accounts')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
            activeSubView === 'explorer-accounts'
              ? 'bg-[#ededed] text-[#111213] font-semibold shadow-sm'
              : 'text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1c1d20]'
          }`}
        >
          <CreditCard className="w-3.5 h-3.5" />
          <span>{t('analytics:subnav.accounts')}</span>
        </button>
        </div>
        <div className="flex items-center gap-1.5">
          {/* Actionable Data Issues Icon Button (shown only when relevant issues exist or on error) */}
          {error ? (
            <button
              type="button"
              data-testid="data-issues-btn"
              onClick={() => setIsDataIssuesOpen(true)}
              className="p-1.5 rounded-lg text-[#f87171] bg-[#1c1415] hover:bg-[#251a1c] border border-[#4d2729] transition cursor-pointer select-none flex items-center gap-1 shadow-xs"
              title={t('analytics:data_issues.btn_tooltip')}
            >
              <AlertCircle className="w-3.5 h-3.5 text-[#f87171] shrink-0" />
              <span className="text-[10px] font-mono font-bold px-1 rounded-full bg-[#3d1e20] text-[#fca5a5]">!</span>
            </button>
          ) : (sample?.undated_executions && sample.undated_executions.length > 0) ? (
            <button
              type="button"
              data-testid="data-issues-btn"
              onClick={() => setIsDataIssuesOpen(true)}
              className="p-1.5 rounded-lg text-[#fbbf24] bg-[#1a1b1e] hover:bg-[#24262b] border border-[#32353b] transition cursor-pointer select-none shadow-xs flex items-center gap-1"
              title={t('analytics:data_issues.btn_tooltip')}
            >
              <AlertCircle className="w-3.5 h-3.5 text-[#fbbf24] shrink-0" />
              <span className="text-[10px] font-mono font-semibold px-1 rounded bg-[#27292e] text-[#ededed] border border-[#3e424a]">
                {sample.undated_executions.length}
              </span>
            </button>
          ) : null}

          {/* Compact Informational 'About Data / Methodology' Icon Button */}
          <button
            type="button"
            data-testid="about-data-btn"
            onClick={() => setIsHistoricalModalOpen(true)}
            className="p-1.5 rounded-lg text-[#8a8d93] hover:text-[#38bdf8] bg-[#141517] hover:bg-[#1c1d20] border border-[#26282c] hover:border-[#38bdf8]/50 transition cursor-pointer select-none flex items-center justify-center shadow-xs"
            title={t('analytics:notice.about_data_tooltip')}
          >
            <Info className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      </div>

      {/* 2. Filter Bar */}
      <div className="mb-5">
        <AnalyticsFilters
          filters={filters}
          onChange={(newFilters) => {
            if (newFilters.trade_source && newFilters.trade_source !== filters.trade_source) {
              setStoredTradeSource(newFilters.trade_source as any);
            }
            setFilters(newFilters);
          }}
          accounts={accounts}
          isSmallSample={overview?.sample_info?.is_small_sample}
          sampleCount={overview?.sample_info?.eligible_closed_with_r}
        />
      </div>

      {/* VIEW 1: Main Overview (KPI Cards, Edge Concentration, Performance Chart, Daily Calendar, Monthly Performance) */}
      {activeSubView === 'overview' && (
        <div className="space-y-6">
          {/* Main KPI Cards Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {/* KPI 1: Net R */}
            <KpiCard
              label={t('analytics:kpi.net_r.label')}
              value={formatR(core?.net_r)}
              subValue={t('analytics:kpi.net_r.wins_losses', { wins: overview?.core_metrics.total_wins || 0, losses: overview?.core_metrics.total_losses || 0 })}
              statusColor={core?.net_r && core.net_r > 0 ? 'emerald' : core?.net_r && core.net_r < 0 ? 'rose' : 'slate'}
              formula={t('analytics:kpi.net_r.formula')}
              sampleSize={`${sample?.eligible_closed_with_r || 0} ${t('common:metrics.trades_count').toLowerCase()}`}
              badge={core?.net_r && core.net_r > 0 ? t('common:status.profitable') : core?.net_r && core.net_r < 0 ? t('common:status.losing') : t('common:status.neutral')}
            />

            {/* KPI 2: Expectancy */}
            <KpiCard
              label={t('analytics:kpi.expectancy.label')}
              value={formatR(core?.expectancy)}
              subValue={t('analytics:kpi.expectancy.sub')}
              statusColor={core?.expectancy && core.expectancy > 0 ? 'emerald' : core?.expectancy && core.expectancy < 0 ? 'rose' : 'slate'}
              formula={t('analytics:kpi.expectancy.formula')}
              sampleSize={`${sample?.eligible_closed_with_r || 0} ${t('common:metrics.trades_count').toLowerCase()}`}
            />

            {/* KPI 3: Winrate */}
            <KpiCard
              label={t('analytics:kpi.winrate.label')}
              value={formatPct(core?.winrate)}
              subValue={`${core?.total_wins || 0}W / ${(core?.total_wins || 0) + (core?.total_losses || 0)} Decided`}
              statusColor={core?.winrate && core.winrate >= 50 ? 'emerald' : core?.winrate ? 'amber' : 'slate'}
              formula={t('analytics:kpi.winrate.formula')}
              sampleSize={`${(core?.total_wins || 0) + (core?.total_losses || 0)} ${t('common:metrics.trades_count').toLowerCase()}`}
              explanation={core?.winrate === null ? 'N/A' : undefined}
            />

            {/* KPI 4: Profit Factor */}
            <KpiCard
              label={t('analytics:kpi.profit_factor.label')}
              value={formatPf(core?.profit_factor, core?.profit_factor_status)}
              subValue={t('analytics:kpi.profit_factor.sub')}
              statusColor={core?.profit_factor && core.profit_factor >= 1.5 ? 'emerald' : core?.profit_factor && core.profit_factor >= 1 ? 'amber' : 'slate'}
              formula={t('analytics:kpi.profit_factor.formula')}
              sampleSize={`${sample?.eligible_closed_with_r || 0} ${t('common:metrics.trades_count').toLowerCase()}`}
            />

            {/* KPI 5: Max Drawdown */}
            <KpiCard
              label={t('analytics:kpi.max_drawdown.label')}
              value={sample?.eligible_closed_with_r && sample.eligible_closed_with_r > 0 ? (core?.max_drawdown_formatted || '0.0R') : 'N/A'}
              subValue={core?.recovery_factor ? t('analytics:kpi.max_drawdown.recovery_factor', { val: core.recovery_factor }) : undefined}
              statusColor="rose"
              formula={t('analytics:kpi.max_drawdown.formula')}
              sampleSize={`${performance?.equity_curve.length || 0} pts`}
            />

            {/* KPI 6: BE Rate */}
            <KpiCard
              label={t('analytics:kpi.break_even_rate.label')}
              value={formatPct(core?.be_rate)}
              subValue={t('analytics:kpi.break_even_rate.sub', { count: core?.total_be || 0 })}
              statusColor="slate"
              formula={t('analytics:kpi.break_even_rate.formula')}
              sampleSize={`${sample?.eligible_closed_with_r || 0} ${t('common:metrics.trades_count').toLowerCase()}`}
            />

            {/* KPI 7: Closed Executions */}
            <KpiCard
              label={t('analytics:kpi.completed_executions.label')}
              value={sample?.closed_executions || 0}
              subValue={`Ideas: ${sample?.total_ideas || 0} | Open: ${sample?.open_executions || 0}`}
              statusColor="purple"
              formula={t('analytics:kpi.completed_executions.formula')}
              sampleSize={`${t('common:metrics.trades_count')}: ${sample?.total_executions || 0}`}
            />

            {/* KPI 8: Rolling Expectancy / Trend */}
            <KpiCard
              label={t('analytics:kpi.rolling_expectancy.label')}
              value={progress?.rolling_expectancy_20 !== null && progress?.rolling_expectancy_20 !== undefined ? `${progress.rolling_expectancy_20}R` : 'N/A (< 20)'}
              subValue={
                progress?.trend === 'improving'
                  ? t('analytics:kpi.rolling_expectancy.trend_improving')
                  : progress?.trend === 'deteriorating'
                  ? t('analytics:kpi.rolling_expectancy.trend_deteriorating')
                  : progress?.trend === 'neutral'
                  ? t('analytics:kpi.rolling_expectancy.trend_neutral')
                  : t('analytics:kpi.rolling_expectancy.insufficient_data')
              }
              statusColor={progress?.trend === 'improving' ? 'emerald' : progress?.trend === 'deteriorating' ? 'rose' : 'slate'}
              formula={t('analytics:kpi.rolling_expectancy.formula')}
              sampleSize={sample?.eligible_closed_with_r && sample.eligible_closed_with_r >= 20 ? '20' : `${sample?.eligible_closed_with_r || 0} / 20`}
              badge={progress?.trend === 'improving' ? 'Improving' : progress?.trend === 'deteriorating' ? 'Warning' : undefined}
            />
          </div>

          {/* Edge Concentration Risk Banner */}
          {edge && edge.eligible && (
            <div className="bg-[#161719] border border-[#26282c] rounded-lg p-3 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5">
                <Compass className="w-4 h-4 text-[#8a8d93] flex-shrink-0" />
                <div>
                  <span className="font-semibold text-[#ededed] uppercase tracking-wider text-[11px] mr-2">
                    Edge Concentration:
                  </span>
                  <span className="text-[#8a8d93]">
                    {edge.interpretation} (<strong>{edge.top_5_pct_wins_share}%</strong> валового прибутку в {edge.top_trades_count} топ-виконаннях).
                  </span>
                </div>
              </div>
              <span
                className={`font-semibold px-2.5 py-0.5 rounded border text-[10px] ${
                  (edge.top_5_pct_wins_share || 0) > 50
                    ? 'bg-[#281719] text-[#f87171] border-[#4d2729]'
                    : 'bg-[#162319] text-[#34d399] border-[#284932]'
                }`}
              >
                {(edge.top_5_pct_wins_share || 0) > 50 ? 'Високий ризик концентрації' : 'Збалансований край'}
              </span>
            </div>
          )}

          {/* Top Primary Analytics Row: Left ~60% Cumulative R Chart + Right ~40% Daily Results Calendar (Mini Tweak 02) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch mb-5">
            <div className="lg:col-span-7 flex flex-col">
              {performance && (
                <PerformanceChart
                  curve={performance.equity_curve}
                  maxDrawdown={performance.max_drawdown}
                  sampleInfo={performance.sample_info}
                  onTradeClick={onOpenTradeInJournal}
                />
              )}
            </div>

            <div className="lg:col-span-5 flex flex-col">
              {calendar && (
                <DailyCalendar
                  calendarData={calendar}
                  currentYear={calYear}
                  currentMonth={calMonth}
                  onChangeMonth={handleCalendarMonthChange}
                  onTradeClick={onOpenTradeInJournal}
                  activeScopeLabel={
                    (() => {
                      const parts: string[] = [];
                      if (filters.account_id) {
                        const acc = accounts.find((a) => a.id === filters.account_id);
                        parts.push(acc ? acc.name : `Account #${filters.account_id}`);
                      } else {
                        parts.push('All Accounts');
                      }
                      if (filters.trade_source === 'native') parts.push('Native');
                      else if (filters.trade_source === 'imported') parts.push('Imported');
                      else parts.push('All Sources');
                      if (filters.instrument) parts.push(filters.instrument);
                      return parts.join(' • ');
                    })()
                  }
                />
              )}
            </div>
          </div>

          {/* Secondary Analytical Row: Monthly Performance Breakdown */}
          {breakdowns && breakdowns.by_month && (
            <div className="mb-5">
              <MonthlyPerformance
                months={breakdowns.by_month}
                onMonthClick={handleMonthCardClick}
              />
            </div>
          )}

          {/* 2-Hour Post-Exit Audit Summary Card (Bad BE & Stop Quality) */}
          <PostExitAuditSummaryCard
            accountId={filters.account_id}
            instrument={filters.instrument}
            onOpenTrade={onOpenTradeInJournal}
          />
        </div>
      )}

      {/* VIEW 2: Explorer - Performance Evolution (merged with Progress) */}
      {(activeSubView === 'explorer-performance' || (activeSubView as string) === 'explorer-progress') && (
        <ExplorerPerformanceTab
          overview={overview}
          performance={performance}
          breakdowns={breakdowns}
        />
      )}

      {/* VIEW 3: Explorer - Markets & Instruments */}
      {activeSubView === 'explorer-markets' && breakdowns && (
        <ExplorerMarketsTab
          instruments={breakdowns.by_instrument}
          categories={breakdowns.by_category}
          directions={breakdowns.by_direction}
        />
      )}

      {/* VIEW 4: Explorer - Strategies & Setup Factors */}
      {activeSubView === 'explorer-strategies' && breakdowns && (
        <ExplorerStrategiesTab
          strategies={breakdowns.by_strategy}
          factors={breakdowns.by_factor}
        />
      )}

      {/* VIEW 5: Explorer - Time & Sessions */}
      {activeSubView === 'explorer-time' && breakdowns && (
        <ExplorerTimeTab
          sessions={breakdowns.by_session}
          weekdays={breakdowns.by_weekday || []}
          entryHours={breakdowns.by_entry_hour || []}
          unverifiedTimeCount={breakdowns.unverified_time_count || 0}
        />
      )}

      {/* VIEW 6: Explorer - Risk & Management */}
      {activeSubView === 'explorer-risk' && breakdowns && (
        <ExplorerRiskTab
          riskTiers={breakdowns.by_risk_tier || []}
          managementTags={breakdowns.by_management_tag}
          slBeComparison={breakdowns.sl_be_comparison}
          plannedVsRealized={breakdowns.planned_vs_realized || []}
        />
      )}

      {/* VIEW 8: Explorer - Accounts */}
      {activeSubView === 'explorer-accounts' && (
        <ExplorerAccountsTab
          accountsBreakdown={breakdowns?.by_account || []}
          accountsList={accounts}
          selectedAccountId={filters.account_id}
          isLoading={isLoading && !breakdowns}
          onSelectAccount={(accId) => setFilters((prev) => ({ ...prev, account_id: accId }))}
          onRefreshAccounts={refreshAccounts}
        />
      )}

      {/* Historical Data Methodology & Details Modal */}
      <HistoricalDataNoticeModal
        isOpen={isHistoricalModalOpen}
        onClose={() => setIsHistoricalModalOpen(false)}
        sample={sample}
      />

      {/* Actionable Data Quality Issues Modal */}
      <DataIssuesModal
        isOpen={isDataIssuesOpen}
        onClose={() => setIsDataIssuesOpen(false)}
        issues={sample?.undated_executions || []}
        isLoading={isLoading}
        error={error}
        onRetry={() => setRefreshTrigger((prev) => prev + 1)}
        onFix={(ideaId, _executionId) => {
          if (onOpenTradeInJournal) {
            onOpenTradeInJournal(ideaId);
          }
        }}
        accountName={
          filters.account_id
            ? accounts.find((a) => a.id === filters.account_id)?.name || `Account #${filters.account_id}`
            : 'All Accounts'
        }
        tradeSource={filters.trade_source || 'all'}
      />
    </div>
  );
};

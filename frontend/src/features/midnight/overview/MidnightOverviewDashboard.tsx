import React, { useEffect, useState, useCallback } from 'react';
import type {
  AnalyticsOverviewResponse,
  AnalyticsPerformanceResponse,
  AnalyticsFilterParams,
} from '../../../api/analytics';
import {
  fetchAnalyticsOverview,
  fetchAnalyticsPerformance,
} from '../../../api/analytics';
import { fetchAccounts } from '../../../api/accounts';
import { listJournal } from '../../../api/journal';
import type { JournalItem } from '../../../api/journal';
import type { Account } from '../../../types/trade';
import { OverviewKpiCards } from './components/OverviewKpiCards';
import { OverviewEquityCurve } from './components/OverviewEquityCurve';
import { OverviewQuickStats } from './components/OverviewQuickStats';
import { OverviewRecentTrades } from './components/OverviewRecentTrades';
import { PostExitAuditSummaryCard } from '../../analytics/components/PostExitAuditSummaryCard';
import {
  Calendar,
  Filter,
  RefreshCw,
  AlertTriangle,
  Layers,
  Sparkles,
  ShieldCheck,
  Plus,
  ChevronDown,
} from 'lucide-react';

export type TimeframePeriod = '1W' | '1M' | '3M' | '6M' | 'YTD' | 'ALL';

interface MidnightOverviewDashboardProps {
  selectedAccountId: number | null;
  onSelectAccount: (accountId: number | null) => void;
  onOpenTrade: (ideaId: number) => void;
  onViewAllJournal: () => void;
  onNewTrade: () => void;
}

export const MidnightOverviewDashboard: React.FC<MidnightOverviewDashboardProps> = ({
  selectedAccountId,
  onSelectAccount,
  onOpenTrade,
  onViewAllJournal,
  onNewTrade,
}) => {
  const [period, setPeriod] = useState<TimeframePeriod>('ALL');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [overview, setOverview] = useState<AnalyticsOverviewResponse | null>(null);
  const [performance, setPerformance] = useState<AnalyticsPerformanceResponse | null>(null);
  const [recentTrades, setRecentTrades] = useState<JournalItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Compute start_date based on period
  const getDateRange = (selectedPeriod: TimeframePeriod): { start_date?: string; end_date?: string } => {
    if (selectedPeriod === 'ALL') return {};
    const now = new Date();
    const end_date = now.toISOString().split('T')[0];
    let start = new Date();

    if (selectedPeriod === '1W') {
      start.setDate(now.getDate() - 7);
    } else if (selectedPeriod === '1M') {
      start.setMonth(now.getMonth() - 1);
    } else if (selectedPeriod === '3M') {
      start.setMonth(now.getMonth() - 3);
    } else if (selectedPeriod === '6M') {
      start.setMonth(now.getMonth() - 6);
    } else if (selectedPeriod === 'YTD') {
      start = new Date(now.getFullYear(), 0, 1);
    }

    return {
      start_date: start.toISOString().split('T')[0],
      end_date,
    };
  };

  const loadDashboardData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const dateRange = getDateRange(period);
      const filterParams: AnalyticsFilterParams = {
        ...dateRange,
        account_id: selectedAccountId !== null ? selectedAccountId : undefined,
      };

      // Parallel data fetching
      const [accs, overviewData, perfData, journalResp] = await Promise.all([
        fetchAccounts(),
        fetchAnalyticsOverview(filterParams),
        fetchAnalyticsPerformance(filterParams),
        listJournal({
          account_id: selectedAccountId !== null ? selectedAccountId : undefined,
          start_date: dateRange.start_date,
          end_date: dateRange.end_date,
          limit: 6,
        }),
      ]);

      setAccounts(accs);
      setOverview(overviewData);
      setPerformance(perfData);
      setRecentTrades(journalResp.items || []);
    } catch (err: any) {
      console.error('Failed to load overview data:', err);
      setError(err?.message || 'Failed to load trading analytics. Please check backend connection.');
    } finally {
      setIsLoading(false);
    }
  }, [period, selectedAccountId]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  const activeAccount = accounts.find((a) => a.id === selectedAccountId);
  const isMultiAccount = selectedAccountId === null;

  return (
    <div className="p-5 max-w-[1780px] mx-auto w-full space-y-4 animate-fade-in">
      {/* Top Controls Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold tracking-wider text-[#38BDF8] uppercase">
              Performance Intelligence
            </span>
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-blue-500/15 text-blue-300 border border-blue-500/25">
              Midnight Glass
            </span>
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight mt-0.5">
            Overview Dashboard
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            {isMultiAccount
              ? `Unified multi-account view across ${accounts.length} trading accounts.`
              : `Active portfolio view for ${activeAccount?.name || 'Account'} (${activeAccount?.provider || 'Broker'}).`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Timeframe selector pill */}
          <div className="flex items-center subtle-glass p-1 rounded-xl border border-slate-700/60 text-xs font-mono">
            {(['1W', '1M', '3M', '6M', 'YTD', 'ALL'] as TimeframePeriod[]).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setPeriod(tf)}
                className={`px-2.5 py-1 rounded-lg font-medium transition-all ${
                  period === tf
                    ? 'bg-[#3278F6] text-white shadow-sm font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          {/* Account Quick Toggle */}
          <div className="flex items-center subtle-glass px-2.5 py-1.5 rounded-xl border border-slate-700/60 text-xs relative">
            <select
              value={selectedAccountId === null ? 'all' : String(selectedAccountId)}
              onChange={(e) => {
                const val = e.target.value;
                onSelectAccount(val === 'all' ? null : Number(val));
              }}
              className="appearance-none bg-transparent text-slate-200 font-semibold focus:outline-none cursor-pointer pr-5"
            >
              <option value="all" className="bg-[#0A1020] text-slate-200">
                All Accounts
              </option>
              {accounts.map((a) => (
                <option key={a.id} value={String(a.id)} className="bg-[#0A1020] text-white">
                  {a.name}
                </option>
              ))}
            </select>
            <div className="pointer-events-none absolute right-2 flex items-center text-slate-400">
              <ChevronDown className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={loadDashboardData}
            disabled={isLoading}
            className="p-2 rounded-xl subtle-glass border border-slate-700/60 text-slate-400 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
            title="Refresh analytics data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#38BDF8]' : ''}`} />
          </button>
        </div>
      </div>

      {/* Error alert banner */}
      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadDashboardData}
            className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-white font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {/* Top 4 KPI Cards */}
      <OverviewKpiCards
        overview={overview}
        isMultiAccount={isMultiAccount}
        accountName={activeAccount?.name}
      />

      {/* Middle Row: Equity Curve (8 cols) + Edge Intelligence (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8">
          <OverviewEquityCurve
            performance={performance}
            isMultiAccount={isMultiAccount}
            onSelectTrade={onOpenTrade}
          />
        </div>
        <div className="lg:col-span-4">
          <OverviewQuickStats overview={overview} />
        </div>
      </div>

      {/* 2-Hour Post-Exit Audit Summary Card (Bad BE & Stop Quality) */}
      <PostExitAuditSummaryCard
        accountId={selectedAccountId !== null ? selectedAccountId : undefined}
        onOpenTrade={onOpenTrade}
      />

      {/* Recent Executions & Trade Ideas Table */}
      <OverviewRecentTrades
        trades={recentTrades}
        onOpenTrade={onOpenTrade}
        onViewAllJournal={onViewAllJournal}
        isLoading={isLoading}
      />
    </div>
  );
};

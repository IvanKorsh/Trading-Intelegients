import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  SlidersHorizontal,
  ChevronDown,
  ChevronRight,
  MoreVertical,
  Plus,
  Calendar,
  Layers,
  ArrowUpRight,
  CheckCircle2,
  FileText,
  Lightbulb,
  XCircle,
  Eye,
} from 'lucide-react';
import { TradingIdea, Timeframe } from '../types';
import { Sparkline, MiniDonut, MiniBars } from './Charts';

interface JournalViewProps {
  ideas: TradingIdea[];
  searchQuery: string;
  onOpenTradeDetail: (idea: TradingIdea) => void;
  onOpenNewTrade: () => void;
  onOpenScreenshot: (url: string, title: string) => void;
}

export const JournalView: React.FC<JournalViewProps> = ({
  ideas,
  searchQuery,
  onOpenTradeDetail,
  onOpenNewTrade,
  onOpenScreenshot,
}) => {
  const [timeframe, setTimeframe] = useState<Timeframe>('3M');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Open' | 'Closed' | 'Long' | 'Short'>('All');
  const [expandedIdeaIds, setExpandedIdeaIds] = useState<Record<string, boolean>>({
    'idea-1': true, // Expanded by default to showcase Multiple Executions architecture
  });
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;

  const toggleExpand = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedIdeaIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredIdeas = useMemo(() => {
    return ideas.filter((idea) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTicker = idea.ticker.toLowerCase().includes(q);
        const matchesSetup = idea.setup.toLowerCase().includes(q);
        const matchesStrategy = idea.strategy.toLowerCase().includes(q);
        const matchesNotes = idea.notes.toLowerCase().includes(q);
        if (!matchesTicker && !matchesSetup && !matchesStrategy && !matchesNotes) return false;
      }

      if (statusFilter === 'Open') return idea.status === 'Open';
      if (statusFilter === 'Closed') return idea.status === 'Closed';
      if (statusFilter === 'Long') return idea.direction === 'Long';
      if (statusFilter === 'Short') return idea.direction === 'Short';
      return true;
    });
  }, [ideas, searchQuery, statusFilter]);

  const totalPages = Math.ceil(filteredIdeas.length / pageSize) || 1;
  const paginatedIdeas = filteredIdeas.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const getAssetBadge = (ticker: string) => {
    if (ticker.startsWith('BTC')) return { bg: 'bg-[#F7931A]/20', text: 'text-[#F7931A]', symbol: '₿' };
    if (ticker.startsWith('ETH')) return { bg: 'bg-[#627EEA]/20', text: 'text-[#627EEA]', symbol: 'Ξ' };
    if (ticker.startsWith('SOL')) return { bg: 'bg-[#14F195]/20', text: 'text-[#14F195]', symbol: '◎' };
    if (ticker.startsWith('EUR')) return { bg: 'bg-[#3B82F6]/20', text: 'text-[#3B82F6]', symbol: '€' };
    if (ticker.startsWith('GBP')) return { bg: 'bg-[#8B5CF6]/20', text: 'text-[#8B5CF6]', symbol: '£' };
    if (ticker.startsWith('XAU')) return { bg: 'bg-[#EAB308]/20', text: 'text-[#EAB308]', symbol: 'Au' };
    return { bg: 'bg-slate-700/40', text: 'text-slate-300', symbol: '●' };
  };

  return (
    <div className="flex-1 min-w-0 flex flex-col 2xl:flex-row gap-4 p-4 lg:p-5 max-w-[1780px] mx-auto w-full">
      {/* Main Column */}
      <div className="flex-1 min-w-0 space-y-3.5">
        {/* Header Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-white tracking-tight">Journal</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Track, analyze and improve your trading performance
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Timeframe Switcher */}
            <div className="flex items-center bg-[#101C31] p-1 rounded-xl border border-slate-700/50 text-xs">
              {(['1W', '1M', '3M', '6M', 'YTD', 'All'] as Timeframe[]).map((tf) => (
                <button
                  key={tf}
                  onClick={() => setTimeframe(tf)}
                  className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg font-medium transition-all ${
                    timeframe === tf
                      ? 'bg-[#3278F6] text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>

            {/* New Trade Button */}
            <button
              onClick={onOpenNewTrade}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#3278F6] hover:bg-blue-600 text-white text-xs font-bold shadow-md shadow-blue-500/25 transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>New Trade</span>
            </button>
          </div>
        </div>

        {/* KPI Cards Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          {/* Card 1: Total P&L */}
          <div className="glass-panel rounded-2xl p-3 sm:p-3.5 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-slate-400">Total P&L</div>
              <div className="text-base sm:text-lg font-bold text-[#10D6A0] font-mono leading-tight mt-0.5">
                +12.4%
              </div>
              <div className="text-xs font-semibold text-[#10D6A0] font-mono mt-0.5">
                +$1,245.80
              </div>
            </div>
            <div className="w-16 sm:w-20 flex justify-end">
              <Sparkline data={[10, 11, 10.5, 12, 13, 14.5, 16]} width={70} height={30} isPositive={true} />
            </div>
          </div>

          {/* Card 2: Win Rate */}
          <div className="glass-panel rounded-2xl p-3 sm:p-3.5 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-slate-400">Win Rate</div>
              <div className="text-base sm:text-lg font-bold text-white font-mono leading-tight mt-0.5">
                62%
              </div>
              <div className="text-xs text-slate-400 font-mono mt-0.5">
                8 / 13 trades
              </div>
            </div>
            <div className="w-10 sm:w-12 flex justify-end">
              <MiniDonut percent={62} size={38} strokeWidth={4} color="#38BDF8" />
            </div>
          </div>

          {/* Card 3: R:R Average */}
          <div className="glass-panel rounded-2xl p-3 sm:p-3.5 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-slate-400">R:R Average</div>
              <div className="text-base sm:text-lg font-bold text-white font-mono leading-tight mt-0.5">
                2.3
              </div>
              <div className="text-xs text-slate-400 font-mono mt-0.5">
                Profit Factor 1.8
              </div>
            </div>
            <div className="w-10 sm:w-12 flex justify-end">
              <MiniBars values={[45, 75, 100]} color="#A278F7" height={30} width={32} />
            </div>
          </div>

          {/* Card 4: Open Positions */}
          <div className="glass-panel rounded-2xl p-3 sm:p-3.5 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-slate-400">Open Positions</div>
              <div className="text-base sm:text-lg font-bold text-[#F59E0B] font-mono leading-tight mt-0.5">
                2
              </div>
              <div className="text-xs text-slate-400 font-mono mt-0.5">
                Risk: 3.1%
              </div>
            </div>
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Layers className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
          </div>
        </div>

        {/* Filter Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto text-xs py-0.5">
            {(
              [
                { label: 'All', count: 13 },
                { label: 'Open', count: 2 },
                { label: 'Closed', count: 11 },
                { label: 'Long', count: 8 },
                { label: 'Short', count: 5 },
              ] as const
            ).map((item) => (
              <button
                key={item.label}
                onClick={() => setStatusFilter(item.label)}
                className={`px-2.5 py-1 rounded-xl font-medium transition-all ${
                  statusFilter === item.label
                    ? 'bg-[#3278F6] text-white shadow-sm'
                    : 'bg-[#101C31]/90 text-slate-300 hover:text-white border border-slate-700/50'
                }`}
              >
                {item.label} <span className="ml-1 text-[11px] opacity-75 font-mono">{item.count}</span>
              </button>
            ))}
          </div>

          {/* Right Toolbar Actions */}
          <div className="flex items-center gap-2 text-xs">
            <button className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#101C31] border border-slate-700/50 text-slate-300 hover:text-white">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>This Week</span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>

            <button className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#101C31] border border-slate-700/50 text-slate-300 hover:text-white">
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
              <span>Filter</span>
            </button>

            <button className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#101C31] border border-slate-700/50 text-slate-300 hover:text-white">
              <span>Sort: Newest</span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>
          </div>
        </div>

        {/* Compact Table */}
        <div className="glass-panel rounded-2xl overflow-hidden border border-slate-700/40">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[760px]">
              <thead>
                <tr className="border-b border-slate-700/50 bg-[#0E182A]/80 text-[11px] font-semibold text-slate-400 tracking-wider">
                  <th className="py-2.5 px-2.5 w-6 text-center"></th>
                  <th className="py-2.5 px-2.5">Asset / Setup</th>
                  <th className="py-2.5 px-2">Direction</th>
                  <th className="py-2.5 px-2.5">Entry</th>
                  <th className="py-2.5 px-2.5">Exit / Current</th>
                  <th className="py-2.5 px-2.5">P&L</th>
                  <th className="py-2.5 px-2">R:R</th>
                  <th className="py-2.5 px-2">State</th>
                  <th className="py-2.5 px-2.5">Date</th>
                  <th className="py-2.5 px-2 text-center">Chart</th>
                  <th className="py-2.5 px-2 w-7 text-center"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {paginatedIdeas.map((idea) => {
                  const isExpanded = !!expandedIdeaIds[idea.id];
                  const badge = getAssetBadge(idea.ticker);
                  const isWin = idea.pnlUsd >= 0;

                  return (
                    <React.Fragment key={idea.id}>
                      <tr
                        onClick={() => onOpenTradeDetail(idea)}
                        className="hover:bg-[#13223A]/80 transition-colors cursor-pointer group"
                      >
                        {/* Expand chevron */}
                        <td className="py-2.5 px-2 text-center" onClick={(e) => toggleExpand(idea.id, e)}>
                          {idea.executions.length > 0 ? (
                            <button
                              type="button"
                              className="p-1 rounded hover:bg-slate-700/50 text-slate-400 hover:text-white transition-transform"
                            >
                              <ChevronRight
                                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                  isExpanded ? 'rotate-90 text-[#38BDF8]' : ''
                                }`}
                              />
                            </button>
                          ) : null}
                        </td>

                        {/* Asset / Setup */}
                        <td className="py-2.5 px-2.5">
                          <div className="flex items-center gap-2">
                            <div
                              className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-[11px] ${badge.bg} ${badge.text} shrink-0`}
                            >
                              {badge.symbol}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-white tracking-wide flex items-center gap-1.5">
                                <span>{idea.ticker}</span>
                                {idea.executions.length > 1 && (
                                  <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-blue-500/15 text-blue-400 font-mono border border-blue-500/20">
                                    {idea.executions.length} execs
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">{idea.setup}</div>
                            </div>
                            <div className="hidden md:block ml-1">
                              <Sparkline
                                data={idea.sparkline}
                                width={44}
                                height={16}
                                isPositive={isWin}
                                showFill={false}
                              />
                            </div>
                          </div>
                        </td>

                        {/* Direction */}
                        <td className="py-2.5 px-2">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold font-mono ${
                              idea.direction === 'Long'
                                ? 'bg-emerald-500/15 text-[#10D6A0] border border-emerald-500/20'
                                : 'bg-rose-500/15 text-[#F65F72] border border-rose-500/20'
                            }`}
                          >
                            {idea.direction}
                          </span>
                        </td>

                        {/* Entry */}
                        <td className="py-2.5 px-2.5 font-mono text-slate-200 font-medium">
                          {idea.entryPrice.toLocaleString()}
                        </td>

                        {/* Exit */}
                        <td className="py-2.5 px-2.5 font-mono text-slate-200 font-medium">
                          {idea.exitPrice ? idea.exitPrice.toLocaleString() : '—'}
                        </td>

                        {/* P&L */}
                        <td className="py-2.5 px-2.5 font-mono whitespace-nowrap">
                          <span
                            className={`font-bold ${
                              isWin ? 'text-[#10D6A0]' : 'text-[#F65F72]'
                            }`}
                          >
                            {isWin ? `+$${idea.pnlUsd.toLocaleString()}` : `-$${Math.abs(idea.pnlUsd).toLocaleString()}`}
                          </span>
                          <span className={`text-[10px] ml-1 ${isWin ? 'text-[#10D6A0]' : 'text-[#F65F72]'}`}>
                            ({isWin ? `+${idea.pnlPct}%` : `${idea.pnlPct}%`})
                          </span>
                        </td>

                        {/* R:R */}
                        <td className="py-2.5 px-2 font-mono whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              idea.realizedR >= 0 ? 'text-[#10D6A0]' : 'text-[#F65F72]'
                            }`}
                          >
                            {idea.realizedR >= 0 ? `${idea.realizedR}R` : `${idea.realizedR}R`}
                          </span>
                        </td>

                        {/* State */}
                        <td className="py-2.5 px-2">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              idea.status === 'Closed'
                                ? 'bg-slate-800 text-slate-300'
                                : 'bg-amber-500/15 text-amber-300 border border-amber-500/20'
                            }`}
                          >
                            {idea.status}
                          </span>
                        </td>

                        {/* Date */}
                        <td className="py-2.5 px-2.5 text-slate-400 font-medium text-[10px] whitespace-nowrap">
                          {idea.date}
                        </td>

                        {/* Chart Preview */}
                        <td className="py-2.5 px-2 text-center" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() =>
                              onOpenScreenshot(
                                idea.screenshotUrl || 'demo-chart',
                                `${idea.ticker} · ${idea.setup}`,
                              )
                            }
                            className="p-1 rounded bg-slate-800/80 hover:bg-[#3278F6]/20 border border-slate-700/60 hover:border-blue-500/40 text-slate-400 hover:text-white transition-all inline-flex items-center justify-center"
                            title="Open chart preview"
                          >
                            <Sparkline
                              data={idea.sparkline}
                              width={38}
                              height={14}
                              isPositive={isWin}
                              showFill={true}
                            />
                          </button>
                        </td>

                        {/* Actions */}
                        <td className="py-2.5 px-2 text-center" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => onOpenTradeDetail(idea)}
                            className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-700/50 transition-colors"
                          >
                            <MoreVertical className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>

                      {/* Expandable Multiple Executions Sub-view */}
                      {isExpanded && idea.executions.length > 0 && (
                        <tr className="bg-[#0B1526]/90 border-b border-slate-800">
                          <td colSpan={11} className="py-2 px-4 sm:px-6">
                            <div className="pl-4 sm:pl-6 border-l-2 border-[#38BDF8]/40 space-y-2">
                              <div className="text-[11px] font-bold text-slate-300 flex items-center gap-2">
                                <Layers className="w-3.5 h-3.5 text-[#38BDF8]" />
                                <span>Trading Idea Executions ({idea.executions.length})</span>
                                <span className="text-[10px] text-slate-400 font-normal">
                                  — Multi-Account Allocation
                                </span>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                {idea.executions.map((exec, idx) => (
                                  <div
                                    key={exec.id}
                                    className="p-2 rounded-xl bg-[#101C31] border border-slate-700/60 flex items-center justify-between text-xs"
                                  >
                                    <div className="space-y-0.5">
                                      <div className="font-bold text-white flex items-center gap-1.5 text-xs">
                                        <span>{exec.accountName}</span>
                                        <span className="text-[9px] px-1 rounded bg-slate-800 text-slate-400 font-mono">
                                          {exec.accountType}
                                        </span>
                                      </div>
                                      <div className="text-[10px] text-slate-400 flex items-center gap-1.5 font-mono">
                                        <span>Size: {exec.lotSize} lots</span>
                                        <span>•</span>
                                        <span>Risk: {exec.actualRiskPct}%</span>
                                        <span>•</span>
                                        <span>Exit: {exec.exitPrice ? exec.exitPrice.toLocaleString() : 'Open'}</span>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-2.5">
                                      <div className="text-right">
                                        <div
                                          className={`font-mono font-bold text-xs ${
                                            (exec.realizedR || 0) >= 0 ? 'text-[#10D6A0]' : 'text-[#F65F72]'
                                          }`}
                                        >
                                          {exec.realizedR !== null ? `${exec.realizedR}R` : 'Open'}
                                        </div>
                                        <div
                                          className={`text-[10px] font-mono ${
                                            (exec.pnlUsd || 0) >= 0 ? 'text-[#10D6A0]' : 'text-[#F65F72]'
                                          }`}
                                        >
                                          {exec.pnlUsd !== null ? `$${exec.pnlUsd}` : ''}
                                        </div>
                                      </div>

                                      {exec.exitScreenshotUrl && (
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onOpenScreenshot(
                                              exec.exitScreenshotUrl!,
                                              `${idea.ticker} Execution #${idx + 1} (${exec.accountName})`,
                                            );
                                          }}
                                          className="p-1 rounded bg-blue-500/10 hover:bg-blue-500/20 text-[#38BDF8] border border-blue-500/20"
                                          title="View exit chart screenshot"
                                        >
                                          <Eye className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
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

          {/* Table Pagination */}
          <div className="flex items-center justify-between px-4 py-2.5 bg-[#0E182A]/90 border-t border-slate-700/50 text-xs text-slate-400">
            <div>
              Showing {filteredIdeas.length > 0 ? (currentPage - 1) * pageSize + 1 : 0}–
              {Math.min(currentPage * pageSize, filteredIdeas.length)} of {filteredIdeas.length} trades
            </div>
            <div className="flex items-center gap-1.5">
              <button
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                className="px-2 py-0.5 rounded-lg bg-[#101C31] border border-slate-700/50 disabled:opacity-40 hover:text-white"
              >
                ‹
              </button>
              {Array.from({ length: totalPages }).map((_, i) => (
                <button
                  key={i}
                  onClick={() => setCurrentPage(i + 1)}
                  className={`w-6 h-6 rounded-lg font-mono font-medium text-xs ${
                    currentPage === i + 1
                      ? 'bg-[#3278F6] text-white shadow-sm'
                      : 'bg-[#101C31] text-slate-400 border border-slate-700/50 hover:text-white'
                  }`}
                >
                  {i + 1}
                </button>
              ))}
              <button
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                className="px-2 py-0.5 rounded-lg bg-[#101C31] border border-slate-700/50 disabled:opacity-40 hover:text-white"
              >
                ›
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Right Column: Quick Stats & Recent Activity */}
      <div className="w-full 2xl:w-[270px] shrink-0 space-y-3.5">
        {/* Quick Stats Card */}
        <div className="glass-panel rounded-2xl p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white tracking-wide">Quick Stats</h3>
            <button className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-white">
              <span>Last 30 days</span>
              <ChevronDown className="w-3 h-3" />
            </button>
          </div>

          {/* Mini Histogram Bars */}
          <div className="h-12 flex items-end gap-1 px-1 py-1 bg-[#091122]/60 rounded-xl border border-slate-800/80">
            {[35, 45, 20, 60, 80, 50, 65, 40, 90, 75, 85, 100, 70].map((h, i) => (
              <div
                key={i}
                className="flex-1 rounded-sm bg-[#10D6A0] opacity-80 hover:opacity-100 transition-opacity"
                style={{ height: `${h}%` }}
                title={`Trade #${i + 1}`}
              />
            ))}
          </div>

          {/* Metric Rows */}
          <div className="space-y-1.5 text-xs divide-y divide-slate-800/50">
            <div className="flex items-center justify-between pt-0.5">
              <span className="text-slate-400">Trades</span>
              <span className="font-mono font-bold text-white">13</span>
            </div>
            <div className="flex items-center justify-between pt-1.5">
              <span className="text-slate-400">Win Rate</span>
              <span className="font-mono font-bold text-white">62%</span>
            </div>
            <div className="flex items-center justify-between pt-1.5">
              <span className="text-slate-400">Total P&L</span>
              <span className="font-mono font-bold text-[#10D6A0]">+$1,245.80</span>
            </div>
            <div className="flex items-center justify-between pt-1.5">
              <span className="text-slate-400">Avg R:R</span>
              <span className="font-mono font-bold text-white">2.3</span>
            </div>
            <div className="flex items-center justify-between pt-1.5">
              <span className="text-slate-400">Best Trade</span>
              <span className="font-mono font-bold text-[#10D6A0]">+$420.00</span>
            </div>
            <div className="flex items-center justify-between pt-1.5">
              <span className="text-slate-400">Worst Trade</span>
              <span className="font-mono font-bold text-[#F65F72]">-$180.00</span>
            </div>
          </div>
        </div>

        {/* Recent Activity Card */}
        <div className="glass-panel rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white tracking-wide">Recent Activity</h3>
            <button className="text-[11px] text-[#38BDF8] hover:underline flex items-center gap-0.5">
              <span>View all</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-start gap-2">
              <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-[#10D6A0] flex items-center justify-center shrink-0 mt-0.5">
                <CheckCircle2 className="w-3 h-3" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white flex items-center justify-between">
                  <span>Closed BTCUSDT +2.1R</span>
                  <span className="text-[9px] text-slate-400">2h ago</span>
                </div>
                <div className="text-[10px] text-slate-400 truncate">Take profit hit at 69,850</div>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <div className="w-5 h-5 rounded-full bg-blue-500/20 text-[#38BDF8] flex items-center justify-center shrink-0 mt-0.5">
                <FileText className="w-3 h-3" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white flex items-center justify-between">
                  <span>Added notes to ETHUSDT</span>
                  <span className="text-[9px] text-slate-400">5h ago</span>
                </div>
                <div className="text-[10px] text-slate-400 truncate">Good pullback entry, followed plan</div>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <div className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                <Lightbulb className="w-3 h-3" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white flex items-center justify-between">
                  <span>New idea: SOL setup</span>
                  <span className="text-[9px] text-slate-400">1d ago</span>
                </div>
                <div className="text-[10px] text-slate-400 truncate">Breakout above 160 resistance</div>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <div className="w-5 h-5 rounded-full bg-purple-500/20 text-[#A278F7] flex items-center justify-center shrink-0 mt-0.5">
                <TrendingUp className="w-3 h-3" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white flex items-center justify-between">
                  <span>Updated analysis EURUSD</span>
                  <span className="text-[9px] text-slate-400">1d ago</span>
                </div>
                <div className="text-[10px] text-slate-400 truncate">Revised support zone at 1.0800</div>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <div className="w-5 h-5 rounded-full bg-rose-500/20 text-[#F65F72] flex items-center justify-center shrink-0 mt-0.5">
                <XCircle className="w-3 h-3" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white flex items-center justify-between">
                  <span>Closed EURUSD -1.1R</span>
                  <span className="text-[9px] text-slate-400">2d ago</span>
                </div>
                <div className="text-[10px] text-slate-400 truncate">Stop loss hit at 1.0791</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

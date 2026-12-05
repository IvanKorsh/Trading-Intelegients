import React, { useState } from 'react';
import {
  Calendar,
  Layers,
  ArrowUpRight,
  TrendingUp,
  Target,
  Sliders,
  CheckSquare,
  Square,
  Sparkles,
  ChevronRight,
  Info,
} from 'lucide-react';
import { TradingIdea, Timeframe } from '../types';
import { TRADING_IDEAS_FEED } from '../data/mockData';
import { Sparkline, MiniDonut, MiniBars } from './Charts';
import { EquityCurve } from './EquityCurve';
import { TradeDistribution } from './TradeDistribution';

interface OverviewViewProps {
  ideas: TradingIdea[];
  onOpenTradeDetail: (idea: TradingIdea) => void;
  onOpenScreenshot: (url: string, title: string) => void;
  onSwitchToJournal: () => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  ideas,
  onOpenTradeDetail,
  onOpenScreenshot,
  onSwitchToJournal,
}) => {
  const [timeframe, setTimeframe] = useState<Timeframe>('3M');
  const [tasks, setTasks] = useState([
    { id: 1, text: 'Manage open positions (BTC & SOL)', done: true },
    { id: 2, text: 'Look for new setups on US open', done: false },
    { id: 3, text: 'Review weekly performance against rules', done: false },
    { id: 4, text: 'Update trading plan for CPI week', done: false },
  ]);

  const toggleTask = (id: number) => {
    setTasks(tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  };

  const recentTrades = ideas.slice(0, 5);

  return (
    <div className="flex-1 min-w-0 flex flex-col xl:flex-row gap-5 p-5 max-w-[1780px] mx-auto w-full">
      {/* Main Analytics Content */}
      <div className="flex-1 min-w-0 space-y-4">
        {/* Header Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-bold tracking-wider text-[#38BDF8] uppercase mb-0.5">
              Trading Intelligence V2
            </div>
            <h1 className="text-2xl font-extrabold text-white tracking-tight">Overview</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Your trading performance at a glance. Track, analyze and improve with data-driven insights.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Timeframe selector */}
            <div className="flex items-center bg-[#101C31] p-1 rounded-xl border border-slate-700/50 text-xs">
              {(['1W', '1M', '3M', '6M', 'YTD', 'All'] as Timeframe[]).map((tf) => (
                <button
                  key={tf}
                  onClick={() => setTimeframe(tf)}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-all ${
                    timeframe === tf
                      ? 'bg-[#3278F6] text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>

            {/* Date range picker button */}
            <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#101C31] border border-slate-700/50 text-xs text-slate-300 hover:text-white">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>Jul 15, 2024 → Oct 15, 2024</span>
            </button>
          </div>
        </div>

        {/* Top KPI Header Row (4 Cards) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Total Balance */}
          <div className="glass-panel rounded-2xl p-3.5 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-slate-400 flex items-center gap-1">
                <span>Total Balance</span>
              </div>
              <div className="text-xl font-bold text-white font-mono leading-tight mt-0.5">
                $12,450
              </div>
              <div className="text-xs font-semibold text-[#10D6A0] font-mono mt-0.5 flex items-center gap-1">
                <span>+12.4%</span>
                <span>+$1,245.80</span>
              </div>
            </div>
            <div className="w-20 flex justify-end">
              <Sparkline data={[10, 10.8, 11.2, 11.0, 11.8, 12.1, 12.45]} width={76} height={32} isPositive={true} />
            </div>
          </div>

          {/* Win Rate */}
          <div className="glass-panel rounded-2xl p-3.5 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-slate-400">Win Rate</div>
              <div className="text-xl font-bold text-white font-mono leading-tight mt-0.5">
                62%
              </div>
              <div className="text-xs text-slate-400 font-mono mt-0.5">
                8 / 13 trades
              </div>
            </div>
            <div className="w-12 flex justify-end">
              <MiniDonut percent={62} size={40} strokeWidth={4.5} color="#38BDF8" />
            </div>
          </div>

          {/* R:R Average */}
          <div className="glass-panel rounded-2xl p-3.5 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-slate-400">R:R Average</div>
              <div className="text-xl font-bold text-white font-mono leading-tight mt-0.5">
                2.3
              </div>
              <div className="text-xs text-slate-400 font-mono mt-0.5">
                Profit Factor 1.8
              </div>
            </div>
            <div className="w-12 flex justify-end">
              <MiniBars values={[40, 75, 100]} color="#A278F7" height={32} width={34} />
            </div>
          </div>

          {/* Open Trades */}
          <div className="glass-panel rounded-2xl p-3.5 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-slate-400">Open Trades</div>
              <div className="text-xl font-bold text-[#F59E0B] font-mono leading-tight mt-0.5">
                2
              </div>
              <div className="text-xs text-slate-400 font-mono mt-0.5">
                Risk: 3.1%
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Layers className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Middle Charts Grid: Equity Curve (8 cols) + Trade Distribution (4 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8">
            <EquityCurve />
          </div>
          <div className="lg:col-span-4">
            <TradeDistribution />
          </div>
        </div>

        {/* Recent Trades Table */}
        <div className="glass-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <span>Recent Trades</span>
              <Info className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <button
              onClick={onSwitchToJournal}
              className="text-xs text-[#38BDF8] hover:underline flex items-center gap-1 font-medium"
            >
              <span>View all</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-700/50 text-[11px] font-semibold text-slate-400">
                  <th className="py-2 px-3">Asset</th>
                  <th className="py-2 px-3">Setup</th>
                  <th className="py-2 px-3">Direction</th>
                  <th className="py-2 px-3">Entry</th>
                  <th className="py-2 px-3">Exit</th>
                  <th className="py-2 px-3">P&L</th>
                  <th className="py-2 px-3">R:R</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3 text-center">Trend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {recentTrades.map((trade) => {
                  const isWin = trade.pnlUsd >= 0;
                  return (
                    <tr
                      key={trade.id}
                      onClick={() => onOpenTradeDetail(trade)}
                      className="hover:bg-[#13223A]/70 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-3 font-bold text-white">{trade.ticker}</td>
                      <td className="py-2.5 px-3 text-slate-300">{trade.setup}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono ${
                            trade.direction === 'Long'
                              ? 'bg-emerald-500/15 text-[#10D6A0] border border-emerald-500/20'
                              : 'bg-rose-500/15 text-[#F65F72] border border-rose-500/20'
                          }`}
                        >
                          {trade.direction}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-300">
                        {trade.entryPrice.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-300">
                        {trade.exitPrice ? trade.exitPrice.toLocaleString() : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold">
                        <span className={isWin ? 'text-[#10D6A0]' : 'text-[#F65F72]'}>
                          {isWin ? `+$${trade.pnlUsd}` : `-$${Math.abs(trade.pnlUsd)}`}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold">
                        <span className={trade.realizedR >= 0 ? 'text-[#10D6A0]' : 'text-[#F65F72]'}>
                          {trade.realizedR}R
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                            trade.status === 'Closed' ? 'bg-slate-800 text-slate-300' : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {trade.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-400 text-[11px] whitespace-nowrap">
                        {trade.date}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="inline-block">
                          <Sparkline
                            data={trade.sparkline}
                            width={45}
                            height={16}
                            isPositive={isWin}
                            showFill={false}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Right Column: Trading Ideas, Quick Stats & Today's Focus */}
      <div className="w-full xl:w-[320px] shrink-0 space-y-4">
        {/* Trading Ideas Widget */}
        <div className="glass-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white tracking-wide">Trading Ideas</h3>
            <button className="text-[11px] text-[#38BDF8] hover:underline flex items-center gap-0.5">
              <span>View all</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          <div className="space-y-3">
            {TRADING_IDEAS_FEED.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-xl bg-[#13223A]/70 border border-slate-700/50 hover:border-blue-500/30 transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white text-xs">{item.ticker}</span>
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full font-mono uppercase ${
                        item.priority === 'High'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                          : item.priority === 'Medium'
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      }`}
                    >
                      {item.priority}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400">{item.time}</span>
                </div>
                <div className="text-xs font-semibold text-slate-200 group-hover:text-blue-300 transition-colors">
                  {item.headline}
                </div>
                <div className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                  {item.description}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Quick Stats 2x2 Grid */}
        <div className="glass-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white tracking-wide">Quick Stats</h3>
            <span className="text-[10px] text-slate-400 font-mono">Last 30 days</span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-[#101C31] border border-slate-700/50">
              <span className="text-slate-400 block text-[10px]">Trades</span>
              <span className="font-bold font-mono text-white text-sm">13</span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#101C31] border border-slate-700/50">
              <span className="text-slate-400 block text-[10px]">Win Rate</span>
              <span className="font-bold font-mono text-white text-sm">62%</span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#101C31] border border-slate-700/50">
              <span className="text-slate-400 block text-[10px]">Total P&L</span>
              <span className="font-bold font-mono text-[#10D6A0] text-sm">+$1,245.80</span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#101C31] border border-slate-700/50">
              <span className="text-slate-400 block text-[10px]">Avg R:R</span>
              <span className="font-bold font-mono text-white text-sm">2.3</span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#101C31] border border-slate-700/50">
              <span className="text-slate-400 block text-[10px]">Best Trade</span>
              <span className="font-bold font-mono text-[#10D6A0] text-sm">+$420.00</span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#101C31] border border-slate-700/50">
              <span className="text-slate-400 block text-[10px]">Worst Trade</span>
              <span className="font-bold font-mono text-[#F65F72] text-sm">-$180.00</span>
            </div>
          </div>
        </div>

        {/* Today's Focus Checklist */}
        <div className="glass-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
              <Target className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>Today's Focus</span>
            </div>
            <span className="text-[10px] text-slate-400 font-mono">
              {tasks.filter((t) => t.done).length}/{tasks.length} done
            </span>
          </div>

          <div className="space-y-2">
            {tasks.map((task) => (
              <button
                key={task.id}
                onClick={() => toggleTask(task.id)}
                className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-[#13223A] transition-colors text-left"
              >
                {task.done ? (
                  <CheckSquare className="w-4 h-4 text-[#10D6A0] shrink-0" />
                ) : (
                  <Square className="w-4 h-4 text-slate-500 shrink-0" />
                )}
                <span
                  className={`text-xs ${
                    task.done ? 'line-through text-slate-400' : 'text-slate-200'
                  }`}
                >
                  {task.text}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

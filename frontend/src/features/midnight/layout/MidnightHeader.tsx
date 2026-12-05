import React from 'react';
import {
  Wallet,
  Sparkles,
  Plus,
  RefreshCw,
  Layout,
  ChevronDown,
} from 'lucide-react';
import { useUITheme } from '../../../context/UIThemeContext';
import { LanguageSwitcher } from '../../../components/LanguageSwitcher';
import type { Account } from '../../../types/trade';

interface MidnightHeaderProps {
  accounts: Account[];
  selectedAccountId: number | null;
  onSelectAccount: (accountId: number | null) => void;
  onNewTrade: () => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

export const MidnightHeader: React.FC<MidnightHeaderProps> = ({
  accounts,
  selectedAccountId,
  onSelectAccount,
  onNewTrade,
  onRefresh,
  isRefreshing = false,
}) => {
  const { theme, setTheme } = useUITheme();

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId);

  return (
    <header className="h-14 border-b border-[rgba(165,193,235,0.12)] bg-[rgba(7,12,23,0.75)] backdrop-blur-xl px-5 flex items-center justify-between sticky top-0 z-20">
      {/* Left: Account Selector */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl subtle-glass border border-slate-700/60">
          <Wallet className="w-4 h-4 text-[#38BDF8]" />
          <span className="text-xs text-slate-400 font-medium hidden sm:inline">Account:</span>

          <div className="relative flex items-center">
            <select
              value={selectedAccountId === null ? 'all' : String(selectedAccountId)}
              onChange={(e) => {
                const val = e.target.value;
                onSelectAccount(val === 'all' ? null : Number(val));
              }}
              className="appearance-none bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer pr-5"
            >
              <option value="all" className="bg-[#0A1020] text-slate-200">
                All Accounts ({accounts.length})
              </option>
              {accounts.map((acc) => (
                <option key={acc.id} value={String(acc.id)} className="bg-[#0A1020] text-white">
                  {acc.name} ({acc.provider} · {acc.currency || 'USD'})
                </option>
              ))}
            </select>
            <div className="pointer-events-none absolute right-0 flex items-center text-slate-400">
              <ChevronDown className="w-3.5 h-3.5" />
            </div>
          </div>

          {selectedAccount && (
            <span className="hidden md:inline text-[10px] font-mono font-medium px-1.5 py-0.2 rounded bg-blue-500/15 text-blue-300 border border-blue-500/25">
              {selectedAccount.initial_balance ? `$${selectedAccount.initial_balance.toLocaleString()}` : accType(selectedAccount.account_type)}
            </span>
          )}
        </div>

        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            title="Refresh Data"
            className="p-2 rounded-xl subtle-glass border border-slate-700/60 text-slate-400 hover:text-white transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-blue-400' : ''}`} />
          </button>
        )}
      </div>

      {/* Right: Language, UI Switcher & New Trade button */}
      <div className="flex items-center gap-3">
        {/* Language Switcher */}
        <LanguageSwitcher variant="pill" />

        {/* Theme pill */}
        <div className="inline-flex items-center p-0.5 rounded-xl subtle-glass border border-slate-700/60 text-xs font-medium">
          <button
            type="button"
            onClick={() => setTheme('classic')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all flex items-center gap-1.5 ${
              theme === 'classic'
                ? 'bg-[#1c1d20] text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layout className="w-3 h-3 text-slate-400" />
            <span className="hidden sm:inline">Classic</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme('midnight_glass')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all flex items-center gap-1.5 ${
              theme === 'midnight_glass'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-500/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3 h-3 text-sky-300" />
            <span>Midnight Glass</span>
          </button>
        </div>

        {/* Create Trade Idea Button */}
        <button
          type="button"
          onClick={onNewTrade}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-lg shadow-blue-600/30 hover:shadow-blue-600/40 transition-all cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">New Trade Idea</span>
          <span className="sm:hidden">New</span>
        </button>
      </div>
    </header>
  );
};

function accType(type: string): string {
  if (type === 'prop_firm') return 'Prop';
  if (type === 'live') return 'Live';
  if (type === 'demo') return 'Demo';
  return type || '';
}

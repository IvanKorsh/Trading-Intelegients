import React from 'react';
import { Search, Bell, ChevronDown, Sparkles } from 'lucide-react';

interface HeaderProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  currentTab: 'journal' | 'overview';
  onSelectTab: (tab: 'journal' | 'overview') => void;
}

export const Header: React.FC<HeaderProps> = ({
  searchQuery,
  onSearchChange,
  currentTab,
  onSelectTab,
}) => {
  return (
    <header className="h-14 border-b border-[rgba(148,163,184,0.12)] bg-[#080F1F]/80 backdrop-blur-md px-6 flex items-center justify-between sticky top-0 z-20">
      {/* Center Search Input */}
      <div className="relative w-full max-w-md">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
          <Search className="w-4 h-4" />
        </div>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search trades, pairs, notes... (BTC, Breakout, etc.)"
          className="w-full bg-[#101C31]/90 border border-slate-700/40 rounded-xl pl-9 pr-14 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#3278F6] focus:ring-1 focus:ring-[#3278F6] transition-all"
        />
        <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none">
          <kbd className="text-[10px] bg-slate-800/80 text-slate-300 px-1.5 py-0.5 rounded border border-slate-700/60 font-mono">
            ⌘ K
          </kbd>
        </div>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-3">
        {/* Prototype Variant Switcher */}
        <div className="hidden sm:flex items-center bg-[#101C31] p-1 rounded-xl border border-slate-700/50 text-xs">
          <button
            onClick={() => onSelectTab('journal')}
            className={`px-3 py-1 rounded-lg font-medium transition-all ${
              currentTab === 'journal'
                ? 'bg-[#3278F6] text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Variant 1 · Journal
          </button>
          <button
            onClick={() => onSelectTab('overview')}
            className={`px-3 py-1 rounded-lg font-medium transition-all ${
              currentTab === 'overview'
                ? 'bg-[#3278F6] text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Variant 2 · Overview
          </button>
        </div>

        {/* Demo Indicator */}
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[11px] font-mono">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
          <span>DEMO DATA</span>
        </div>

        {/* Notifications */}
        <button
          className="relative p-2 rounded-xl text-slate-400 hover:text-white hover:bg-[#17263D] transition-colors"
          title="Notifications"
        >
          <Bell className="w-4 h-4" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#F65F72] ring-2 ring-[#080F1F]"></span>
        </button>

        {/* User Profile */}
        <div className="flex items-center gap-2 pl-2 border-l border-slate-800">
          <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-xs font-bold text-white shadow-sm ring-1 ring-blue-400/30">
            IK
          </div>
          <div className="hidden md:flex items-center gap-1">
            <span className="text-xs font-medium text-slate-200">Trader</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </div>
        </div>
      </div>
    </header>
  );
};

import React from 'react';
import { Search, Bell, ChevronDown, Sparkles } from 'lucide-react';
import { ActiveTab } from './Sidebar';

interface HeaderProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  currentTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  variant: 'A' | 'B' | 'C';
  onVariantChange: (variant: 'A' | 'B' | 'C') => void;
}

export const Header: React.FC<HeaderProps> = ({
  searchQuery,
  onSearchChange,
  currentTab,
  onSelectTab,
  variant,
  onVariantChange,
}) => {
  return (
    <header className="h-14 border-b border-[rgba(165,193,235,0.12)] bg-[rgba(10,16,32,0.75)] backdrop-blur-xl px-5 flex items-center justify-between sticky top-0 z-20">
      {/* Center Search Input */}
      <div className="relative w-full max-w-sm sm:max-w-md">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
          <Search className="w-4 h-4" />
        </div>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search trades, setups, strategies... (⌘ K)"
          className="w-full bg-[rgba(10,19,35,0.75)] border border-[rgba(165,193,235,0.14)] rounded-xl pl-9 pr-12 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#3278F6] focus:ring-1 focus:ring-[#3278F6] transition-all"
        />
        <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none">
          <kbd className="text-[10px] bg-slate-800 text-slate-400 px-1.5 py-0.5 rounded border border-slate-700/70 font-mono">
            ⌘ K
          </kbd>
        </div>
      </div>

      {/* Center/Right Nav Pills */}
      <div className="flex items-center gap-2.5">
        <div className="hidden lg:flex items-center bg-[#0A1020]/80 p-1 rounded-xl border border-slate-700/60 text-xs">
          <button
            onClick={() => onSelectTab('overview')}
            className={`px-3 py-1 rounded-lg font-medium transition-all ${
              currentTab === 'overview'
                ? 'bg-[#3278F6] text-white shadow-sm font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Overview
          </button>
          <button
            onClick={() => onSelectTab('journal')}
            className={`px-3 py-1 rounded-lg font-medium transition-all ${
              currentTab === 'journal'
                ? 'bg-[#3278F6] text-white shadow-sm font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Journal
          </button>
          <button
            onClick={() => onSelectTab('editor')}
            className={`px-3 py-1 rounded-lg font-medium transition-all ${
              currentTab === 'editor'
                ? 'bg-[#3278F6] text-white shadow-sm font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Trade Editor
          </button>
          <button
            onClick={() => onSelectTab('detail')}
            className={`px-3 py-1 rounded-lg font-medium transition-all ${
              currentTab === 'detail'
                ? 'bg-[#3278F6] text-white shadow-sm font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Trade Detail
          </button>
          <button
            onClick={() => onSelectTab('playground')}
            className={`px-3 py-1 rounded-lg font-medium transition-all ${
              currentTab === 'playground'
                ? 'bg-[#10D6A0] text-slate-950 shadow-sm font-extrabold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Glass Playground
          </button>
        </div>

        {/* R2.2 Visual Experiment Toggle */}
        <div className="hidden sm:flex items-center gap-1 p-0.5 rounded-xl bg-black/60 border border-slate-700/60 text-[11px] font-mono">
          <span className="text-slate-400 pl-2 pr-1 font-sans font-semibold text-[10px]">Variant:</span>
          <button
            onClick={() => onVariantChange('A')}
            className={`px-2 py-0.5 rounded-lg font-bold transition-all ${
              variant === 'A'
                ? 'bg-[#3278F6] text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
            title="Variant A: Subtle Atmospheric Glass"
          >
            A
          </button>
          <button
            onClick={() => onVariantChange('B')}
            className={`px-2 py-0.5 rounded-lg font-bold transition-all ${
              variant === 'B'
                ? 'bg-[#3278F6] text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
            title="Variant B: Layered Liquid Glass"
          >
            B
          </button>
          <button
            onClick={() => onVariantChange('C')}
            className={`px-2 py-0.5 rounded-lg font-bold transition-all ${
              variant === 'C'
                ? 'bg-slate-200 text-slate-950 shadow-sm font-extrabold'
                : 'text-slate-400 hover:text-white'
            }`}
            title="Variant C: Frosted Graphite"
          >
            C
          </button>
        </div>

        {/* Notifications */}
        <button
          className="relative p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors"
          title="Notifications"
        >
          <Bell className="w-4 h-4" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#F65F72] ring-2 ring-[#080F1F]"></span>
        </button>

        {/* User Profile */}
        <div className="flex items-center gap-2 pl-2 border-l border-slate-800">
          <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-xs font-bold text-white shadow-md ring-1 ring-blue-400/40">
            IK
          </div>
          <div className="hidden md:flex items-center gap-1">
            <span className="text-xs font-semibold text-slate-200">Trader</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </div>
        </div>
      </div>
    </header>
  );
};

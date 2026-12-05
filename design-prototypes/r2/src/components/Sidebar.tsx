import React from 'react';
import {
  LayoutDashboard,
  BookOpen,
  Edit3,
  FileSearch,
  Sparkles,
  Wallet,
  ShieldCheck,
  Settings,
  Zap,
} from 'lucide-react';

export type ActiveTab = 'overview' | 'journal' | 'editor' | 'detail' | 'playground';

interface SidebarProps {
  currentTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ currentTab, onSelectTab }) => {
  return (
    <aside className="w-[230px] shrink-0 min-h-screen bg-[rgba(7,12,23,0.88)] backdrop-blur-xl border-r border-[rgba(165,193,235,0.12)] flex flex-col justify-between p-3.5 select-none z-30">
      <div>
        {/* Brand Header */}
        <div className="flex items-center gap-2.5 px-2 py-3 mb-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-[#2563EB] to-[#38BDF8] flex items-center justify-center shadow-lg shadow-blue-500/25 text-white font-bold">
            <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
              <path d="M12 2L2 8.5V15.5L12 22L22 15.5V8.5L12 2ZM12 4.3L19.5 9.2V14.8L12 19.7L4.5 14.8V9.2L12 4.3Z" />
            </svg>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-[15px] tracking-tight text-white">Trading Intel</span>
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-500/15 text-[#38BDF8] border border-blue-500/25 font-mono">
              R2.1
            </span>
          </div>
        </div>

        {/* Navigation Group */}
        <div className="space-y-1">
          <div className="px-2 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Core Workspaces
          </div>

          <button
            onClick={() => onSelectTab('overview')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
              currentTab === 'overview'
                ? 'bg-[#3278F6] text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#162642]/60'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            <span>Overview Dashboard</span>
          </button>

          <button
            onClick={() => onSelectTab('journal')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
              currentTab === 'journal'
                ? 'bg-[#3278F6] text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#162642]/60'
            }`}
          >
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>Journal</span>
            <span className="ml-auto text-[10px] px-1.5 py-0.2 rounded-full bg-slate-800 text-slate-300 font-mono">
              3
            </span>
          </button>

          <button
            onClick={() => onSelectTab('editor')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
              currentTab === 'editor'
                ? 'bg-[#3278F6] text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#162642]/60'
            }`}
          >
            <Edit3 className="w-4 h-4 shrink-0 text-[#38BDF8]" />
            <span>Trade Editor</span>
            <span className="ml-auto text-[9px] px-1.5 py-0.2 rounded bg-blue-500/15 text-blue-300 font-mono font-bold">
              NEW
            </span>
          </button>

          <button
            onClick={() => onSelectTab('detail')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
              currentTab === 'detail'
                ? 'bg-[#3278F6] text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#162642]/60'
            }`}
          >
            <FileSearch className="w-4 h-4 shrink-0 text-[#A278F7]" />
            <span>Trade Detail View</span>
            <span className="ml-auto text-[9px] px-1.5 py-0.2 rounded bg-purple-500/15 text-purple-300 font-mono font-bold">
              NEW
            </span>
          </button>

          <button
            onClick={() => onSelectTab('playground')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
              currentTab === 'playground'
                ? 'bg-[#3278F6] text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#162642]/60'
            }`}
          >
            <Sparkles className="w-4 h-4 shrink-0 text-[#10D6A0]" />
            <span>Glass Playground</span>
            <span className="ml-auto text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 font-mono font-bold">
              SPEC
            </span>
          </button>
        </div>

        {/* Section 2 */}
        <div className="space-y-1 mt-6">
          <div className="px-2 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Prop Operations
          </div>

          <button
            onClick={() => onSelectTab('journal')}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-[#162642]/60 transition-all"
          >
            <Wallet className="w-4 h-4 shrink-0" />
            <span>Accounts</span>
            <span className="ml-auto text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 font-mono">
              4
            </span>
          </button>

          <button
            onClick={() => onSelectTab('detail')}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-[#162642]/60 transition-all"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Delayed Review</span>
          </button>
        </div>
      </div>

      {/* Bottom Liquid Glass Card */}
      <div className="mt-auto pt-3">
        <div className="glass-panel rounded-2xl p-3 space-y-1.5">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-blue-500/20 text-[#38BDF8] flex items-center justify-center">
              <Zap className="w-3.5 h-3.5" />
            </div>
            <div>
              <div className="text-[11px] font-bold text-white leading-tight">Liquid Glass R2.1</div>
              <div className="text-[9px] text-[#10D6A0] font-medium">Refined Midnight Surface</div>
            </div>
          </div>
          <div className="text-[10px] text-slate-300 leading-snug">
            Spec: blur(22px) + subtle specular + deep midnight background.
          </div>
          <div className="pt-2 border-t border-slate-700/50 flex items-center justify-between text-[10px]">
            <span className="text-slate-400">Environment</span>
            <span className="font-mono font-bold text-[#38BDF8]">R2.1 Isolated</span>
          </div>
        </div>
      </div>
    </aside>
  );
};

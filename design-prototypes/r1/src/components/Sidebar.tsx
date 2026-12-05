import React from 'react';
import {
  LayoutDashboard,
  BookOpen,
  Lightbulb,
  BarChart3,
  Wallet,
  ShieldCheck,
  Sparkles,
  Paperclip,
  Settings,
  ShieldAlert,
  Zap,
} from 'lucide-react';

interface SidebarProps {
  currentTab: 'journal' | 'overview';
  onSelectTab: (tab: 'journal' | 'overview') => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ currentTab, onSelectTab }) => {
  return (
    <aside className="w-[230px] shrink-0 min-h-screen bg-[#0A1224]/90 border-r border-[rgba(148,163,184,0.12)] flex flex-col justify-between p-3.5 select-none z-30">
      <div>
        {/* Brand Header */}
        <div className="flex items-center gap-2.5 px-2 py-3 mb-4">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-[#2563EB] to-[#38BDF8] flex items-center justify-center shadow-lg shadow-blue-500/20 text-white font-bold">
            <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
              <path d="M12 2L2 8.5V15.5L12 22L22 15.5V8.5L12 2ZM12 4.3L19.5 9.2V14.8L12 19.7L4.5 14.8V9.2L12 4.3Z" />
            </svg>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-[15px] tracking-tight text-white">Trading Intelligence</span>
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-500/15 text-[#38BDF8] border border-blue-500/20">
              V2
            </span>
          </div>
        </div>

        {/* Navigation Group 1 */}
        <div className="space-y-1">
          <div className="px-2 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Trading Intelligence
          </div>

          <button
            onClick={() => onSelectTab('overview')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
              currentTab === 'overview'
                ? 'bg-[#3278F6] text-white shadow-md shadow-blue-600/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#17263D]/60'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            <span>Overview</span>
          </button>

          <button
            onClick={() => onSelectTab('journal')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
              currentTab === 'journal'
                ? 'bg-[#3278F6] text-white shadow-md shadow-blue-600/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#17263D]/60'
            }`}
          >
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>Journal</span>
            <span className="ml-auto text-[10px] px-1.5 py-0.2 rounded-full bg-slate-800 text-slate-300 font-mono">
              13
            </span>
          </button>

          <button
            onClick={() => onSelectTab('overview')}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-[#17263D]/60 transition-all"
          >
            <Lightbulb className="w-4 h-4 shrink-0" />
            <span>Trading Ideas</span>
            <span className="ml-auto w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
          </button>

          <button
            onClick={() => onSelectTab('overview')}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-[#17263D]/60 transition-all"
          >
            <BarChart3 className="w-4 h-4 shrink-0" />
            <span>Analytics</span>
          </button>

          <button
            onClick={() => onSelectTab('journal')}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-[#17263D]/60 transition-all"
          >
            <Wallet className="w-4 h-4 shrink-0" />
            <span>Accounts</span>
            <span className="ml-auto text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 font-mono">
              2
            </span>
          </button>

          <button
            onClick={() => onSelectTab('journal')}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-[#17263D]/60 transition-all"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Review & Learn</span>
          </button>

          <button
            onClick={() => onSelectTab('overview')}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-[#17263D]/60 transition-all"
          >
            <Sparkles className="w-4 h-4 shrink-0 text-[#A278F7]" />
            <span>AI Intelligence</span>
          </button>
        </div>

        {/* Navigation Group 2: Tools */}
        <div className="space-y-1 mt-6">
          <div className="px-2 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Tools
          </div>

          <button className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-[#17263D]/60 transition-all">
            <Paperclip className="w-4 h-4 shrink-0" />
            <span>Attachments</span>
          </button>

          <button className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-[#17263D]/60 transition-all">
            <Settings className="w-4 h-4 shrink-0" />
            <span>Settings</span>
          </button>
        </div>
      </div>

      {/* Bottom Prop & Status Widget */}
      <div className="mt-auto pt-4">
        <div className="p-3 rounded-2xl bg-gradient-to-b from-[#13223A]/90 to-[#0F1B2E]/90 border border-slate-700/30 shadow-lg">
          <div className="flex items-center gap-2 mb-1.5">
            <div className="w-6 h-6 rounded-md bg-blue-500/20 text-[#38BDF8] flex items-center justify-center">
              <Zap className="w-3.5 h-3.5" />
            </div>
            <div>
              <div className="text-[11px] font-bold text-white leading-tight">Continuous Intel</div>
              <div className="text-[9px] text-emerald-400 font-medium">Synchronized & Active</div>
            </div>
          </div>
          <div className="text-[10px] text-slate-400 leading-snug mt-1">
            Midnight Glass UI · High Contrast Data Matrix · Zero Lag
          </div>
          <div className="mt-2.5 pt-2 border-t border-slate-800/60 flex items-center justify-between text-[10px]">
            <span className="text-slate-400">Environment</span>
            <span className="font-mono text-[10px] font-semibold text-blue-400">R1 Prototype</span>
          </div>
        </div>
      </div>
    </aside>
  );
};

import React from 'react';
import {
  LayoutDashboard,
  BookOpen,
  PenTool,
  Bot,
  Clock,
  Briefcase,
  UploadCloud,
  Sparkles,
  Layout,
  ExternalLink,
  Compass,
} from 'lucide-react';
import { useUITheme } from '../../../context/UIThemeContext';

export type MidnightTab =
  | 'overview'
  | 'journal'
  | 'editor'
  | 'ai'
  | 'review'
  | 'workspace'
  | 'import'
  | 'sandbox';

interface MidnightSidebarProps {
  currentTab: MidnightTab;
  onSelectTab: (tab: MidnightTab) => void;
  openExecutionsCount?: number;
}

export const MidnightSidebar: React.FC<MidnightSidebarProps> = ({
  currentTab,
  onSelectTab,
  openExecutionsCount = 0,
}) => {
  const { setTheme } = useUITheme();

  return (
    <aside className="w-[230px] shrink-0 min-h-screen bg-[rgba(7,12,23,0.88)] backdrop-blur-xl border-r border-[rgba(165,193,235,0.14)] flex flex-col justify-between p-3.5 select-none z-30">
      <div className="space-y-4">
        {/* Brand Header */}
        <div className="flex items-center gap-2.5 px-2 py-2">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-[#2563EB] to-[#38BDF8] flex items-center justify-center shadow-lg shadow-blue-500/25 text-white font-bold text-xs tracking-wider">
            TI
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-[13px] tracking-tight text-white leading-tight">
                Trading Intel
              </span>
              <span className="text-[9px] font-mono font-bold px-1 py-0.2 rounded bg-blue-500/15 text-[#38BDF8] border border-blue-500/25">
                V2
              </span>
            </div>
            <span className="text-[10px] text-blue-300/70 font-medium">Midnight Glass</span>
          </div>
        </div>

        {/* Navigation Group */}
        <div className="space-y-1">
          <div className="px-2 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Workspaces
          </div>

          <button
            type="button"
            data-testid="midnight-nav-overview"
            onClick={() => onSelectTab('overview')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
              currentTab === 'overview'
                ? 'bg-[#3278F6] text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#162642]/60'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0 text-[#38BDF8]" />
            <span>Overview</span>
            <span className="ml-auto text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-mono font-bold">
              LIVE
            </span>
          </button>

          <button
            type="button"
            data-testid="midnight-nav-journal"
            onClick={() => onSelectTab('journal')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
              currentTab === 'journal'
                ? 'bg-[#3278F6] text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#162642]/60'
            }`}
          >
            <BookOpen className="w-4 h-4 shrink-0 text-slate-300" />
            <span>Journal</span>
            {openExecutionsCount > 0 && (
              <span className="ml-auto text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-mono font-bold">
                {openExecutionsCount} open
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="midnight-nav-editor"
            onClick={() => onSelectTab('editor')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
              currentTab === 'editor'
                ? 'bg-[#3278F6] text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#162642]/60'
            }`}
          >
            <PenTool className="w-4 h-4 shrink-0 text-slate-300" />
            <span>Trade Editor</span>
          </button>

          <button
            type="button"
            data-testid="midnight-nav-ai"
            onClick={() => onSelectTab('ai')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
              currentTab === 'ai'
                ? 'bg-[#3278F6] text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#162642]/60'
            }`}
          >
            <Bot className="w-4 h-4 shrink-0 text-[#A278F7]" />
            <span>AI Intelligence</span>
          </button>

          <button
            type="button"
            data-testid="midnight-nav-review"
            onClick={() => onSelectTab('review')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
              currentTab === 'review'
                ? 'bg-[#3278F6] text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#162642]/60'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0 text-slate-300" />
            <span>Review</span>
          </button>

          <button
            type="button"
            data-testid="midnight-nav-workspace"
            onClick={() => onSelectTab('workspace')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
              currentTab === 'workspace'
                ? 'bg-[#3278F6] text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#162642]/60'
            }`}
          >
            <Briefcase className="w-4 h-4 shrink-0 text-slate-300" />
            <span>Workspace</span>
          </button>

          <button
            type="button"
            data-testid="midnight-nav-import"
            onClick={() => onSelectTab('import')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
              currentTab === 'import'
                ? 'bg-[#3278F6] text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#162642]/60'
            }`}
          >
            <UploadCloud className="w-4 h-4 shrink-0 text-slate-300" />
            <span>Import</span>
          </button>

          <button
            type="button"
            data-testid="midnight-nav-sandbox"
            onClick={() => onSelectTab('sandbox')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
              currentTab === 'sandbox'
                ? 'bg-[#3278F6] text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'text-slate-400 hover:text-[#38bdf8] hover:bg-[#162642]/60'
            }`}
          >
            <Compass className="w-4 h-4 shrink-0 text-[#38bdf8]" />
            <span>Visual Tool (Beta)</span>
          </button>
        </div>
      </div>

      {/* Bottom Switcher Card */}
      <div className="space-y-2 pt-3 border-t border-[rgba(165,193,235,0.12)]">
        <div className="subtle-glass p-2.5 rounded-xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[#38BDF8]" />
              UI Mode
            </span>
            <span className="text-[9px] font-mono text-blue-300 bg-blue-500/20 px-1.5 py-0.2 rounded border border-blue-500/30">
              Midnight
            </span>
          </div>

          <button
            type="button"
            onClick={() => setTheme('classic')}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-[#0A1020]/80 hover:bg-[#101C31] border border-slate-700/60 text-slate-300 hover:text-white text-[11px] font-medium transition-colors"
          >
            <Layout className="w-3 h-3 text-slate-400" />
            <span>Switch to Classic UI</span>
          </button>
        </div>

        <div className="text-[10px] text-center text-slate-500 font-mono">
          Trading Intelligence V2.0
        </div>
      </div>
    </aside>
  );
};

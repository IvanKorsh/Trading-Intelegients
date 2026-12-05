import React, { useState } from 'react';
import { StrategiesWorkspaceTab } from './StrategiesWorkspaceTab';
import { FactorsWorkspaceTab } from './FactorsWorkspaceTab';
import { InstrumentsWorkspaceTab } from './InstrumentsWorkspaceTab';
import { AccountsWorkspaceTab } from './AccountsWorkspaceTab';
import {
  Briefcase,
  Sparkles,
  SlidersHorizontal,
  Globe,
  CreditCard,
  Key,
  Archive,
  Palette,
} from 'lucide-react';
import { AIConnectionsView } from '../ai/AIConnectionsView';
import { BackupsWorkspaceTab } from './BackupsWorkspaceTab';
import { ThemeSwitcher } from '../../components/ThemeSwitcher';

interface WorkspaceViewProps {
  onEditTrade?: (id: number) => void;
  defaultSubTab?: 'strategies' | 'factors' | 'instruments' | 'accounts' | 'ai_connections' | 'backups' | 'settings';
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  onEditTrade,
  defaultSubTab = 'strategies',
}) => {
  const [activeSubTab, setActiveSubTab] = useState<
    'strategies' | 'factors' | 'instruments' | 'accounts' | 'ai_connections' | 'backups' | 'settings'
  >(defaultSubTab);

  return (
    <div className="max-w-7xl mx-auto px-4 py-5 space-y-5">
      {/* Workspace Header */}
      <div className="bg-[#161719] border border-[#26282c] rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#ededed] tracking-wide flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-[#1f2227] border border-[#2d3036] flex items-center justify-center text-[#38bdf8]">
                <Briefcase className="w-4 h-4" />
              </div>
              <span>Trading Workspace</span>
            </h2>
            <p className="text-xs text-[#8a8d93]">
              Єдиний простір для керування торговими стратегіями, бібліотекою факторів, довідником інструментів та операційними рахунками.
            </p>
          </div>
        </div>

        {/* Sub-tabs Navigation */}
        <div className="flex items-center gap-1.5 border-t border-[#26282c] pt-3 overflow-x-auto">
          <button
            type="button"
            data-testid="workspace-subtab-strategies"
            onClick={() => setActiveSubTab('strategies')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition border whitespace-nowrap ${
              activeSubTab === 'strategies'
                ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed] shadow-sm'
                : 'bg-transparent border-transparent text-[#8a8d93] hover:text-[#ededed] hover:bg-[#121315]'
            }`}
          >
            <Sparkles className={`w-3.5 h-3.5 ${activeSubTab === 'strategies' ? 'text-[#38bdf8]' : 'text-[#8a8d93]'}`} />
            <span>Стратегії</span>
          </button>

          <button
            type="button"
            data-testid="workspace-subtab-factors"
            onClick={() => setActiveSubTab('factors')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition border whitespace-nowrap ${
              activeSubTab === 'factors'
                ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed] shadow-sm'
                : 'bg-transparent border-transparent text-[#8a8d93] hover:text-[#ededed] hover:bg-[#121315]'
            }`}
          >
            <SlidersHorizontal className={`w-3.5 h-3.5 ${activeSubTab === 'factors' ? 'text-[#38bdf8]' : 'text-[#8a8d93]'}`} />
            <span>Фактори сетапу</span>
          </button>

          <button
            type="button"
            data-testid="workspace-subtab-instruments"
            onClick={() => setActiveSubTab('instruments')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition border whitespace-nowrap ${
              activeSubTab === 'instruments'
                ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed] shadow-sm'
                : 'bg-transparent border-transparent text-[#8a8d93] hover:text-[#ededed] hover:bg-[#121315]'
            }`}
          >
            <Globe className={`w-3.5 h-3.5 ${activeSubTab === 'instruments' ? 'text-[#38bdf8]' : 'text-[#8a8d93]'}`} />
            <span>Інструменти</span>
          </button>

          <button
            type="button"
            data-testid="workspace-subtab-accounts"
            onClick={() => setActiveSubTab('accounts')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition border whitespace-nowrap ${
              activeSubTab === 'accounts'
                ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed] shadow-sm'
                : 'bg-transparent border-transparent text-[#8a8d93] hover:text-[#ededed] hover:bg-[#121315]'
            }`}
          >
            <CreditCard className={`w-3.5 h-3.5 ${activeSubTab === 'accounts' ? 'text-[#38bdf8]' : 'text-[#8a8d93]'}`} />
            <span>Торгові рахунки</span>
          </button>

          <button
            type="button"
            data-testid="workspace-subtab-ai"
            onClick={() => setActiveSubTab('ai_connections')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition border whitespace-nowrap ${
              activeSubTab === 'ai_connections'
                ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed] shadow-sm'
                : 'bg-transparent border-transparent text-[#8a8d93] hover:text-[#ededed] hover:bg-[#121315]'
            }`}
          >
            <Key className={`w-3.5 h-3.5 ${activeSubTab === 'ai_connections' ? 'text-[#38bdf8]' : 'text-[#8a8d93]'}`} />
            <span>AI Підключення</span>
          </button>

          <button
            type="button"
            data-testid="workspace-subtab-backups"
            onClick={() => setActiveSubTab('backups')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition border whitespace-nowrap ${
              activeSubTab === 'backups'
                ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed] shadow-sm'
                : 'bg-transparent border-transparent text-[#8a8d93] hover:text-[#ededed] hover:bg-[#121315]'
            }`}
          >
            <Archive className={`w-3.5 h-3.5 ${activeSubTab === 'backups' ? 'text-[#38bdf8]' : 'text-[#8a8d93]'}`} />
            <span>Резервні копії</span>
          </button>

          <button
            type="button"
            data-testid="workspace-subtab-settings"
            onClick={() => setActiveSubTab('settings')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition border whitespace-nowrap ${
              activeSubTab === 'settings'
                ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed] shadow-sm'
                : 'bg-transparent border-transparent text-[#8a8d93] hover:text-[#ededed] hover:bg-[#121315]'
            }`}
          >
            <Palette className={`w-3.5 h-3.5 ${activeSubTab === 'settings' ? 'text-[#38bdf8]' : 'text-[#8a8d93]'}`} />
            <span>Налаштування UI</span>
          </button>
        </div>
      </div>

      {/* Tab Content */}
      <div className="pt-1">
        {activeSubTab === 'strategies' && <StrategiesWorkspaceTab onEditTrade={onEditTrade} />}
        {activeSubTab === 'factors' && <FactorsWorkspaceTab />}
        {activeSubTab === 'instruments' && <InstrumentsWorkspaceTab />}
        {activeSubTab === 'accounts' && <AccountsWorkspaceTab onEditTrade={onEditTrade} />}
        {activeSubTab === 'ai_connections' && <AIConnectionsView />}
        {activeSubTab === 'backups' && <BackupsWorkspaceTab />}
        {activeSubTab === 'settings' && (
          <div className="space-y-4">
            <ThemeSwitcher variant="settings-card" />
          </div>
        )}
      </div>
    </div>
  );
};

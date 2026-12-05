import React, { useState, useEffect } from 'react';
import { MidnightSidebar } from './MidnightSidebar';
import type { MidnightTab } from './MidnightSidebar';
import { MidnightHeader } from './MidnightHeader';
import { MidnightOverviewDashboard } from '../overview/MidnightOverviewDashboard';
import { MidnightJournalView } from '../journal/MidnightJournalView';
import { MidnightTradeEditor } from '../editor/MidnightTradeEditor';
import { fetchAccounts } from '../../../api/accounts';
import type { Account } from '../../../types/trade';

// Fallback to Classic components for unmigrated routes in Phase 2
import { WorkspaceView } from '../../workspace/WorkspaceView';
import { ReviewView } from '../../review/ReviewView';
import { AIView } from '../../ai/AIView';
import { ImportView } from '../../import/ImportView';
import { PositionToolPrototype } from '../../sandbox/PositionToolPrototype';
import { Sparkles, Info } from 'lucide-react';

interface MidnightLayoutProps {
  initialTab?: MidnightTab;
}

export const MidnightLayout: React.FC<MidnightLayoutProps> = ({
  initialTab = 'overview',
}) => {
  const [currentTab, setCurrentTab] = useState<MidnightTab>(initialTab);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);
  const [editingTradeId, setEditingTradeId] = useState<number | null>(null);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const loadAccounts = async () => {
    setIsRefreshing(true);
    try {
      const accList = await fetchAccounts();
      setAccounts(accList);
      // If no account selected yet, default to first account if present
      if (selectedAccountId === null && accList.length > 0) {
        setSelectedAccountId(accList[0].id);
      }
    } catch (err) {
      console.error('Failed to load accounts in MidnightLayout:', err);
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadAccounts();
  }, []);

  useEffect(() => {
    const checkHash = () => {
      if (window.location.hash === '#/sandbox/chart' || window.location.hash === '#/sandbox' || window.location.pathname.includes('/sandbox')) {
        setCurrentTab('sandbox');
      }
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  const handleEditFromJournal = (ideaId: number) => {
    setEditingTradeId(ideaId);
    setCurrentTab('editor');
  };

  const handleFinishEdit = () => {
    setEditingTradeId(null);
    setCurrentTab('journal');
  };

  const handleOpenNewTrade = () => {
    setEditingTradeId(null);
    setCurrentTab('editor');
  };

  const isUnmigratedRoute =
    currentTab !== 'overview' &&
    currentTab !== 'journal' &&
    currentTab !== 'editor' &&
    currentTab !== 'sandbox';

  return (
    <div className="h-screen theme-midnight-glass flex flex-row relative overflow-hidden selection:bg-[#3278F6]/30">
      {/* Fixed Left Midnight Glass Sidebar */}
      <MidnightSidebar
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        <MidnightHeader
          accounts={accounts}
          selectedAccountId={selectedAccountId}
          onSelectAccount={setSelectedAccountId}
          onNewTrade={handleOpenNewTrade}
          onRefresh={loadAccounts}
          isRefreshing={isRefreshing}
        />

        <main className="flex-1 overflow-y-auto overflow-x-hidden relative">
          {/* Phase 1 Working Screen: Midnight Glass Overview Dashboard */}
          {currentTab === 'overview' && (
            <MidnightOverviewDashboard
              selectedAccountId={selectedAccountId}
              onSelectAccount={setSelectedAccountId}
              onOpenTrade={handleEditFromJournal}
              onViewAllJournal={() => setCurrentTab('journal')}
              onNewTrade={handleOpenNewTrade}
            />
          )}

          {/* Phase 2A Working Screen: Native Midnight Glass Trading Journal */}
          {currentTab === 'journal' && (
            <MidnightJournalView
              globalAccountId={selectedAccountId}
              onSelectGlobalAccount={setSelectedAccountId}
              onEditTrade={handleEditFromJournal}
              onOpenNewTrade={handleOpenNewTrade}
            />
          )}

          {/* Phase 2B Working Screen: Native Midnight Glass Trade Editor */}
          {currentTab === 'editor' && (
            <MidnightTradeEditor
              key={editingTradeId ? `edit-${editingTradeId}` : 'new'}
              editIdeaId={editingTradeId}
              onFinishEdit={handleFinishEdit}
            />
          )}

          {/* Visual Position Tool Prototype Sandbox */}
          {currentTab === 'sandbox' && (
            <div className="p-4 max-w-[1780px] mx-auto w-full">
              <PositionToolPrototype />
            </div>
          )}

          {/* Integrated Secondary Modules inside Midnight Glass Shell */}
          {isUnmigratedRoute && (
            <div className="p-4 max-w-[1780px] mx-auto w-full">
              <div className="classic-fallback-wrapper rounded-2xl liquid-glass border border-slate-700/60 p-2 sm:p-4 shadow-xl">
                {currentTab === 'ai' && (
                  <AIView onOpenTrade={handleEditFromJournal} />
                )}

                {currentTab === 'review' && <ReviewView />}

                {currentTab === 'workspace' && (
                  <WorkspaceView onEditTrade={handleEditFromJournal} />
                )}

                {currentTab === 'import' && <ImportView />}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

import React, { useState, useEffect } from 'react';
import { TradeEditor } from './features/editor/TradeEditor';
import { JournalView } from './features/journal/JournalView';
import { AnalyticsDashboard } from './features/analytics/AnalyticsDashboard';
import { WorkspaceView } from './features/workspace/WorkspaceView';
import { ReviewView } from './features/review/ReviewView';
import { AIView } from './features/ai/AIView';
import { ImportView } from './features/import/ImportView';
import { PositionToolPrototype } from './features/sandbox/PositionToolPrototype';
import { BookOpen, PenTool, BarChart3, Briefcase, Clock, Bot, UploadCloud, Compass } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { UIThemeProvider, useUITheme } from './context/UIThemeContext';
import { ThemeSwitcher } from './components/ThemeSwitcher';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { MidnightLayout } from './features/midnight/layout/MidnightLayout';

const AppContent: React.FC = () => {
  const { t } = useTranslation();
  const { theme } = useUITheme();
  const [activeTab, setActiveTab] = useState<'editor' | 'journal' | 'analytics' | 'workspace' | 'review' | 'ai' | 'import' | 'sandbox'>('analytics');
  const [editingTradeId, setEditingTradeId] = useState<number | null>(null);
  const [returnTab, setReturnTab] = useState<'journal' | 'analytics'>('journal');

  // Listen to hash changes for hidden sandbox route (e.g. #/sandbox/chart or /sandbox)
  useEffect(() => {
    const checkHashRoute = () => {
      const hash = window.location.hash;
      const path = window.location.pathname;
      if (hash === '#/sandbox/chart' || hash === '#/sandbox' || path.includes('/sandbox')) {
        setActiveTab('sandbox');
      }
    };
    checkHashRoute();
    window.addEventListener('hashchange', checkHashRoute);
    return () => window.removeEventListener('hashchange', checkHashRoute);
  }, []);

  // If user selected Midnight Glass UI mode, render the modern Midnight Glass layout shell
  if (theme === 'midnight_glass') {
    return <MidnightLayout />;
  }

  const handleEditFromJournal = (ideaId: number) => {
    setEditingTradeId(ideaId);
    setReturnTab('journal');
    setActiveTab('editor');
  };

  const handleFinishEdit = () => {
    setEditingTradeId(null);
    setActiveTab(returnTab);
  };

  const handleOpenNewTrade = () => {
    setEditingTradeId(null);
    setReturnTab('journal');
    setActiveTab('editor');
  };

  const handleOpenTradeFromAnalytics = (ideaId: number) => {
    setEditingTradeId(ideaId);
    setReturnTab('analytics');
    setActiveTab('editor');
  };

  return (
    <div className="min-h-screen bg-[#0d0e10] text-[#ededed] flex flex-col font-sans selection:bg-[#26282c] selection:text-[#ededed]">
      {/* Top Main Navigation Bar */}
      <header className="border-b border-[#26282c] bg-[#111213]/95 backdrop-blur sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 h-13 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-[#1c1d20] border border-[#26282c] flex items-center justify-center text-[#ededed] font-bold text-xs tracking-wider shadow-sm">
              TI
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-xs tracking-wider text-[#ededed]">
                TRADING INTELLIGENCE
              </span>
              <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-[#1c1d20] text-[#8a8d93] border border-[#26282c]">
                V2
              </span>
            </div>
          </div>

          {/* Navigation Links + Theme Switcher */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <nav className="flex items-center gap-1 overflow-x-auto scrollbar-none py-1 min-w-0">
              <button
                data-testid="analytics-tab-btn"
                onClick={() => setActiveTab('analytics')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition border whitespace-nowrap shrink-0 ${
                  activeTab === 'analytics'
                    ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed] shadow-sm'
                    : 'bg-transparent border-transparent text-[#8a8d93] hover:text-[#ededed] hover:bg-[#161719]'
                }`}
              >
                <BarChart3 className={`w-3.5 h-3.5 ${activeTab === 'analytics' ? 'text-[#ededed]' : 'text-[#8a8d93]'}`} />
                {t('nav.analytics')}
              </button>

              <button
                data-testid="journal-tab-btn"
                onClick={() => setActiveTab('journal')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition border whitespace-nowrap shrink-0 ${
                  activeTab === 'journal'
                    ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed] shadow-sm'
                    : 'bg-transparent border-transparent text-[#8a8d93] hover:text-[#ededed] hover:bg-[#161719]'
                }`}
              >
                <BookOpen className={`w-3.5 h-3.5 ${activeTab === 'journal' ? 'text-[#ededed]' : 'text-[#8a8d93]'}`} />
                {t('nav.journal')}
              </button>

              <button
                data-testid="ai-tab-btn"
                onClick={() => setActiveTab('ai')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition border whitespace-nowrap shrink-0 ${
                  activeTab === 'ai'
                    ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed] shadow-sm'
                    : 'bg-transparent border-transparent text-[#8a8d93] hover:text-[#ededed] hover:bg-[#161719]'
                }`}
              >
                <Bot className={`w-3.5 h-3.5 ${activeTab === 'ai' ? 'text-[#ededed]' : 'text-[#8a8d93]'}`} />
                {t('nav.ai')}
              </button>

              <button
                data-testid="review-tab-btn"
                onClick={() => setActiveTab('review')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition border whitespace-nowrap shrink-0 ${
                  activeTab === 'review'
                    ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed] shadow-sm'
                    : 'bg-transparent border-transparent text-[#8a8d93] hover:text-[#ededed] hover:bg-[#161719]'
                }`}
              >
                <Clock className={`w-3.5 h-3.5 ${activeTab === 'review' ? 'text-[#ededed]' : 'text-[#8a8d93]'}`} />
                {t('nav.review')}
              </button>

              <button
                data-testid="workspace-tab-btn"
                onClick={() => setActiveTab('workspace')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition border whitespace-nowrap shrink-0 ${
                  activeTab === 'workspace'
                    ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed] shadow-sm'
                    : 'bg-transparent border-transparent text-[#8a8d93] hover:text-[#ededed] hover:bg-[#161719]'
                }`}
              >
                <Briefcase className={`w-3.5 h-3.5 ${activeTab === 'workspace' ? 'text-[#ededed]' : 'text-[#8a8d93]'}`} />
                {t('nav.workspace')}
              </button>

              <button
                data-testid="import-tab-btn"
                onClick={() => setActiveTab('import')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition border whitespace-nowrap shrink-0 ${
                  activeTab === 'import'
                    ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed] shadow-sm'
                    : 'bg-transparent border-transparent text-[#8a8d93] hover:text-[#ededed] hover:bg-[#161719]'
                }`}
              >
                <UploadCloud className={`w-3.5 h-3.5 ${activeTab === 'import' ? 'text-[#ededed]' : 'text-[#8a8d93]'}`} />
                {t('nav.import')}
              </button>

              <button
                data-testid="editor-tab-btn"
                onClick={() => {
                  setEditingTradeId(null);
                  setActiveTab('editor');
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition border whitespace-nowrap shrink-0 ${
                  activeTab === 'editor'
                    ? 'bg-[#1c1d20] border-[#3e4147] text-[#ededed] shadow-sm'
                    : 'bg-transparent border-transparent text-[#8a8d93] hover:text-[#ededed] hover:bg-[#161719]'
                }`}
              >
                <PenTool className={`w-3.5 h-3.5 ${activeTab === 'editor' ? 'text-[#ededed]' : 'text-[#8a8d93]'}`} />
                {t('nav.editor')}
              </button>

              <button
                data-testid="sandbox-tab-btn"
                onClick={() => setActiveTab('sandbox')}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition border whitespace-nowrap shrink-0 ${
                  activeTab === 'sandbox'
                    ? 'bg-[#142333] border-[#38bdf8] text-[#38bdf8] shadow-sm'
                    : 'bg-transparent border-transparent text-[#64748b] hover:text-[#38bdf8] hover:bg-[#161719]'
                }`}
                title="Visual Position Tool Prototype (Sandbox)"
              >
                <Compass className="w-3.5 h-3.5 text-[#38bdf8]" />
                <span className="hidden lg:inline text-[11px] font-semibold">🧪 Sandbox</span>
              </button>
            </nav>

            {/* Seamless Language + UI Mode Switchers */}
            <div className="flex items-center gap-2 pl-2 border-l border-[#26282c] shrink-0">
              <LanguageSwitcher variant="pill" />
              <ThemeSwitcher variant="pill" />
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 pb-16">
        {activeTab === 'sandbox' ? (
          <PositionToolPrototype />
        ) : activeTab === 'analytics' ? (
          <AnalyticsDashboard
            onOpenTradeInJournal={handleOpenTradeFromAnalytics}
          />
        ) : activeTab === 'workspace' ? (
          <WorkspaceView
            onEditTrade={handleEditFromJournal}
          />
        ) : activeTab === 'editor' ? (
          <TradeEditor
            key={editingTradeId ? `edit-${editingTradeId}` : 'new'}
            editIdeaId={editingTradeId}
            onFinishEdit={handleFinishEdit}
          />
        ) : activeTab === 'review' ? (
          <ReviewView />
        ) : activeTab === 'ai' ? (
          <AIView onOpenTrade={handleEditFromJournal} />
        ) : activeTab === 'import' ? (
          <ImportView />
        ) : (
          <JournalView
            onEditTrade={handleEditFromJournal}
            onOpenNewTrade={handleOpenNewTrade}
          />
        )}
      </main>
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <UIThemeProvider>
      <AppContent />
    </UIThemeProvider>
  );
};

export default App;

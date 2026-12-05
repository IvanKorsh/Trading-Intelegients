import React, { useState } from 'react';
import { Sidebar, ActiveTab } from './components/Sidebar';
import { Header } from './components/Header';
import { TradeEditor } from './components/TradeEditor';
import { TradeDetail } from './components/TradeDetail';
import { QuickCloseModal } from './components/QuickCloseModal';
import { ScreenshotModal } from './components/ScreenshotModal';
import { GlassPlayground } from './components/GlassPlayground';
import { INITIAL_IDEAS } from './data/mockData';
import { TradingIdea, TradeUpdate, Execution } from './types';
import {
  Layers,
  Sparkles,
  ArrowRight,
  TrendingUp,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Plus,
} from 'lucide-react';

export default function App() {
  const [currentTab, setCurrentTab] = useState<ActiveTab>('editor'); // Default to Trade Editor (main focus of R2)
  const [searchQuery, setSearchQuery] = useState('');
  const [ideas, setIdeas] = useState<TradingIdea[]>(INITIAL_IDEAS);
  const [selectedIdeaId, setSelectedIdeaId] = useState<string>('idea-eth-02'); // ETHUSDT has active open executions
  const [experimentVariant, setExperimentVariant] = useState<'A' | 'B' | 'C'>('B');


  // Quick close modal state
  const [quickCloseModal, setQuickCloseModal] = useState<{
    isOpen: boolean;
    ideaId: string | null;
    executionId: string | null;
  }>({
    isOpen: false,
    ideaId: null,
    executionId: null,
  });

  // Screenshot modal state
  const [screenshotModal, setScreenshotModal] = useState<{
    isOpen: boolean;
    imageUrl: string;
    title: string;
  }>({
    isOpen: false,
    imageUrl: '',
    title: '',
  });

  const selectedIdea = ideas.find((i) => i.id === selectedIdeaId) || ideas[0];

  // Open Screenshot Viewer
  const handleOpenScreenshot = (imageUrl: string, title: string) => {
    setScreenshotModal({
      isOpen: true,
      imageUrl,
      title,
    });
  };

  // Trigger Quick Close Modal
  const handleTriggerQuickClose = (idea: TradingIdea, executionId: string) => {
    setQuickCloseModal({
      isOpen: true,
      ideaId: idea.id,
      executionId,
    });
  };

  // Confirm Close Execution
  const handleConfirmClose = (
    ideaId: string,
    executionId: string,
    closedData: {
      result: 'Win' | 'Lose' | 'BE';
      exitPrice: number;
      exitTime: string;
      realizedR: number;
      pnlUsd: number;
      exitReason: string;
      managementComment: string;
      exitScreenshotUrl: string;
    }
  ) => {
    setIdeas((prevIdeas) =>
      prevIdeas.map((idea) => {
        if (idea.id !== ideaId) return idea;

        const updatedExecs = idea.executions.map((exec) => {
          if (exec.id !== executionId) return exec;
          return {
            ...exec,
            status: 'Closed' as const,
            exitPrice: closedData.exitPrice,
            exitTime: closedData.exitTime,
            realizedR: closedData.realizedR,
            pnlUsd: closedData.pnlUsd,
            exitDocumentation: {
              exitReason: closedData.exitReason,
              managementComment: closedData.managementComment,
              exitScreenshotUrl: closedData.exitScreenshotUrl,
            },
          };
        });

        const allClosed = updatedExecs.every((e) => e.status === 'Closed');

        return {
          ...idea,
          status: allClosed ? ('Closed' as const) : idea.status,
          closeDate: allClosed ? 'Just now' : null,
          executions: updatedExecs,
        };
      })
    );
  };

  // Save Idea from Editor
  const handleSaveIdea = (savedIdea: TradingIdea) => {
    setIdeas((prevIdeas) => {
      const exists = prevIdeas.some((i) => i.id === savedIdea.id);
      if (exists) {
        return prevIdeas.map((i) => (i.id === savedIdea.id ? savedIdea : i));
      } else {
        return [savedIdea, ...prevIdeas];
      }
    });
    setSelectedIdeaId(savedIdea.id);
    setCurrentTab('detail'); // Navigate to detail view to inspect result
  };

  // Post Trade Update
  const handleAddTradeUpdate = (ideaId: string, update: TradeUpdate) => {
    setIdeas((prevIdeas) =>
      prevIdeas.map((idea) => {
        if (idea.id !== ideaId) return idea;
        return {
          ...idea,
          tradeUpdates: [update, ...idea.tradeUpdates],
        };
      })
    );
  };

  // Trigger New Trade in Editor
  const handleStartNewTrade = () => {
    setSelectedIdeaId('');
    setCurrentTab('editor');
  };

  return (
    <div className={`min-h-screen ${experimentVariant === 'A' ? 'theme-variant-a' : experimentVariant === 'B' ? 'theme-variant-b' : 'theme-variant-c'} text-[#F1F5F9] flex flex-row relative overflow-x-hidden selection:bg-[#3278F6]/30`}>
      {/* Left Sidebar */}
      <Sidebar currentTab={currentTab} onSelectTab={setCurrentTab} />

      {/* Main Workspace Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
          variant={experimentVariant}
          onVariantChange={setExperimentVariant}
        />

        <main className="flex-1 overflow-y-auto">
          {/* View Switcher Container */}
          {currentTab === 'editor' && (
            <TradeEditor
              key={selectedIdeaId || 'new'}
              initialIdea={selectedIdeaId ? selectedIdea : null}
              onSave={handleSaveIdea}
              onCancel={() => setCurrentTab('journal')}
              onOpenScreenshot={handleOpenScreenshot}
              onTriggerQuickClose={handleTriggerQuickClose}
              variant={experimentVariant}
              onVariantChange={setExperimentVariant}
            />
          )}

          {currentTab === 'detail' && (
            <TradeDetail
              idea={selectedIdea}
              onBack={() => setCurrentTab('journal')}
              onEdit={() => setCurrentTab('editor')}
              onOpenScreenshot={handleOpenScreenshot}
              onAddUpdate={handleAddTradeUpdate}
            />
          )}

          {currentTab === 'playground' && <GlassPlayground />}

          {/* Fallback views: Journal and Overview */}
          {currentTab === 'journal' && (
            <div className="p-6 max-w-7xl mx-auto space-y-5 animate-fade-in">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-2xl font-extrabold text-white">Journal · Liquid Glass Edition</h1>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Click any trade to inspect in the new Trade Detail view, or create a new idea.
                  </p>
                </div>
                <button
                  onClick={handleStartNewTrade}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3278F6] hover:bg-blue-600 text-white text-xs font-bold shadow-lg shadow-blue-500/25 transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create New Trade Idea</span>
                </button>
              </div>

              {/* Ideas Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {ideas.map((idea) => {
                  const isClosed = idea.status === 'Closed';
                  return (
                    <div
                      key={idea.id}
                      onClick={() => {
                        setSelectedIdeaId(idea.id);
                        setCurrentTab('detail');
                      }}
                      className="liquid-glass rounded-2xl p-5 border border-slate-700/60 cursor-pointer space-y-3.5 group hover:scale-[1.01] transition-all"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-white text-base tracking-wide">{idea.ticker}</span>
                          <span
                            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                              idea.direction === 'Long'
                                ? 'bg-emerald-500/20 text-[#10D6A0] border border-emerald-500/30'
                                : 'bg-rose-500/20 text-[#F65F72] border border-rose-500/30'
                            }`}
                          >
                            {idea.direction}
                          </span>
                        </div>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                            isClosed
                              ? 'bg-slate-800 text-slate-300'
                              : 'bg-amber-500/15 text-amber-300 border border-amber-500/20'
                          }`}
                        >
                          {idea.status}
                        </span>
                      </div>

                      <div className="text-xs text-slate-300 font-medium">
                        {idea.setup}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {idea.setupFactors.slice(0, 2).map((f, i) => (
                          <span key={i} className="text-[10px] px-2 py-0.5 rounded bg-blue-500/10 text-[#38BDF8] border border-blue-500/20">
                            {f}
                          </span>
                        ))}
                      </div>

                      <div className="pt-3 border-t border-slate-700/40 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1 text-slate-400">
                          <Layers className="w-3.5 h-3.5 text-[#38BDF8]" />
                          <span>{idea.executions.length} Executions</span>
                        </div>
                        <span className="text-[#38BDF8] font-bold text-xs flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                          <span>Open Detail</span>
                          <ArrowRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {currentTab === 'overview' && (
            <div className="p-6 max-w-7xl mx-auto space-y-5 animate-fade-in">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-2xl font-extrabold text-white">Overview Dashboard</h1>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Performance analytics and multi-account portfolio intelligence.
                  </p>
                </div>
                <button
                  onClick={() => setCurrentTab('editor')}
                  className="px-4 py-2 rounded-xl bg-[#3278F6] text-white text-xs font-bold shadow-lg shadow-blue-500/25"
                >
                  Open Trade Editor
                </button>
              </div>

              {/* Liquid Glass Showcase Banners */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="liquid-glass rounded-2xl p-5 space-y-1">
                  <span className="text-xs text-slate-400 font-semibold uppercase">Portfolio Balance</span>
                  <div className="text-2xl font-bold font-mono text-white">$12,450.00</div>
                  <div className="text-xs text-[#10D6A0] font-mono font-bold">+12.4% (+$1,245.80)</div>
                </div>

                <div className="liquid-glass rounded-2xl p-5 space-y-1">
                  <span className="text-xs text-slate-400 font-semibold uppercase">Win Rate</span>
                  <div className="text-2xl font-bold font-mono text-white">62.0%</div>
                  <div className="text-xs text-slate-300 font-mono">8 Wins / 13 Trades</div>
                </div>

                <div className="liquid-glass rounded-2xl p-5 space-y-1">
                  <span className="text-xs text-slate-400 font-semibold uppercase">Active Risk</span>
                  <div className="text-2xl font-bold font-mono text-amber-400">3.1%</div>
                  <div className="text-xs text-slate-300 font-mono">2 Open Executions</div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Quick Close Modal */}
      <QuickCloseModal
        isOpen={quickCloseModal.isOpen}
        idea={ideas.find((i) => i.id === quickCloseModal.ideaId) || selectedIdea}
        executionId={quickCloseModal.executionId}
        onClose={() =>
          setQuickCloseModal({ isOpen: false, ideaId: null, executionId: null })
        }
        onConfirmClose={handleConfirmClose}
      />

      {/* High-Res Chart Screenshot Lightbox */}
      <ScreenshotModal
        isOpen={screenshotModal.isOpen}
        imageUrl={screenshotModal.imageUrl}
        title={screenshotModal.title}
        onClose={() =>
          setScreenshotModal({ isOpen: false, imageUrl: '', title: '' })
        }
      />
    </div>
  );
}

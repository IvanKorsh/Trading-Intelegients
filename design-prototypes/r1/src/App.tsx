import React, { useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { JournalView } from './components/JournalView';
import { OverviewView } from './components/OverviewView';
import { TradeDetailModal } from './components/TradeDetailModal';
import { ScreenshotModal } from './components/ScreenshotModal';
import { NewTradeModal } from './components/NewTradeModal';
import { INITIAL_TRADING_IDEAS } from './data/mockData';
import { TradingIdea } from './types';

export default function App() {
  const [currentTab, setCurrentTab] = useState<'journal' | 'overview'>('journal');
  const [searchQuery, setSearchQuery] = useState('');
  const [ideas, setIdeas] = useState<TradingIdea[]>(INITIAL_TRADING_IDEAS);

  // Modals state
  const [selectedIdeaForDetail, setSelectedIdeaForDetail] = useState<TradingIdea | null>(null);
  const [isNewTradeModalOpen, setIsNewTradeModalOpen] = useState(false);
  const [screenshotModal, setScreenshotModal] = useState<{
    isOpen: boolean;
    imageUrl: string;
    title: string;
  }>({
    isOpen: false,
    imageUrl: '',
    title: '',
  });

  const handleOpenScreenshot = (imageUrl: string, title: string) => {
    setScreenshotModal({
      isOpen: true,
      imageUrl,
      title,
    });
  };

  const handleSaveNewIdea = (newIdea: TradingIdea) => {
    setIdeas([newIdea, ...ideas]);
  };

  return (
    <div className="min-h-screen bg-[#080F1F] text-[#F1F5F9] flex flex-row relative overflow-x-hidden">
      {/* Ambient background glow accents */}
      <div className="fixed top-0 left-1/4 w-[600px] h-[350px] bg-blue-600/10 rounded-full blur-[140px] pointer-events-none -z-10" />
      <div className="fixed top-12 right-10 w-[450px] h-[400px] bg-purple-600/10 rounded-full blur-[160px] pointer-events-none -z-10" />
      <div className="fixed bottom-10 left-1/3 w-[500px] h-[300px] bg-emerald-600/5 rounded-full blur-[150px] pointer-events-none -z-10" />

      {/* Left Sidebar Navigation */}
      <Sidebar currentTab={currentTab} onSelectTab={setCurrentTab} />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
        />

        <main className="flex-1 overflow-y-auto">
          {currentTab === 'journal' ? (
            <JournalView
              ideas={ideas}
              searchQuery={searchQuery}
              onOpenTradeDetail={setSelectedIdeaForDetail}
              onOpenNewTrade={() => setIsNewTradeModalOpen(true)}
              onOpenScreenshot={handleOpenScreenshot}
            />
          ) : (
            <OverviewView
              ideas={ideas}
              onOpenTradeDetail={setSelectedIdeaForDetail}
              onOpenScreenshot={handleOpenScreenshot}
              onSwitchToJournal={() => setCurrentTab('journal')}
            />
          )}
        </main>
      </div>

      {/* Trade Detail Modal / Drawer */}
      <TradeDetailModal
        idea={selectedIdeaForDetail}
        onClose={() => setSelectedIdeaForDetail(null)}
        onOpenScreenshot={handleOpenScreenshot}
      />

      {/* Screenshot Zoom Modal */}
      <ScreenshotModal
        isOpen={screenshotModal.isOpen}
        imageUrl={screenshotModal.imageUrl}
        title={screenshotModal.title}
        onClose={() =>
          setScreenshotModal({ isOpen: false, imageUrl: '', title: '' })
        }
      />

      {/* New Trade Interactive Modal */}
      <NewTradeModal
        isOpen={isNewTradeModalOpen}
        onClose={() => setIsNewTradeModalOpen(false)}
        onSaveIdea={handleSaveNewIdea}
      />
    </div>
  );
}

import React, { useEffect, useState, useCallback } from 'react';
import { listJournal, deleteTradeIdea } from '../../../api/journal';
import type { JournalItem, JournalFilterParams } from '../../../api/journal';
import { fetchAccounts } from '../../../api/accounts';
import type { Account } from '../../../types/trade';
import { MidnightJournalKpiStrip } from './components/MidnightJournalKpiStrip';
import { MidnightJournalFilters } from './components/MidnightJournalFilters';
import { MidnightJournalTable } from './components/MidnightJournalTable';
import { MidnightTradeDetailModal } from '../detail/MidnightTradeDetailModal';
import { MidnightQuickCloseModal } from './components/MidnightQuickCloseModal';
import { ImageModal } from '../../../components/ImageModal';
import type { GalleryImage } from '../../../components/ImageModal';
import { Sparkles, Plus, BookOpen, RefreshCw } from 'lucide-react';

interface MidnightJournalViewProps {
  onEditTrade: (ideaId: number) => void;
  onOpenNewTrade: () => void;
  globalAccountId?: number | null;
  onSelectGlobalAccount?: (id: number | null) => void;
}

export const MidnightJournalView: React.FC<MidnightJournalViewProps> = ({
  onEditTrade,
  onOpenNewTrade,
  globalAccountId,
  onSelectGlobalAccount,
}) => {
  const [items, setItems] = useState<JournalItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [globalSummary, setGlobalSummary] = useState<any>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedDetailId, setSelectedDetailId] = useState<number | null>(null);
  const [quickCloseTarget, setQuickCloseTarget] = useState<{ ideaId: number; executionId?: number } | null>(null);
  const [modalImage, setModalImage] = useState<{
    src: string;
    alt: string;
    images?: Array<{ src: string; alt?: string; section?: string }>;
    initialIndex?: number;
  } | null>(null);
  const [expandedIdeaIds, setExpandedIdeaIds] = useState<Set<number>>(new Set());

  const [filters, setFilters] = useState<JournalFilterParams>(() => ({
    limit: 20,
    offset: 0,
    account_id: globalAccountId !== null && globalAccountId !== undefined ? globalAccountId : undefined,
  }));

  // Sync with global account if changed from header
  useEffect(() => {
    if (globalAccountId !== undefined) {
      setFilters((prev) => ({
        ...prev,
        account_id: globalAccountId !== null ? globalAccountId : undefined,
        offset: 0,
      }));
    }
  }, [globalAccountId]);

  const toggleExpand = (ideaId: number, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setExpandedIdeaIds((prev) => {
      const next = new Set(prev);
      if (next.has(ideaId)) {
        next.delete(ideaId);
      } else {
        next.add(ideaId);
      }
      return next;
    });
  };

  const loadAccountsList = async () => {
    try {
      const accs = await fetchAccounts();
      setAccounts(accs);
    } catch (err) {
      console.error('Failed to load accounts in MidnightJournalView:', err);
    }
  };

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await listJournal(filters);
      setItems(res.items);
      setTotalCount(res.total_count);
      setGlobalSummary(res.summary || null);
    } catch (err) {
      console.error('Error fetching journal in MidnightJournalView:', err);
    } finally {
      setIsLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadAccountsList();
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleDelete = async (ideaId: number) => {
    try {
      await deleteTradeIdea(ideaId);
      loadData();
    } catch (err: any) {
      alert(`Error deleting trade idea: ${err?.message || err}`);
    }
  };

  return (
    <div className="p-5 max-w-[1780px] mx-auto w-full space-y-4 animate-fade-in">
      {/* Top Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold tracking-wider text-[#38BDF8] uppercase font-mono">
              Core Journal
            </span>
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-blue-500/15 text-blue-300 border border-blue-500/25">
              Midnight Glass
            </span>
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight mt-0.5">
            Trading Journal
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Track, analyze and review executions across independent accounts with multi-execution precision.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className="p-2 rounded-xl subtle-glass border border-slate-700/60 text-slate-400 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
            title="Refresh Journal"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#38BDF8]' : ''}`} />
          </button>

          <button
            type="button"
            data-testid="new-trade-btn"
            onClick={onOpenNewTrade}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-xs shadow-lg shadow-blue-600/30 hover:shadow-blue-600/40 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Trade Idea</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <MidnightJournalKpiStrip
        summary={globalSummary}
        totalCount={totalCount}
        selectedAccountId={filters.account_id}
      />

      {/* Filter Toolbar */}
      <MidnightJournalFilters
        filters={filters}
        accounts={accounts}
        onChange={(upd) => setFilters(upd)}
        onReset={() =>
          setFilters({
            limit: 20,
            offset: 0,
            account_id: globalAccountId !== null && globalAccountId !== undefined ? globalAccountId : undefined,
          })
        }
        globalAccountId={globalAccountId}
        onSyncWithGlobal={() =>
          setFilters((prev) => ({
            ...prev,
            account_id: globalAccountId !== null && globalAccountId !== undefined ? globalAccountId : undefined,
            offset: 0,
          }))
        }
      />

      {/* Native Liquid Glass Table */}
      <MidnightJournalTable
        items={items}
        totalCount={totalCount}
        limit={filters.limit || 20}
        offset={filters.offset || 0}
        isLoading={isLoading}
        expandedIdeaIds={expandedIdeaIds}
        accounts={accounts}
        onToggleExpand={toggleExpand}
        onOpenTradeDetail={(id) => setSelectedDetailId(id)}
        onEditTrade={onEditTrade}
        onDeleteTrade={handleDelete}
        onQuickClose={(id, exId) => setQuickCloseTarget({ ideaId: id, executionId: exId })}
        onPageChange={(newOffset) => setFilters({ ...filters, offset: newOffset })}
      />

      {/* Trade Detail Modal */}
      <MidnightTradeDetailModal
        ideaId={selectedDetailId}
        onClose={() => setSelectedDetailId(null)}
        onEdit={(id) => onEditTrade(id)}
        onDelete={(id) => handleDelete(id)}
        onQuickClose={(id, exId) => setQuickCloseTarget({ ideaId: id, executionId: exId })}
        onImageClick={(src, alt, gallery, idx) =>
          setModalImage({ src, alt, images: gallery, initialIndex: idx })
        }
      />

      {/* Quick Close Modal */}
      <MidnightQuickCloseModal
        isOpen={!!quickCloseTarget}
        ideaId={quickCloseTarget?.ideaId || null}
        initialExecutionId={quickCloseTarget?.executionId || null}
        onClose={() => setQuickCloseTarget(null)}
        onSuccess={() => {
          setQuickCloseTarget(null);
          loadData();
        }}
        onImageClick={(src, alt) => setModalImage({ src, alt })}
      />

      {/* Full-screen Image Lightbox Modal */}
      <ImageModal
        src={modalImage?.src || null}
        alt={modalImage?.alt}
        images={modalImage?.images}
        initialIndex={modalImage?.initialIndex}
        onClose={() => setModalImage(null)}
      />
    </div>
  );
};

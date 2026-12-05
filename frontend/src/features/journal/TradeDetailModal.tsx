import React, { useEffect, useState, useMemo } from 'react';
import { getTradeIdea } from '../../api/journal';
import type { TradeIdeaDetail } from '../../api/journal';
import type { GalleryImage } from '../../components/ImageModal';
import {
  X,
  Edit3,
  Trash2,
  TrendingUp,
  TrendingDown,
  Sparkles,
  Loader2,
  CheckCircle2,
  Image as ImageIcon,
  Layers,
  Maximize2,
  AlertTriangle,
  Bookmark,
  LineChart,
  FileText,
} from 'lucide-react';
import { fetchPostExitDetail, type PostExitDetailResponse } from '../../api/postExit';
import { PostExitChartModal } from '../review/PostExitChartModal';
import { FEATURE_POST_EXIT } from '../../config/features';

interface TradeDetailModalProps {
  ideaId: number | null;
  onClose: () => void;
  onEdit: (id: number) => void;
  onDelete: (id: number) => void;
  onQuickClose?: (id: number, executionId?: number) => void;
  onImageClick: (url: string, filename: string, gallery?: GalleryImage[], index?: number) => void;
}

interface AnalysisBlockCardProps {
  block: TradeIdeaDetail['blocks'][0];
  blockIndex: number;
  galleryImages: GalleryImage[];
  onImageClick: (url: string, filename: string, gallery?: GalleryImage[], index?: number) => void;
}

const AnalysisBlockCard: React.FC<AnalysisBlockCardProps> = ({
  block,
  blockIndex,
  galleryImages,
  onImageClick,
}) => {
  const [activeThumbIdx, setActiveThumbIdx] = useState(0);

  const attachments = block.attachments || [];
  const currentIdx = Math.min(activeThumbIdx, Math.max(0, attachments.length - 1));
  const activeAtt = attachments[currentIdx];

  const hasText = Boolean(block.content && block.content.trim().length > 0);
  const hasImages = attachments.length > 0;

  const handleThumbClick = (idx: number) => {
    if (idx === currentIdx) {
      const att = attachments[idx];
      const galleryIdx = galleryImages.findIndex((g) => g.src === att.url);
      onImageClick(
        att.url,
        att.original_filename,
        galleryImages,
        galleryIdx !== -1 ? galleryIdx : 0
      );
    } else {
      setActiveThumbIdx(idx);
    }
  };

  return (
    <div
      key={block.id || blockIndex}
      className="bg-[#121315] border border-[#26282c] rounded-lg p-3.5 sm:p-4 space-y-3 shadow-sm"
    >
      {/* Header: Timeframe + screenshot count */}
      <div className="flex items-center justify-between text-xs font-semibold border-b border-[#26282c] pb-2">
        <div className="flex items-center gap-2">
          {block.timeframe ? (
            <span className="px-2.5 py-0.5 rounded bg-[#1c1d20] border border-[#2d3036] text-[11px] font-mono font-semibold text-[#ededed]">
              {block.timeframe}
            </span>
          ) : null}
        </div>
        {hasImages && (
          <span className="text-[11px] text-[#8a8d93] font-normal flex items-center gap-1.5">
            <ImageIcon className="w-3.5 h-3.5 text-[#5a5d64]" />
            {attachments.length}{' '}
            {attachments.length === 1 ? 'скриншот' : 'скриншоти'}
          </span>
        )}
      </div>

      {/* Body */}
      {hasText && hasImages ? (
        /* Two-column layout on desktop: Left 40% commentary, Right 60% screenshots */
        <div className="flex flex-col lg:flex-row gap-5 items-start">
          <div className="w-full lg:w-[40%] flex-shrink-0">
            <p className="text-xs sm:text-sm text-[#ededed] leading-relaxed whitespace-pre-wrap break-words">
              {block.content}
            </p>
          </div>

          <div className="w-full lg:w-[60%] flex-1 min-w-0 space-y-2.5">
            {activeAtt && (
              <div
                data-testid={`block-screenshot-${activeAtt.attachment_id}`}
                className="relative group rounded-lg overflow-hidden border border-[#26282c] bg-[#0d0e10] cursor-pointer hover:border-[#3e4147] transition shadow-sm h-64 sm:h-72 md:h-80 w-full flex items-center justify-center p-2"
                onClick={() => {
                  const galleryIdx = galleryImages.findIndex((g) => g.src === activeAtt.url);
                  onImageClick(
                    activeAtt.url,
                    activeAtt.original_filename,
                    galleryImages,
                    galleryIdx !== -1 ? galleryIdx : 0
                  );
                }}
              >
                <img
                  src={activeAtt.url}
                  alt={activeAtt.original_filename}
                  className="max-h-full max-w-full object-contain select-none"
                />
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                  <span className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#161719]/90 border border-[#26282c] text-[#ededed] text-xs font-medium shadow-md">
                    <Maximize2 className="w-3.5 h-3.5 text-[#8a8d93]" />
                    Zoom
                  </span>
                </div>
                <div className="absolute bottom-0 inset-x-0 p-1.5 bg-[#121315]/85 backdrop-blur-sm text-[10px] text-[#8a8d93] truncate border-t border-[#26282c]">
                  {activeAtt.original_filename}
                </div>
              </div>
            )}

            {attachments.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pt-1 pb-0.5">
                {attachments.map((att, idx) => {
                  const isActive = idx === currentIdx;
                  return (
                    <button
                      key={att.attachment_id}
                      type="button"
                      data-testid={isActive ? `block-thumb-${att.attachment_id}` : `block-screenshot-${att.attachment_id}`}
                      data-thumb-id={`block-thumb-${att.attachment_id}`}
                      className={`h-14 w-20 flex-shrink-0 rounded overflow-hidden border p-0.5 bg-[#0d0e10] transition cursor-pointer flex items-center justify-center ${
                        isActive
                          ? 'border-[#38bdf8] ring-1 ring-[#38bdf8]/40'
                          : 'border-[#26282c] opacity-60 hover:opacity-100 hover:border-[#3e4147]'
                      }`}
                      onClick={() => handleThumbClick(idx)}
                      title={att.original_filename}
                    >
                      <img
                        src={att.url}
                        alt={att.original_filename}
                        className="max-h-full max-w-full object-contain"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : hasImages ? (
        /* Only images, no text: screenshot area takes full width */
        <div className="w-full space-y-2.5">
          {activeAtt && (
            <div
              data-testid={`block-screenshot-${activeAtt.attachment_id}`}
              className="relative group rounded-lg overflow-hidden border border-[#26282c] bg-[#0d0e10] cursor-pointer hover:border-[#3e4147] transition shadow-sm h-64 sm:h-72 md:h-80 w-full flex items-center justify-center p-2"
              onClick={() => {
                const galleryIdx = galleryImages.findIndex((g) => g.src === activeAtt.url);
                onImageClick(
                  activeAtt.url,
                  activeAtt.original_filename,
                  galleryImages,
                  galleryIdx !== -1 ? galleryIdx : 0
                );
              }}
            >
              <img
                src={activeAtt.url}
                alt={activeAtt.original_filename}
                className="max-h-full max-w-full object-contain select-none"
              />
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                <span className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#161719]/90 border border-[#26282c] text-[#ededed] text-xs font-medium shadow-md">
                  <Maximize2 className="w-3.5 h-3.5 text-[#8a8d93]" />
                  Zoom
                </span>
              </div>
              <div className="absolute bottom-0 inset-x-0 p-1.5 bg-[#121315]/85 backdrop-blur-sm text-[10px] text-[#8a8d93] truncate border-t border-[#26282c]">
                {activeAtt.original_filename}
              </div>
            </div>
          )}

          {attachments.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pt-1 pb-0.5">
              {attachments.map((att, idx) => {
                const isActive = idx === currentIdx;
                return (
                  <button
                    key={att.attachment_id}
                    type="button"
                    data-testid={isActive ? `block-thumb-${att.attachment_id}` : `block-screenshot-${att.attachment_id}`}
                    data-thumb-id={`block-thumb-${att.attachment_id}`}
                    className={`h-14 w-20 flex-shrink-0 rounded overflow-hidden border p-0.5 bg-[#0d0e10] transition cursor-pointer flex items-center justify-center ${
                      isActive
                        ? 'border-[#38bdf8] ring-1 ring-[#38bdf8]/40'
                        : 'border-[#26282c] opacity-60 hover:opacity-100 hover:border-[#3e4147]'
                    }`}
                    onClick={() => handleThumbClick(idx)}
                    title={att.original_filename}
                  >
                    <img
                      src={att.url}
                      alt={att.original_filename}
                      className="max-h-full max-w-full object-contain"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Only text, no images: full-width text */
        <div className="w-full">
          <p className="text-xs sm:text-sm text-[#ededed] leading-relaxed whitespace-pre-wrap break-words">
            {block.content || <span className="text-xs text-[#5a5d64] italic">Текстовий коментар відсутній</span>}
          </p>
        </div>
      )}
    </div>
  );
};

export const TradeDetailModal: React.FC<TradeDetailModalProps> = ({
  ideaId,
  onClose,
  onEdit,
  onDelete,
  onQuickClose,
  onImageClick,
}) => {
  const [idea, setIdea] = useState<TradeIdeaDetail | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [postExitData, setPostExitData] = useState<PostExitDetailResponse | null>(null);
  const [isPostExitOpen, setIsPostExitOpen] = useState(false);
  const [postExitLoadingId, setPostExitLoadingId] = useState<number | null>(null);

  const handleOpenPostExit = async (executionId: number) => {
    try {
      setPostExitLoadingId(executionId);
      const detail = await fetchPostExitDetail(executionId);
      setPostExitData(detail);
      setIsPostExitOpen(true);
    } catch (err: any) {
      console.error('Failed to load post-exit:', err);
      alert(err?.message || 'Failed to load post-exit detail');
    } finally {
      setPostExitLoadingId(null);
    }
  };

  useEffect(() => {
    if (!ideaId) {
      setIdea(null);
      return;
    }
    async function loadDetail() {
      try {
        setIsLoading(true);
        setError(null);
        const data = await getTradeIdea(ideaId!);
        setIdea(data);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setIsLoading(false);
      }
    }
    loadDetail();
  }, [ideaId]);

  // Sort blocks strictly according to user order_index
  const sortedBlocks = useMemo(() => {
    if (!idea?.blocks) return [];
    return [...idea.blocks].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));
  }, [idea?.blocks]);

  // Separate Shared Analysis blocks and Review blocks
  const analysisBlocks = useMemo(() => {
    return sortedBlocks.filter((b) => b.section === 'analysis');
  }, [sortedBlocks]);

  const reviewBlocks = useMemo(() => {
    return sortedBlocks.filter((b) => b.section === 'review');
  }, [sortedBlocks]);

  // Aggregate all gallery images with section tags
  const galleryImages: GalleryImage[] = useMemo(() => {
    if (!idea) return [];
    const list: GalleryImage[] = [];
    sortedBlocks.forEach((b) => {
      b.attachments.forEach((att) => {
        list.push({
          src: att.url,
          alt: att.original_filename,
          section: b.section,
        });
      });
    });
    idea.executions.forEach((ex) => {
      if (ex.exit_attachment) {
        list.push({
          src: ex.exit_attachment.url,
          alt: ex.exit_attachment.original_filename || `exit_account_${ex.account_id}.png`,
          section: 'review',
        });
      } else if (ex.exit_attachment_id) {
        list.push({
          src: `/api/v1/attachments/${ex.exit_attachment_id}`,
          alt: `exit_account_${ex.account_id}.png`,
          section: 'review',
        });
      }
    });
    return list;
  }, [idea, sortedBlocks]);

  if (!ideaId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        data-testid="trade-detail-modal"
        className="relative max-w-5xl w-full bg-[#161719] border border-[#26282c] rounded-xl shadow-2xl p-4 sm:p-5 my-auto max-h-[92vh] overflow-y-auto text-[#ededed] space-y-3.5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#26282c] pb-3">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-semibold tracking-wide text-[#ededed] flex items-center gap-2">
              {idea?.instrument || 'Угода'}
              {idea?.instrument_category && (
                <span className="text-[10px] font-medium px-2 py-0.5 rounded border border-[#26282c] bg-[#121315] text-[#8a8d93]">
                  {idea.instrument_category}
                </span>
              )}
            </h2>
            {idea?.strategy_version && (
              <span className="text-xs px-2 py-0.5 rounded bg-[#121315] border border-[#26282c] text-[#8a8d93] flex items-center gap-1 font-medium">
                <Sparkles className="w-3 h-3 text-[#8a8d93]" />
                {idea.strategy_version}
              </span>
            )}
            {idea?.is_playbook_example && (
              <span
                data-testid="playbook-badge"
                title={idea.playbook_notes || 'Приклад Playbook'}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-[#131f2b] border border-[#1e3852] text-[#38bdf8]"
              >
                <Bookmark className="w-3 h-3 text-[#38bdf8]" />
                <span>
                  Playbook: {idea.playbook_type === 'reference_setup' ? 'Еталон' : idea.playbook_type === 'learning_mistake' ? 'Помилка' : 'Кейс'}
                </span>
              </span>
            )}
            {idea && (() => {
              const execs = idea.executions || [];
              const hasOpen = execs.some((e) => e.result === 'Open');
              const isAllMissed = execs.length > 0 && execs.every((e) => e.result === 'Missed');
              const isPlanned = execs.length === 0 && idea.status !== 'missed';
              const isMissed = idea.status === 'missed' || isAllMissed;
              const isInProgress = !isMissed && (hasOpen || idea.status === 'in_progress' || idea.status === 'open');

              if (isMissed) {
                return (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-[#241a12] border border-[#3d2b1b] text-[#fbbf24]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#d97706]"></span>
                    Missed
                  </span>
                );
              }
              if (isPlanned) {
                return (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-[#131b26] border border-[#1d2d42] text-[#93c5fd]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#3b82f6]"></span>
                    Planned
                  </span>
                );
              }
              if (isInProgress) {
                return (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-[#131b26] border border-[#1d2d42] text-[#7dd3fc]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8] animate-pulse"></span>
                    In Progress
                  </span>
                );
              }
              return (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-[#1c1d20] border border-[#2d3036] text-[#9ca3af]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#6b7280]"></span>
                  Closed
                </span>
              );
            })()}
          </div>

          <div className="flex items-center gap-2">
            {idea && (
              <>
                {idea.executions.some((e) => e.result === 'Open') && onQuickClose && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onQuickClose(idea.id);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#162319] hover:bg-[#1e2c22] text-[#34d399] border border-[#284932] text-xs font-semibold transition"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#34d399]" />
                    Close Trade
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEdit(idea.id);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#ededed] hover:bg-white text-[#111213] text-xs font-semibold transition shadow-sm"
                >
                  <Edit3 className="w-3.5 h-3.5 text-[#111213]" />
                  Редагувати
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirm('Видалити цю торгову ідею та всі її виконання?')) {
                      onClose();
                      onDelete(idea.id);
                    }
                  }}
                  className="p-1.5 rounded-md text-[#8a8d93] hover:text-[#f87171] hover:bg-[#281719] transition"
                  title="Видалити"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              data-testid="close-detail-modal-btn"
              onClick={onClose}
              className="p-1.5 text-[#8a8d93] hover:text-[#ededed] rounded-md hover:bg-[#26282c] transition ml-2"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="py-20 flex items-center justify-center gap-2.5 text-[#8a8d93]">
            <Loader2 className="w-5 h-5 animate-spin text-[#8a8d93]" />
            <span className="text-xs">Завантаження даних угоди...</span>
          </div>
        ) : error ? (
          <div className="p-3 bg-[#281719] border border-[#4d2729] text-[#f87171] rounded-md text-xs">
            {error}
          </div>
        ) : idea ? (
          <div className="space-y-4">
            {/* Title & Setup Factors (BUG-013: High prominence & readability) */}
            {(idea.title || (idea.factors && idea.factors.length > 0) || (idea.is_playbook_example && idea.playbook_notes)) && (
              <div className="bg-[#121315] border border-[#26282c] rounded-lg p-3 space-y-2">
                {idea.title && (
                  <div className="text-sm font-semibold text-[#ededed]">
                    {idea.title}
                  </div>
                )}
                {idea.factors && idea.factors.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[11px] font-semibold text-[#8a8d93] uppercase tracking-wider mr-1">
                      Фактори:
                    </span>
                    {idea.factors.map((f) => (
                      <span
                        key={f.id}
                        data-testid={`factor-badge-${f.id}`}
                        className="text-xs px-2.5 py-0.5 rounded-md bg-[#161a24] border border-[#23354d] text-[#93c5fd] font-medium shadow-xs"
                      >
                        {f.name}
                      </span>
                    ))}
                  </div>
                )}
                {idea.is_playbook_example && idea.playbook_notes && (
                  <div className={`flex items-start gap-2 text-xs text-[#93c5fd] ${(idea.title || (idea.factors && idea.factors.length > 0)) ? 'pt-2 border-t border-[#1e2024]' : ''}`}>
                    <Bookmark className="w-3.5 h-3.5 text-[#38bdf8] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-medium text-[#ededed]">Playbook примітка: </span>
                      <span>{idea.playbook_notes}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Compact Executions Section (BUG-008, BUG-014) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8a8d93] flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#8a8d93]" />
                  Виконання на рахунках ({idea.executions.length})
                </h3>
              </div>
              <div
                className={
                  idea.executions.length === 1
                    ? 'grid grid-cols-1 gap-2.5'
                    : 'grid grid-cols-1 md:grid-cols-2 gap-2.5'
                }
              >
                {idea.executions.map((ex, idx) => {
                  const isAnomaly =
                    ex.realized_r !== null &&
                    ex.realized_r !== undefined &&
                    ((ex.realized_r > 0.001 && ex.result !== 'Win') ||
                      (ex.realized_r < -0.001 && ex.result !== 'Lose') ||
                      (Math.abs(ex.realized_r) <= 0.001 && ex.result !== 'BE'));

                  const isSingle = idea.executions.length === 1;

                  return (
                    <div
                      key={ex.id || idx}
                      className="bg-[#121315] border border-[#26282c] rounded-lg p-3 space-y-2.5 shadow-sm"
                    >
                      <div className="flex items-center justify-between border-b border-[#26282c] pb-2">
                        <span className="text-xs font-semibold text-[#ededed] truncate">
                          {ex.account_name || `Рахунок #${ex.account_id}`}
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded border ${
                              ex.direction === 'Long'
                                ? 'bg-[#162319] border-[#284932] text-[#34d399]'
                                : 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                            }`}
                          >
                            {ex.direction === 'Long' ? (
                              <TrendingUp className="w-3 h-3" />
                            ) : (
                              <TrendingDown className="w-3 h-3" />
                            )}
                            {ex.direction}
                          </span>
                          {ex.result === 'Open' && onQuickClose && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onQuickClose(idea.id, ex.id);
                              }}
                              className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#162319] text-[#34d399] border border-[#284932] hover:bg-[#1e2c22] transition"
                            >
                              Close
                            </button>
                          )}
                          {FEATURE_POST_EXIT && idea.instrument?.toUpperCase().includes('BTC') && (
                            <button
                              type="button"
                              data-testid={`post-exit-btn-ex-${ex.id}`}
                              onClick={() => handleOpenPostExit(ex.id)}
                              disabled={postExitLoadingId === ex.id}
                              className="flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded bg-[#141b24] text-[#38bdf8] border border-[#1e3a5f] hover:border-[#38bdf8] transition cursor-pointer"
                              title="Post-Exit 4h Intelligence"
                            >
                              <LineChart className="w-2.5 h-2.5" />
                              <span>4h Post-Exit</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div
                        className={
                          isSingle
                            ? 'grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs'
                            : 'grid grid-cols-3 gap-2 text-xs'
                        }
                      >
                        <div>
                          <span className="text-[10px] text-[#5a5d64] block uppercase font-medium">Вхід / Сесія</span>
                          <span className="font-medium text-[#ededed]">{ex.entry_date}</span>
                          {ex.entry_time && (
                            <div className="text-[10px] text-[#8a8d93]">
                              {ex.entry_time.slice(0, 5)} {ex.trading_session ? `• ${ex.trading_session}` : ''}
                            </div>
                          )}
                          {!isSingle && ex.exit_date && (
                            <div className="text-[10px] text-[#5a5d64] mt-0.5">
                              Вихід: <span className="text-[#8a8d93]">{ex.exit_date}</span>
                              {ex.exit_date_source === 'inferred_import_same_day' && (
                                <span
                                  className="ml-1 inline-block text-[9px] px-1 py-0.2 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30 cursor-help"
                                  title="Орієнтовна дата закриття, встановлена за датою входу під час імпорту"
                                >
                                  орієнтовна*
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {isSingle && (
                          <div>
                            <span className="text-[10px] text-[#5a5d64] block uppercase font-medium">Вихід / Причина</span>
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-[#ededed]">
                                {ex.exit_date || 'Ще відкрита'}
                              </span>
                              {ex.exit_date_source === 'inferred_import_same_day' && (
                                <span
                                  className="inline-block text-[9px] px-1 py-0.2 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30 cursor-help"
                                  title="Орієнтовна дата закриття, встановлена за датою входу під час імпорту"
                                >
                                  орієнтовна*
                                </span>
                              )}
                            </div>
                            {ex.exit_time && (
                              <div className="text-[10px] text-[#8a8d93]">
                                {ex.exit_time.slice(0, 5)}
                              </div>
                            )}
                            {ex.exit_reason && (
                              <div className="text-[10px] text-[#8a8d93] font-medium mt-0.5">
                                {ex.exit_reason}
                              </div>
                            )}
                          </div>
                        )}

                        <div>
                          <span className="text-[10px] text-[#5a5d64] block uppercase font-medium">Ризик / План RR</span>
                          <span className="font-medium text-[#fbbf24]">{ex.actual_risk_pct}%</span>
                          {ex.planned_rr && (
                            <span className="text-[#8a8d93] text-[11px] ml-1">(1:{ex.planned_rr})</span>
                          )}
                          {ex.calculated_pnl_pct !== undefined && ex.calculated_pnl_pct !== null && (
                            <div className="text-[10px] text-[#8a8d93] mt-0.5">
                              PnL: {ex.calculated_pnl_pct > 0 ? '+' : ''}{ex.calculated_pnl_pct}%
                            </div>
                          )}
                        </div>

                        <div>
                          <span className="text-[10px] text-[#5a5d64] block uppercase font-medium">Результат</span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {ex.realized_r !== undefined && ex.realized_r !== null && (
                              <span
                                className={`text-sm font-bold ${
                                  ex.result === 'Win'
                                    ? 'text-[#34d399]'
                                    : ex.result === 'Lose'
                                    ? 'text-[#f87171]'
                                    : ex.result === 'BE'
                                    ? 'text-[#fbbf24]'
                                    : 'text-[#ededed]'
                                }`}
                              >
                                {ex.realized_r > 0 ? '+' : ''}{ex.realized_r}R
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                                ex.result === 'Win'
                                  ? 'bg-[#162319] border-[#284932] text-[#34d399]'
                                  : ex.result === 'Lose'
                                  ? 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                                  : ex.result === 'BE'
                                  ? 'bg-[#1e1c14] border-[#443818] text-[#fbbf24]'
                                  : 'bg-[#161719] border-[#26282c] text-[#8a8d93]'
                              }`}
                            >
                              {ex.result}
                            </span>
                            {isAnomaly && (
                              <span
                                className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-[#1e1c14] text-[#fbbf24] border border-[#443818] text-[9px] font-semibold"
                                title="Потребує перевірки!"
                              >
                                <AlertTriangle className="w-2.5 h-2.5" />
                              </span>
                            )}
                          </div>
                          {!isSingle && ex.exit_reason && (
                            <div className="text-[10px] text-[#8a8d93] font-medium mt-0.5">
                              {ex.exit_reason}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Exit Screenshot Preview Card (BUG-008 & BUG-012) */}
                      {(ex.exit_attachment || ex.exit_attachment_id) && (
                        <div className="pt-2 border-t border-[#26282c] flex items-center justify-between gap-3 bg-[#161719] p-2 rounded-md">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              data-testid={`exec-exit-screenshot-${ex.id}`}
                              className="w-16 h-12 rounded overflow-hidden border border-[#26282c] bg-[#0d0e10] shrink-0 cursor-pointer relative group flex items-center justify-center"
                              onClick={() => {
                                const url = ex.exit_attachment?.url || `/api/v1/attachments/${ex.exit_attachment_id}`;
                                const name = ex.exit_attachment?.original_filename || `exit_${ex.exit_attachment_id}.png`;
                                const galleryIdx = galleryImages.findIndex((g) => g.src === url);
                                onImageClick(url, name, galleryImages, galleryIdx !== -1 ? galleryIdx : 0);
                              }}
                            >
                              <img
                                src={ex.exit_attachment?.url || `/api/v1/attachments/${ex.exit_attachment_id}`}
                                alt="Exit Screenshot"
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                                <Maximize2 className="w-3.5 h-3.5 text-white" />
                              </div>
                            </div>
                            <div className="min-w-0">
                              <span className="text-[10px] uppercase font-semibold text-[#8a8d93] block">
                                Скриншот виходу (Execution)
                              </span>
                              <p className="text-xs font-medium text-[#ededed] truncate max-w-[200px]">
                                {ex.exit_attachment?.original_filename || `exit_screenshot_${ex.exit_attachment_id}.png`}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const url = ex.exit_attachment?.url || `/api/v1/attachments/${ex.exit_attachment_id}`;
                              const name = ex.exit_attachment?.original_filename || `exit_${ex.exit_attachment_id}.png`;
                              const galleryIdx = galleryImages.findIndex((g) => g.src === url);
                              onImageClick(url, name, galleryImages, galleryIdx !== -1 ? galleryIdx : 0);
                            }}
                            className="px-2.5 py-1 rounded bg-[#1c1d20] border border-[#26282c] text-[11px] font-medium text-[#8a8d93] hover:text-[#ededed] hover:border-[#3e4147] transition shrink-0"
                          >
                            Переглянути
                          </button>
                        </div>
                      )}

                      {/* Discipline Ratings & Management Comments */}
                      <div className="pt-2 border-t border-[#26282c] space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="text-[10px] uppercase font-semibold text-[#8a8d93]">Дисципліна:</span>
                          <span className="flex items-center gap-1">
                            <span className="text-[#8a8d93]">Вхід:</span>
                            <span className={`font-semibold ${ex.discipline_entry === 'followed' ? 'text-[#34d399]' : ex.discipline_entry === 'deviated' ? 'text-[#f87171]' : 'text-[#8a8d93]'}`}>
                              {ex.discipline_entry === 'followed' ? 'За планом' : ex.discipline_entry === 'deviated' ? 'Порушено' : '—'}
                            </span>
                          </span>
                          <span>•</span>
                          <span className="flex items-center gap-1">
                            <span className="text-[#8a8d93]">Супровід:</span>
                            <span className={`font-semibold ${ex.discipline_management === 'followed' ? 'text-[#34d399]' : ex.discipline_management === 'deviated' ? 'text-[#f87171]' : 'text-[#8a8d93]'}`}>
                              {ex.discipline_management === 'followed' ? 'За планом' : ex.discipline_management === 'deviated' ? 'Порушено' : '—'}
                            </span>
                          </span>
                          <span>•</span>
                          <span className="flex items-center gap-1">
                            <span className="text-[#8a8d93]">Вихід:</span>
                            <span className={`font-semibold ${ex.discipline_exit === 'followed' ? 'text-[#34d399]' : ex.discipline_exit === 'deviated' ? 'text-[#f87171]' : 'text-[#8a8d93]'}`}>
                              {ex.discipline_exit === 'followed' ? 'За планом' : ex.discipline_exit === 'deviated' ? 'Порушено' : '—'}
                            </span>
                          </span>
                        </div>

                        {ex.management_comment && (
                          <div className="text-[11px] text-[#8a8d93] bg-[#161719] p-2 rounded border border-[#26282c]">
                            <span className="text-[#ededed] font-medium">Коментар: </span>
                            <span>{ex.management_comment}</span>
                          </div>
                        )}

                        {ex.management_tags && ex.management_tags.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {ex.management_tags.map((t) => (
                              <span
                                key={t}
                                className="px-1.5 py-0.2 rounded bg-[#161719] border border-[#26282c] text-[#8a8d93] text-[10px]"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Macro Post-Exit Note (Trading Idea Conclusion) */}
            {idea.post_exit_note && idea.post_exit_note.trim() && (
              <div
                data-testid={`detail-post-exit-note-${idea.id}`}
                className="p-3.5 sm:p-4 rounded-lg bg-[#141d2b] border border-[#1e344d] text-xs space-y-1.5 shadow-sm"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#93c5fd]">
                  <FileText className="w-4 h-4 text-[#38bdf8]" />
                  <span>Висновок по ідеї (Post-Exit Note)</span>
                </div>
                <p className="text-[#e2e8f0] whitespace-pre-wrap break-words leading-relaxed text-xs sm:text-sm">
                  {idea.post_exit_note}
                </p>
              </div>
            )}

            {/* Full-Width Shared Analysis and Review Sections */}
            <div className="space-y-5 pt-1">
              {/* Shared Analysis Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8a8d93] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#8a8d93]" />
                    Shared Analysis ({analysisBlocks.length})
                  </h3>
                </div>

                {analysisBlocks.length === 0 ? (
                  <div className="text-xs text-[#5a5d64] italic p-3 bg-[#121315] rounded-lg border border-[#26282c]">
                    Аналіз перед входом відсутній.
                  </div>
                ) : (
                  analysisBlocks.map((block, bIdx) => (
                    <AnalysisBlockCard
                      key={block.id || bIdx}
                      block={block}
                      blockIndex={bIdx}
                      galleryImages={galleryImages}
                      onImageClick={onImageClick}
                    />
                  ))
                )}
              </div>

              {/* Review Section (Separate section below analysis) */}
              {reviewBlocks.length > 0 && (
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8a8d93] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#8a8d93]" />
                      Підсумковий розбір / Review ({reviewBlocks.length})
                    </h3>
                  </div>

                  {reviewBlocks.map((block, bIdx) => (
                    <AnalysisBlockCard
                      key={block.id || bIdx}
                      block={block}
                      blockIndex={bIdx}
                      galleryImages={galleryImages}
                      onImageClick={onImageClick}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>

      {/* Post-Exit Chart Modal */}
      {FEATURE_POST_EXIT && postExitData && (
        <PostExitChartModal
          isOpen={isPostExitOpen}
          onClose={() => {
            setIsPostExitOpen(false);
            setPostExitData(null);
          }}
          data={postExitData}
        />
      )}
    </div>
  );
};

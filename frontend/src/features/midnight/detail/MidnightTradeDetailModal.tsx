import React, { useEffect, useState, useMemo } from 'react';
import { getTradeIdea } from '../../../api/journal';
import type { TradeIdeaDetail } from '../../../api/journal';
import type { GalleryImage } from '../../../components/ImageModal';
import {
  X,
  Edit3,
  Trash2,
  TrendingUp,
  TrendingDown,
  Sparkles,
  Loader2,
  CheckCircle2,
  ImageIcon,
  Layers,
  Maximize2,
  AlertTriangle,
  Bookmark,
  Calendar,
  Clock,
  Shield,
  Tag,
  Check,
} from 'lucide-react';

interface MidnightTradeDetailModalProps {
  ideaId: number | null;
  onClose: () => void;
  onEdit: (id: number) => void;
  onDelete: (id: number) => void;
  onQuickClose?: (id: number, executionId?: number) => void;
  onImageClick: (url: string, filename: string, gallery?: GalleryImage[], index?: number) => void;
}

export const MidnightTradeDetailModal: React.FC<MidnightTradeDetailModalProps> = ({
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

  const sortedBlocks = useMemo(() => {
    if (!idea?.blocks) return [];
    return [...idea.blocks].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));
  }, [idea?.blocks]);

  const analysisBlocks = useMemo(() => {
    return sortedBlocks.filter((b) => b.section === 'analysis');
  }, [sortedBlocks]);

  const reviewBlocks = useMemo(() => {
    return sortedBlocks.filter((b) => b.section === 'review');
  }, [sortedBlocks]);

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030611]/92 backdrop-blur-xl p-3 sm:p-5 overflow-y-auto animate-fade-in"
      onClick={onClose}
    >
      <div
        data-testid="trade-detail-modal"
        className="relative max-w-5xl w-full bg-[#081020]/98 backdrop-blur-2xl border border-[rgba(165,193,235,0.25)] rounded-2xl shadow-[0_25px_70px_rgba(0,0,0,0.85),inset_0_1px_1.5px_rgba(255,255,255,0.18)] p-5 sm:p-6 my-auto max-h-[92vh] overflow-y-auto text-slate-100 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-black tracking-tight text-white flex items-center gap-2">
              {idea?.instrument || 'Trade Idea'}
              {idea?.instrument_category && (
                <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-lg border border-slate-700 bg-slate-900/60 text-slate-400">
                  {idea.instrument_category}
                </span>
              )}
            </h1>

            {idea?.strategy_version && (
              <span className="text-xs px-2.5 py-0.5 rounded-lg subtle-glass border border-slate-700/60 text-slate-300 flex items-center gap-1 font-semibold">
                <Sparkles className="w-3 h-3 text-[#38BDF8]" />
                {idea.strategy_version}
              </span>
            )}

            {idea?.is_playbook_example && (
              <span
                data-testid="playbook-badge"
                title={idea.playbook_notes || 'Playbook Example'}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-purple-500/15 border border-purple-500/30 text-purple-300"
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>
                  Playbook:{' '}
                  {idea.playbook_type === 'reference_setup'
                    ? 'A+ Model'
                    : idea.playbook_type === 'learning_mistake'
                    ? 'Mistake'
                    : 'Special'}
                </span>
              </span>
            )}

            {/* Overall Status Badge */}
            {idea && (() => {
              const execs = idea.executions || [];
              const hasOpen = execs.some((e) => e.result === 'Open');
              const isAllMissed = execs.length > 0 && execs.every((e) => e.result === 'Missed');
              const isPlanned = execs.length === 0 && idea.status !== 'missed';
              const isMissed = idea.status === 'missed' || isAllMissed;
              const isInProgress = !isMissed && (hasOpen || idea.status === 'in_progress' || idea.status === 'open');

              if (isMissed) {
                return (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold bg-amber-500/15 border border-amber-500/30 text-amber-300">
                    <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                    Missed
                  </span>
                );
              }
              if (isPlanned) {
                return (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold bg-blue-950/40 border border-blue-800/40 text-blue-300">
                    <span className="w-2 h-2 rounded-full bg-blue-400"></span>
                    Planned
                  </span>
                );
              }
              if (isInProgress) {
                return (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold bg-sky-500/20 border border-sky-500/30 text-[#38BDF8] shadow-[0_0_12px_rgba(56,189,248,0.25)]">
                    <span className="w-2 h-2 rounded-full bg-[#38BDF8] animate-pulse"></span>
                    In Progress
                  </span>
                );
              }
              return (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold bg-slate-800/80 border border-slate-700/80 text-slate-300">
                  <span className="w-2 h-2 rounded-full bg-slate-400"></span>
                  Closed
                </span>
              );
            })()}
          </div>

          {/* Action buttons */}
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
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-500/20 transition-all"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Close Trade
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEdit(idea.id);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#3278F6] hover:bg-blue-600 text-white text-xs font-bold shadow-md shadow-blue-500/25 transition-all"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit Trade
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirm('Delete this trade idea and all its executions?')) {
                      onClose();
                      onDelete(idea.id);
                    }
                  }}
                  className="p-2 rounded-xl text-slate-400 hover:text-rose-400 subtle-glass border border-slate-700/60 hover:border-rose-500/50 transition-all"
                  title="Delete Trade"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              data-testid="close-detail-modal-btn"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white rounded-xl subtle-glass border border-slate-700/60 transition-all ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="py-24 flex items-center justify-center gap-3 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-[#38BDF8]" />
            <span className="text-sm">Loading trade details...</span>
          </div>
        ) : error ? (
          <div className="p-4 bg-rose-500/10 border border-rose-500/30 text-rose-300 rounded-xl text-xs">
            {error}
          </div>
        ) : idea ? (
          <div className="space-y-5">
            {/* Title & Setup Factors Chips */}
            {(idea.title || (idea.factors && idea.factors.length > 0) || (idea.is_playbook_example && idea.playbook_notes)) && (
              <div className="bg-[#0d1629]/95 rounded-xl p-4 border border-slate-700/60 shadow-md space-y-3">
                {idea.title && (
                  <div className="text-sm sm:text-base font-bold text-white tracking-wide">
                    {idea.title}
                  </div>
                )}
                {idea.factors && idea.factors.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider font-mono mr-1">
                      Confluence Factors:
                    </span>
                    {idea.factors.map((f, idx) => {
                      const colorStyles = [
                        'bg-blue-500/15 text-blue-300 border-blue-500/30',
                        'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
                        'bg-sky-500/15 text-sky-300 border-sky-500/30',
                        'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
                      ];
                      return (
                        <span
                          key={f.id}
                          data-testid={`factor-badge-${f.id}`}
                          className={`text-xs px-3 py-1 rounded-xl border font-semibold shadow-xs ${
                            colorStyles[idx % colorStyles.length]
                          }`}
                        >
                          {f.name}
                        </span>
                      );
                    })}
                  </div>
                )}
                {idea.is_playbook_example && idea.playbook_notes && (
                  <div className="flex items-start gap-2 pt-2 border-t border-slate-800 text-xs text-purple-300">
                    <Bookmark className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
                    <div>
                      <strong className="text-slate-200">Playbook Analysis: </strong>
                      <span>{idea.playbook_notes}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Independent Account Executions Cards */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2 font-mono">
                <Layers className="w-3.5 h-3.5 text-[#38BDF8]" />
                Account Executions ({idea.executions.length})
              </h3>

              <div
                className={
                  idea.executions.length === 1
                    ? 'grid grid-cols-1 gap-3'
                    : 'grid grid-cols-1 md:grid-cols-2 gap-3'
                }
              >
                {idea.executions.map((ex, idx) => (
                  <div
                    key={ex.id || idx}
                    className="bg-[#0d1629]/95 rounded-xl p-4 border border-slate-700/60 space-y-3 shadow-md"
                  >
                    {/* Execution Header */}
                    <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">
                          {ex.account_name || `Account #${ex.account_id}`}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-lg border font-mono ${
                            ex.direction === 'Long'
                              ? 'bg-emerald-500/20 border-emerald-500/30 text-[#10D6A0]'
                              : 'bg-rose-500/20 border-rose-500/30 text-[#F65F72]'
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
                            className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-emerald-500/20 text-[#10D6A0] border border-emerald-500/30 hover:bg-emerald-500/30 transition-all"
                          >
                            Quick Close
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Metrics Strip */}
                    <div className="grid grid-cols-4 gap-2 text-center py-1 bg-black/20 rounded-xl border border-slate-800/60">
                      <div>
                        <div className="text-[10px] text-slate-500 font-mono">RISK</div>
                        <div className="text-xs font-bold text-slate-200 font-mono">
                          {ex.actual_risk_pct}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500 font-mono">PLANNED</div>
                        <div className="text-xs font-bold text-slate-200 font-mono">
                          {ex.planned_rr ? `${ex.planned_rr}R` : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500 font-mono">REALIZED</div>
                        <div
                          className={`text-xs font-black font-mono ${
                            ex.realized_r !== null && ex.realized_r !== undefined
                              ? ex.realized_r > 0
                                ? 'text-[#10D6A0]'
                                : ex.realized_r < 0
                                ? 'text-[#F65F72]'
                                : 'text-slate-300'
                              : 'text-slate-500'
                          }`}
                        >
                          {ex.realized_r !== null && ex.realized_r !== undefined
                            ? `${ex.realized_r > 0 ? '+' : ''}${ex.realized_r}R`
                            : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500 font-mono">PNL</div>
                        <div
                          className={`text-xs font-bold font-mono ${
                            ex.calculated_pnl_pct !== null && ex.calculated_pnl_pct !== undefined
                              ? ex.calculated_pnl_pct > 0
                                ? 'text-[#10D6A0]'
                                : ex.calculated_pnl_pct < 0
                                ? 'text-[#F65F72]'
                                : 'text-slate-300'
                              : 'text-slate-500'
                          }`}
                        >
                          {ex.calculated_pnl_pct !== null && ex.calculated_pnl_pct !== undefined
                            ? `${ex.calculated_pnl_pct > 0 ? '+' : ''}${ex.calculated_pnl_pct}%`
                            : '—'}
                        </div>
                      </div>
                    </div>

                    {/* Price Levels Strip (Entry / SL / TP) if recorded */}
                    {(ex.entry_price || ex.sl_price || ex.tp_price) && (
                      <div className="grid grid-cols-3 gap-2 text-center py-1.5 px-2 bg-slate-900/60 rounded-xl border border-slate-800/80 font-mono text-xs">
                        <div>
                          <span className="text-[9px] text-slate-500 block">ENTRY</span>
                          <span className="font-bold text-[#38BDF8]">{ex.entry_price ?? '—'}</span>
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-500 block">STOP LOSS</span>
                          <span className="font-bold text-[#F65F72]">{ex.sl_price ?? '—'}</span>
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-500 block">TAKE PROFIT</span>
                          <span className="font-bold text-[#10D6A0]">{ex.tp_price ?? '—'}</span>
                        </div>
                      </div>
                    )}

                    {/* 2h Post-Exit Audit Result if recorded */}
                    {ex.post_exit_audit_json && (() => {
                      try {
                        const audit = JSON.parse(ex.post_exit_audit_json);
                        if (!audit || audit.status !== 'success') return null;
                        return (
                          <div
                            className={`p-2.5 rounded-xl border text-xs space-y-0.5 ${
                              audit.status_level === 'danger'
                                ? 'bg-rose-950/30 border-rose-500/35 text-rose-200'
                                : audit.status_level === 'success'
                                ? 'bg-emerald-950/30 border-emerald-500/35 text-emerald-200'
                                : 'bg-blue-950/30 border-blue-500/35 text-blue-200'
                            }`}
                          >
                            <div className="flex items-center justify-between font-bold text-[11px]">
                              <span className="flex items-center gap-1">
                                <Sparkles className="w-3 h-3" />
                                {audit.badge_text}
                              </span>
                              <span className="font-mono text-[10px]">
                                Макс. рух: +{audit.favorable_r}R
                              </span>
                            </div>
                            <p className="text-[11px] opacity-90">{audit.headline}</p>
                          </div>
                        );
                      } catch {
                        return null;
                      }
                    })()}

                    {/* Discipline Adherence */}
                    <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                      <span className="font-mono text-[10px] uppercase text-slate-500">Plan Adherence:</span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            ex.discipline_entry === 'followed'
                              ? 'text-emerald-400 bg-emerald-500/10'
                              : 'text-rose-400 bg-rose-500/10'
                          }`}
                        >
                          Entry: {ex.discipline_entry === 'followed' ? '✓' : '✗'}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            ex.discipline_management === 'followed'
                              ? 'text-emerald-400 bg-emerald-500/10'
                              : 'text-rose-400 bg-rose-500/10'
                          }`}
                        >
                          Mgmt: {ex.discipline_management === 'followed' ? '✓' : '✗'}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            ex.discipline_exit === 'followed'
                              ? 'text-emerald-400 bg-emerald-500/10'
                              : 'text-rose-400 bg-rose-500/10'
                          }`}
                        >
                          Exit: {ex.discipline_exit === 'followed' ? '✓' : '✗'}
                        </span>
                      </div>
                    </div>

                    {/* Exit details & Screenshot */}
                    {(ex.exit_reason || ex.management_comment || ex.exit_attachment || ex.exit_attachment_id) && (
                      <div className="pt-2 border-t border-slate-800 text-xs space-y-2">
                        {ex.exit_reason && (
                          <div className="flex items-center gap-2 text-slate-300">
                            <span className="text-[10px] text-slate-500 font-mono uppercase">Trigger:</span>
                            <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-white font-medium border border-slate-700">
                              {ex.exit_reason}
                            </span>
                          </div>
                        )}
                        {ex.management_comment && (
                          <p className="text-slate-300 text-xs italic bg-slate-900/40 p-2 rounded-lg border border-slate-800">
                            "{ex.management_comment}"
                          </p>
                        )}
                        {ex.exit_attachment && (
                          <div
                            onClick={() =>
                              onImageClick(
                                ex.exit_attachment!.url,
                                ex.exit_attachment!.original_filename || 'Exit Screenshot',
                                galleryImages
                              )
                            }
                            className="cursor-pointer rounded-lg border border-slate-700 bg-black/60 h-24 overflow-hidden flex items-center justify-center group relative hover:border-[#38BDF8]"
                          >
                            <img
                              src={ex.exit_attachment.url}
                              alt="Exit chart"
                              className="max-h-full max-w-full object-contain"
                            />
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                              <span className="text-[11px] text-white flex items-center gap-1 font-semibold">
                                <Maximize2 className="w-3 h-3 text-[#38BDF8]" /> Zoom Exit Chart
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Shared Analysis Multi-Block Cards (Left Text / Right Large Chart) */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2 font-mono">
                <ImageIcon className="w-3.5 h-3.5 text-[#38BDF8]" />
                Shared Chart & Market Rationale ({analysisBlocks.length})
              </h3>

              {analysisBlocks.map((block, bIdx) => {
                const attachments = block.attachments || [];
                const firstImg = attachments[0];

                return (
                  <div
                    key={block.id || bIdx}
                    className="bg-[#0d1629]/95 rounded-xl p-4 border border-slate-700/60 shadow-lg space-y-3"
                  >
                    {/* Block Timeframe Header */}
                    <div className="flex items-center justify-between pb-2 border-b border-slate-800/80">
                      <span className="px-2.5 py-0.5 rounded-lg bg-blue-500/20 text-[#38BDF8] border border-blue-500/30 text-xs font-mono font-bold">
                        {block.timeframe || 'Analysis Context'}
                      </span>
                      {attachments.length > 0 && (
                        <span className="text-[11px] text-slate-400 flex items-center gap-1 font-mono">
                          <ImageIcon className="w-3 h-3 text-slate-500" />
                          {attachments.length} {attachments.length === 1 ? 'screenshot' : 'screenshots'}
                        </span>
                      )}
                    </div>

                    {/* Two-Column Responsive Layout */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                      {/* Left: Notes (45%) */}
                      <div className="lg:col-span-5 flex flex-col justify-start">
                        <p className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                          {block.content || <span className="text-slate-500 italic">No notes recorded</span>}
                        </p>
                      </div>

                      {/* Right: Large Screenshot (55%) */}
                      <div className="lg:col-span-7">
                        {firstImg ? (
                          <div className="space-y-2">
                            <div
                              onClick={() => {
                                const gIdx = galleryImages.findIndex((g) => g.src === firstImg.url);
                                onImageClick(
                                  firstImg.url,
                                  firstImg.original_filename,
                                  galleryImages,
                                  gIdx !== -1 ? gIdx : 0
                                );
                              }}
                              className="relative group rounded-xl overflow-hidden border border-slate-700 bg-black/60 h-64 sm:h-72 w-full flex items-center justify-center cursor-pointer hover:border-[#38BDF8] transition-all shadow-md"
                            >
                              <img
                                src={firstImg.url}
                                alt={firstImg.original_filename}
                                className="max-h-full max-w-full object-contain select-none"
                              />
                              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                                <span className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900/90 border border-slate-700 text-white text-xs font-semibold shadow-lg">
                                  <Maximize2 className="w-4 h-4 text-[#38BDF8]" />
                                  Zoom Full Resolution
                                </span>
                              </div>
                              <div className="absolute bottom-0 inset-x-0 px-3 py-1 bg-black/80 backdrop-blur-md text-[10px] text-slate-400 truncate border-t border-slate-800">
                                {firstImg.original_filename}
                              </div>
                            </div>

                            {/* Additional thumbnail bar */}
                            {attachments.length > 1 && (
                              <div className="flex items-center gap-2 overflow-x-auto py-1">
                                {attachments.map((att, attIdx) => (
                                  <div
                                    key={att.attachment_id}
                                    onClick={() => {
                                      const gIdx = galleryImages.findIndex((g) => g.src === att.url);
                                      onImageClick(att.url, att.original_filename, galleryImages, gIdx !== -1 ? gIdx : 0);
                                    }}
                                    className="h-14 w-20 rounded-lg overflow-hidden border border-slate-700 hover:border-[#38BDF8] bg-black/40 cursor-pointer p-0.5 shrink-0 transition-all"
                                  >
                                    <img
                                      src={att.url}
                                      alt={att.original_filename}
                                      className="w-full h-full object-cover rounded"
                                    />
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="h-40 rounded-xl subtle-glass border border-dashed border-slate-800 flex items-center justify-center text-slate-500 text-xs font-mono">
                            No screenshots attached to this block
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Post-Trade Review Blocks if available */}
            {reviewBlocks.length > 0 && (
              <div className="space-y-3 pt-3 border-t border-slate-800/80">
                <h3 className="text-xs font-bold uppercase tracking-wider text-purple-400 flex items-center gap-2 font-mono">
                  <Sparkles className="w-3.5 h-3.5" />
                  Post-Trade Retrospective Review ({reviewBlocks.length})
                </h3>
                {reviewBlocks.map((rb, rIdx) => (
                  <div
                    key={rb.id || rIdx}
                    className="bg-[#0d1629]/95 rounded-xl p-4 border border-purple-500/30 space-y-2"
                  >
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                      {rb.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};

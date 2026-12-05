import React, { useState, useEffect } from 'react';
import {
  Clock,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  SkipForward,
  Sparkles,
  History,
  Lock,
  Maximize2,
  LineChart,
} from 'lucide-react';
import {
  delayedReviewApi,
  type DelayedReviewQueueMetrics,
  type DelayedReviewCandidate,
  type DelayedReviewHistoryItem,
  type DelayedReviewDetailResponse
} from '../../api/delayedReview';
import { ImageModal, type GalleryImage } from '../../components/ImageModal';
import { PostExitSection } from './PostExitSection';
import { FEATURE_POST_EXIT } from '../../config/features';

export const ReviewView: React.FC = () => {
  const [subTab, setSubTab] = useState<'queue' | 'history' | 'post-exit'>('queue');
  const [metrics, setMetrics] = useState<DelayedReviewQueueMetrics | null>(null);
  const [candidate, setCandidate] = useState<DelayedReviewCandidate | null>(null);
  const [skippedIds, setSkippedIds] = useState<number[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Blind mode state
  const [isBlindMode, setIsBlindMode] = useState<boolean>(true);
  const [isOutcomeRevealed, setIsOutcomeRevealed] = useState<boolean>(false);

  // Form ratings (1-5)
  const [entryRating, setEntryRating] = useState<number>(0);
  const [disciplineRating, setDisciplineRating] = useState<number>(0);
  const [managementRating, setManagementRating] = useState<number>(0);
  const [psychologyRating, setPsychologyRating] = useState<number>(0);
  const [exitRating, setExitRating] = useState<number>(0);

  // Qualitative fields
  const [keyTakeaway, setKeyTakeaway] = useState<string>('');
  const [actionItems, setActionItems] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // History state
  const [historyItems, setHistoryItems] = useState<DelayedReviewHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [selectedReviewDetail, setSelectedReviewDetail] = useState<DelayedReviewDetailResponse | null>(null);

  // Screenshot viewer modal
  const [selectedImageSrc, setSelectedImageSrc] = useState<string | null>(null);
  const [galleryImages, setGalleryImages] = useState<GalleryImage[]>([]);

  // Load metrics
  const loadMetrics = async () => {
    try {
      const data = await delayedReviewApi.getQueueMetrics();
      setMetrics(data);
    } catch (err: any) {
      console.error('Failed to load review queue metrics:', err);
    }
  };

  useEffect(() => {
    loadMetrics();
  }, []);

  // Load next random candidate
  const loadRandomCandidate = async (currentSkipped = skippedIds) => {
    setLoading(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const data = await delayedReviewApi.getRandomCandidate(currentSkipped);
      setCandidate(data);
      // Reset form
      setEntryRating(0);
      setDisciplineRating(0);
      setManagementRating(0);
      setPsychologyRating(0);
      setExitRating(0);
      setKeyTakeaway('');
      setActionItems('');
      setNotes('');
      // Reset blind mode reveal
      setIsOutcomeRevealed(false);

      // Collect gallery images if available
      if (data && data.blocks) {
        const imgs: GalleryImage[] = [];
        data.blocks.forEach(b => {
          b.attachments.forEach(a => {
            imgs.push({
              src: a.url,
              alt: a.original_filename,
              section: b.section
            });
          });
        });
        setGalleryImages(imgs);
      } else {
        setGalleryImages([]);
      }
    } catch (err: any) {
      setError(err?.message || 'Помилка завантаження кандидата');
    } finally {
      setLoading(false);
    }
  };

  // Load History
  const loadHistory = async () => {
    setHistoryLoading(true);
    try {
      const list = await delayedReviewApi.getHistory();
      setHistoryItems(list);
    } catch (err: any) {
      console.error('Failed to load review history:', err);
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === 'history') {
      loadHistory();
    }
  }, [subTab]);

  const handleSkip = () => {
    if (!candidate) return;
    const newSkipped = [...skippedIds, candidate.execution_id];
    setSkippedIds(newSkipped);
    loadRandomCandidate(newSkipped);
  };

  const handleOpenDetailModal = async (reviewId: number) => {
    try {
      const detail = await delayedReviewApi.getReviewDetail(reviewId);
      setSelectedReviewDetail(detail);

      const imgs: GalleryImage[] = [];
      if (detail.blocks) {
        detail.blocks.forEach(b => {
          b.attachments.forEach(a => {
            imgs.push({
              src: a.url,
              alt: a.original_filename,
              section: b.section
            });
          });
        });
      }
      setGalleryImages(imgs);
    } catch (err: any) {
      console.error('Failed to load review detail:', err);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!candidate) return;

    setIsSubmitting(true);
    setError(null);
    try {
      await delayedReviewApi.submitDelayedReview({
        execution_id: candidate.execution_id,
        blind_mode_used: isBlindMode && !isOutcomeRevealed,
        entry_rating: entryRating > 0 ? entryRating : undefined,
        discipline_rating: disciplineRating > 0 ? disciplineRating : undefined,
        management_rating: managementRating > 0 ? managementRating : undefined,
        psychology_rating: psychologyRating > 0 ? psychologyRating : undefined,
        exit_rating: exitRating > 0 ? exitRating : undefined,
        key_takeaway: keyTakeaway.trim() || undefined,
        action_items: actionItems.trim() || undefined,
        answers: notes.trim() ? JSON.stringify({ process_notes: notes.trim() }) : undefined,
      });

      setSuccessMessage('Ретроспективний огляд успішно збережено!');
      await loadMetrics();

      // Show outcome after submit
      setIsOutcomeRevealed(true);

      // Offer to load next after 1.5s or via button
      setTimeout(() => {
        loadRandomCandidate();
      }, 1800);
    } catch (err: any) {
      setError(err?.message || 'Не вдалося зберегти огляд');
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderRatingStars = (
    label: string,
    value: number,
    onChange: (val: number) => void,
    testId: string
  ) => {
    return (
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 py-1.5 border-b border-[#26282c]/60">
        <span className="text-xs text-[#a0a3a9] font-medium">{label}</span>
        <div className="flex items-center gap-1" data-testid={testId}>
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              type="button"
              key={star}
              onClick={() => onChange(star)}
              className={`w-7 h-7 rounded flex items-center justify-center text-xs font-semibold transition ${
                value >= star
                  ? 'bg-[#f59e0b]/20 text-[#f59e0b] border border-[#f59e0b]/40 shadow-sm'
                  : 'bg-[#161719] text-[#6b6e76] border border-[#26282c] hover:text-[#ededed] hover:border-[#3e4147]'
              }`}
            >
              {star}
            </button>
          ))}
          {value > 0 && (
            <button
              type="button"
              onClick={() => onChange(0)}
              className="ml-1 text-[10px] text-[#6b6e76] hover:text-[#a0a3a9]"
              title="Скинути"
            >
              ✕
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 font-sans">
      {/* Module Title Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-[#ededed]">
              Delayed Review Module
            </h1>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              168h Threshold
            </span>
          </div>
          <p className="text-xs text-[#8a8d93] mt-1">
            Ретроспективний аналіз торгових рішень через 7 днів після закриття без впливу свіжих емоцій.
          </p>
        </div>

        {/* Sub-tab Navigation */}
        <div className="flex items-center gap-1.5 bg-[#141517] p-1 rounded-lg border border-[#26282c]">
          <button
            data-testid="subtab-queue-btn"
            onClick={() => setSubTab('queue')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
              subTab === 'queue'
                ? 'bg-[#202226] text-[#ededed] shadow-sm'
                : 'text-[#8a8d93] hover:text-[#ededed]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Черга перегляду
          </button>
          <button
            data-testid="subtab-history-btn"
            onClick={() => setSubTab('history')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
              subTab === 'history'
                ? 'bg-[#202226] text-[#ededed] shadow-sm'
                : 'text-[#8a8d93] hover:text-[#ededed]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Історія оглядів
            {metrics?.completed_count ? (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[#26282c] text-[#a0a3a9]">
                {metrics.completed_count}
              </span>
            ) : null}
          </button>
          {FEATURE_POST_EXIT && (
            <button
              data-testid="subtab-post-exit-btn"
              onClick={() => setSubTab('post-exit')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition ${
                subTab === 'post-exit'
                  ? 'bg-[#202226] text-[#ededed] shadow-sm'
                  : 'text-[#8a8d93] hover:text-[#ededed]'
              }`}
            >
              <LineChart className="w-3.5 h-3.5 text-[#38bdf8]" />
              Post-Exit Intelligence
            </button>
          )}
        </div>
      </div>

      {/* Metrics Bar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <div className="bg-[#141517] border border-[#26282c] rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[#8a8d93] mb-1">
            <span>Готові до огляду (&ge;168h)</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-[#ededed]" data-testid="metric-available-count">
            {metrics?.available_count ?? 0}
          </div>
          <div className="text-[10px] text-emerald-400/80 mt-1">
            Минуло більше 7 днів від закриття
          </div>
        </div>

        <div className="bg-[#141517] border border-[#26282c] rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[#8a8d93] mb-1">
            <span>В охолодженні (&lt;168h)</span>
            <Lock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-[#ededed]" data-testid="metric-upcoming-count">
            {metrics?.upcoming_count ?? 0}
          </div>
          <div className="text-[10px] text-amber-400/80 mt-1">
            Очікують закінчення 168 годин
          </div>
        </div>

        <div className="bg-[#141517] border border-[#26282c] rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[#8a8d93] mb-1">
            <span>Невизначений час</span>
            <AlertCircle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-[#ededed]" data-testid="metric-unresolved-count">
            {metrics?.unresolved_count ?? 0}
          </div>
          <div className="text-[10px] text-[#8a8d93] mt-1">
            Закриті без точної дати виходу
          </div>
        </div>

        <div className="bg-[#141517] border border-[#26282c] rounded-xl p-3.5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[#8a8d93] mb-1">
            <span>Пройшли ретроспективу</span>
            <Sparkles className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-[#ededed]" data-testid="metric-completed-count">
            {metrics?.completed_count ?? 0}
          </div>
          <div className="text-[10px] text-blue-400/80 mt-1">
            Збережені висновки та оцінки
          </div>
        </div>
      </div>

      {/* Main Tab Content */}
      {subTab === 'queue' ? (
        <div>
          {/* If no candidate is active */}
          {!candidate ? (
            <div className="bg-[#141517] border border-[#26282c] rounded-2xl p-8 text-center max-w-2xl mx-auto my-8">
              <div className="w-14 h-14 rounded-2xl bg-[#1c1d20] border border-[#26282c] flex items-center justify-center mx-auto mb-4 text-emerald-400">
                <Clock className="w-7 h-7" />
              </div>
              <h2 className="text-lg font-bold text-[#ededed]">
                Сесія відкладеного аналізу
              </h2>
              <p className="text-xs text-[#8a8d93] mt-2 max-w-md mx-auto leading-relaxed">
                Система обирає випадкову угоду, закриту більше 168 годин тому.
                Ви зможете переглянути початковий торговий план, графік та оцінити дисципліну у сліпому режимі.
              </p>

              <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  data-testid="start-review-btn"
                  onClick={() => loadRandomCandidate()}
                  disabled={loading || (metrics?.available_count === 0)}
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold shadow-md transition ${
                    metrics?.available_count === 0
                      ? 'bg-[#202226] text-[#6b6e76] cursor-not-allowed'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  {loading ? 'Завантаження...' : 'Почати випадковий огляд'}
                </button>
              </div>

              {metrics?.available_count === 0 && (
                <div className="mt-4 text-[11px] text-[#8a8d93] flex items-center justify-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                  Наразі немає угод старших 168 годин. Зачекайте охолодження нових закритих позицій.
                </div>
              )}
            </div>
          ) : (
            /* Active Candidate Review Workspace */
            <div className="space-y-6">
              {/* Candidate Top Action Header */}
              <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className={`px-2.5 py-1 rounded text-xs font-bold font-mono uppercase ${
                    candidate.direction === 'Long'
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                      : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                  }`}>
                    {candidate.direction}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold text-[#ededed] font-mono">
                        {candidate.instrument}
                      </span>
                      {candidate.title && (
                        <span className="text-xs text-[#8a8d93]">· {candidate.title}</span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#8a8d93] flex items-center gap-2 mt-0.5">
                      <span>Закрито: {candidate.exit_date} {candidate.exit_time || ''}</span>
                      <span>·</span>
                      <span className="text-emerald-400 font-mono">
                        +{candidate.hours_since_exit} год (&ge;168h)
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  {/* Blind Mode Toggle */}
                  <label
                    data-testid="blind-mode-toggle"
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#1c1d20] border border-[#26282c] text-xs text-[#ededed] cursor-pointer select-none hover:border-[#3e4147]"
                  >
                    <input
                      type="checkbox"
                      checked={isBlindMode}
                      onChange={(e) => setIsBlindMode(e.target.checked)}
                      className="rounded bg-[#111213] border-[#3e4147] text-emerald-500 focus:ring-0"
                    />
                    {isBlindMode ? (
                      <EyeOff className="w-3.5 h-3.5 text-amber-400" />
                    ) : (
                      <Eye className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>Сліпий режим</span>
                  </label>

                  {/* Skip to Next */}
                  <button
                    data-testid="skip-candidate-btn"
                    onClick={handleSkip}
                    disabled={loading}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1c1d20] border border-[#26282c] text-xs text-[#8a8d93] hover:text-[#ededed] hover:bg-[#202226] transition"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    <span>Пропустити</span>
                  </button>
                </div>
              </div>

              {/* Status / Messages */}
              {error && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-lg text-xs text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              {successMessage && (
                <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-xs text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                  <span>{successMessage}</span>
                </div>
              )}

              {/* Grid: Context (Left) + Retrospective Form (Right) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left: Trade Context & Screenshots */}
                <div className="lg:col-span-7 space-y-4">
                  {/* Financial Outcome Card (Controlled by Blind Mode) */}
                  <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4">
                    <div className="text-xs font-semibold text-[#8a8d93] mb-2 uppercase tracking-wider">
                      Результат угоди
                    </div>

                    {isBlindMode && !isOutcomeRevealed ? (
                      <div className="bg-[#111213] border border-dashed border-amber-500/30 rounded-lg p-5 text-center relative overflow-hidden">
                        <div className="w-8 h-8 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mx-auto mb-2 text-amber-400">
                          <EyeOff className="w-4 h-4" />
                        </div>
                        <div className="text-xs font-semibold text-[#ededed]">
                          Результат приховано (Blind Review)
                        </div>
                        <div className="text-[11px] text-[#8a8d93] mt-1 max-w-sm mx-auto">
                          Оцініть свій процес входу, дисципліну та вихід об'єктивно перед переглядом PnL.
                        </div>
                        <button
                          type="button"
                          data-testid="reveal-outcome-btn"
                          onClick={() => setIsOutcomeRevealed(true)}
                          className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1c1d20] border border-[#3e4147] hover:border-amber-400/50 text-xs text-[#ededed] transition"
                        >
                          <Eye className="w-3.5 h-3.5 text-amber-400" />
                          <span>Показати результат</span>
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-3">
                        <div className="bg-[#111213] border border-[#26282c] rounded-lg p-3">
                          <span className="text-[10px] text-[#8a8d93] block">Підсумок</span>
                          <span className={`text-base font-bold font-mono ${
                            candidate.result === 'Win' ? 'text-emerald-400' : candidate.result === 'Lose' ? 'text-rose-400' : 'text-[#ededed]'
                          }`} data-testid="revealed-result-badge">
                            {candidate.result}
                          </span>
                        </div>
                        <div className="bg-[#111213] border border-[#26282c] rounded-lg p-3">
                          <span className="text-[10px] text-[#8a8d93] block">Realized R</span>
                          <span className="text-base font-bold font-mono text-[#ededed]" data-testid="revealed-realized-r">
                            {candidate.realized_r !== null && candidate.realized_r !== undefined
                              ? `${candidate.realized_r > 0 ? '+' : ''}${candidate.realized_r}R`
                              : '—'}
                          </span>
                        </div>
                        <div className="bg-[#111213] border border-[#26282c] rounded-lg p-3">
                          <span className="text-[10px] text-[#8a8d93] block">PnL %</span>
                          <span className="text-base font-bold font-mono text-[#ededed]">
                            {candidate.calculated_pnl_pct !== null && candidate.calculated_pnl_pct !== undefined
                              ? `${candidate.calculated_pnl_pct > 0 ? '+' : ''}${candidate.calculated_pnl_pct}%`
                              : '—'}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Initial Trade Plan & Context */}
                  <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4 space-y-3">
                    <div className="text-xs font-semibold text-[#8a8d93] uppercase tracking-wider">
                      Початковий торговий план
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                      <div>
                        <span className="text-[10px] text-[#6b6e76] block">Стратегія</span>
                        <span className="font-medium text-[#ededed]">
                          {candidate.strategy_name || 'Без назви'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#6b6e76] block">Сесія</span>
                        <span className="font-medium text-[#ededed]">
                          {candidate.trading_session || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#6b6e76] block">Ризик</span>
                        <span className="font-mono font-medium text-[#ededed]">
                          {candidate.actual_risk_pct}%
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#6b6e76] block">Вхід</span>
                        <span className="font-mono text-[#ededed]">
                          {candidate.entry_date} {candidate.entry_time || ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#6b6e76] block">Вихід</span>
                        <span className="font-mono text-[#ededed]">
                          {candidate.exit_date} {candidate.exit_time || ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#6b6e76] block">Причина виходу</span>
                        <span className="font-medium text-[#ededed]">
                          {candidate.exit_reason || '—'}
                        </span>
                      </div>
                    </div>

                    {/* Factors */}
                    {candidate.factors && candidate.factors.length > 0 && (
                      <div className="pt-2 border-t border-[#26282c]/80">
                        <span className="text-[10px] text-[#6b6e76] block mb-1">Фактори сетапу:</span>
                        <div className="flex flex-wrap gap-1.5">
                          {candidate.factors.map((f) => (
                            <span
                              key={f.id}
                              className="text-[11px] px-2 py-0.5 rounded bg-[#1c1d20] border border-[#26282c] text-[#a0a3a9]"
                            >
                              {f.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Screenshots & Analysis Blocks */}
                  {candidate.blocks && candidate.blocks.length > 0 && (
                    <div className="bg-[#141517] border border-[#26282c] rounded-xl p-4 space-y-3">
                      <div className="text-xs font-semibold text-[#8a8d93] uppercase tracking-wider">
                        Графіки та аналіз під час входу
                      </div>

                      <div className="space-y-3">
                        {candidate.blocks.map((block) => (
                          <div key={block.id} className="bg-[#111213] border border-[#26282c] rounded-lg p-3">
                            <div className="flex items-center justify-between text-[11px] text-[#8a8d93] mb-1.5">
                              <span className="font-medium text-[#a0a3a9]">
                                {block.section === 'analysis' ? 'Аналіз сетапу' : 'Первинний огляд'}
                                {block.timeframe && ` (${block.timeframe})`}
                              </span>
                            </div>

                            {block.content && (
                              <p className="text-xs text-[#ededed] whitespace-pre-wrap leading-relaxed">
                                {block.content}
                              </p>
                            )}

                            {block.attachments && block.attachments.length > 0 && (
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                                {block.attachments.map((att) => (
                                  <div
                                    key={att.attachment_id}
                                    onClick={() => setSelectedImageSrc(att.url)}
                                    className="group relative aspect-video rounded-md overflow-hidden bg-[#161719] border border-[#26282c] cursor-pointer hover:border-emerald-500/50 transition"
                                  >
                                    <img
                                      src={att.url}
                                      alt={att.original_filename}
                                      className="w-full h-full object-cover transition group-hover:scale-105"
                                    />
                                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition text-white">
                                      <Maximize2 className="w-4 h-4" />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Right: Retrospective Evaluation Form */}
                <div className="lg:col-span-5">
                  <div className="bg-[#141517] border border-[#26282c] rounded-xl p-5 shadow-sm sticky top-20">
                    <div className="flex items-center gap-2 mb-4">
                      <Sparkles className="w-4 h-4 text-emerald-400" />
                      <h3 className="text-sm font-bold text-[#ededed]">
                        Анкета переоцінки (Retrospective)
                      </h3>
                    </div>

                    <form onSubmit={handleSubmitReview} className="space-y-4">
                      {/* Rating Dimensions */}
                      <div className="space-y-1">
                        {renderRatingStars(
                          '1. Якість рішення про вхід',
                          entryRating,
                          setEntryRating,
                          'rating-entry'
                        )}
                        {renderRatingStars(
                          '2. Дисципліна за торговим планом',
                          disciplineRating,
                          setDisciplineRating,
                          'rating-discipline'
                        )}
                        {renderRatingStars(
                          '3. Управління відкритою позицією',
                          managementRating,
                          setManagementRating,
                          'rating-management'
                        )}
                        {renderRatingStars(
                          '4. Психологічний стан та емоції',
                          psychologyRating,
                          setPsychologyRating,
                          'rating-psychology'
                        )}
                        {renderRatingStars(
                          '5. Якість рішення про вихід',
                          exitRating,
                          setExitRating,
                          'rating-exit'
                        )}
                      </div>

                      {/* Qualitative Text Fields */}
                      <div className="space-y-3 pt-2">
                        <div>
                          <label className="block text-xs font-medium text-[#a0a3a9] mb-1">
                            Головний інсайт / висновок через тиждень:
                          </label>
                          <textarea
                            data-testid="review-key-takeaway"
                            value={keyTakeaway}
                            onChange={(e) => setKeyTakeaway(e.target.value)}
                            placeholder="Що насправді відбулося? Чи був вхід виправданий контекстом ринку?"
                            rows={3}
                            className="w-full bg-[#111213] border border-[#26282c] rounded-lg p-2.5 text-xs text-[#ededed] placeholder-[#6b6e76] focus:border-emerald-500 focus:outline-none transition resize-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#a0a3a9] mb-1">
                            Що зробити наступного разу інакше (Action item):
                          </label>
                          <textarea
                            data-testid="review-action-items"
                            value={actionItems}
                            onChange={(e) => setActionItems(e.target.value)}
                            placeholder="Конкретна дія для майбутніх угод такого типу..."
                            rows={2}
                            className="w-full bg-[#111213] border border-[#26282c] rounded-lg p-2.5 text-xs text-[#ededed] placeholder-[#6b6e76] focus:border-emerald-500 focus:outline-none transition resize-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#a0a3a9] mb-1">
                            Вільні нотатки процесу (Optional):
                          </label>
                          <textarea
                            data-testid="review-answers"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Додаткові спостереження або деталі виконання..."
                            rows={2}
                            className="w-full bg-[#111213] border border-[#26282c] rounded-lg p-2.5 text-xs text-[#ededed] placeholder-[#6b6e76] focus:border-emerald-500 focus:outline-none transition resize-none"
                          />
                        </div>
                      </div>

                      {/* Action Buttons */}
                      <div className="pt-2 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          data-testid="skip-review-btn"
                          onClick={handleSkip}
                          disabled={isSubmitting}
                          className="px-3 py-2 rounded-lg text-xs font-medium bg-[#1c1d20] border border-[#26282c] text-[#8a8d93] hover:text-[#ededed] hover:bg-[#202226] transition"
                        >
                          Пропустити угоду
                        </button>

                        <button
                          type="submit"
                          data-testid="save-review-btn"
                          disabled={isSubmitting}
                          className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{isSubmitting ? 'Збереження...' : 'Зберегти ретроспективу'}</span>
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : subTab === 'history' ? (
        /* History Sub-tab */
        <div className="bg-[#141517] border border-[#26282c] rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-[#ededed]">
              Завершені ретроспективи ({historyItems.length})
            </h2>
            <button
              onClick={() => loadHistory()}
              className="text-xs text-[#8a8d93] hover:text-[#ededed] transition"
            >
              Оновити
            </button>
          </div>

          {historyLoading ? (
            <div className="text-center py-12 text-xs text-[#8a8d93]">
              Завантаження історії...
            </div>
          ) : historyItems.length === 0 ? (
            <div className="text-center py-12 text-xs text-[#8a8d93]">
              Немає завершених відкладених оглядів.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs" data-testid="delayed-review-history-table">
                <thead>
                  <tr className="border-b border-[#26282c] text-[#8a8d93]">
                    <th className="pb-2.5 font-medium">Інструмент</th>
                    <th className="pb-2.5 font-medium">Напрямок</th>
                    <th className="pb-2.5 font-medium">Результат</th>
                    <th className="pb-2.5 font-medium">R</th>
                    <th className="pb-2.5 font-medium">Оцінки (Вхід/Дисц/Вих)</th>
                    <th className="pb-2.5 font-medium">Сліпий режим</th>
                    <th className="pb-2.5 font-medium">Головний висновок</th>
                    <th className="pb-2.5 font-medium">Дата огляду</th>
                    <th className="pb-2.5 font-medium text-right">Дія</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#26282c]/60">
                  {historyItems.map((item) => (
                    <tr key={item.id} className="hover:bg-[#18191c] transition group">
                      <td className="py-3 font-mono font-semibold text-[#ededed]">
                        {item.instrument}
                      </td>
                      <td className="py-3">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-mono ${
                          item.direction === 'Long'
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        }`}>
                          {item.direction}
                        </span>
                      </td>
                      <td className="py-3 font-medium">
                        <span className={
                          item.result === 'Win' ? 'text-emerald-400' : item.result === 'Lose' ? 'text-rose-400' : 'text-[#ededed]'
                        }>
                          {item.result}
                        </span>
                      </td>
                      <td className="py-3 font-mono text-[#ededed]">
                        {item.realized_r !== null && item.realized_r !== undefined
                          ? `${item.realized_r > 0 ? '+' : ''}${item.realized_r}R`
                          : '—'}
                      </td>
                      <td className="py-3 text-[#a0a3a9] font-mono text-[11px]">
                        {item.entry_rating || '—'} / {item.discipline_rating || '—'} / {item.exit_rating || '—'}
                      </td>
                      <td className="py-3">
                        {item.blind_mode_used ? (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                            Blind
                          </span>
                        ) : (
                          <span className="text-[10px] text-[#6b6e76]">
                            Open
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-[#ededed] max-w-xs truncate" title={item.key_takeaway || ''}>
                        {item.key_takeaway || '—'}
                      </td>
                      <td className="py-3 text-[11px] text-[#8a8d93] font-mono">
                        {item.reviewed_at ? item.reviewed_at.split('T')[0] : '—'}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          onClick={() => handleOpenDetailModal(item.id)}
                          className="px-2.5 py-1 rounded bg-[#1c1d20] border border-[#26282c] text-[11px] text-[#ededed] hover:border-[#3e4147] transition"
                        >
                          Переглянути
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : subTab === 'post-exit' && FEATURE_POST_EXIT ? (
        <PostExitSection />
      ) : null}

      {/* Detail Modal for Completed Review */}
      {selectedReviewDetail && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#141517] border border-[#26282c] rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#26282c] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#ededed]">
                  Ретроспектива: {selectedReviewDetail.instrument}
                </h3>
                <span className="text-xs text-[#8a8d93]">
                  Огляд проведено: {selectedReviewDetail.review.created_at?.split('T')[0]}
                </span>
              </div>
              <button
                onClick={() => setSelectedReviewDetail(null)}
                className="text-xs text-[#8a8d93] hover:text-[#ededed] p-1.5 rounded-md hover:bg-[#202226]"
              >
                ✕
              </button>
            </div>

            {/* Ratings summary */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-[#111213] p-3 rounded-xl border border-[#26282c] text-center">
              <div>
                <span className="text-[10px] text-[#6b6e76] block">Вхід</span>
                <span className="text-base font-bold text-[#f59e0b] font-mono">
                  {selectedReviewDetail.review.entry_rating ? `${selectedReviewDetail.review.entry_rating} ★` : '—'}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-[#6b6e76] block">Дисципліна</span>
                <span className="text-base font-bold text-[#f59e0b] font-mono">
                  {selectedReviewDetail.review.discipline_rating ? `${selectedReviewDetail.review.discipline_rating} ★` : '—'}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-[#6b6e76] block">Менеджмент</span>
                <span className="text-base font-bold text-[#f59e0b] font-mono">
                  {selectedReviewDetail.review.management_rating ? `${selectedReviewDetail.review.management_rating} ★` : '—'}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-[#6b6e76] block">Психологія</span>
                <span className="text-base font-bold text-[#f59e0b] font-mono">
                  {selectedReviewDetail.review.psychology_rating ? `${selectedReviewDetail.review.psychology_rating} ★` : '—'}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-[#6b6e76] block">Вихід</span>
                <span className="text-base font-bold text-[#f59e0b] font-mono">
                  {selectedReviewDetail.review.exit_rating ? `${selectedReviewDetail.review.exit_rating} ★` : '—'}
                </span>
              </div>
            </div>

            {/* Key takeaway */}
            {selectedReviewDetail.review.key_takeaway && (
              <div className="bg-[#111213] p-3 rounded-lg border border-[#26282c]">
                <span className="text-[11px] font-semibold text-[#8a8d93] uppercase block mb-1">
                  Головний інсайт:
                </span>
                <p className="text-xs text-[#ededed] whitespace-pre-wrap leading-relaxed">
                  {selectedReviewDetail.review.key_takeaway}
                </p>
              </div>
            )}

            {/* Action items */}
            {selectedReviewDetail.review.action_items && (
              <div className="bg-[#111213] p-3 rounded-lg border border-[#26282c]">
                <span className="text-[11px] font-semibold text-[#8a8d93] uppercase block mb-1">
                  Дії на майбутнє:
                </span>
                <p className="text-xs text-[#ededed] whitespace-pre-wrap leading-relaxed">
                  {selectedReviewDetail.review.action_items}
                </p>
              </div>
            )}

            {/* Trade parameters */}
            <div className="bg-[#111213] p-3 rounded-lg border border-[#26282c] grid grid-cols-3 gap-2 text-xs">
              <div>
                <span className="text-[10px] text-[#6b6e76] block">Результат</span>
                <span className={`font-bold font-mono ${
                  selectedReviewDetail.execution.result === 'Win' ? 'text-emerald-400' : 'text-rose-400'
                }`}>
                  {selectedReviewDetail.execution.result}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-[#6b6e76] block">Realized R</span>
                <span className="font-mono text-[#ededed]">
                  {selectedReviewDetail.execution.realized_r !== null ? `${selectedReviewDetail.execution.realized_r}R` : '—'}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-[#6b6e76] block">Сліпий режим</span>
                <span className="text-[#ededed]">
                  {selectedReviewDetail.review.blind_mode_used ? 'Використано' : 'Ні'}
                </span>
              </div>
            </div>

            <div className="pt-2 text-right">
              <button
                onClick={() => setSelectedReviewDetail(null)}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#202226] text-[#ededed] hover:bg-[#26282c]"
              >
                Закрити
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Screenshot Image Modal */}
      {selectedImageSrc && (
        <ImageModal
          src={selectedImageSrc}
          images={galleryImages}
          onClose={() => setSelectedImageSrc(null)}
        />
      )}
    </div>
  );
};

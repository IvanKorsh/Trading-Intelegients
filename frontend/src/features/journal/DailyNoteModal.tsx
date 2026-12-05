import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  X,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  NotebookPen,
  ArrowUpRight,
  Trash2,
  Clock,
  Sparkles,
} from 'lucide-react';
import type { DailyStats } from '../../api/analytics';
import {
  fetchDailyNoteByDate,
  saveDailyNote,
  deleteDailyNote,
  type DailyNote,
} from '../../api/dailyNotes';
import { formatNoteDateWithWeekday } from '../../i18n/formatters';

interface DailyNoteModalProps {
  isOpen: boolean;
  dateStr: string | null; // YYYY-MM-DD
  onClose: () => void;
  onSaved?: (note: DailyNote) => void;
  onDeleted?: (dateStr: string) => void;
  analyticsDayStats?: DailyStats | null;
  analyticsScopeLabel?: string;
  onTradeClick?: (ideaId: number) => void;
}

type SaveStatus = 'idle' | 'editing' | 'saving' | 'saved' | 'error';

export const DailyNoteModal: React.FC<DailyNoteModalProps> = ({
  isOpen,
  dateStr,
  onClose,
  onSaved,
  onDeleted,
  analyticsDayStats,
  analyticsScopeLabel,
  onTradeClick,
}) => {
  const { t, i18n } = useTranslation(['journal', 'analytics', 'common']);
  const isEn = i18n.language && i18n.language.startsWith('en');

  const [content, setContent] = useState('');
  const [initialContent, setInitialContent] = useState('');
  const [existingNote, setExistingNote] = useState<DailyNote | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const latestContentRef = useRef(content);
  latestContentRef.current = content;

  // Load note when date changes
  useEffect(() => {
    if (!isOpen || !dateStr) {
      setContent('');
      setInitialContent('');
      setExistingNote(null);
      setSaveStatus('idle');
      setErrorMessage(null);
      return;
    }

    let isCancelled = false;
    async function loadNote() {
      setIsLoading(true);
      setSaveStatus('idle');
      setErrorMessage(null);
      try {
        const note = await fetchDailyNoteByDate(dateStr!);
        if (!isCancelled) {
          if (note) {
            setExistingNote(note);
            setContent(note.content || '');
            setInitialContent(note.content || '');
          } else {
            setExistingNote(null);
            setContent('');
            setInitialContent('');
          }
        }
      } catch (err: any) {
        if (!isCancelled) {
          console.error('Failed to load daily note:', err);
          setErrorMessage(err?.message || 'Error loading note');
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    loadNote();

    return () => {
      isCancelled = true;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [isOpen, dateStr]);

  // Save implementation
  const performSave = async (textToSave: string) => {
    if (!dateStr) return;
    const trimmed = textToSave.trim();

    // Do NOT automatically create empty notes if none existed
    if (!existingNote && trimmed.length === 0) {
      setSaveStatus('idle');
      return;
    }

    // If existing note is unchanged
    if (existingNote && trimmed === existingNote.content.trim()) {
      setSaveStatus('saved');
      return;
    }

    setSaveStatus('saving');
    setErrorMessage(null);
    try {
      const saved = await saveDailyNote(dateStr, textToSave);
      setExistingNote(saved);
      setInitialContent(saved.content);
      setSaveStatus('saved');
      if (onSaved) {
        onSaved(saved);
      }
    } catch (err: any) {
      console.error('Failed to save daily note:', err);
      setSaveStatus('error');
      setErrorMessage(err?.message || 'Save error');
    }
  };

  // Text change handler with debounce
  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextVal = e.target.value;
    setContent(nextVal);
    setSaveStatus('editing');

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      performSave(nextVal);
    }, 800);
  };

  // Ensure flush on blur or before close
  const handleBlur = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    if (saveStatus === 'editing') {
      performSave(latestContentRef.current);
    }
  };

  const handleModalClose = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    // Flush pending changes if editing
    if (saveStatus === 'editing') {
      performSave(latestContentRef.current);
    }
    onClose();
  };

  // Delete note handler
  const handleDelete = async () => {
    if (!dateStr || !existingNote) return;
    const confirmMsg = t('journal:daily_notes.delete_confirm', 'Ви дійсно бажаєте видалити цю нотатку?');
    if (!window.confirm(confirmMsg)) return;

    try {
      setIsLoading(true);
      await deleteDailyNote(dateStr);
      setExistingNote(null);
      setContent('');
      setInitialContent('');
      setSaveStatus('idle');
      if (onDeleted) {
        onDeleted(dateStr);
      }
      onClose();
    } catch (err: any) {
      console.error('Failed to delete note:', err);
      alert(err?.message || 'Error deleting note');
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen || !dateStr) return null;

  const { dateFormatted, weekday } = formatNoteDateWithWeekday(dateStr);

  // Statistics calculation for the day
  // If analyticsDayStats is provided (from Calendar), use it with active scope label.
  // Otherwise, use existingNote.day_stats (computed from Native executions across All Accounts).
  const hasAnalyticsStats = analyticsDayStats !== undefined && analyticsDayStats !== null;
  const dayNetR = hasAnalyticsStats
    ? analyticsDayStats.net_r
    : existingNote?.day_stats?.net_r ?? 0.0;
  const dayTradesCount = hasAnalyticsStats
    ? analyticsDayStats.trades_count
    : existingNote?.day_stats?.trades_count ?? 0;
  const dayWins = hasAnalyticsStats
    ? analyticsDayStats.wins
    : existingNote?.day_stats?.wins ?? 0;
  const dayLosses = hasAnalyticsStats
    ? analyticsDayStats.losses
    : existingNote?.day_stats?.losses ?? 0;
  const dayBe = hasAnalyticsStats
    ? analyticsDayStats.be
    : existingNote?.day_stats?.be ?? 0;

  const scopeLabel = hasAnalyticsStats
    ? (analyticsScopeLabel || t('journal:daily_notes.scope_analytics', 'Активні фільтри Analytics'))
    : (existingNote?.day_stats?.scope || t('journal:daily_notes.scope_native_all', 'Native угоди • Всі рахунки'));

  const ideaIds = hasAnalyticsStats && analyticsDayStats.idea_ids ? analyticsDayStats.idea_ids : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
      onClick={handleModalClose}
    >
      <div
        data-testid="daily-note-modal"
        className="relative max-w-xl w-full bg-[#161719] border border-[#26282c] rounded-xl shadow-2xl p-4 sm:p-5 my-auto max-h-[92vh] overflow-y-auto text-[#ededed] space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#26282c] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-[#1c1d20] border border-[#26282c] text-[#38bdf8]">
              <NotebookPen className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <h2 className="text-sm font-bold text-[#ededed]">{dateFormatted}</h2>
                {weekday && (
                  <span className="text-xs text-[#8a8d93] font-medium">{weekday}</span>
                )}
              </div>
              <p className="text-[11px] text-[#5a5d64] mt-0.5">
                {t('journal:daily_notes.title', 'Щоденник торгових днів')}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="close-daily-note-modal-btn"
            onClick={handleModalClose}
            className="p-1 rounded-md text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1f2124] transition cursor-pointer"
            title={t('journal:daily_notes.close', 'Закрити')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Day Summary */}
        <div className="bg-[#121315] border border-[#26282c] rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] pb-1.5 border-b border-[#26282c]/60">
            <span className="font-semibold text-[#8a8d93] uppercase tracking-wider text-[10px]">
              {t('journal:daily_notes.day_summary', 'Підсумок дня')}
            </span>
            <span className="text-[10px] text-[#60a5fa] font-mono" title={scopeLabel}>
              {scopeLabel}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span
                className={`text-sm font-mono font-bold px-2 py-0.5 rounded border ${
                  dayNetR > 0
                    ? 'bg-[#162319] border-[#284932] text-[#34d399]'
                    : dayNetR < 0
                    ? 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                    : 'bg-[#1c1d20] border-[#26282c] text-[#8a8d93]'
                }`}
              >
                {dayNetR > 0 ? `+${dayNetR}R` : `${dayNetR}R`}
              </span>

              <span className="text-xs text-[#8a8d93]">
                {dayTradesCount > 0 ? (
                  <>
                    <strong className="text-[#ededed]">{dayTradesCount}</strong> {t('journal:daily_notes.trades', 'угод')}{' '}
                    <span className="text-[10px] text-[#5a5d64]">
                      ({dayWins}W / {dayLosses}L / {dayBe}BE)
                    </span>
                  </>
                ) : (
                  <span className="text-[#5a5d64]">{t('journal:daily_notes.no_trades_day', 'Угод у цей день не зафіксовано')}</span>
                )}
              </span>
            </div>

            {ideaIds.length > 0 && onTradeClick && (
              <div className="flex items-center gap-1">
                {ideaIds.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      onTradeClick(id);
                      handleModalClose();
                    }}
                    className="flex items-center gap-0.5 px-2 py-0.5 rounded bg-[#161719] border border-[#26282c] text-[#ededed] hover:border-[#38bdf8] font-medium text-[10px] transition cursor-pointer"
                  >
                    #{id} <ArrowUpRight className="w-2.5 h-2.5 text-[#38bdf8]" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Daily Note Input Area */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-[#ededed] flex items-center gap-1.5">
              <span>{t('journal:daily_notes.field_label', 'Нотатка дня')}</span>
            </label>

            {/* Save Status Indicator */}
            <div className="flex items-center gap-1.5 text-[11px]">
              {isLoading ? (
                <span className="flex items-center gap-1 text-[#8a8d93]">
                  <Loader2 className="w-3 h-3 animate-spin text-[#38bdf8]" />
                  <span>{t('journal:daily_notes.saving', 'Збереження...')}</span>
                </span>
              ) : saveStatus === 'saving' ? (
                <span className="flex items-center gap-1 text-[#38bdf8]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>{t('journal:daily_notes.saving', 'Збереження...')}</span>
                </span>
              ) : saveStatus === 'saved' ? (
                <span className="flex items-center gap-1 text-[#34d399]">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{t('journal:daily_notes.saved', 'Збережено')}</span>
                </span>
              ) : saveStatus === 'editing' ? (
                <span className="flex items-center gap-1 text-[#fbbf24]">
                  <Clock className="w-3 h-3" />
                  <span>{t('journal:daily_notes.editing', 'Редагується')}</span>
                </span>
              ) : saveStatus === 'error' ? (
                <span className="flex items-center gap-1 text-[#f87171]">
                  <AlertTriangle className="w-3 h-3" />
                  <span>{errorMessage || t('journal:daily_notes.error', 'Помилка збереження')}</span>
                </span>
              ) : existingNote ? (
                <span className="text-[10px] text-[#5a5d64]">
                  {t('journal:daily_notes.saved', 'Збережено')}
                </span>
              ) : null}
            </div>
          </div>

          <textarea
            data-testid="daily-note-textarea"
            value={content}
            onChange={handleContentChange}
            onBlur={handleBlur}
            disabled={isLoading}
            rows={7}
            placeholder={
              isEn
                ? 'What went well? What could you improve? What will you focus on tomorrow?'
                : 'Що сьогодні вийшло? Де помилився? Що врахувати завтра?'
            }
            className="w-full bg-[#121315] border border-[#26282c] rounded-lg p-3 text-xs text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#38bdf8] focus:ring-1 focus:ring-[#38bdf8]/40 transition resize-y leading-relaxed"
          />
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-between pt-2 border-t border-[#26282c]">
          <div>
            {existingNote && (
              <button
                type="button"
                data-testid="delete-daily-note-btn"
                onClick={handleDelete}
                className="flex items-center gap-1 text-xs text-[#f87171] hover:text-[#ef4444] p-1 rounded transition cursor-pointer"
                title={t('journal:daily_notes.delete_btn', 'Видалити нотатку')}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('journal:daily_notes.delete_btn', 'Видалити нотатку')}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="close-daily-note-btn"
              onClick={handleModalClose}
              className="px-3.5 py-1.5 rounded-md bg-[#1c1d20] hover:bg-[#25282c] border border-[#26282c] text-xs text-[#ededed] font-medium transition cursor-pointer"
            >
              {t('journal:daily_notes.close', 'Закрити')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  X,
  Search,
  NotebookPen,
  Calendar,
  Sparkles,
  Loader2,
  ChevronRight,
  ChevronDown,
  Filter,
} from 'lucide-react';
import {
  fetchDailyNotes,
  type DailyNote,
} from '../../api/dailyNotes';
import {
  formatNoteDateWithWeekday,
  getKyivTodayDateString,
  getLocalizedMonths,
} from '../../i18n/formatters';
import { DailyNoteModal } from './DailyNoteModal';

interface DailyNotesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onTradeClick?: (ideaId: number) => void;
}

export const DailyNotesDrawer: React.FC<DailyNotesDrawerProps> = ({
  isOpen,
  onClose,
  onTradeClick,
}) => {
  const { t, i18n } = useTranslation(['journal', 'common']);
  const isEn = i18n.language && i18n.language.startsWith('en');

  const [notes, setNotes] = useState<DailyNote[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<string>(''); // YYYY-MM or ''
  const [editingDate, setEditingDate] = useState<string | null>(null);

  const monthNames = getLocalizedMonths();

  const loadNotes = async () => {
    setIsLoading(true);
    try {
      const res = await fetchDailyNotes({
        month: selectedMonth || undefined,
        search: searchTerm.trim() || undefined,
        limit: 100,
        offset: 0,
      });
      setNotes(res.items);
      setTotalCount(res.total);
    } catch (err: any) {
      console.error('Failed to load daily notes history:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadNotes();
    }
  }, [isOpen, selectedMonth, searchTerm]);

  // Handler for "+ Нотатка за сьогодні"
  const handleOpenTodayNote = () => {
    const todayStr = getKyivTodayDateString();
    setEditingDate(todayStr);
  };

  // Generate selectable months (current year + past months)
  const currentYear = new Date().getFullYear();
  const availableMonths = [
    { label: t('journal:daily_notes.filter_all_months', 'Всі місяці'), value: '' },
    ...Array.from({ length: 12 }, (_, i) => {
      const m = 12 - i;
      const mStr = String(m).padStart(2, '0');
      return {
        label: `${monthNames[m - 1]} ${currentYear}`,
        value: `${currentYear}-${mStr}`,
      };
    }),
  ];

  if (!isOpen) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-end bg-black/80 backdrop-blur-sm"
        onClick={onClose}
      >
        <div
          data-testid="daily-notes-drawer"
          className="relative w-full max-w-lg h-full bg-[#161719] border-l border-[#26282c] shadow-2xl p-4 sm:p-5 flex flex-col text-[#ededed] space-y-4 overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#26282c] pb-3 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-[#1c1d20] border border-[#26282c] text-[#38bdf8]">
                <NotebookPen className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#ededed]">
                  {t('journal:daily_notes.history_title', 'Історія щоденних нотаток')}
                </h2>
                <p className="text-[11px] text-[#5a5d64]">
                  {totalCount} {t('journal:daily_notes.trades', 'нотаток')} • {t('journal:daily_notes.scope_native_all', 'Native угоди • Всі рахунки')}
                </p>
              </div>
            </div>

            <button
              type="button"
              data-testid="close-daily-notes-drawer-btn"
              onClick={onClose}
              className="p-1 rounded-md text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1f2124] transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Quick Action: Today's Note */}
          <div className="flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              data-testid="create-today-note-btn"
              onClick={handleOpenTodayNote}
              className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#ededed] hover:bg-white text-[#111213] text-xs font-semibold shadow-sm transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#111213]" />
              {t('journal:daily_notes.today_note', 'Нотатка за сьогодні')}
            </button>
          </div>

          {/* Search and Month Filter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#5a5d64] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                data-testid="search-daily-notes-input"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t('journal:daily_notes.search_placeholder', 'Пошук у нотатках...')}
                className="w-full bg-[#121315] border border-[#26282c] rounded-md pl-8 pr-2.5 py-1.5 text-xs text-[#ededed] placeholder-[#5a5d64] focus:outline-none focus:border-[#38bdf8]"
              />
            </div>

            <div className="relative shrink-0">
              <select
                data-testid="filter-daily-notes-month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="appearance-none bg-[#101114] border border-[#2b2d33] rounded-md pl-2.5 pr-7 py-1.5 text-xs text-[#ededed] focus:outline-none focus:border-[#38bdf8] cursor-pointer"
              >
                {availableMonths.map((m) => (
                  <option key={m.value} value={m.value} className="bg-[#121316] text-[#ededed]">
                    {m.label}
                  </option>
                ))}
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2 text-[#71717a]">
                <ChevronDown className="w-3.5 h-3.5" />
              </div>
            </div>
          </div>

          {/* Notes List */}
          <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5">
            {isLoading ? (
              <div className="py-16 flex flex-col items-center justify-center gap-2 text-[#8a8d93]">
                <Loader2 className="w-5 h-5 animate-spin text-[#38bdf8]" />
                <span className="text-xs">{t('common:loading', 'Завантаження...')}</span>
              </div>
            ) : notes.length === 0 ? (
              <div className="py-16 text-center text-[#5a5d64] space-y-2">
                <NotebookPen className="w-8 h-8 mx-auto opacity-30 text-[#8a8d93]" />
                <p className="text-xs font-semibold text-[#8a8d93]">
                  {searchTerm
                    ? t('journal:daily_notes.empty_search', 'Нотаток за запитом не знайдено')
                    : t('journal:daily_notes.empty_history', 'Ще немає збережених нотаток')}
                </p>
                <p className="text-[11px] text-[#5a5d64] max-w-xs mx-auto">
                  {t('journal:daily_notes.empty_history_sub', 'Оберіть будь-який торговий день або створіть нотатку за сьогодні.')}
                </p>
              </div>
            ) : (
              notes.map((item) => {
                const { dateFormatted, weekday } = formatNoteDateWithWeekday(item.note_date);
                const dayNetR = item.day_stats?.net_r ?? 0.0;
                const tradesCount = item.day_stats?.trades_count ?? 0;

                return (
                  <div
                    key={item.id}
                    data-testid={`daily-note-item-${item.note_date}`}
                    onClick={() => setEditingDate(item.note_date)}
                    className="p-3 rounded-lg bg-[#121315] border border-[#26282c] hover:border-[#38bdf8]/60 transition cursor-pointer space-y-2 group shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-baseline gap-2">
                        <span className="text-xs font-semibold text-[#ededed] group-hover:text-[#38bdf8] transition">
                          {dateFormatted}
                        </span>
                        {weekday && (
                          <span className="text-[10px] text-[#5a5d64]">{weekday}</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[11px] font-mono font-bold px-1.5 py-0.2 rounded border ${
                            dayNetR > 0
                              ? 'bg-[#162319] border-[#284932] text-[#34d399]'
                              : dayNetR < 0
                              ? 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                              : 'bg-[#1c1d20] border-[#26282c] text-[#8a8d93]'
                          }`}
                        >
                          {dayNetR > 0 ? `+${dayNetR}R` : `${dayNetR}R`}
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 text-[#5a5d64] group-hover:text-[#ededed] transition" />
                      </div>
                    </div>

                    <p className="text-xs text-[#8a8d93] line-clamp-3 whitespace-pre-wrap leading-relaxed">
                      {item.content || <span className="italic text-[#5a5d64]">Порожня нотатка</span>}
                    </p>

                    <div className="flex items-center justify-between text-[10px] text-[#5a5d64] pt-1 border-t border-[#26282c]/40">
                      <span>{tradesCount} {t('journal:daily_notes.trades', 'угод')} (Native)</span>
                      <span>{new Date(item.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Editor Modal when a note is clicked */}
      {editingDate && (
        <DailyNoteModal
          isOpen={true}
          dateStr={editingDate}
          onClose={() => setEditingDate(null)}
          onSaved={() => {
            loadNotes();
          }}
          onDeleted={() => {
            loadNotes();
          }}
          onTradeClick={onTradeClick}
        />
      )}
    </>
  );
};

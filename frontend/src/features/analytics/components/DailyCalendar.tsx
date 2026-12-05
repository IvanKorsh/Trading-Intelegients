import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { AnalyticsCalendarResponse, DailyStats } from '../../../api/analytics';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  ArrowUpRight,
  NotebookPen,
} from 'lucide-react';
import { getLocalizedMonths, getLocalizedWeekdays } from '../../../i18n/formatters';
import { fetchDailyNotes, type DailyNote } from '../../../api/dailyNotes';
import { DailyNoteModal } from '../../journal/DailyNoteModal';

interface DailyCalendarProps {
  calendarData: AnalyticsCalendarResponse;
  currentYear: number;
  currentMonth: number;
  onChangeMonth: (year: number, month: number) => void;
  onTradeClick?: (ideaId: number) => void;
  activeScopeLabel?: string;
}

export const DailyCalendar: React.FC<DailyCalendarProps> = ({
  calendarData,
  currentYear,
  currentMonth,
  onChangeMonth,
  onTradeClick,
  activeScopeLabel,
}) => {
  const { t } = useTranslation(['analytics', 'journal']);
  const [selectedDayDate, setSelectedDayDate] = useState<string | null>(null);
  const [noteModalDate, setNoteModalDate] = useState<string | null>(null);
  const [notesMap, setNotesMap] = useState<Record<string, DailyNote>>({});

  const monthNames = getLocalizedMonths();
  const weekdays = getLocalizedWeekdays();

  // Fetch daily notes for the active month
  const loadNotesForMonth = async () => {
    try {
      const monthStr = `${currentYear}-${String(currentMonth).padStart(2, '0')}`;
      const res = await fetchDailyNotes({ month: monthStr, limit: 100 });
      const map: Record<string, DailyNote> = {};
      for (const item of res.items) {
        map[item.note_date] = item;
      }
      setNotesMap(map);
    } catch (err) {
      console.error('Failed to load notes for calendar month:', err);
    }
  };

  useEffect(() => {
    loadNotesForMonth();
  }, [currentYear, currentMonth]);

  const handlePrevMonth = () => {
    if (currentMonth === 1) {
      onChangeMonth(currentYear - 1, 12);
    } else {
      onChangeMonth(currentYear, currentMonth - 1);
    }
    setSelectedDayDate(null);
  };

  const handleNextMonth = () => {
    if (currentMonth === 12) {
      onChangeMonth(currentYear + 1, 1);
    } else {
      onChangeMonth(currentYear, currentMonth + 1);
    }
    setSelectedDayDate(null);
  };

  // Build grid for month
  const firstDay = new Date(currentYear, currentMonth - 1, 1);
  const daysInMonth = new Date(currentYear, currentMonth, 0).getDate();

  // Day of week (0 = Sun, 1 = Mon, ..., 6 = Sat). Shift to Mon = 0, Sun = 6
  let startOffset = firstDay.getDay() - 1;
  if (startOffset === -1) startOffset = 6;

  const totalGridCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
  const daysMap = calendarData.days || {};

  const selectedDayStats = selectedDayDate ? daysMap[selectedDayDate] : null;

  return (
    <div className="bg-[#161719] border border-[#26282c] rounded-lg p-3.5 shadow-sm h-full flex flex-col justify-between">
      {/* Header */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-2.5 pb-2 border-b border-[#26282c]/60">
          <div className="flex items-center gap-2 min-w-0">
            <CalendarIcon className="w-3.5 h-3.5 text-[#8a8d93] shrink-0" />
            <h3 className="text-xs font-semibold text-[#ededed] uppercase tracking-wider truncate">
              {t('analytics:calendar.title')}
            </h3>
          </div>

          {/* Month Selector & Monthly Net R */}
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded border ${
                calendarData.monthly_summary.net_r > 0
                  ? 'bg-[#162319] border-[#284932] text-[#34d399]'
                  : calendarData.monthly_summary.net_r < 0
                  ? 'bg-[#281719] border-[#4d2729] text-[#f87171]'
                  : 'bg-[#121315] border-[#26282c] text-[#8a8d93]'
              }`}
              title={t('analytics:calendar.monthly_net_r')}
            >
              {calendarData.monthly_summary.net_r > 0
                ? `+${calendarData.monthly_summary.net_r}R`
                : `${calendarData.monthly_summary.net_r}R`}
            </span>

            <div className="flex items-center bg-[#121315] border border-[#26282c] rounded-md px-1.5 py-0.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="p-0.5 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1c1d20] transition cursor-pointer"
                title={t('analytics:calendar.prev_month')}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-medium text-[#ededed] px-1.5 select-none whitespace-nowrap">
                {monthNames[currentMonth - 1]} {currentYear}
              </span>
              <button
                type="button"
                onClick={handleNextMonth}
                className="p-0.5 rounded text-[#8a8d93] hover:text-[#ededed] hover:bg-[#1c1d20] transition cursor-pointer"
                title={t('analytics:calendar.next_month')}
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Days of week header */}
        <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-semibold text-[#717680] mb-1.5 uppercase select-none">
          {weekdays.map((wd) => (
            <div key={wd}>{wd}</div>
          ))}
        </div>

        {/* Calendar Grid */}
        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: totalGridCells }).map((_, idx) => {
            const dayNum = idx - startOffset + 1;
            const isCurrentMonth = dayNum >= 1 && dayNum <= daysInMonth;

            if (!isCurrentMonth) {
              return (
                <div
                  key={idx}
                  className="h-10 rounded-md bg-[#121315]/30 border border-[#26282c]/20 opacity-20"
                />
              );
            }

            const dateStr = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
            const dayData: DailyStats | undefined = daysMap[dateStr];
            const hasNote = Boolean(notesMap[dateStr]);

            let bgClass = 'bg-[#121315] border-[#26282c] hover:border-[#3e4147]';
            let textColor = 'text-[#8a8d93]';

            if (dayData && dayData.trades_count > 0) {
              if (dayData.net_r > 0) {
                bgClass = 'bg-[#162319] border-[#284932] hover:border-[#34d399]/60';
                textColor = 'text-[#34d399] font-bold';
              } else if (dayData.net_r < 0) {
                bgClass = 'bg-[#281719] border-[#4d2729] hover:border-[#f87171]/60';
                textColor = 'text-[#f87171] font-bold';
              } else {
                bgClass = 'bg-[#1e1c14] border-[#443818] hover:border-[#fbbf24]/60';
                textColor = 'text-[#fbbf24] font-bold';
              }
            }

            const isSelected = selectedDayDate === dateStr;

            return (
              <div
                key={idx}
                data-testid={`calendar-day-cell-${dateStr}`}
                title={
                  hasNote
                    ? `${dateStr} • Є нотатка дня${dayData && dayData.trades_count > 0 ? ` • ${dayData.trades_count} угод` : ''}`
                    : dayData?.has_fallback_dates
                    ? `${dateStr}: ${dayData.trades_count} угод (за датою угоди)`
                    : dateStr
                }
                onClick={() => {
                  setSelectedDayDate(dateStr);
                  setNoteModalDate(dateStr);
                }}
                className={`h-10 rounded-md border p-1.5 flex flex-col justify-between transition cursor-pointer select-none ${bgClass} ${
                  isSelected ? 'ring-1 ring-[#ededed]' : ''
                }`}
              >
                <div className="flex items-center justify-between text-[11px] leading-none">
                  <span className={`font-medium ${dayData && dayData.trades_count > 0 ? 'text-[#ededed]' : 'text-[#5a5d64]'}`}>
                    {dayNum}
                  </span>
                  <div className="flex items-center gap-1">
                    {hasNote && (
                      <NotebookPen
                        data-testid={`calendar-note-icon-${dateStr}`}
                        className="w-2.5 h-2.5 text-[#38bdf8] shrink-0"
                      />
                    )}
                    {dayData && dayData.trades_count > 0 && (
                      <span className="text-[9px] px-1 py-0.2 rounded bg-[#121315]/80 border border-[#26282c] text-[#8a8d93]">
                        {dayData.trades_count}
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  {dayData && dayData.trades_count > 0 && (
                    <div className={`text-[10px] font-mono leading-none ${textColor}`}>
                      {dayData.net_r > 0 ? `+${dayData.net_r}R` : `${dayData.net_r}R`}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Day Details Drawer on Calendar */}
      {selectedDayStats && selectedDayDate && (
        <div className="mt-2 p-2 bg-[#121315] border border-[#26282c] rounded-md text-[11px] space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#ededed] text-xs flex items-center gap-1.5">
              <span>{selectedDayDate}</span>
              {selectedDayStats.has_fallback_dates && (
                <span className="text-[10px] text-[#60a5fa] font-mono font-normal">
                  (за датою угоди)
                </span>
              )}
            </span>
            <div className="flex items-center gap-2">
              <span
                className={`font-mono font-bold text-xs ${
                  selectedDayStats.net_r > 0
                    ? 'text-[#34d399]'
                    : selectedDayStats.net_r < 0
                    ? 'text-[#f87171]'
                    : 'text-[#ededed]'
                }`}
              >
                Net R: {selectedDayStats.net_r > 0 ? `+${selectedDayStats.net_r}R` : `${selectedDayStats.net_r}R`}
              </span>

              <button
                type="button"
                onClick={() => setNoteModalDate(selectedDayDate)}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#161719] border border-[#26282c] hover:border-[#38bdf8] text-[#38bdf8] text-[10px] font-medium transition cursor-pointer"
              >
                <NotebookPen className="w-2.5 h-2.5" />
                {notesMap[selectedDayDate] ? 'Нотатка' : '+ Нотатка'}
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between text-[#8a8d93] text-[10px]">
            <span>
              Угод: <strong className="text-[#ededed]">{selectedDayStats.trades_count}</strong> ({selectedDayStats.wins}W / {selectedDayStats.losses}L / {selectedDayStats.be}BE)
            </span>
            {selectedDayStats.idea_ids?.length > 0 && onTradeClick && (
              <div className="flex items-center gap-1">
                {selectedDayStats.idea_ids.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onTradeClick(id)}
                    className="flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-[#161719] border border-[#26282c] text-[#ededed] hover:border-[#3e4147] font-medium text-[10px] transition"
                  >
                    #{id} <ArrowUpRight className="w-2.5 h-2.5" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Daily Note Modal */}
      {noteModalDate && (
        <DailyNoteModal
          isOpen={true}
          dateStr={noteModalDate}
          onClose={() => setNoteModalDate(null)}
          analyticsDayStats={daysMap[noteModalDate] || null}
          analyticsScopeLabel={activeScopeLabel}
          onTradeClick={onTradeClick}
          onSaved={(savedNote) => {
            setNotesMap((prev) => ({ ...prev, [savedNote.note_date]: savedNote }));
          }}
          onDeleted={(deletedDate) => {
            setNotesMap((prev) => {
              const next = { ...prev };
              delete next[deletedDate];
              return next;
            });
          }}
        />
      )}
    </div>
  );
};

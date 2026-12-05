import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface ClassicDatePickerProps {
  value?: string; // YYYY-MM-DD format
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  title?: string;
  dataTestId?: string;
}

const MONTH_NAMES_UK = [
  'Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень',
  'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'
];

const MONTH_NAMES_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const DAYS_HEADER_UK = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
const DAYS_HEADER_EN = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

export const ClassicDatePicker: React.FC<ClassicDatePickerProps> = ({
  value = '',
  onChange,
  placeholder,
  className = '',
  title,
  dataTestId,
}) => {
  const { i18n } = useTranslation();
  const isEn = i18n.language && i18n.language.startsWith('en');

  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Parse initial view year and month from value or current date
  const parsedDate = useMemo(() => {
    if (!value) return null;
    const parts = value.split('-');
    if (parts.length === 3) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const d = parseInt(parts[2], 10);
      if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
        return new Date(y, m, d);
      }
    }
    return null;
  }, [value]);

  const [viewYear, setViewYear] = useState<number>(() => {
    return parsedDate ? parsedDate.getFullYear() : new Date().getFullYear();
  });
  const [viewMonth, setViewMonth] = useState<number>(() => {
    return parsedDate ? parsedDate.getMonth() : new Date().getMonth();
  });

  // When value prop changes externally, update view
  useEffect(() => {
    if (parsedDate) {
      setViewYear(parsedDate.getFullYear());
      setViewMonth(parsedDate.getMonth());
    }
  }, [parsedDate]);

  // Close popup on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear(viewYear - 1);
    } else {
      setViewMonth(viewMonth - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear(viewYear + 1);
    } else {
      setViewMonth(viewMonth + 1);
    }
  };

  const handleSelectDay = (day: number) => {
    const mStr = String(viewMonth + 1).padStart(2, '0');
    const dStr = String(day).padStart(2, '0');
    onChange(`${viewYear}-${mStr}-${dStr}`);
    setIsOpen(false);
  };

  const handleSetToday = () => {
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    onChange(`${y}-${m}-${d}`);
    setViewYear(y);
    setViewMonth(today.getMonth());
    setIsOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('');
    setIsOpen(false);
  };

  // Calendar matrix calculation
  const calendarDays = useMemo(() => {
    // 0 = Sunday, 1 = Monday ... 6 = Saturday
    const firstDayIndex = new Date(viewYear, viewMonth, 1).getDay();
    // Convert to Monday = 0 ... Sunday = 6
    const shift = (firstDayIndex + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const blanks = Array.from({ length: shift }, (_, i) => i);
    const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);

    return { blanks, days };
  }, [viewYear, viewMonth]);

  const todayStr = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }, []);

  const monthNames = isEn ? MONTH_NAMES_EN : MONTH_NAMES_UK;
  const daysHeader = isEn ? DAYS_HEADER_EN : DAYS_HEADER_UK;

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      {/* Trigger Button */}
      <div
        data-testid={dataTestId}
        title={title}
        onClick={() => setIsOpen(!isOpen)}
        className="w-full bg-[#121315] hover:bg-[#16171a] border border-[#26282c] hover:border-[#383a42] rounded-md px-2.5 py-1.5 text-xs text-[#ededed] flex items-center justify-between gap-1.5 cursor-pointer transition select-none shadow-xs"
      >
        <div className="flex items-center gap-1.5 truncate">
          <CalendarIcon className="w-3.5 h-3.5 text-[#8a8d93] shrink-0" />
          <span className={value ? 'text-[#ededed] font-medium' : 'text-[#5a5d64]'}>
            {value || placeholder || (isEn ? 'Select date' : 'Оберіть дату')}
          </span>
        </div>
        {value ? (
          <button
            type="button"
            onClick={handleClear}
            className="p-0.5 text-[#71717a] hover:text-[#f43f5e] rounded transition"
            title={isEn ? 'Clear date' : 'Очистити дату'}
          >
            <X className="w-3 h-3" />
          </button>
        ) : (
          <span className="w-3" />
        )}
      </div>

      {/* Calendar Dropdown Popup */}
      {isOpen && (
        <div className="absolute z-50 left-0 mt-1 w-64 bg-[#161719] border border-[#2d3038] rounded-xl shadow-2xl p-3 text-xs select-none animate-in fade-in zoom-in-95 duration-100">
          {/* Calendar Header: Month, Year, Nav */}
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#24262b]">
            <span className="font-semibold text-[#f4f4f5]">
              {monthNames[viewMonth]} {viewYear}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="p-1 rounded-md text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-[#202227] transition"
                title={isEn ? 'Previous month' : 'Попередній місяць'}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                className="p-1 rounded-md text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-[#202227] transition"
                title={isEn ? 'Next month' : 'Наступний місяць'}
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Weekday headers */}
          <div className="grid grid-cols-7 gap-1 text-center mb-1">
            {daysHeader.map((d, i) => (
              <span key={i} className="text-[10px] font-semibold text-[#71717a] py-0.5">
                {d}
              </span>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1">
            {calendarDays.blanks.map((b) => (
              <span key={`blank-${b}`} className="w-7 h-7" />
            ))}

            {calendarDays.days.map((day) => {
              const currentDayStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              const isSelected = value === currentDayStr;
              const isToday = todayStr === currentDayStr;

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => handleSelectDay(day)}
                  className={`w-7 h-7 rounded-md flex items-center justify-center text-xs font-medium transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#38bdf8] text-[#09090b] font-bold shadow-sm'
                      : isToday
                      ? 'border border-[#38bdf8]/60 text-[#38bdf8] hover:bg-[#1f2937]'
                      : 'text-[#d4d4d8] hover:bg-[#24262c] hover:text-white'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between pt-2.5 mt-2.5 border-t border-[#24262b] text-[11px]">
            <button
              type="button"
              onClick={handleSetToday}
              className="text-[#38bdf8] hover:text-[#7dd3fc] font-medium transition cursor-pointer"
            >
              {isEn ? 'Today' : 'Сьогодні'}
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-[#71717a] hover:text-[#d4d4d8] transition cursor-pointer"
            >
              {isEn ? 'Close' : 'Закрити'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

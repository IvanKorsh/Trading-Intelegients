import i18n from './index';

/**
 * Returns currently active normalized locale code ('uk' or 'en')
 */
export const getActiveLocale = (): 'uk' | 'en' => {
  return i18n.language && i18n.language.startsWith('en') ? 'en' : 'uk';
};

/**
 * Format a Date or date string using the active locale
 * Ukrainian format: 21.10.2026
 * English format: Oct 21, 2026
 */
export const formatDisplayDate = (
  date: string | Date | null | undefined,
  options?: Intl.DateTimeFormatOptions
): string => {
  if (!date) return 'N/A';
  try {
    const d = typeof date === 'string' ? new Date(date) : date;
    if (isNaN(d.getTime())) return String(date);

    const locale = getActiveLocale();
    if (locale === 'uk') {
      return d.toLocaleDateString('uk-UA', options || {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
    } else {
      return d.toLocaleDateString('en-US', options || {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    }
  } catch {
    return String(date);
  }
};

/**
 * Returns localized Month and Year
 * Ukrainian: Жовтень 2026
 * English: October 2026
 */
export const formatMonthYear = (year: number, month: number): string => {
  try {
    const d = new Date(year, month - 1, 1);
    const locale = getActiveLocale() === 'uk' ? 'uk-UA' : 'en-US';
    return d.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  } catch {
    return `${month}/${year}`;
  }
};

/**
 * Returns 7 weekday abbreviation strings starting with Monday (Mon -> Sun)
 */
export const getLocalizedWeekdays = (): string[] => {
  const isEn = getActiveLocale() === 'en';
  return isEn
    ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    : ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
};

/**
 * Returns list of 12 localized month names (January -> December)
 */
export const getLocalizedMonths = (): string[] => {
  const isEn = getActiveLocale() === 'en';
  return isEn
    ? [
        'January',
        'February',
        'March',
        'April',
        'May',
        'June',
        'July',
        'August',
        'September',
        'October',
        'November',
        'December',
      ]
    : [
        'Січень',
        'Лютий',
        'Березень',
        'Квітень',
        'Травень',
        'Червень',
        'Липень',
        'Серпень',
        'Вересень',
        'Жовтень',
        'Листопад',
        'Грудень',
      ];
};

/**
 * Returns current date string formatted as YYYY-MM-DD in Europe/Kyiv timezone.
 */
export const getKyivTodayDateString = (): string => {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Kyiv',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
};

/**
 * Returns localized full date and weekday name for a YYYY-MM-DD date string.
 */
export const formatNoteDateWithWeekday = (dateStr: string): { dateFormatted: string; weekday: string } => {
  try {
    const parts = dateStr.split('-');
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    const d = new Date(year, month, day, 12, 0, 0);

    const locale = getActiveLocale() === 'en' ? 'en-US' : 'uk-UA';
    const dateFormatted = d.toLocaleDateString(locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const weekday = d.toLocaleDateString(locale, {
      weekday: 'long',
    });
    const capitalizedWeekday = weekday.charAt(0).toUpperCase() + weekday.slice(1);
    return { dateFormatted, weekday: capitalizedWeekday };
  } catch {
    return { dateFormatted: dateStr, weekday: '' };
  }
};

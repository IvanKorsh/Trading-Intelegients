export function getLocalTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalNowTimeString(): string {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Returns current date formatted as YYYY-MM-DD in Europe/Kyiv timezone.
 */
export function getKyivTodayDateString(): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Kyiv',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(new Date());
  } catch {
    return getLocalTodayDateString();
  }
}

/**
 * Returns current time formatted as HH:MM in Europe/Kyiv timezone (minute precision).
 */
export function getKyivNowTimeString(): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Kyiv',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return formatter.format(new Date());
  } catch {
    return getLocalNowTimeString();
  }
}

/**
 * Formats a UNIX timestamp in seconds to { date: 'YYYY-MM-DD', time: 'HH:MM' } in Europe/Kyiv timezone.
 */
export function formatUnixSecToKyivDateTime(unixSec: number): { date: string; time: string } {
  const d = new Date(unixSec * 1000);
  try {
    const dateFormatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Kyiv',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const timeFormatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Kyiv',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return {
      date: dateFormatter.format(d),
      time: timeFormatter.format(d),
    };
  } catch {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return {
      date: `${year}-${month}-${day}`,
      time: `${hours}:${minutes}`,
    };
  }
}

/**
 * Parses date 'YYYY-MM-DD' and time 'HH:MM' into approximate UNIX timestamp in seconds.
 */
export function parseKyivDateTimeToUnixSec(dateStr: string, timeStr?: string): number | null {
  if (!dateStr) return null;
  try {
    const time = timeStr && timeStr.trim() ? timeStr.trim() : '00:00';
    const d = new Date(`${dateStr}T${time}:00`);
    const ts = d.getTime();
    if (isNaN(ts)) return null;
    return Math.floor(ts / 1000);
  } catch {
    return null;
  }
}


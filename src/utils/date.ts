export function toLocalISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getRealTodayISO(): string {
  return toLocalISODate(new Date());
}

export function parseISODate(isoDate: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) {
    const fallback = new Date(isoDate);
    return Number.isNaN(fallback.getTime()) ? new Date() : fallback;
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  return new Date(year, month, day);
}

export function getEntryYear(isoDate: string): number {
  const match = /^(\d{4})/.exec(isoDate);
  if (match) {
    return Number(match[1]);
  }
  return parseISODate(isoDate).getFullYear();
}

export function formatDisplayDate(isoDate: string): string {
  const date = parseISODate(isoDate);
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Formats an ISO date string like "12 March 2026" for detail sheets.
 */
export function formatLongDate(isoDate: string): string {
  const date = parseISODate(isoDate);
  const day = date.getDate();
  const month = date.toLocaleDateString('en-GB', { month: 'long' });
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

/**
 * Formats an ISO date string like "12 Jan 2027" for compact tiles.
 */
export function formatShortDate(isoDate: string): string {
  const date = parseISODate(isoDate);
  const day = date.getDate();
  const month = date.toLocaleDateString('en-GB', { month: 'short' });
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = parseISODate(value);
  return toLocalISODate(parsed) === value;
}

/**
 * User-facing dates and times: always the device's time zone and locale, never UTC or ISO.
 * A `yyyy-mm-dd` string is a calendar date (a game's `localDate`, a daily's date) and is shown
 * as that day, with no time zone shift.
 */

/** A `yyyy-mm-dd` calendar date as local midnight on that day. */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}

const toDate = (at: Date | number | string) =>
  typeof at === "string" ? parseDay(at) : new Date(at);

/** "Aug 12", or "Aug 12, 2025" when the year isn't the current one. */
export function formatDate(at: Date | number | string, now = new Date()): string {
  const d = toDate(at);
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

/** "Aug", for chart axes. */
export const formatMonth = (at: Date | number | string) =>
  toDate(at).toLocaleDateString(undefined, { month: "short" });

/** "Mon", for chart axes. */
export const formatWeekday = (at: Date | number | string) =>
  toDate(at).toLocaleDateString(undefined, { weekday: "short" });

/** "4:05 PM" or "16:05", as the device's locale writes times. */
export const formatTime = (at: Date | number) =>
  new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

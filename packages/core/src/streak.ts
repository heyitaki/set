const DAY_MS = 86_400_000;

// yyyy-mm-dd as a day number; UTC parsing has no DST, so days differ by exactly 1.
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;

/**
 * Daily streak (req 35): consecutive local calendar days with at least one
 * game, ending today or yesterday. Dates are the clients' `localDate`
 * strings (`yyyy-mm-dd`), so the caller's local day is never re-derived here.
 */
export function streak(playedDates: Iterable<string>, today: string): number {
  const days = new Set<number>();
  for (const d of playedDates) days.add(dayNumber(d));
  let day = dayNumber(today);
  if (!days.has(day)) day--;
  let n = 0;
  while (days.has(day)) {
    n++;
    day--;
  }
  return n;
}

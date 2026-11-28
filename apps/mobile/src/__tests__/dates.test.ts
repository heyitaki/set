import { formatDate, formatTime } from "../dates";

// `npm test` pins TZ to America/Los_Angeles, so these hold on any machine (CI runs in UTC).
const now = new Date(2026, 10, 28, 12);

test("the suite runs in a time zone behind UTC", () => {
  expect(new Date(Date.UTC(2026, 7, 12)).getTimezoneOffset()).toBe(420);
});

test("dates drop the year only in the current year", () => {
  expect(formatDate("2026-08-12", now)).toBe("Aug 12");
  expect(formatDate("2025-08-12", now)).toBe("Aug 12, 2025");
  expect(formatDate(new Date(2027, 0, 3), now)).toBe("Jan 3, 2027");
});

test("a yyyy-mm-dd calendar date is shown as that day, not shifted from UTC midnight", () => {
  // Parsed as UTC, 2026-08-12 would be Aug 11 here.
  expect(formatDate("2026-08-12", now)).toBe("Aug 12");
  expect(formatDate("2026-01-01", now)).toBe("Jan 1");
});

test("instants show in the device's time zone, not UTC", () => {
  const at = Date.UTC(2026, 7, 12, 3, 5); // Aug 12, 03:05 UTC
  expect(formatDate(at, now)).toBe("Aug 11");
  expect(formatTime(at)).toBe("8:05 PM");
  // New Year's Eve evening locally is already next year in UTC: the year follows local time.
  expect(formatDate(Date.UTC(2026, 0, 1, 5), now)).toBe("Dec 31, 2025");
});

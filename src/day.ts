const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The calendar day a moment belongs to, when days change at `dayStartHour` instead of midnight. */
export function localDate(moment: Date, timezone: string, dayStartHour: number): string {
  const shifted = new Date(moment.getTime() - dayStartHour * HOUR);
  // The sv-SE locale formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("sv-SE", { timeZone: timezone }).format(shifted);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

/** The Monday of the week that contains `date`. */
export function weekStart(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((weekday + 6) % 7));
}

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

/** Wall-clock time where the user lives, as "YYYY-MM-DD HH:MM". */
export function localTime(moment: Date, timezone: string): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: timezone,
    dateStyle: "short",
    timeStyle: "short",
  }).format(moment);
}

/** A sensible default when nobody said which meal it was. */
export function mealTypeAt(moment: Date, timezone: string) {
  const time = localTime(moment, timezone).slice(11);
  if (time >= "04:00" && time < "10:30") return "breakfast";
  if (time >= "10:30" && time < "14:30") return "lunch";
  if (time >= "17:00" && time < "21:30") return "dinner";
  return "snack";
}

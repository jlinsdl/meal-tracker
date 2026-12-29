import { describe, expect, it } from "vitest";
import { addDays, localDate, localTime, mealTypeAt, weekStart } from "../src/day";

describe("localDate", () => {
  it.each([
    ["2026-03-10T03:59:59+08:00", "2026-03-09"],
    ["2026-03-10T04:00:00+08:00", "2026-03-10"],
    ["2026-03-10T23:59:00+08:00", "2026-03-10"],
    ["2026-01-01T01:30:00+08:00", "2025-12-31"],
  ])("%s belongs to %s", (moment, expected) => {
    expect(localDate(new Date(moment), "Asia/Taipei", 4)).toBe(expected);
  });
});

it("adds days across months and years", () => {
  expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  expect(addDays("2026-01-01", -14)).toBe("2025-12-18");
});

it.each([
  ["2026-03-09", "2026-03-09"],
  ["2026-03-11", "2026-03-09"],
  ["2026-03-15", "2026-03-09"],
])("the week of %s starts on Monday %s", (date, monday) => {
  expect(weekStart(date)).toBe(monday);
});

it("shows the time where the user lives", () => {
  expect(localTime(new Date("2026-03-10T04:35:00Z"), "Asia/Taipei")).toBe("2026-03-10 12:35");
});

it.each([
  ["03:59", "snack"],
  ["04:00", "breakfast"],
  ["10:30", "lunch"],
  ["14:30", "snack"],
  ["17:00", "dinner"],
  ["21:30", "snack"],
])("a meal at %s defaults to %s", (time, type) => {
  expect(mealTypeAt(new Date(`2026-03-10T${time}:00+08:00`), "Asia/Taipei")).toBe(type);
});

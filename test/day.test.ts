import { describe, expect, it } from "vitest";
import { addDays, localDate, weekStart } from "../src/day";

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

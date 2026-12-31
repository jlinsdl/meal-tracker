import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { Actions } from "../src/actions";
import { Sessions } from "../src/sessions";
import { Store } from "../src/store";
import { OTHER, OWNER } from "./keys";

const NOW = "2026-03-10T13:00:00+08:00"; // a Tuesday
const at = (time: string) => () => new Date(time);
const overview = (userId = OWNER, now = NOW) =>
  new Actions(
    env.DB,
    { userId, name: "web", scope: "write", language: "zh" },
    at(now),
  ).getOverview();
const store = (userId = OWNER) => new Store(env.DB, userId, at(NOW));

const eat = (eatenAt: string, kcal: number, name = "便當", userId = OWNER) =>
  store(userId).logMeal(
    {
      request_id: crypto.randomUUID(),
      eaten_at: new Date(eatenAt),
      meal_type: "lunch",
      name,
      items: ["白飯 1 碗"],
      kcal,
      protein_g: 30,
      fat_g: 20,
      carb_g: 80,
      confidence: "medium",
      vegetables: null,
      fruit: null,
      note: null,
    },
    "duet",
  );
const weigh = async (rows: Record<string, number>) => {
  for (const [day, kg] of Object.entries(rows)) await store().logWeight(day, kg, "duet");
};

/** So that one meal a day is a whole day. */
const eatsOnce = () =>
  env.DB.prepare("UPDATE users SET usual_meals = '[\"lunch\"]' WHERE id = ?").bind(OWNER).run();

describe("overview", () => {
  it("gives today's meals, seven days of totals and four weeks of weights", async () => {
    await eat("2026-03-10T12:35:00+08:00", 700);
    await eat("2026-03-04T12:00:00+08:00", 500);
    await eat("2026-03-04T19:00:00+08:00", 600);
    await eat("2026-03-03T12:00:00+08:00", 900); // eight days ago
    await eat("2026-03-10T12:00:00+08:00", 999, "別人的午餐", OTHER);
    await weigh({ "2026-02-10": 69, "2026-02-11": 70, "2026-03-10": 70.5 });

    const { targets, weight_kg, log } = await overview();
    expect(targets).toMatchObject({ kcal: 2000 });
    expect(weight_kg).toBe(70.5);
    expect(log?.today).toBe("2026-03-10");
    expect(log?.meals).toMatchObject([{ name: "便當", time: "2026-03-10 12:35", kcal: 700 }]);
    expect(log?.days.map(({ date, meals, kcal }) => [date, meals, kcal])).toEqual([
      ["2026-03-04", 2, 1100],
      ["2026-03-05", 0, 0],
      ["2026-03-06", 0, 0],
      ["2026-03-07", 0, 0],
      ["2026-03-08", 0, 0],
      ["2026-03-09", 0, 0],
      ["2026-03-10", 1, 700],
    ]);
    expect(log?.weights).toEqual([
      { date: "2026-02-11", weight_kg: 70 },
      { date: "2026-03-10", weight_kg: 70.5 },
    ]);
  });

  it("has no log before the first plan", async () => {
    await env.DB.prepare("INSERT INTO users (id, created_at) VALUES ('new', '2026-01-01')").run();
    expect(await overview("new")).toMatchObject({ goal: null, targets: null, log: null });
  });

  describe("advice early in the week", () => {
    // Last week was full of records and weight stood still. This week has none yet.
    const lastWeek = async () => {
      await eatsOnce();
      await weigh({
        "2026-02-16": 70,
        "2026-02-18": 70,
        "2026-02-20": 70,
        "2026-03-02": 70,
        "2026-03-04": 70,
        "2026-03-06": 70,
      });
      for (const day of ["02", "04", "06"]) await eat(`2026-03-${day}T12:00:00+08:00`, 2000);
    };

    it("stays with last week's until there is enough to go on", async () => {
      await lastWeek();
      expect((await overview()).log?.review).toMatchObject({
        from: "2026-03-02",
        advice: { kind: "raise_target", kcal_target: 2150 },
      });
    });

    it("is dropped once the target has been changed", async () => {
      await lastWeek();
      await env.DB.prepare("INSERT INTO targets VALUES (?, '2026-03-10', 2150, 100, 60, 290, 'x')")
        .bind(OWNER)
        .run();
      expect((await overview()).log?.review).toMatchObject({
        from: "2026-03-09",
        advice: { kind: "not_enough_data" },
      });
    });
  });

  it("waits after a change of kcal, but not after saving the same kcal again", async () => {
    await eatsOnce();
    const later = new Store(env.DB, OWNER, at("2026-03-12T09:00:00+08:00"));
    await weigh({
      "2026-02-23": 70,
      "2026-02-24": 70,
      "2026-02-25": 70,
      "2026-03-09": 70,
      "2026-03-10": 70,
      "2026-03-11": 70,
    });
    for (const day of ["09", "10", "11"]) await eat(`2026-03-${day}T09:00:00+08:00`, 2000);
    const advice = async () => (await later.weekReview("2026-03-11")).advice.kind;
    const change = (day: string, kcal: number) =>
      env.DB.prepare("INSERT INTO targets VALUES (?, ?, ?, 100, 60, 250, 'x')")
        .bind(OWNER, day, kcal)
        .run();
    expect(await advice()).toBe("raise_target");
    await change("2026-03-05", 2000);
    expect(await advice()).toBe("raise_target");
    await change("2026-02-20", 1900); // so 2000 has only been in force since 5 March
    expect(await advice()).toBe("recently_changed");
  });
});

describe("the page", () => {
  const open = async (userId?: string, language = "zh-TW") => {
    const cookie = userId && (await new Sessions(env.DB).start(userId)).split(";")[0];
    const response = await SELF.fetch("https://example.com/", {
      headers: { "Accept-Language": language, ...(cookie && { Cookie: cookie }) },
    });
    const html = await response.text();
    const data = html.match(/<script type="application\/json" id="data">(.*?)<\/script>/s)?.[1];
    return { response, html, data: JSON.parse(data ?? "") };
  };

  it("shows no records to someone who is not signed in", async () => {
    const { response, html, data } = await open(undefined, "en-US");
    expect(response.status).toBe(200);
    expect(data).toBeNull();
    expect(html).toContain('<html lang="en" data-style="porcelain">');
  });

  it("carries the person's own records, language and look", async () => {
    await env.DB.prepare("UPDATE users SET language = 'en', look = 'dusk' WHERE id = ?")
      .bind(OTHER)
      .run();
    const { response, html, data } = await open(OTHER);
    expect(html).toContain('<html lang="en" data-style="dusk">');
    expect(data).toMatchObject({ targets: { kcal: 3000 }, log: { meals: [] } });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    // With "no-referrer" browsers send no origin with the sign-out form, and signing out fails.
    expect(response.headers.get("Referrer-Policy")).toBe("same-origin");
    expect(response.headers.get("Content-Security-Policy")).toContain("script-src 'self';");
  });

  it("never lets a meal name become part of the page", async () => {
    const name = "</script><script>alert(1)</script>&amp;";
    await new Store(env.DB, OWNER).logMeal(
      {
        request_id: "request-1",
        eaten_at: new Date(),
        meal_type: "lunch",
        name,
        items: [],
        kcal: 1,
        protein_g: 0,
        fat_g: 0,
        carb_g: 0,
        confidence: "low",
        vegetables: null,
        fruit: null,
        note: null,
      },
      "duet",
    );
    const { html, data } = await open(OWNER);
    expect(html).not.toContain("alert(1)</script>");
    expect(data.log.meals[0].name).toBe(name);
  });
});

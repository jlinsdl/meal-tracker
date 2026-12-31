// Small helpers that more than one screen needs.
export const UNITS = { kcal: "kcal", protein: "g", carb: "g", fat: "g" };
export const whole = (value) => Math.round(value).toLocaleString("en-US");
export const show = (value, unit) => `${whole(value)} ${unit}`;
/** People's own words, made safe to place in the page. */
export const safe = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
/** Noon keeps a day the same day in every time zone. */
export const asDate = (day) => new Date(`${day}T12:00`);
export const byName = ({ kcal, protein_g, carb_g, fat_g }) => ({
  kcal,
  protein: protein_g,
  carb: carb_g,
  fat: fat_g,
});

type Words = { t: (key: string, ...values: unknown[]) => string };
export const RANGES: number[];
export function insightsPage(
  data: unknown,
  view: unknown,
  tools: Words & { dayText: (date: Date, options: object) => string },
): string;
export function findingWords(finding: object, t: Words["t"]): { title: string; text: string };

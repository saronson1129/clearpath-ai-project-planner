/**
 * Read a target duration in months from a project brief.
 *
 * ClearPath uses the Standard Mon-Fri calendar: 1 month = 4 weeks = 20 working days
 * (480 minutes per day, 2400 minutes per week, 20 days per month). This is the same
 * assumption as the MS Project calendar in src/lib/msProjectModel.ts.
 *
 * Supported phrases: "6 months", "six months", "in 6 months", "over 3 months",
 * "6-month", "half a year", "one year", "12 months", "1.5 years".
 */

export const WEEKS_PER_MONTH = 4;
export const WORKING_DAYS_PER_MONTH = 20;
export const MAX_TARGET_WEEKS = 104;

export type BriefDuration = {
  /** Duration in months as stated in the brief (may be fractional, e.g. 18 for 1.5 years). */
  months: number;
  /** Duration converted to working weeks (1 month = 4 weeks), capped at 104 weeks. */
  weeks: number;
  /** Text matched in the brief. */
  match: string;
};

const SMALL: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
};

function numberValue(token: string): number | undefined {
  const t = token.trim().toLowerCase();
  if (/^\d+(?:\.\d+)?$/.test(t)) return Number(t);
  if (SMALL[t] !== undefined) return SMALL[t];
  if (TENS[t] !== undefined) return TENS[t];
  const parts = t.split(/[\s-]+/);
  if (parts.length === 2 && TENS[parts[0]] !== undefined && SMALL[parts[1]] !== undefined && SMALL[parts[1]] < 10) {
    return TENS[parts[0]] + SMALL[parts[1]];
  }
  return undefined;
}

const ONE_TO_NINE = "one|two|three|four|five|six|seven|eight|nine";
const WORD_NUMBERS = [
  "a",
  "an",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  `twenty(?:[\\s-]+(?:${ONE_TO_NINE}))?`,
  `thirty(?:[\\s-]+(?:${ONE_TO_NINE}))?`,
  `forty(?:[\\s-]+(?:${ONE_TO_NINE}))?`,
  `fifty(?:[\\s-]+(?:${ONE_TO_NINE}))?`,
].join("|");

const DURATION_RE = new RegExp(
  `\\b(?:half[\\s-]+(?:a\\s+|an\\s+)?year|(?<num>\\d+(?:\\.\\d+)?|${WORD_NUMBERS})[\\s-]+(?<unit>months?|years?))\\b`,
  "gi",
);

/** Convert months to working weeks (1 month = 4 weeks). */
export function weeksFromMonths(months: number): number {
  if (!Number.isFinite(months) || months <= 0) return 0;
  return Math.min(MAX_TARGET_WEEKS, Math.max(1, Math.round(months * WEEKS_PER_MONTH)));
}

/**
 * Find the longest target duration stated in months in a brief.
 * Returns undefined when the brief has no month or year duration.
 */
export function parseBriefDuration(brief: string): BriefDuration | undefined {
  if (!brief) return undefined;
  let bestMonths = 0;
  let bestMatch = "";
  DURATION_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = DURATION_RE.exec(brief)) !== null) {
    const text = m[0];
    let months: number | undefined;
    if (/^half/i.test(text)) {
      months = 6;
    } else {
      const num = m.groups?.num ? numberValue(m.groups.num) : undefined;
      const unit = (m.groups?.unit || "").toLowerCase();
      if (num === undefined) continue;
      months = unit.startsWith("year") ? num * 12 : num;
    }
    if (!Number.isFinite(months) || months <= 0) continue;
    if (months > bestMonths) {
      bestMonths = months;
      bestMatch = text;
    }
  }
  if (bestMonths <= 0) return undefined;
  return {
    months: Number(bestMonths.toFixed(2)),
    weeks: weeksFromMonths(bestMonths),
    match: bestMatch,
  };
}

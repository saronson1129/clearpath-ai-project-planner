import { parseBriefDuration } from "./briefDuration";
import type { PlanInput } from "./planner";
import { LANGUAGES, METHODOLOGIES, type Language, type ProjectCalendar } from "./types";

/** Validate and normalize the intake wizard body into planner input. */
export function parsePlanInput(body: Record<string, unknown>, ownerId: string): { input?: PlanInput; error?: string } {
  const brief = typeof body.brief === "string" ? body.brief.trim() : "";
  if (brief.length < 10) return { error: "Please describe the project in at least 10 characters." };
  const weeks = Number(body.durationWeeks);
  const hasWeeks = Number.isFinite(weeks) && weeks > 0;
  const fieldWeeks = hasWeeks ? Math.min(104, weeks) : undefined;
  // If the brief states a duration in months and the weeks field was left at its default (8),
  // use the month duration (1 month = 4 weeks = 20 working days). An explicit weeks value wins.
  const briefDuration = parseBriefDuration(brief);
  const fieldIsDefault = body.durationWeeksIsDefault === true || !hasWeeks || (body.durationWeeksIsDefault === undefined && fieldWeeks === 8);
  const durationWeeks = briefDuration && fieldIsDefault ? briefDuration.weeks : fieldWeeks;
  const cal = body.calendar && typeof body.calendar === "object" ? (body.calendar as Partial<ProjectCalendar>) : undefined;
  const team = Array.isArray(body.team) ? body.team.filter((x): x is string => typeof x === "string") : typeof body.team === "string" ? body.team.split(",") : [];
  const inputLang = LANGUAGES.includes(body.inputLanguage as Language) ? (body.inputLanguage as Language) : "en";
  const outputLang = LANGUAGES.includes(body.outputLanguage as Language) ? (body.outputLanguage as Language) : "en";
  const methodology = METHODOLOGIES.includes(body.methodology as never) ? String(body.methodology) : "waterfall";
  return {
    input: {
      name: String(body.name || "New project").slice(0, 120),
      client: String(body.client || "Client").slice(0, 120),
      brief: brief.slice(0, 4000),
      startDate: typeof body.startDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate) ? body.startDate : new Date().toISOString().slice(0, 10),
      currency: String(body.currency || "USD").toUpperCase().slice(0, 3),
      ownerId,
      durationWeeks,
      methodology,
      calendar: cal,
      team: team.map((x) => x.trim()).filter(Boolean).slice(0, 20),
      inputLanguage: inputLang,
      outputLanguage: outputLang,
    },
  };
}

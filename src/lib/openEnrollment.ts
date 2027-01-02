/**
 * Open Enrollment Plan Generator (pure, deterministic, no AI dates).
 *
 * All task dates come from the input dates:
 * - open enrollment start
 * - open enrollment end
 * - plan year start
 *
 * Each task has an owner role, a duration in working days (Monday-Friday) and a
 * start offset in working days from one of those three dates. Every task has
 * explicit finish-to-start dependencies (predecessor task IDs). The generator
 * checks that the dependencies fit the calculated dates. If they do not fit,
 * it returns a clear error and no plan.
 */
import { addUnits, fromDay, toDay, weekdayOf } from "./engine";
import { uid, type CommEntry, type Milestone, type Task, type Workspace } from "./types";

/* ---------------- Input ---------------- */

export const OPEN_ENROLLMENT_BENEFITS = [
  { id: "medical", label: "Medical" },
  { id: "dental", label: "Dental" },
  { id: "vision", label: "Vision" },
  { id: "life", label: "Group Term Life" },
  { id: "life-basic", label: "Group Basic Life Insurance" },
  { id: "life-additional", label: "Additional Life Insurance" },
  { id: "life-whole", label: "Whole Life Insurance" },
  { id: "life-universal", label: "Group Universal Life Insurance" },
  { id: "cancer", label: "Cancer Insurance" },
  { id: "hospital-indemnity", label: "Hospital Indemnity Insurance" },
  { id: "critical-illness", label: "Critical Illness Insurance" },
  { id: "disability", label: "Short/Long Term Disability" },
  { id: "hsa", label: "HSA" },
  { id: "fsa", label: "FSA" },
] as const;

export type BenefitId = (typeof OPEN_ENROLLMENT_BENEFITS)[number]["id"];

export const EMPLOYEE_BANDS = ["1-50", "51-250", "251-1000", "1001-5000", "5000+"] as const;
export type EmployeeBand = (typeof EMPLOYEE_BANDS)[number];

export type BrokerChoice = "yes" | "no";

export type OpenEnrollmentInput = {
  company: string;
  planYear: number;
  oeStart: string;
  oeEnd: string;
  planYearStart: string;
  benefits: BenefitId[];
  employees: EmployeeBand;
  broker: BrokerChoice;
};

export type ValidateResult = { ok: true; value: OpenEnrollmentInput } | { ok: false; error: string };

const COMPANY_MAX = 120;
const BENEFIT_IDS = new Set<string>(OPEN_ENROLLMENT_BENEFITS.map((b) => b.id));
const WORK_CAL = { workingDays: [1, 2, 3, 4, 5], holidays: [] as string[] };
const MS_DAY = 86400000;

export function isIsoDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return fromDay(toDay(value)) === value;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function formatLongDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

function firstMondayOnOrAfter(day: number): number {
  let d = day;
  while (weekdayOf(d) !== 1) d++;
  return d;
}

/** Sensible defaults: the November open enrollment window for the next plan year. */
export function defaultOpenEnrollmentInput(todayIso: string): OpenEnrollmentInput {
  const today = toDay(todayIso);
  let campaignYear = Number(todayIso.slice(0, 4));
  // Use this year's November window while there is still time to prepare. After Nov 15, use next year.
  if (today > toDay(`${campaignYear}-11-15`)) campaignYear += 1;
  const start = firstMondayOnOrAfter(toDay(`${campaignYear}-11-01`));
  const end = start + 11; // two calendar weeks: Monday to the second Friday
  const planYear = campaignYear + 1;
  return {
    company: "",
    planYear,
    oeStart: fromDay(start),
    oeEnd: fromDay(end),
    planYearStart: `${planYear}-01-01`,
    benefits: ["medical", "dental", "vision"],
    employees: "51-250",
    broker: "yes",
  };
}

export function validateOpenEnrollmentInput(raw: unknown): ValidateResult {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Send the plan details as JSON." };
  const r = raw as Record<string, unknown>;

  const company = typeof r.company === "string" ? r.company.trim() : "";
  if (company.length > COMPANY_MAX) return { ok: false, error: `Company name must be ${COMPANY_MAX} characters or less.` };

  const planYear = typeof r.planYear === "number" ? r.planYear : Number(r.planYear);
  if (!Number.isInteger(planYear) || planYear < 2000 || planYear > 2100) {
    return { ok: false, error: "Enter a plan year between 2000 and 2100." };
  }
  if (!isIsoDay(r.oeStart)) return { ok: false, error: "Enter a valid open enrollment start date." };
  if (!isIsoDay(r.oeEnd)) return { ok: false, error: "Enter a valid open enrollment end date." };
  if (!isIsoDay(r.planYearStart)) return { ok: false, error: "Enter a valid plan year start date." };
  if (r.oeEnd < r.oeStart) return { ok: false, error: "The open enrollment end date must be on or after the start date." };
  if (r.planYearStart <= r.oeEnd) {
    return { ok: false, error: "The plan year start date must be after the open enrollment end date." };
  }

  if (!Array.isArray(r.benefits)) return { ok: false, error: "Choose at least one benefit." };
  const benefits: BenefitId[] = [];
  for (const b of r.benefits) {
    if (typeof b !== "string" || !BENEFIT_IDS.has(b)) return { ok: false, error: "Choose one of the benefit options." };
    if (!benefits.includes(b as BenefitId)) benefits.push(b as BenefitId);
  }
  if (!benefits.length) return { ok: false, error: "Choose at least one benefit." };

  if (typeof r.employees !== "string" || !(EMPLOYEE_BANDS as readonly string[]).includes(r.employees)) {
    return { ok: false, error: "Choose the number of employees." };
  }
  if (r.broker !== "yes" && r.broker !== "no") {
    return { ok: false, error: "Choose Yes or No for broker or TPA use." };
  }

  return {
    ok: true,
    value: {
      company,
      planYear,
      oeStart: r.oeStart,
      oeEnd: r.oeEnd,
      planYearStart: r.planYearStart,
      benefits,
      employees: r.employees as EmployeeBand,
      broker: r.broker,
    },
  };
}

/* ---------------- Task catalog (42 tasks across 6 phases, aligned with the kit) ---------------- */

export const OPEN_ENROLLMENT_PHASES = ["Plan", "Compliance", "Systems", "Communications and readiness", "During", "After"] as const;
export type OpenEnrollmentPhase = (typeof OPEN_ENROLLMENT_PHASES)[number];

type Anchor = "start" | "end" | "plan";

type Slot = {
  id: string;
  phase: OpenEnrollmentPhase;
  name: string;
  owner: string;
  /** Which input date the task is measured from. */
  anchor: Anchor;
  /** Start offset in working days. Negative = before the anchor date. */
  offset: number;
  /** Duration in working days. */
  duration: number;
  /** Finish-to-start predecessor task IDs. */
  deps: string[];
  /** Include this task only when at least one of these benefits is selected. */
  whenAny?: ("hsa" | "fsa")[];
  /** Swap the task wording and owner when a broker or TPA is used. */
  brokerVariant?: {
    yes: { name: string; owner: string };
    no: { name: string; owner: string };
  };
};

/**
 * The catalog follows the 42 tasks in the paid Open Enrollment kit, in the same
 * order and the same phase names. The HSA/FSA contribution task (11) is included
 * only when HSA or FSA is selected (41 or 42 tasks). The renewal quotes task (4)
 * changes when a broker or TPA is used. All other tasks are always included.
 */
export const OPEN_ENROLLMENT_TASKS: Slot[] = [
  /* Plan */
  { id: "plan-strategy", phase: "Plan", name: "Confirm the benefits strategy and budget with leadership", owner: "Benefits Manager", anchor: "start", offset: -60, duration: 3, deps: [] },
  { id: "plan-review", phase: "Plan", name: "Review this year's enrollment: who enrolled, who waived, what it cost", owner: "Benefits Analyst", anchor: "start", offset: -57, duration: 5, deps: ["plan-strategy"] },
  { id: "plan-dates", phase: "Plan", name: "Confirm the plan year start and open enrollment dates", owner: "Benefits Manager", anchor: "start", offset: -52, duration: 2, deps: ["plan-review"] },
  {
    id: "plan-quotes",
    phase: "Plan",
    name: "Request renewal quotes from carriers and your broker",
    owner: "Broker / TPA",
    anchor: "start",
    offset: -51,
    duration: 5,
    deps: ["plan-review"],
    brokerVariant: {
      yes: { name: "Request renewal quotes from carriers and your broker", owner: "Broker / TPA" },
      no: { name: "Request renewal quotes from carriers directly", owner: "Benefits Manager" },
    },
  },
  { id: "plan-carrier-meetings", phase: "Plan", name: "Meet each carrier and review renewals and plan changes", owner: "Benefits Manager", anchor: "start", offset: -46, duration: 5, deps: ["plan-quotes"] },
  { id: "plan-recommend", phase: "Plan", name: "Compare options and present a recommendation to leadership", owner: "Benefits Manager", anchor: "start", offset: -41, duration: 3, deps: ["plan-carrier-meetings"] },
  { id: "plan-finalize", phase: "Plan", name: "Finalize plan design, rates and contributions", owner: "Benefits Manager", anchor: "start", offset: -38, duration: 3, deps: ["plan-recommend"] },
  { id: "plan-contracts", phase: "Plan", name: "Approve the final rates and sign the carrier contracts", owner: "Finance", anchor: "start", offset: -35, duration: 3, deps: ["plan-finalize"] },

  /* Compliance */
  { id: "comp-hsa-fsa", phase: "Compliance", name: "Confirm HSA and FSA contribution limits and employer match rules", owner: "Compliance", anchor: "start", offset: -30, duration: 3, deps: ["plan-finalize"], whenAny: ["hsa", "fsa"] },
  { id: "comp-aca", phase: "Compliance", name: "Review ACA affordability and minimum value for the plans offered", owner: "Compliance", anchor: "start", offset: -30, duration: 3, deps: ["plan-finalize"] },
  { id: "comp-notices", phase: "Compliance", name: "Confirm required notices: SPD, SBC, CHIP, Medicare Part D, HIPAA", owner: "Compliance", anchor: "start", offset: -27, duration: 4, deps: ["comp-aca", "comp-hsa-fsa"] },
  { id: "comp-documents", phase: "Compliance", name: "Update plan documents, SPDs and summary of material changes", owner: "Compliance", anchor: "start", offset: -23, duration: 5, deps: ["comp-notices"] },
  { id: "comp-cobra", phase: "Compliance", name: "Confirm COBRA and continuation rules for the new plan year", owner: "Compliance", anchor: "start", offset: -23, duration: 3, deps: ["comp-notices"] },

  /* Systems */
  { id: "sys-setup", phase: "Systems", name: "Confirm carrier and payroll connection setup for the new year", owner: "HRIS Administrator", anchor: "start", offset: -32, duration: 3, deps: ["plan-contracts"] },
  { id: "sys-config", phase: "Systems", name: "Load new rates, plan designs and eligibility rules in the enrollment system", owner: "HRIS Administrator", anchor: "start", offset: -29, duration: 4, deps: ["sys-setup"] },
  { id: "sys-data", phase: "Systems", name: "Check employee data: hire dates, addresses, dependents, SSNs (masked)", owner: "HRIS Administrator", anchor: "start", offset: -29, duration: 4, deps: ["sys-setup"] },
  { id: "sys-experience", phase: "Systems", name: "Build the employee enrollment experience: pages, plan compare, cost preview", owner: "HRIS Administrator", anchor: "start", offset: -29, duration: 5, deps: ["sys-setup"] },
  { id: "sys-test-flow", phase: "Systems", name: "Test the enrollment flow as an employee: all tiers, every plan", owner: "HRIS Administrator", anchor: "start", offset: -23, duration: 4, deps: ["sys-config", "sys-data", "sys-experience"] },
  { id: "sys-test-carrier", phase: "Systems", name: "Test carrier files: enrollment, changes and terminations", owner: "HRIS Administrator", anchor: "start", offset: -19, duration: 3, deps: ["sys-test-flow"] },
  { id: "sys-test-payroll", phase: "Systems", name: "Test payroll deductions against the new rates", owner: "Payroll", anchor: "start", offset: -19, duration: 3, deps: ["sys-test-flow"] },

  /* Communications and readiness */
  { id: "comm-readiness", phase: "Communications and readiness", name: "Readiness meeting: check all tasks, training and messages", owner: "Benefits Manager", anchor: "start", offset: -15, duration: 2, deps: ["sys-test-carrier", "sys-test-payroll", "comp-documents", "comp-cobra"] },
  { id: "comm-manager-training", phase: "Communications and readiness", name: "Hold manager training: what to tell their teams", owner: "Communications", anchor: "start", offset: -13, duration: 2, deps: ["comm-readiness"] },
  { id: "comm-materials", phase: "Communications and readiness", name: "Prepare and print benefits guides, posters and flyers", owner: "Communications", anchor: "start", offset: -13, duration: 5, deps: ["comm-readiness"] },
  { id: "comm-meetings", phase: "Communications and readiness", name: "Load employee meetings: dates, times, rooms and virtual links", owner: "Communications", anchor: "start", offset: -12, duration: 3, deps: ["comm-readiness"] },
  { id: "comm-announce", phase: "Communications and readiness", name: "Send the open enrollment announcement email with the dates and how to enroll", owner: "Communications", anchor: "start", offset: -5, duration: 1, deps: ["comm-materials", "comm-meetings"] },
  { id: "comm-meetings-live", phase: "Communications and readiness", name: "Hold employee meetings and Q&A sessions", owner: "Communications", anchor: "start", offset: -4, duration: 4, deps: ["comm-announce"] },

  /* During open enrollment */
  { id: "dur-portal", phase: "During", name: "Open the enrollment portal and confirm it is live", owner: "Benefits Manager", anchor: "start", offset: 0, duration: 1, deps: ["comm-announce", "comm-meetings-live"] },
  { id: "dur-week1", phase: "During", name: "Send week one reminder: who still needs to enroll", owner: "Communications", anchor: "start", offset: 4, duration: 1, deps: ["dur-portal"] },
  { id: "dur-questions", phase: "During", name: "Answer employee questions: eligibility, plan compare, dependent documents", owner: "Benefits Manager", anchor: "start", offset: 1, duration: 5, deps: ["dur-portal"] },
  { id: "dur-mid", phase: "During", name: "Post a mid-window reminder to managers and staff", owner: "Communications", anchor: "start", offset: 5, duration: 1, deps: ["dur-portal"] },
  { id: "dur-office-hours", phase: "During", name: "Hold open Q&A office hours", owner: "Communications", anchor: "start", offset: 6, duration: 2, deps: ["dur-portal"] },
  { id: "dur-final", phase: "During", name: "Send the final week reminder with the closing date and time", owner: "Communications", anchor: "end", offset: -5, duration: 1, deps: ["dur-portal"] },
  { id: "dur-chase", phase: "During", name: "Chase employees who have not enrolled. Confirm default elections", owner: "Benefits Manager", anchor: "end", offset: 0, duration: 1, deps: ["dur-final"] },

  /* After open enrollment */
  { id: "after-close", phase: "After", name: "Close the enrollment portal and run the final enrollment report", owner: "HRIS Administrator", anchor: "end", offset: 1, duration: 1, deps: ["dur-chase"] },
  { id: "after-carrier", phase: "After", name: "Check and send carrier files. Confirm receipts", owner: "HRIS Administrator", anchor: "end", offset: 2, duration: 3, deps: ["after-close"] },
  { id: "after-review", phase: "After", name: "Review enrollments and catch late or missing entries", owner: "Benefits Manager", anchor: "end", offset: 2, duration: 2, deps: ["after-close"] },
  { id: "after-bills", phase: "After", name: "Reconcile carrier bills for the first month", owner: "Finance", anchor: "plan", offset: 20, duration: 4, deps: ["after-carrier"] },
  { id: "after-audit", phase: "After", name: "Audit first payroll deductions against the rates", owner: "Payroll", anchor: "plan", offset: 5, duration: 3, deps: ["after-carrier"] },
  { id: "after-fix", phase: "After", name: "Fix errors in the enrollment system and with carriers", owner: "HRIS Administrator", anchor: "end", offset: 5, duration: 3, deps: ["after-review", "after-carrier"] },
  { id: "after-confirm", phase: "After", name: "Send confirmation statements to employees", owner: "Communications", anchor: "end", offset: 8, duration: 2, deps: ["after-fix"] },
  { id: "after-wrapup", phase: "After", name: "Hold a wrap-up meeting: what worked, what to fix next year", owner: "Benefits Manager", anchor: "plan", offset: 15, duration: 2, deps: ["after-audit", "after-confirm"] },
  { id: "after-records", phase: "After", name: "Save records and the plan year file", owner: "Benefits Manager", anchor: "plan", offset: 25, duration: 2, deps: ["after-wrapup", "after-bills"] },
];

/* ---------------- Output ---------------- */

export type PlannedTask = {
  id: string;
  wbs: string;
  phase: OpenEnrollmentPhase;
  name: string;
  owner: string;
  start: string;
  due: string;
  duration: number;
  /** Predecessor task IDs (finish-to-start). */
  dependencies: string[];
  status: "Not started";
};

export type TimelineMilestone = {
  id: string;
  name: string;
  date: string;
  taskId?: string;
};

export type CommsMessage = {
  id: string;
  sendDate: string;
  audience: string;
  channel: string;
  subject: string;
};

export type OpenEnrollmentPlan = {
  input: OpenEnrollmentInput;
  projectName: string;
  companyLabel: string;
  tasks: PlannedTask[];
  milestones: TimelineMilestone[];
  comms: CommsMessage[];
  counts: { total: number; byPhase: Record<OpenEnrollmentPhase, number> };
  windowWorkingDays: number;
  firstTaskStart: string;
  lastTaskFinish: string;
};

export type GenerateResult = { ok: true; plan: OpenEnrollmentPlan } | { ok: false; error: string };

/** Count working days in the open enrollment window, inclusive. */
function workingDaysBetween(startIso: string, endIso: string): number {
  const a = toDay(startIso);
  const b = toDay(endIso);
  let count = 0;
  for (let d = a; d <= b; d++) {
    const wd = weekdayOf(d);
    if (WORK_CAL.workingDays.includes(wd)) count++;
  }
  return count;
}

/** Build the communications schedule (11 messages) from the input dates. */
export function buildCommsSchedule(input: OpenEnrollmentInput): CommsMessage[] {
  const specs: { id: string; anchor: Anchor; offset: number; audience: string; channel: string; subject: string }[] = [
    { id: "comms-save-date", anchor: "start", offset: -35, audience: "All employees", channel: "Email", subject: `Save the date: open enrollment starts ${formatLongDate(input.oeStart)}` },
    { id: "comms-changes", anchor: "start", offset: -25, audience: "All employees", channel: "Email", subject: `What is changing for your ${input.planYear} benefits` },
    { id: "comms-managers", anchor: "start", offset: -21, audience: "People managers", channel: "Email", subject: "Manager briefing: how to support your team during open enrollment" },
    { id: "comms-guide", anchor: "start", offset: -14, audience: "All employees", channel: "Email", subject: `Your ${input.planYear} open enrollment guide is ready` },
    { id: "comms-fairs", anchor: "start", offset: -10, audience: "All employees", channel: "Email and calendar invite", subject: "Join us: benefits fair and information sessions" },
    { id: "comms-week-before", anchor: "start", offset: -5, audience: "All employees", channel: "Email", subject: "Open enrollment starts in one week" },
    { id: "comms-open", anchor: "start", offset: 0, audience: "All employees", channel: "Email", subject: "Open enrollment is now open" },
    { id: "comms-week-left", anchor: "end", offset: -5, audience: "All employees", channel: "Email", subject: "Open enrollment closes in one week" },
    { id: "comms-final", anchor: "end", offset: -1, audience: "All employees", channel: "Email", subject: `Final reminder: enroll by ${formatLongDate(input.oeEnd)}` },
    { id: "comms-closed", anchor: "end", offset: 1, audience: "All employees", channel: "Email", subject: "Open enrollment is closed: what happens next" },
    { id: "comms-active", anchor: "plan", offset: 0, audience: "All employees", channel: "Email", subject: `Your ${input.planYear} benefits are active` },
  ];
  const anchorDay = (anchor: Anchor) => toDay(anchor === "start" ? input.oeStart : anchor === "end" ? input.oeEnd : input.planYearStart);
  return specs
    .map((s, i) => ({
      index: i,
      message: {
        id: s.id,
        sendDate: fromDay(addUnits(anchorDay(s.anchor), s.offset, "working", WORK_CAL)),
        audience: s.audience,
        channel: s.channel,
        subject: s.subject,
      },
    }))
    .sort((a, b) => (a.message.sendDate === b.message.sendDate ? a.index - b.index : a.message.sendDate < b.message.sendDate ? -1 : 1))
    .map((x) => x.message);
}

/** Build the plan. Dates are calculated from the input dates; nothing is invented. */
export function generateOpenEnrollmentPlan(input: OpenEnrollmentInput): GenerateResult {
  const anchorDay = (anchor: Anchor) => toDay(anchor === "start" ? input.oeStart : anchor === "end" ? input.oeEnd : input.planYearStart);

  type Resolved = { slot: Slot; name: string; owner: string; duration: number; startDay: number; endDay: number; deps: string[] };
  const resolved: Resolved[] = [];
  for (const slot of OPEN_ENROLLMENT_TASKS) {
    if (slot.whenAny && !slot.whenAny.some((b) => input.benefits.includes(b))) continue;
    const variant = slot.brokerVariant ? (input.broker === "yes" ? slot.brokerVariant.yes : slot.brokerVariant.no) : null;
    const duration = slot.duration;
    const startDay = addUnits(anchorDay(slot.anchor), slot.offset, "working", WORK_CAL);
    const endDay = addUnits(startDay, Math.max(0, duration - 1), "working", WORK_CAL);
    resolved.push({
      slot,
      name: variant ? variant.name : slot.name,
      owner: variant ? variant.owner : slot.owner,
      duration,
      startDay,
      endDay,
      deps: slot.deps,
    });
  }
  const byId = new Map(resolved.map((r) => [r.slot.id, r]));
  for (const r of resolved) r.deps = r.deps.filter((id) => byId.has(id));

  // "During" tasks must start and finish inside the open enrollment window.
  const oeEndDay = toDay(input.oeEnd);
  const over = resolved.filter((r) => r.slot.phase === "During" && r.endDay > oeEndDay);
  if (over.length) {
    const latest = Math.max(...over.map((r) => r.endDay));
    return {
      ok: false,
      error: `The open enrollment window is too short for the plan tasks. Extend the open enrollment end date to at least ${formatLongDate(fromDay(latest))}.`,
    };
  }

  // After-enrollment tasks measured from the open enrollment end must finish before the plan year starts.
  const planStartDay = toDay(input.planYearStart);
  const lateAfter = resolved.filter((r) => r.slot.phase === "After" && r.slot.anchor === "end" && r.endDay >= planStartDay);
  if (lateAfter.length) {
    const latest = Math.max(...lateAfter.map((r) => r.endDay));
    const needed = addUnits(latest, 1, "working", WORK_CAL);
    return {
      ok: false,
      error: `The plan year start date is too soon after open enrollment ends. The after-enrollment tasks finish on ${formatLongDate(fromDay(latest))}. Choose a plan year start date on or after ${formatLongDate(fromDay(needed))}.`,
    };
  }

  // Every finish-to-start dependency must fit the calculated dates.
  for (const r of resolved) {
    for (const depId of r.deps) {
      const p = byId.get(depId)!;
      const earliest = addUnits(p.endDay, 1, "working", WORK_CAL);
      if (r.startDay < earliest) {
        if (r.slot.anchor === "plan") {
          const needed = addUnits(earliest, -r.slot.offset, "working", WORK_CAL);
          return {
            ok: false,
            error: `The plan year start date is too soon after open enrollment ends. Choose a plan year start date on or after ${formatLongDate(fromDay(needed))}.`,
          };
        }
        if (r.slot.phase === "During") {
          return {
            ok: false,
            error: `The open enrollment window is too short for "${r.name}". Move the open enrollment end date later.`,
          };
        }
        return {
          ok: false,
          error: `The dates do not work for "${r.name}": it starts on ${fromDay(r.startDay)} but "${p.name}" finishes on ${fromDay(p.endDay)}. Adjust the open enrollment or plan year start dates.`,
        };
      }
    }
  }

  const tasks: PlannedTask[] = resolved.map((r, i) => ({
    id: r.slot.id,
    wbs: String(i + 1),
    phase: r.slot.phase,
    name: r.name,
    owner: r.owner,
    start: fromDay(r.startDay),
    due: fromDay(r.endDay),
    duration: r.duration,
    dependencies: [...r.deps],
    status: "Not started",
  }));

  const byTaskId = new Map(tasks.map((t) => [t.id, t]));
  const dueOf = (id: string) => byTaskId.get(id)!.due;
  const milestones: TimelineMilestone[] = [
    { id: "ms-carriers", name: "Carrier contracts and rates approved", date: dueOf("plan-contracts"), taskId: "plan-contracts" },
    { id: "ms-compliance", name: "Plan documents and notices updated", date: dueOf("comp-documents"), taskId: "comp-documents" },
    { id: "ms-systems", name: "Enrollment system and carrier files tested", date: dueOf("sys-test-carrier"), taskId: "sys-test-carrier" },
    { id: "ms-readiness", name: "Readiness meeting complete", date: dueOf("comm-readiness"), taskId: "comm-readiness" },
    { id: "ms-announce", name: "Open enrollment announcement sent", date: dueOf("comm-announce"), taskId: "comm-announce" },
    { id: "ms-oe-open", name: "Open enrollment opens", date: input.oeStart },
    { id: "ms-oe-close", name: "Open enrollment closes", date: input.oeEnd },
    { id: "ms-carrier-files", name: "Carrier files confirmed", date: dueOf("after-carrier"), taskId: "after-carrier" },
    { id: "ms-plan-start", name: "Plan year starts", date: input.planYearStart },
  ];

  const byPhase = Object.fromEntries(OPEN_ENROLLMENT_PHASES.map((p) => [p, 0])) as Record<OpenEnrollmentPhase, number>;
  for (const t of tasks) byPhase[t.phase]++;
  const firstTaskStart = tasks.reduce((min, t) => (t.start < min ? t.start : min), tasks[0].start);
  const lastTaskFinish = tasks.reduce((max, t) => (t.due > max ? t.due : max), tasks[0].due);
  const companyLabel = input.company || "Your company";

  return {
    ok: true,
    plan: {
      input,
      projectName: input.company ? `${input.company} ${input.planYear} Open Enrollment Plan` : `${input.planYear} Open Enrollment Plan`,
      companyLabel,
      tasks,
      milestones,
      comms: buildCommsSchedule(input),
      counts: { total: tasks.length, byPhase },
      windowWorkingDays: workingDaysBetween(input.oeStart, input.oeEnd),
      firstTaskStart,
      lastTaskFinish,
    },
  };
}

/* ---------------- Readiness ---------------- */

export type ReadinessSummary = {
  daysUntilOpenEnrollment: number;
  label: string;
  totalTasks: number;
  byPhase: Record<OpenEnrollmentPhase, number>;
  commsMessages: number;
  milestones: number;
};

export function openEnrollmentReadiness(plan: OpenEnrollmentPlan, todayIso: string): ReadinessSummary {
  const days = toDay(plan.input.oeStart) - toDay(todayIso);
  let label: string;
  if (days > 1) label = `Open enrollment starts in ${days} days.`;
  else if (days === 1) label = "Open enrollment starts tomorrow.";
  else if (days === 0) label = "Open enrollment starts today.";
  else label = `Open enrollment started ${Math.abs(days)} days ago.`;
  return {
    daysUntilOpenEnrollment: days,
    label,
    totalTasks: plan.tasks.length,
    byPhase: plan.counts.byPhase,
    commsMessages: plan.comms.length,
    milestones: plan.milestones.length,
  };
}

/* ---------------- Workspace (for MS Project XML and the ClearPath planner) ---------------- */

/**
 * Turn a generated plan into a normal ClearPath project.
 * Each task keeps its calculated start as a "Start No Earlier Than" constraint,
 * so the ClearPath engine recalculates the same dates and the MS Project XML,
 * Trello, Monday, Asana and Jira exports show the same dates and dependencies.
 */
export function openEnrollmentWorkspace(plan: OpenEnrollmentPlan, ownerId: string): Workspace {
  const ids = new Set(plan.tasks.map((t) => t.id));
  const tasks: Task[] = plan.tasks.map((t) => ({
    id: t.id,
    wbs: t.wbs,
    name: t.name,
    phase: t.phase,
    assignee: t.owner,
    start: t.start,
    finish: t.due,
    duration: t.duration,
    durationType: "working",
    dependencies: t.dependencies.filter((id) => ids.has(id)).map((id) => ({ taskId: id, type: "FS" as const, lag: 0 })),
    progress: 0,
    constraintStart: t.start,
  }));

  const milestones: Milestone[] = plan.milestones.map((m) => ({
    id: `ms-${m.id}`,
    name: m.name,
    date: m.date,
    status: "planned",
    taskId: m.taskId,
  }));

  const comms: CommEntry[] = plan.comms.map((c) => ({
    id: `com-${c.id}`,
    date: c.sendDate,
    type: "email",
    audience: c.audience,
    subject: c.subject,
    summary: `${c.channel}: ${c.subject}`,
  }));

  const input = plan.input;
  return {
    schemaVersion: 1,
    id: uid("ws"),
    name: plan.projectName,
    client: input.company || "Company",
    brief: `Open enrollment plan for plan year ${input.planYear}. Open enrollment runs ${input.oeStart} to ${input.oeEnd}. Plan year starts ${input.planYearStart}.`,
    startDate: plan.firstTaskStart,
    currency: "USD",
    createdAt: new Date().toISOString(),
    ownerId,
    methodology: "waterfall",
    calendar: { workingDays: [1, 2, 3, 4, 5], holidays: [] },
    team: [],
    inputLanguage: "en",
    outputLanguage: "en",
    scope: `Plan and run open enrollment for plan year ${input.planYear} with ${plan.tasks.length} tasks across 6 phases.`,
    objectives: [
      "Open the enrollment window on time with tested systems and approved plans.",
      "Tell employees what they need to know before and during open enrollment.",
      "Send accurate carrier files and start the plan year with correct payroll deductions.",
    ],
    deliverables: plan.milestones.map((m) => m.name),
    plannerMode: "rules",
    tasks,
    milestones,
    craid: [],
    budget: [],
    stakeholders: [],
    comms,
    connections: [],
  };
}

/* ---------------- Format helpers ---------------- */

/** Days in the future between two ISO dates (used only for display). */
export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / MS_DAY);
}

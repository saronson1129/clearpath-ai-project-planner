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

/* ---------------- Task catalog (42 tasks across 6 phases) ---------------- */

export const OPEN_ENROLLMENT_PHASES = ["Plan", "Compliance", "Systems", "Communications", "During", "After"] as const;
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
  /** Include this task only when this benefit is selected. */
  when?: "hsa" | "fsa";
  /** Swap the task wording, owner and duration when a broker or TPA is used. */
  brokerVariant?: {
    yes: { name: string; owner: string; duration: number };
    no: { name: string; owner: string; duration: number };
  };
};

/**
 * The catalog. It has 42 tasks. HSA and FSA setup tasks are included only when
 * those benefits are selected (40, 41 or 42 tasks). The carrier comparison task
 * changes when a broker or TPA is used. Compliance tasks are always included.
 */
export const OPEN_ENROLLMENT_TASKS: Slot[] = [
  /* Plan */
  { id: "plan-kickoff", phase: "Plan", name: "Confirm plan year goals and open enrollment timeline", owner: "Benefits Manager", anchor: "start", offset: -60, duration: 3, deps: [] },
  { id: "plan-budget", phase: "Plan", name: "Set the benefits budget and employer contribution strategy", owner: "Finance", anchor: "start", offset: -57, duration: 3, deps: ["plan-kickoff"] },
  {
    id: "plan-compare",
    phase: "Plan",
    name: "Review broker/TPA renewal recommendations and market comparison",
    owner: "Broker / TPA",
    anchor: "start",
    offset: -54,
    duration: 5,
    deps: ["plan-budget"],
    brokerVariant: {
      yes: { name: "Review broker/TPA renewal recommendations and market comparison", owner: "Broker / TPA", duration: 5 },
      no: { name: "Request quotes and compare carrier proposals directly", owner: "Benefits Manager", duration: 8 },
    },
  },
  { id: "plan-select", phase: "Plan", name: "Select carriers and finalize plan designs", owner: "Benefits Manager", anchor: "start", offset: -45, duration: 3, deps: ["plan-compare"] },
  { id: "plan-contracts", phase: "Plan", name: "Sign carrier contracts and plan documents", owner: "Benefits Manager", anchor: "start", offset: -42, duration: 3, deps: ["plan-select"] },
  { id: "plan-vendors", phase: "Plan", name: "Confirm TPA, COBRA and spending account vendors", owner: "Benefits Manager", anchor: "start", offset: -39, duration: 3, deps: ["plan-contracts"] },
  { id: "plan-hris", phase: "Plan", name: "Set the benefits system project plan and test dates", owner: "HRIS Administrator", anchor: "start", offset: -38, duration: 3, deps: ["plan-kickoff"] },
  { id: "plan-approvals", phase: "Plan", name: "Get final executive and finance approval", owner: "Finance", anchor: "start", offset: -36, duration: 2, deps: ["plan-contracts"] },

  /* Compliance (always included) */
  { id: "comp-documents", phase: "Compliance", name: "Update plan documents and Summary of Benefits and Coverage (SBC)", owner: "Compliance", anchor: "start", offset: -36, duration: 5, deps: ["plan-contracts"] },
  { id: "comp-notices", phase: "Compliance", name: "Prepare required employee notices (SPD, HIPAA, CHIP, Medicare Part D)", owner: "Compliance", anchor: "start", offset: -30, duration: 5, deps: ["comp-documents"] },
  { id: "comp-erisa", phase: "Compliance", name: "Confirm ERISA plan review and Form 5500 filing calendar", owner: "Compliance", anchor: "start", offset: -30, duration: 2, deps: ["comp-documents"] },
  { id: "comp-testing", phase: "Compliance", name: "Run nondiscrimination testing on plan changes", owner: "Compliance", anchor: "start", offset: -27, duration: 3, deps: ["comp-documents"] },
  { id: "comp-aca", phase: "Compliance", name: "Confirm ACA affordability and reporting data", owner: "Compliance", anchor: "start", offset: -24, duration: 3, deps: ["comp-documents"] },
  { id: "comp-cobra", phase: "Compliance", name: "Update COBRA and state continuation notices", owner: "Compliance", anchor: "start", offset: -22, duration: 3, deps: ["comp-notices"] },
  { id: "comp-review", phase: "Compliance", name: "Complete legal and compliance final review", owner: "Compliance", anchor: "start", offset: -14, duration: 3, deps: ["comp-notices", "comp-erisa", "comp-testing", "comp-aca", "comp-cobra"] },

  /* Systems */
  { id: "sys-setup", phase: "Systems", name: "Configure open enrollment in the benefits system", owner: "HRIS Administrator", anchor: "start", offset: -31, duration: 4, deps: ["plan-hris"] },
  { id: "sys-feed", phase: "Systems", name: "Build carrier enrollment feeds (EDI)", owner: "HRIS Administrator", anchor: "start", offset: -26, duration: 5, deps: ["sys-setup"] },
  { id: "sys-payroll", phase: "Systems", name: "Set up payroll deduction codes and contribution sync", owner: "Payroll", anchor: "start", offset: -26, duration: 4, deps: ["sys-setup"] },
  { id: "sys-hsa", phase: "Systems", name: "Configure HSA contributions and bank file", owner: "HRIS Administrator", anchor: "start", offset: -20, duration: 3, deps: ["sys-setup"], when: "hsa" },
  { id: "sys-fsa", phase: "Systems", name: "Configure FSA elections and annual limits", owner: "HRIS Administrator", anchor: "start", offset: -20, duration: 3, deps: ["sys-setup"], when: "fsa" },
  { id: "sys-eligibility", phase: "Systems", name: "Load eligibility, new hire and life event data", owner: "HRIS Administrator", anchor: "start", offset: -17, duration: 3, deps: ["sys-setup"] },
  { id: "sys-test", phase: "Systems", name: "Test the enrollment workflow and carrier files (UAT)", owner: "HRIS Administrator", anchor: "start", offset: -13, duration: 4, deps: ["sys-feed", "sys-payroll", "sys-hsa", "sys-fsa", "sys-eligibility"] },
  { id: "sys-golive", phase: "Systems", name: "Complete system go-live and production readiness check", owner: "HRIS Administrator", anchor: "start", offset: -6, duration: 2, deps: ["sys-test"] },

  /* Communications */
  { id: "comm-plan", phase: "Communications", name: "Build the communications plan and message calendar", owner: "Communications", anchor: "start", offset: -30, duration: 3, deps: ["plan-approvals"] },
  { id: "comm-managers", phase: "Communications", name: "Brief managers and HR on enrollment changes", owner: "Communications", anchor: "start", offset: -24, duration: 2, deps: ["comm-plan"] },
  { id: "comm-guide", phase: "Communications", name: "Create the enrollment guide and benefit summaries", owner: "Communications", anchor: "start", offset: -21, duration: 5, deps: ["comm-plan"] },
  { id: "comm-portal", phase: "Communications", name: "Publish the enrollment website and notices", owner: "Communications", anchor: "start", offset: -12, duration: 3, deps: ["comm-guide"] },
  { id: "comm-announce", phase: "Communications", name: "Send the open enrollment announcement", owner: "Communications", anchor: "start", offset: -5, duration: 1, deps: ["comm-guide", "comm-portal"] },
  { id: "comm-reminders", phase: "Communications", name: "Schedule reminder messages for the enrollment window", owner: "Communications", anchor: "start", offset: -2, duration: 1, deps: ["comm-announce"] },

  /* During open enrollment */
  { id: "dur-kickoff", phase: "During", name: "Launch open enrollment and confirm systems are live", owner: "Benefits Manager", anchor: "start", offset: 0, duration: 1, deps: ["comm-announce", "sys-golive"] },
  { id: "dur-fairs", phase: "During", name: "Hold benefits fairs and information sessions", owner: "Communications", anchor: "start", offset: 1, duration: 3, deps: ["dur-kickoff"] },
  { id: "dur-support", phase: "During", name: "Run the enrollment help desk and answer employee questions", owner: "Benefits Manager", anchor: "start", offset: 1, duration: 5, deps: ["dur-kickoff"] },
  { id: "dur-audit", phase: "During", name: "Review enrollments in progress and correct errors", owner: "HRIS Administrator", anchor: "start", offset: 2, duration: 2, deps: ["dur-kickoff", "sys-golive"] },
  { id: "dur-reminder", phase: "During", name: "Send the mid-enrollment reminder to employees who have not enrolled", owner: "Communications", anchor: "end", offset: -3, duration: 1, deps: ["dur-kickoff"] },
  { id: "dur-close", phase: "During", name: "Send the final reminder and prepare to close elections", owner: "Communications", anchor: "end", offset: -1, duration: 1, deps: ["dur-reminder"] },
  { id: "dur-window", phase: "During", name: "Close the enrollment window and lock elections", owner: "HRIS Administrator", anchor: "end", offset: 0, duration: 1, deps: ["dur-close"] },

  /* After open enrollment */
  { id: "after-changes", phase: "After", name: "Reconcile enrollment data and process late changes", owner: "HRIS Administrator", anchor: "end", offset: 1, duration: 3, deps: ["dur-window"] },
  { id: "after-carrier", phase: "After", name: "Send final carrier files and confirm receipt", owner: "HRIS Administrator", anchor: "end", offset: 4, duration: 4, deps: ["after-changes"] },
  { id: "after-confirm", phase: "After", name: "Send confirmation statements to employees", owner: "Communications", anchor: "end", offset: 4, duration: 2, deps: ["after-changes"] },
  { id: "after-audit", phase: "After", name: "Audit deductions and confirm payroll setup is ready", owner: "Payroll", anchor: "end", offset: 8, duration: 3, deps: ["after-carrier", "after-confirm"] },
  { id: "after-report", phase: "After", name: "Report plan year start readiness to leadership", owner: "Benefits Manager", anchor: "end", offset: 11, duration: 2, deps: ["after-audit"] },
  { id: "after-plan-start", phase: "After", name: "Confirm carriers are active and benefits are live on plan year start", owner: "Benefits Manager", anchor: "plan", offset: 0, duration: 2, deps: ["after-report"] },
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
    if (slot.when && !input.benefits.includes(slot.when)) continue;
    const variant = slot.brokerVariant ? (input.broker === "yes" ? slot.brokerVariant.yes : slot.brokerVariant.no) : null;
    const duration = variant ? variant.duration : slot.duration;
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
    { id: "ms-carriers", name: "Carrier contracts and plan documents signed", date: dueOf("plan-contracts"), taskId: "plan-contracts" },
    { id: "ms-compliance", name: "Compliance review complete", date: dueOf("comp-review"), taskId: "comp-review" },
    { id: "ms-systems", name: "Enrollment systems tested and ready", date: dueOf("sys-golive"), taskId: "sys-golive" },
    { id: "ms-comms", name: "Open enrollment announcement sent", date: dueOf("comm-announce"), taskId: "comm-announce" },
    { id: "ms-oe-open", name: "Open enrollment opens", date: input.oeStart },
    { id: "ms-oe-close", name: "Open enrollment closes", date: input.oeEnd },
    { id: "ms-carrier-files", name: "Carrier files confirmed", date: dueOf("after-carrier"), taskId: "after-carrier" },
    { id: "ms-plan-start", name: "Plan year starts", date: input.planYearStart },
    { id: "ms-live", name: "Carriers active and benefits live", date: dueOf("after-plan-start"), taskId: "after-plan-start" },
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

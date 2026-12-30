import { workspaceSchedule } from "./schedule";
import { localizeWorkspace, tr, translateText } from "./translate";
import type { Language, Workspace } from "./types";

export type StatusReport = {
  lang: Language;
  title: string;
  workspaceName: string;
  client: string;
  generatedAt: string;
  reportingDate: string;
  health: "on_track" | "at_risk" | "off_track";
  healthReasons: string[];
  schedule: {
    start: string;
    projectedEnd: string;
    baselineFinish?: string;
    finishVarianceDays: number;
    tasksTotal: number;
    tasksDone: number;
    tasksInProgress: number;
    tasksNotStarted: number;
    percentComplete: number;
    criticalTasks: number;
    overdueTasks: number;
  };
  milestones: { name: string; date: string; status: string; statusLabel: string }[];
  craid: {
    openRisks: number;
    openIssues: number;
    openConstraints: number;
    openAssumptions: number;
    openDependencies: number;
    highRisks: { title: string; owner: string }[];
  };
  budget: {
    currency: string;
    planned: number;
    actual: number;
    remaining: number;
    spentPct: number;
    variance: number;
    byCategory: { category: string; planned: number; actual: number }[];
  };
  comms: { total: number; lastSubject?: string; lastDate?: string };
  highlights: string[];
  nextSteps: string[];
  labels: Record<string, string>;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);

const LABEL_KEYS = [
  "Weekly Status Report", "Project", "Client", "Report date", "Health", "On track", "At risk", "Off track",
  "Executive summary", "Schedule", "Milestones", "Budget", "CRAID summary", "Next steps", "Highlights",
  "Start", "Projected finish", "Baseline finish", "Finish variance (working days)", "Overall progress %",
  "Tasks total", "Tasks complete", "Tasks in progress", "Tasks not started", "Critical tasks",
  "Category", "Planned", "Actual", "Remaining", "Total", "Spent", "Open risks", "Open issues",
  "Open dependencies", "Open constraints", "Open assumptions", "Communications logged", "Milestone", "Date", "Status",
  "WBS", "Phase", "Task", "Assignee", "Finish", "Days", "Dependencies", "Total float", "Critical",
  "Type", "Title", "Description", "Owner", "Probability", "Impact", "Due date", "Deliverable", "Methodology",
  "Planned", "Done", "Open", "Calendar", "Project plan", "Status report", "CRAID log", "Project file",
  "Work breakdown structure and tasks", "Project brief", "Stakeholders", "Influence", "Interest", "Communication plan",
  "Role", "Organization", "Email", "Summary", "Audience", "Item", "Value", "Baseline start", "Baseline end",
  "Progress %", "Notes", "Calendar days", "Working days", "Finish to start", "Start to start", "Finish to finish", "Start to finish",
];

export function reportLabels(lang: Language): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of LABEL_KEYS) out[key] = translateText(key, lang, "en");
  return out;
}

export function generateReport(wsInput: Workspace, opts: { lang?: Language; now?: Date } = {}): StatusReport {
  const lang: Language = opts.lang || wsInput.outputLanguage || "en";
  const now = opts.now || new Date();
  const ws = localizeWorkspace(wsInput, lang);
  const cal = ws.calendar;
  const sched = workspaceSchedule({ ...wsInput, outputLanguage: "en" });
  const tasks = ws.tasks.filter((t) => !t.milestone);
  const total = tasks.length;
  const done = tasks.filter((t) => t.progress >= 100).length;
  const inProgress = tasks.filter((t) => t.progress > 0 && t.progress < 100).length;
  const notStarted = total - done - inProgress;
  const percent = total ? Math.round(tasks.reduce((s, t) => s + (t.progress || 0), 0) / total) : 0;

  const planned = ws.budget.reduce((s, b) => s + (Number(b.planned) || 0), 0);
  const actual = ws.budget.reduce((s, b) => s + (Number(b.actual) || 0), 0);
  const spentPct = planned ? Math.round((actual / planned) * 100) : 0;
  const variance = planned - actual;

  const openRisks = ws.craid.filter((c) => c.type === "risk" && c.status !== "closed");
  const openIssues = ws.craid.filter((c) => c.type === "issue" && c.status !== "closed");
  const openConstraints = ws.craid.filter((c) => c.type === "constraint" && c.status !== "closed");
  const openAssumptions = ws.craid.filter((c) => c.type === "assumption" && c.status !== "closed");
  const openDependencies = ws.craid.filter((c) => c.type === "dependency" && c.status !== "closed");
  const highRisks = openRisks.filter((c) => c.impact === "high" || c.probability === "high").map((c) => ({ title: c.title, owner: c.owner }));

  const today = iso(now);
  const overdueMilestones = ws.milestones.filter((m) => m.status !== "done" && m.date < today);
  // Use engine dates for lateness
  const lateTaskList = ws.tasks.filter((t) => t.progress < 100 && (sched.tasks[t.id]?.finish || t.finish) < today);

  let health: StatusReport["health"] = "on_track";
  if (overdueMilestones.length > 0 || openIssues.length > 0 || (planned > 0 && spentPct > 100) || sched.finishVarianceDays > 5) health = "at_risk";
  if ((overdueMilestones.length > 1 && openIssues.length > 1) || sched.finishVarianceDays > 15) health = "off_track";

  const byCategoryMap = new Map<string, { planned: number; actual: number }>();
  for (const b of ws.budget) {
    const cur = byCategoryMap.get(b.category) || { planned: 0, actual: 0 };
    cur.planned += Number(b.planned) || 0;
    cur.actual += Number(b.actual) || 0;
    byCategoryMap.set(b.category, cur);
  }

  const healthLabel = tr(health === "on_track" ? "On track" : health === "at_risk" ? "At risk" : "Off track", {}, lang);
  const capabilities = { overdue: overdueMilestones.length, openIssues: openIssues.length, openRisks: openRisks.length };

  const highlights: string[] = [
    tr("Overall progress is {percent}% ({done} of {total} tasks complete, {inProgress} in progress).", { percent, done, total, inProgress }, lang),
    tr("Projected end date is {end}. Overdue milestones: {overdue}.", { end: sched.projectFinish, overdue: overdueMilestones.length }, lang),
    tr("Budget spent is {spent}% of planned ({direction} by {amount} {currency}).", {
      spent: spentPct,
      direction: tr(variance >= 0 ? "under" : "over", {}, lang),
      amount: Math.abs(variance).toLocaleString(),
      currency: ws.currency,
    }, lang),
    tr("Open items: {risks} risks, {issues} issues, {dependencies} dependencies.", { risks: openRisks.length, issues: openIssues.length, dependencies: openDependencies.length }, lang),
  ];
  if (sched.baselineProjectFinish) {
    highlights.push(tr("Baseline finish is {baseline}. Finish variance is {variance} working day(s).", { baseline: sched.baselineProjectFinish, variance: sched.finishVarianceDays }, lang));
  } else {
    highlights.push(tr("No baseline is set yet.", {}, lang));
  }

  const healthReasons: string[] = [];
  if (lateTaskList.length) healthReasons.push(tr("Tasks past their planned end date: {count}. A recovery plan is needed.", { count: lateTaskList.length }, lang));
  healthReasons.push(tr("Open items: {risks} risks, {issues} issues, {dependencies} dependencies.", { risks: capabilities.openRisks, issues: capabilities.openIssues, dependencies: openDependencies.length }, lang));
  if (health !== "on_track") healthReasons.push(tr("Projected end date is {end}. Overdue milestones: {overdue}.", { end: sched.projectFinish, overdue: overdueMilestones.length }, lang));

  const nextSteps: string[] = [];
  const nextTasks = tasks.filter((t) => t.progress < 100).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 3);
  for (const t of nextTasks) {
    nextSteps.push(tr("Continue: {task} (owner: {owner}, due {due}).", { task: t.name, owner: t.assignee, due: sched.tasks[t.id]?.finish || t.finish }, lang));
  }
  for (const c of openIssues.slice(0, 2)) nextSteps.push(tr("Resolve issue: {title} (owner: {owner}).", { title: c.title, owner: c.owner }, lang));
  for (const c of highRisks.slice(0, 2)) nextSteps.push(tr("Review high risk: {title} (owner: {owner}).", { title: c.title, owner: c.owner }, lang));
  if (lateTaskList.length) nextSteps.push(tr("Tasks past their planned end date: {count}. A recovery plan is needed.", { count: lateTaskList.length }, lang));
  if (!nextSteps.length) nextSteps.push(tr("All tasks are complete. Close the project and collect lessons learned.", {}, lang));

  const lastComm = [...ws.comms].sort((a, b) => b.date.localeCompare(a.date))[0];

  return {
    lang,
    title: `${translateText("Weekly Status Report", lang, "en")} - ${ws.name}`,
    workspaceName: ws.name,
    client: ws.client,
    generatedAt: today,
    reportingDate: today,
    health,
    healthReasons,
    schedule: {
      start: ws.startDate,
      projectedEnd: sched.projectFinish,
      baselineFinish: sched.baselineProjectFinish,
      finishVarianceDays: sched.finishVarianceDays,
      tasksTotal: total,
      tasksDone: done,
      tasksInProgress: inProgress,
      tasksNotStarted: notStarted,
      percentComplete: percent,
      criticalTasks: sched.criticalPath.length,
      overdueTasks: lateTaskList.length,
    },
    milestones: ws.milestones.map((m) => ({ name: m.name, date: m.date, status: m.status, statusLabel: tr(m.status === "done" ? "Done" : m.status === "at_risk" ? "At risk" : "Planned", {}, lang) })),
    craid: {
      openRisks: openRisks.length,
      openIssues: openIssues.length,
      openConstraints: openConstraints.length,
      openAssumptions: openAssumptions.length,
      openDependencies: openDependencies.length,
      highRisks,
    },
    budget: {
      currency: ws.currency,
      planned,
      actual,
      remaining: variance,
      spentPct,
      variance,
      byCategory: Array.from(byCategoryMap.entries()).map(([category, v]) => ({ category, ...v })),
    },
    comms: { total: ws.comms.length, lastSubject: lastComm?.subject, lastDate: lastComm?.date },
    highlights,
    nextSteps,
    labels: reportLabels(lang),
  };
}


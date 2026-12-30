import type { StatusReport } from "./report";
import { scheduleWorkspace, workspaceSchedule } from "./schedule";
import { localizeWorkspace, translateText } from "./translate";
import {
  normalizeDependency,
  normalizeTask,
  normalizeWorkspace,
  TOOL_PROVIDERS,
  uid,
  type BudgetItem,
  type CommEntry,
  type CraidItem,
  type Milestone,
  type ProjectCalendar,
  type Stakeholder,
  type Task,
  type ToolConnection,
  type Workspace,
} from "./types";

export type ExportType = "plan" | "report" | "craid" | "json";
export type ExportFormat = "xlsx" | "csv" | "docx" | "pdf" | "xml" | "json";

const MIME: Record<ExportFormat, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv; charset=utf-8",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
  xml: "application/xml; charset=utf-8",
  json: "application/json; charset=utf-8",
};

export function exportContentType(format: ExportFormat): string {
  return MIME[format];
}

function safeName(s: string): string {
  return s.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "clearpath";
}

export function exportFilename(ws: Workspace, type: ExportType, format: ExportFormat): string {
  if (format === "json" || type === "json") return `${safeName(ws.name)}.json`;
  if (format === "xml") return `${safeName(ws.name)}-project-plan.xml`;
  return `${safeName(ws.name)}-${type}.${format}`;
}

/** Build an exported file. `ws` is the canonical project; text is translated to report.lang. */
export async function buildExport(ws: Workspace, report: StatusReport, type: ExportType, format: ExportFormat): Promise<Buffer> {
  if (format === "json" || type === "json") {
    return Buffer.from(JSON.stringify(exportModel(ws), null, 2), "utf8");
  }
  const lang = report.lang || ws.outputLanguage || "en";
  const localized = localizeWorkspace(ws, lang);
  const sched = workspaceSchedule(localized);
  const labels = report.labels;

  switch (format) {
    case "csv":
      return Buffer.from(buildCsv(localized, report, type, labels), "utf8");
    case "xml":
      return Buffer.from(buildMsProjectXml(localized, sched, labels), "utf8");
    case "pdf":
      return buildPdf(localized, report, type, sched, labels);
    case "docx":
      return buildDocx(localized, report, type, labels);
    case "xlsx":
    default:
      return buildXlsx(localized, report, type, labels);
  }
}

/* ============================================================
 * Standard project JSON model (export + import round-trip)
 * ============================================================ */

export type ProjectFile = {
  format: "clearpath-project";
  schemaVersion: 1;
  exportedAt: string;
  project: {
    name: string;
    client: string;
    brief: string;
    startDate: string;
    currency: string;
    methodology?: string;
    calendar?: ProjectCalendar;
    team?: string[];
    inputLanguage?: string;
    outputLanguage?: string;
    targetEndDate?: string;
    scope?: string;
    objectives?: string[];
    deliverables?: string[];
    plannerMode?: string;
    baselineSetAt?: string;
  };
  tasks: Task[];
  milestones: Milestone[];
  craid: CraidItem[];
  budget: BudgetItem[];
  stakeholders: Stakeholder[];
  comms: CommEntry[];
  connections: ToolConnection[];
  schedule: {
    projectStart: string;
    projectFinish: string;
    baselineFinish?: string;
    finishVarianceDays: number;
    criticalPath: string[];
    tasks: { id: string; start: string; finish: string; totalFloat: number; critical: boolean; startVariance: number; finishVariance: number }[];
  };
};

export function exportModel(wsInput: Workspace): ProjectFile {
  const ws = normalizeWorkspace(wsInput);
  const sched = workspaceSchedule(ws);
  return {
    format: "clearpath-project",
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    project: {
      name: ws.name,
      client: ws.client,
      brief: ws.brief,
      startDate: ws.startDate,
      currency: ws.currency,
      methodology: ws.methodology,
      calendar: ws.calendar,
      team: ws.team,
      inputLanguage: ws.inputLanguage,
      outputLanguage: ws.outputLanguage,
      targetEndDate: ws.targetEndDate,
      scope: ws.scope,
      objectives: ws.objectives,
      deliverables: ws.deliverables,
      plannerMode: ws.plannerMode,
      baselineSetAt: ws.baselineSetAt,
    },
    tasks: ws.tasks,
    milestones: ws.milestones,
    craid: ws.craid,
    budget: ws.budget,
    stakeholders: ws.stakeholders,
    comms: ws.comms,
    connections: ws.connections,
    schedule: {
      projectStart: sched.projectStart,
      projectFinish: sched.projectFinish,
      baselineFinish: sched.baselineProjectFinish,
      finishVarianceDays: sched.finishVarianceDays,
      criticalPath: sched.criticalPath,
      tasks: sched.order.map((id) => ({
        id,
        start: sched.tasks[id].start,
        finish: sched.tasks[id].finish,
        totalFloat: sched.tasks[id].totalFloat,
        critical: sched.tasks[id].critical,
        startVariance: sched.tasks[id].startVariance,
        finishVariance: sched.tasks[id].finishVariance,
      })),
    },
  };
}

/** Import a ClearPath project JSON (exported file, or a raw v1/v2 workspace object). Dates are recalculated by the engine. */
export function importProjectFile(data: unknown, ownerId: string): Workspace {
  if (!data || typeof data !== "object") throw new Error("Invalid project JSON.");
  const d = data as Record<string, unknown>;
  const p = (d.project && typeof d.project === "object" ? d.project : d) as Record<string, unknown>;
  const rawTasks = Array.isArray(d.tasks) ? (d.tasks as Record<string, unknown>[]) : null;
  if (!rawTasks || rawTasks.length === 0) throw new Error("The file has no tasks.");

  const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);

  const seen = new Set<string>();
  const tasks: Task[] = [];
  for (const raw of rawTasks) {
    if (!raw || typeof raw !== "object") continue;
    let id = str(raw.id) || uid("tsk");
    if (seen.has(id)) id = uid("tsk");
    seen.add(id);
    tasks.push(normalizeTask({ ...(raw as Partial<Task>), id }));
  }
  if (!tasks.length) throw new Error("The file has no valid tasks.");

  // Keep only dependency links to tasks in this file
  for (const t of tasks) {
    t.dependencies = t.dependencies.map((dep) => normalizeDependency(dep)).filter((dep): dep is NonNullable<typeof dep> => Boolean(dep && dep.taskId !== t.id && seen.has(dep.taskId)));
  }

  const milestones: Milestone[] = arr<Milestone>(d.milestones).map((m) => ({
    id: str(m.id) || uid("ms"),
    name: str(m.name, "Milestone"),
    date: str(m.date),
    status: m.status === "done" || m.status === "at_risk" ? m.status : "planned",
    taskId: m.taskId && seen.has(m.taskId) ? m.taskId : undefined,
  }));

  const craid: CraidItem[] = arr<CraidItem>(d.craid).map((c) => ({
    id: str(c.id) || uid("crd"),
    type: ["constraint", "risk", "assumption", "issue", "dependency"].includes(c.type) ? c.type : "risk",
    title: str(c.title, "Item"),
    description: str(c.description),
    owner: str(c.owner),
    probability: c.probability,
    impact: c.impact,
    status: c.status === "mitigating" || c.status === "closed" ? c.status : "open",
    dueDate: c.dueDate || undefined,
  }));

  const budget: BudgetItem[] = arr<BudgetItem>(d.budget).map((b) => ({
    id: str(b.id) || uid("bud"),
    category: str(b.category, "Other"),
    description: str(b.description),
    planned: Number(b.planned) || 0,
    actual: Number(b.actual) || 0,
    date: b.date || undefined,
  }));

  const stakeholders: Stakeholder[] = arr<Stakeholder>(d.stakeholders).map((s) => ({
    id: str(s.id) || uid("stk"),
    name: str(s.name),
    role: str(s.role),
    organization: str(s.organization),
    email: str(s.email),
    influence: s.influence === "low" || s.influence === "high" ? s.influence : "medium",
    interest: s.interest === "low" || s.interest === "high" ? s.interest : "medium",
    communication: str(s.communication),
  }));

  const comms: CommEntry[] = arr<CommEntry>(d.comms).map((c) => ({
    id: str(c.id) || uid("com"),
    date: str(c.date),
    type: ["email", "meeting", "call", "report", "other"].includes(c.type) ? c.type : "other",
    audience: str(c.audience),
    subject: str(c.subject, "Entry"),
    summary: str(c.summary),
    followUp: c.followUp || undefined,
  }));

  const givenConns = arr<ToolConnection>(d.connections);
  const connections: ToolConnection[] = TOOL_PROVIDERS.map((provider) => {
    const found = givenConns.find((c) => c && c.provider === provider);
    return found
      ? {
          id: str(found.id) || uid("con"),
          provider,
          status: found.status === "connected" || found.status === "pending" ? found.status : "not_connected",
          workspaceName: found.workspaceName,
          externalId: found.externalId,
          lastSync: found.lastSync,
          note: found.note,
        }
      : { id: uid("con"), provider, status: "not_connected", note: "Placeholder connection. Add API details later." };
  });

  const ws: Workspace = normalizeWorkspace({
    schemaVersion: 1,
    id: uid("ws"),
    name: str(p.name, "Imported project").slice(0, 120),
    client: str(p.client, "Client").slice(0, 120),
    brief: str(p.brief).slice(0, 4000),
    startDate: str(p.startDate) || new Date().toISOString().slice(0, 10),
    currency: str(p.currency, "USD").toUpperCase().slice(0, 3),
    createdAt: new Date().toISOString(),
    ownerId,
    methodology: str(p.methodology, "waterfall"),
    calendar: (p.calendar as ProjectCalendar) || undefined,
    team: arr<string>(p.team).filter((x) => typeof x === "string"),
    inputLanguage: (str(p.inputLanguage, "en") as Workspace["inputLanguage"]) || "en",
    outputLanguage: (str(p.outputLanguage, "en") as Workspace["outputLanguage"]) || "en",
    targetEndDate: str(p.targetEndDate) || undefined,
    scope: str(p.scope) || undefined,
    objectives: arr<string>(p.objectives),
    deliverables: arr<string>(p.deliverables),
    plannerMode: p.plannerMode === "ai" ? "ai" : "rules",
    baselineSetAt: str(p.baselineSetAt) || undefined,
    tasks,
    milestones,
    craid,
    budget,
    stakeholders,
    comms,
    connections,
  });

  // Dates always come from the engine
  const { workspace } = scheduleWorkspace(ws);
  return workspace;
}

/* ============================================================
 * CSV
 * ============================================================ */

function csvCell(v: string | number): string {
  const s = String(v ?? "");
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function csvRows(rows: (string | number)[][]): string {
  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

function depText(t: Task, tasks: Task[]): string {
  return t.dependencies
    .map((d) => {
      const w = tasks.find((x) => x.id === d.taskId)?.wbs || "?";
      const lag = d.lag ? (d.lag > 0 ? `+${d.lag}` : `${d.lag}`) : "";
      return `${w} ${d.type}${lag}`;
    })
    .join("; ");
}

function buildCsv(ws: Workspace, report: StatusReport, type: ExportType, L: Record<string, string>): string {
  const sched = workspaceSchedule(ws);
  if (type === "craid") {
    const rows: (string | number)[][] = [[L["WBS"] || "ID", L["Type"], L["Title"], L["Description"], L["Owner"], L["Probability"], L["Impact"], L["Status"], L["Due date"]]];
    ws.craid.forEach((c, i) => rows.push([i + 1, translateText(c.type, report.lang, "en"), c.title, c.description, c.owner, c.probability || "", c.impact || "", translateText(c.status === "mitigating" ? "Mitigating" : c.status === "closed" ? "Closed" : "Open", report.lang, "en"), c.dueDate || ""]));
    return csvRows(rows);
  }
  if (type === "report") {
    const rows: (string | number)[][] = [[L["Item"], L["Value"]]];
    rows.push([L["Project"], ws.name], [L["Client"], ws.client], [L["Report date"], report.reportingDate], [L["Health"], translateText(report.health === "on_track" ? "On track" : report.health === "at_risk" ? "At risk" : "Off track", report.lang, "en")]);
    rows.push([L["Overall progress %"], report.schedule.percentComplete], [L["Start"], report.schedule.start], [L["Projected finish"], report.schedule.projectedEnd]);
    rows.push([L["Baseline finish"], report.schedule.baselineFinish || "-"], [L["Finish variance (working days)"], report.schedule.finishVarianceDays]);
    rows.push([L["Tasks total"], report.schedule.tasksTotal], [L["Tasks complete"], report.schedule.tasksDone], [L["Tasks in progress"], report.schedule.tasksInProgress], [L["Tasks not started"], report.schedule.tasksNotStarted], [L["Critical tasks"], report.schedule.criticalTasks]);
    rows.push([`${L["Budget"]} - ${L["Planned"]} (${ws.currency})`, report.budget.planned], [`${L["Budget"]} - ${L["Actual"]} (${ws.currency})`, report.budget.actual], [`${L["Budget"]} - ${L["Remaining"]} (${ws.currency})`, report.budget.remaining], [`${L["Budget"]} - ${L["Spent"]} %`, report.budget.spentPct]);
    rows.push([L["Open risks"], report.craid.openRisks], [L["Open issues"], report.craid.openIssues], [L["Open dependencies"], report.craid.openDependencies], [L["Open constraints"], report.craid.openConstraints], [L["Open assumptions"], report.craid.openAssumptions]);
    report.highlights.forEach((h, i) => rows.push([`${L["Highlights"]} ${i + 1}`, h]));
    report.nextSteps.forEach((h, i) => rows.push([`${L["Next steps"]} ${i + 1}`, h]));
    return csvRows(rows);
  }
  // plan
  const rows: (string | number)[][] = [[L["WBS"], L["Phase"], L["Task"], L["Assignee"], L["Start"], L["Finish"], L["Days"], L["Dependencies"], L["Progress %"], L["Total float"], L["Critical"], L["Baseline start"], L["Baseline end"]]];
  for (const t of ws.tasks) {
    const s = sched.tasks[t.id];
    rows.push([t.wbs, t.phase, t.name, t.assignee, s?.start || t.start, s?.finish || t.finish, t.duration, depText(t, ws.tasks), t.progress, s?.totalFloat ?? 0, s?.critical ? "1" : "0", t.baselineStart || "", t.baselineFinish || ""]);
  }
  return csvRows(rows);
}

/* ============================================================
 * MS Project XML (MSPDI) - opens in Microsoft Project and Primavera P6
 * ============================================================ */

function esc(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const MSP_TYPE: Record<string, number> = { FF: 0, FS: 1, SF: 2, SS: 3 };

function isoDateTime(date: string, time: string): string {
  return `${date}T${time}`;
}

function durationIso(days: number): string {
  const minutes = Math.max(0, Math.round(days * 8 * 60));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `PT${h}H${m}M0S`;
}

function buildMsProjectXml(ws: Workspace, sched: ReturnType<typeof workspaceSchedule>, L: Record<string, string>): string {
  const cal = ws.calendar || { workingDays: [1, 2, 3, 4, 5], holidays: [] };
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  // MS Project week day types: 1 Sunday ... 7 Saturday; DayWorking 1 = working, 0 = non-working
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const working = cal.workingDays.includes(i % 7);
    return `      <WeekDay><DayType>${i + 1}</DayType><DayWorking>${working ? 1 : 0}</DayWorking>${working ? "<WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime><WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes>" : ""}</WeekDay>`;
  }).join("\n");
  const exceptions = cal.holidays
    .map(
      (h, i) =>
        `      <Exception><EnteredByOccurrences>0</EnteredByOccurrences><TimePeriod><FromDate>${isoDateTime(h, "00:00:00")}</FromDate><ToDate>${isoDateTime(h, "23:59:00")}</ToDate></TimePeriod><Occurrences>1</Occurrences><Name>Holiday</Name><Type>1</Type><DayWorking>0</DayWorking><ExceptionUid>${1000 + i}</ExceptionUid></Exception>`,
    )
    .join("\n");

  const assignees = Array.from(new Set(ws.tasks.map((t) => t.assignee).filter(Boolean)));
  const resUid = new Map(assignees.map((name, i) => [name, i + 1]));
  const uidOf = new Map(ws.tasks.map((t, i) => [t.id, i + 1]));

  let nextUid = ws.tasks.length + 1;
  const taskXml: string[] = [];
  taskXml.push(`    <Task><UID>0</UID><ID>0</ID><Name>${esc(ws.name)}</Name><Type>1</Type><IsNull>0</IsNull><WBS>0</WBS><OutlineNumber>0</OutlineNumber><OutlineLevel>0</OutlineLevel><Start>${isoDateTime(sched.projectStart, "08:00:00")}</Start><Finish>${isoDateTime(sched.projectFinish, "17:00:00")}</Finish><Duration>${durationIso(1)}</Duration><DurationFormat>7</DurationFormat><Summary>1</Summary><PercentComplete>0</PercentComplete></Task>`);

  const assignments: string[] = [];
  ws.tasks.forEach((t, i) => {
    const s = sched.tasks[t.id];
    const start = s?.start || t.start;
    const finish = s?.finish || t.finish;
    const preds = t.dependencies
      .filter((d) => uidOf.has(d.taskId))
      .map((d) => {
        const lagTenths = Math.round(d.lag * 8 * 60 * 10);
        return `<PredecessorLink><PredecessorUID>${uidOf.get(d.taskId)}</PredecessorUID><Type>${MSP_TYPE[d.type] ?? 1}</Type><CrossProject>0</CrossProject><LinkLag>${lagTenths}</LinkLag><LagFormat>7</LagFormat></PredecessorLink>`;
      })
      .join("");
    const notes = [L["Phase"] + ": " + t.phase, t.notes || "", t.deliverable ? L["Deliverable"] + ": " + t.deliverable : ""].filter(Boolean).join("\n");
    const baseline = t.baselineStart && t.baselineFinish ? `<Baseline><Number>0</Number><Interim>0</Interim><Start>${isoDateTime(t.baselineStart, "08:00:00")}</Start><Finish>${isoDateTime(t.baselineFinish, "17:00:00")}</Finish><Duration>${durationIso(t.duration)}</Duration><DurationFormat>7</DurationFormat></Baseline>` : "";
    taskXml.push(
      `    <Task><UID>${i + 1}</UID><ID>${i + 1}</ID><Name>${esc(t.name)}</Name><Type>1</Type><IsNull>0</IsNull><WBS>${esc(t.wbs || String(i + 1))}</WBS><OutlineNumber>${esc(t.wbs || String(i + 1))}</OutlineNumber><OutlineLevel>1</OutlineLevel><Start>${isoDateTime(start, "08:00:00")}</Start><Finish>${isoDateTime(finish, "17:00:00")}</Finish><Duration>${durationIso(t.duration)}</Duration><DurationFormat>7</DurationFormat><Work>PT0H0M0S</Work><Milestone>${t.duration === 0 ? 1 : 0}</Milestone><Summary>0</Summary><PercentComplete>${t.progress}</PercentComplete><Notes>${esc(notes)}</Notes><Critical>${s?.critical ? 1 : 0}</Critical><TotalSlack>${Math.round((s?.totalFloat || 0) * 8 * 60 * 10)}</TotalSlack><ConstraintType>0</ConstraintType>${baseline}${preds}</Task>`,
    );
    if (t.assignee && resUid.has(t.assignee)) {
      assignments.push(`    <Assignment><UID>${i + 1}</UID><TaskUID>${i + 1}</TaskUID><ResourceUID>${resUid.get(t.assignee)}</ResourceUID><PercentWorkComplete>${t.progress}</PercentWorkComplete><Units>1</Units><Start>${isoDateTime(start, "08:00:00")}</Start><Finish>${isoDateTime(finish, "17:00:00")}</Finish><Work>PT0H0M0S</Work></Assignment>`);
    }
    // Milestones linked to this task
    for (const m of ws.milestones.filter((x) => x.taskId === t.id)) {
      const muid = nextUid++;
      taskXml.push(
        `    <Task><UID>${muid}</UID><ID>${muid}</ID><Name>${esc(m.name)}</Name><Type>1</Type><IsNull>0</IsNull><WBS>${esc(`${t.wbs || i + 1}.M`)}</WBS><OutlineNumber>${esc(`${t.wbs || i + 1}.1`)}</OutlineNumber><OutlineLevel>2</OutlineLevel><Start>${isoDateTime(m.date, "17:00:00")}</Start><Finish>${isoDateTime(m.date, "17:00:00")}</Finish><Duration>PT0H0M0S</Duration><DurationFormat>7</DurationFormat><Milestone>1</Milestone><Summary>0</Summary><PercentComplete>${m.status === "done" ? 100 : 0}</PercentComplete><Critical>0</Critical><TotalSlack>0</TotalSlack><ConstraintType>0</ConstraintType><PredecessorLink><PredecessorUID>${i + 1}</PredecessorUID><Type>1</Type><CrossProject>0</CrossProject><LinkLag>0</LinkLag><LagFormat>7</LagFormat></PredecessorLink></Task>`,
      );
    }
  });

  const resources = assignees.map((name, i) => `    <Resource><UID>${i + 1}</UID><ID>${i + 1}</ID><Name>${esc(name)}</Name><Type>1</Type><MaxUnits>1</MaxUnits><StandardRate>0</StandardRate><OvertimeRate>0</OvertimeRate><CostPerUse>0</CostPerUse></Resource>`).join("\n");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Project xmlns="http://schemas.microsoft.com/project">
  <SaveVersion>14</SaveVersion>
  <Name>${esc(ws.name)}</Name>
  <Title>${esc(ws.name)}</Title>
  <Subject>${esc(ws.brief.slice(0, 250))}</Subject>
  <Author>ClearPath AI Project Planner</Author>
  <CreationDate>${new Date().toISOString().slice(0, 19)}</CreationDate>
  <ScheduleFromStart>1</ScheduleFromStart>
  <StartDate>${isoDateTime(sched.projectStart, "08:00:00")}</StartDate>
  <FinishDate>${isoDateTime(sched.projectFinish, "17:00:00")}</FinishDate>
  <CurrencyDigits>2</CurrencyDigits>
  <CurrencySymbol>${esc(ws.currency)}</CurrencySymbol>
  <CurrencyCode>${esc(ws.currency)}</CurrencyCode>
  <MinutesPerDay>480</MinutesPerDay>
  <MinutesPerWeek>${480 * Math.max(1, cal.workingDays.length)}</MinutesPerWeek>
  <DaysPerMonth>20</DaysPerMonth>
  <DefaultStartTime>08:00:00</DefaultStartTime>
  <DefaultFinishTime>17:00:00</DefaultFinishTime>
  <DefaultTaskType>1</DefaultTaskType>
  <NewTasksAreManual>0</NewTasksAreManual>
  <Calendars>
    <Calendar>
      <UID>1</UID>
      <Name>ClearPath project calendar</Name>
      <IsBaseCalendar>1</IsBaseCalendar>
      <BaseCalendarUID>-1</BaseCalendarUID>
      <WeekDays>
${weekDays}
      </WeekDays>
${exceptions ? `      <Exceptions>\n${exceptions}\n      </Exceptions>` : ""}
    </Calendar>
  </Calendars>
  <Tasks>
${taskXml.join("\n")}
  </Tasks>
  <Resources>
${resources}
  </Resources>
  <Assignments>
${assignments.join("\n")}
  </Assignments>
</Project>
`;
}

/* ============================================================
 * XLSX
 * ============================================================ */

async function buildXlsx(ws: Workspace, report: StatusReport, type: ExportType, L: Record<string, string>): Promise<Buffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "ClearPath AI Project Planner";
  wb.created = new Date();
  const sched = workspaceSchedule(ws);

  const styleHeader = (row: import("exceljs").Row) => {
    row.font = { bold: true, color: { argb: "FFFFFFFF" } };
    row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B6F56" } };
  };
  const addSheet = (name: string, headers: string[], rows: (string | number)[][], widths?: number[]) => {
    const sh = wb.addWorksheet(name);
    sh.columns = headers.map((h, i) => ({ header: h, key: `c${i}`, width: widths?.[i] || Math.max(14, h.length + 4) }));
    styleHeader(sh.getRow(1));
    rows.forEach((r) => sh.addRow(r));
    sh.views = [{ state: "frozen", ySplit: 1 }];
    return sh;
  };

  if (type === "craid") {
    addSheet(
      "CRAID",
      [L["Type"], L["Title"], L["Description"], L["Owner"], L["Probability"], L["Impact"], L["Status"], L["Due date"]],
      ws.craid.map((c) => [
        translateText(c.type, report.lang, "en"),
        c.title,
        c.description,
        c.owner,
        c.probability ? translateText(c.probability === "low" ? "Low" : c.probability === "high" ? "High" : "Medium", report.lang, "en") : "",
        c.impact ? translateText(c.impact === "low" ? "Low" : c.impact === "high" ? "High" : "Medium", report.lang, "en") : "",
        translateText(c.status === "mitigating" ? "Mitigating" : c.status === "closed" ? "Closed" : "Open", report.lang, "en"),
        c.dueDate || "",
      ]),
      [14, 32, 60, 22, 12, 10, 12, 12],
    );
  } else {
    addSheet(
      L["Work breakdown structure and tasks"],
      [L["WBS"], L["Phase"], L["Task"], L["Assignee"], L["Start"], L["Finish"], L["Days"], L["Dependencies"], L["Progress %"], L["Total float"], L["Critical"], L["Baseline start"], L["Baseline end"]],
      ws.tasks.map((t) => {
        const s = sched.tasks[t.id];
        const crit = translateText("Critical", report.lang, "en");
        return [
          t.wbs,
          t.phase,
          t.name,
          t.assignee,
          s?.start || t.start,
          s?.finish || t.finish,
          t.duration,
          depText(t, ws.tasks),
          t.progress,
          s?.totalFloat ?? 0,
          s?.critical ? crit : "",
          t.baselineStart || "",
          t.baselineFinish || "",
        ];
      }),
      [8, 16, 44, 22, 12, 12, 8, 20, 11, 10, 10, 12, 12],
    );
    addSheet(
      L["Milestones"],
      [L["Milestone"], L["Date"], L["Status"]],
      ws.milestones.map((m) => [m.name, m.date, m.status === "at_risk" ? translateText("At risk", report.lang, "en") : m.status === "done" ? translateText("Done", report.lang, "en") : translateText("Planned", report.lang, "en")]),
      [34, 14, 12],
    );
    addSheet(
      L["Budget"],
      [L["Category"], L["Description"], L["Planned"], L["Actual"], L["Remaining"], L["Date"]],
      ws.budget.map((b) => [translateText(b.category, report.lang, "en"), b.description, b.planned, b.actual, b.planned - b.actual, b.date || ""]),
      [18, 48, 12, 12, 12, 12],
    );
  }

  if (type === "report" || type === "plan") {
    addSheet(
      L["Status report"],
      [L["Item"], L["Value"]],
      [
        [L["Project"], ws.name],
        [L["Client"], ws.client],
        [L["Report date"], report.reportingDate],
        [L["Health"], translateText(report.health === "on_track" ? "On track" : report.health === "at_risk" ? "At risk" : "Off track", report.lang, "en")],
        [L["Overall progress %"], report.schedule.percentComplete],
        [L["Tasks total"], report.schedule.tasksTotal],
        [L["Tasks complete"], report.schedule.tasksDone],
        [L["Tasks in progress"], report.schedule.tasksInProgress],
        [L["Tasks not started"], report.schedule.tasksNotStarted],
        [L["Critical tasks"], report.schedule.criticalTasks],
        [L["Start"], report.schedule.start],
        [L["Projected finish"], report.schedule.projectedEnd],
        [L["Baseline finish"], report.schedule.baselineFinish || "-"],
        [L["Finish variance (working days)"], report.schedule.finishVarianceDays],
        [`${L["Budget"]} - ${L["Planned"]} (${ws.currency})`, report.budget.planned],
        [`${L["Budget"]} - ${L["Actual"]} (${ws.currency})`, report.budget.actual],
        [`${L["Budget"]} - ${L["Remaining"]} (${ws.currency})`, report.budget.remaining],
        [`${L["Budget"]} - ${L["Spent"]} %`, report.budget.spentPct],
        [L["Open risks"], report.craid.openRisks],
        [L["Open issues"], report.craid.openIssues],
        [L["Open dependencies"], report.craid.openDependencies],
        [L["Communications logged"], report.comms.total],
        ...report.highlights.map((h, i) => [`${L["Highlights"]} ${i + 1}`, h] as [string, string]),
        ...report.nextSteps.map((n, i) => [`${L["Next steps"]} ${i + 1}`, n] as [string, string]),
      ],
      [48, 90],
    );
  }

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

/* ============================================================
 * DOCX
 * ============================================================ */

async function buildDocx(ws: Workspace, report: StatusReport, type: ExportType, L: Record<string, string>): Promise<Buffer> {
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType } = await import("docx");
  const sched = workspaceSchedule(ws);
  const lang = report.lang;

  const cell = (text: string, bold = false) =>
    new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: String(text ?? ""), bold, size: 18 })] })] });
  const table = (headers: string[], rows: string[][]) =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [new TableRow({ tableHeader: true, children: headers.map((h) => cell(h, true)) }), ...rows.map((r) => new TableRow({ children: r.map((v) => cell(v)) }))],
    });
  const title = (text: string) => new Paragraph({ text, heading: HeadingLevel.TITLE });
  const h = (text: string) => new Paragraph({ text, heading: HeadingLevel.HEADING_1, spacing: { before: 240, after: 120 } });
  const p = (text: string) => new Paragraph({ text, spacing: { after: 80 } });
  const children: (InstanceType<typeof Paragraph> | InstanceType<typeof Table>)[] = [];

  const docTitle = type === "report" ? translateText("Status report", lang, "en") : type === "craid" ? translateText("CRAID log", lang, "en") : translateText("Project plan", lang, "en");
  children.push(title(`${ws.name} - ${docTitle}`));
  children.push(p(translateText("Generated by ClearPath AI Project Planner on {date}.", lang, "en").replace("{date}", report.generatedAt)));

  if (type === "report") {
    children.push(p(`${L["Health"]}: ${translateText(report.health === "on_track" ? "On track" : report.health === "at_risk" ? "At risk" : "Off track", lang, "en")}. ${L["Overall progress %"]}: ${report.schedule.percentComplete}%.`));
    children.push(h(L["Executive summary"]));
    report.highlights.forEach((line) => children.push(p(`- ${line}`)));
    children.push(h(L["Schedule"]));
    children.push(p(`${L["Start"]}: ${report.schedule.start}. ${L["Projected finish"]}: ${report.schedule.projectedEnd}. ${L["Baseline finish"]}: ${report.schedule.baselineFinish || "-"}. ${L["Finish variance (working days)"]}: ${report.schedule.finishVarianceDays}.`));
    children.push(h(L["Milestones"]));
    children.push(table([L["Milestone"], L["Date"], L["Status"]], report.milestones.map((m) => [m.name, m.date, m.statusLabel])));
    children.push(h(L["Budget"]));
    children.push(table([L["Category"], L["Planned"], L["Actual"]], [...report.budget.byCategory.map((c) => [c.category, String(c.planned), String(c.actual)]), [L["Total"], String(report.budget.planned), String(report.budget.actual)]]));
    children.push(p(`${L["Remaining"]}: ${report.budget.remaining} ${ws.currency} (${L["Spent"]}: ${report.budget.spentPct}%).`));
    children.push(h(L["CRAID summary"]));
    children.push(p(`${L["Open risks"]}: ${report.craid.openRisks}. ${L["Open issues"]}: ${report.craid.openIssues}. ${L["Open dependencies"]}: ${report.craid.openDependencies}. ${L["Open constraints"]}: ${report.craid.openConstraints}. ${L["Open assumptions"]}: ${report.craid.openAssumptions}.`));
    children.push(h(L["Next steps"]));
    report.nextSteps.forEach((line) => children.push(p(`- ${line}`)));
  } else if (type === "craid") {
    children.push(table([L["Type"], L["Title"], L["Description"], L["Owner"], L["Status"], L["Due date"]], ws.craid.map((c) => [translateText(c.type, lang, "en"), c.title, c.description, c.owner, translateText(c.status === "mitigating" ? "Mitigating" : c.status === "closed" ? "Closed" : "Open", lang, "en"), c.dueDate || ""])));
  } else {
    children.push(h(L["Project brief"]));
    children.push(p(ws.brief || "-"));
    if (ws.scope) {
      children.push(h(L["Scope"] || "Scope"));
      children.push(p(ws.scope));
    }
    if (ws.objectives?.length) {
      children.push(h("Objectives"));
      ws.objectives.forEach((o) => children.push(p(`- ${o}`)));
    }
    children.push(h(L["Work breakdown structure and tasks"]));
    children.push(
      table(
        [L["WBS"], L["Phase"], L["Task"], L["Assignee"], L["Start"], L["Finish"], L["Days"], L["Progress %"], L["Total float"], L["Critical"]],
        ws.tasks.map((t) => {
          const s = sched.tasks[t.id];
          return [t.wbs, t.phase, t.name, t.assignee, s?.start || t.start, s?.finish || t.finish, String(t.duration), String(t.progress), String(s?.totalFloat ?? 0), s?.critical ? "✓" : ""];
        }),
      ),
    );
    children.push(h(L["Milestones"]));
    children.push(table([L["Milestone"], L["Date"], L["Status"]], ws.milestones.map((m) => [m.name, m.date, m.status === "at_risk" ? translateText("At risk", lang, "en") : m.status === "done" ? translateText("Done", lang, "en") : translateText("Planned", lang, "en")])));
    children.push(h(L["Budget"]));
    children.push(table([L["Category"], L["Description"], L["Planned"], L["Actual"]], ws.budget.map((b) => [translateText(b.category, lang, "en"), b.description, String(b.planned), String(b.actual)])));
    children.push(h(L["Stakeholders"]));
    children.push(table([L["Role"], L["Organization"], L["Influence"], L["Interest"], L["Communication plan"]], ws.stakeholders.map((s) => [s.role, s.organization, s.influence, s.interest, s.communication])));
  }

  const doc = new Document({ creator: "ClearPath AI Project Planner", sections: [{ properties: {}, children }] });
  const buf = await Packer.toBuffer(doc);
  return Buffer.from(buf);
}

/* ============================================================
 * PDF (pdf-lib, standard fonts, no external font files)
 * ============================================================ */

const WIN_ANSI_EXTRA = new Set(["€", "‚", "ƒ", "„", "…", "†", "‡", "ˆ", "‰", "Š", "‹", "Œ", "Ž", "‘", "’", "“", "”", "•", "–", "—", "˜", "™", "š", "›", "œ", "ž", "Ÿ"]);

function pdfSafe(s: string): string {
  return String(s ?? "")
    .replace(/œ/g, "oe")
    .replace(/Œ/g, "OE")
    .replace(/→/g, "->")
    .replace(/[◆◇]/g, "*")
    .replace(/[✓✔]/g, "v")
    .replace(/[−]/g, "-")
    .split("")
    .map((ch) => {
      const code = ch.codePointAt(0) || 0;
      if (ch === "\n" || ch === "\t") return " ";
      if (code >= 32 && code <= 126) return ch;
      if (code >= 160 && code <= 255) return ch;
      if (WIN_ANSI_EXTRA.has(ch)) return ch;
      return "";
    })
    .join("");
}

async function buildPdf(ws: Workspace, report: StatusReport, type: ExportType, sched: ReturnType<typeof workspaceSchedule>, L: Record<string, string>): Promise<Buffer> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle(`${ws.name} - ${type}`);
  doc.setAuthor("ClearPath AI Project Planner");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 841.89;
  const H = 595.28;
  const margin = 30;
  const brand = rgb(0.043, 0.435, 0.337);
  const dark = rgb(0.1, 0.12, 0.16);
  const grey = rgb(0.45, 0.5, 0.55);
  const light = rgb(0.93, 0.95, 0.96);
  const red = rgb(0.78, 0.2, 0.2);

  const clean = (s: string) => pdfSafe(s);
  const widthOf = (s: string, f = font, size = 8) => {
    try {
      return f.widthOfTextAtSize(clean(s), size);
    } catch {
      return clean(s).length * size * 0.5;
    }
  };
  const fit = (s: string, maxW: number, f = font, size = 8): string => {
    let t = clean(s);
    if (widthOf(t, f, size) <= maxW) return t;
    while (t.length > 1 && widthOf(t + "...", f, size) > maxW) t = t.slice(0, -1);
    return t + "...";
  };
  const wrap = (s: string, maxW: number, f = font, size = 8): string[] => {
    const words = clean(s).split(/\s+/);
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (widthOf(test, f, size) > maxW && cur) {
        lines.push(cur);
        cur = w;
      } else cur = test;
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [""];
  };

  let page = doc.addPage([W, H]);
  let y = H - margin;
  const newPage = () => {
    page = doc.addPage([W, H]);
    y = H - margin;
  };
  const text = (s: string, x: number, yy: number, opts: { size?: number; f?: typeof font; color?: typeof dark } = {}) => {
    const size = opts.size ?? 8;
    page.drawText(clean(s).slice(0, 400), { x, y: H - yy, size, font: opts.f ?? font, color: opts.color ?? dark });
  };
  const rightText = (s: string, xRight: number, yy: number, opts: { size?: number; f?: typeof font; color?: typeof dark } = {}) => {
    const size = opts.size ?? 8;
    text(s, xRight - widthOf(s, opts.f ?? font, size), yy, opts);
  };
  const rect = (x: number, yy: number, w: number, h: number, color: typeof light) => {
    page.drawRectangle({ x, y: H - yy - h, width: Math.max(0, w), height: h, color });
  };
  const header = (title: string) => {
    rect(margin, 18, W - margin * 2, 26, brand);
    text(title, margin + 8, 35, { size: 13, f: bold, color: rgb(1, 1, 1) });
    text(translateText("Generated by ClearPath AI Project Planner on {date}.", report.lang, "en").replace("{date}", report.generatedAt), margin + 8, 47, { size: 7, color: grey });
    page.drawText("", { x: 0, y: 0 });
    text("ClearPath", W - margin - 62, 35, { size: 10, f: bold, color: rgb(1, 1, 1) });
  };
  const pageNo = (n: number) => {
    text(String(n), W - margin - 10, H - 14, { size: 7, color: grey });
  };

  let pageNum = 1;
  if (type === "report") {
    header(`${ws.name} - ${translateText("Weekly Status Report", report.lang, "en")}`);
    y = 72;
    text(`${L["Client"]}: ${ws.client}   |   ${L["Report date"]}: ${report.reportingDate}   |   ${L["Health"]}: ${translateText(report.health === "on_track" ? "On track" : report.health === "at_risk" ? "At risk" : "Off track", report.lang, "en")}`, margin, y, { size: 9, f: bold, color: brand });
    y += 20;
    // KPI boxes
    const boxes: [string, string][] = [
      [L["Overall progress %"], `${report.schedule.percentComplete}%`],
      [L["Projected finish"], report.schedule.projectedEnd],
      [L["Baseline finish"], report.schedule.baselineFinish || "-"],
      [L["Finish variance (working days)"], String(report.schedule.finishVarianceDays)],
      [L["Open risks"], String(report.craid.openRisks)],
      [L["Open issues"], String(report.craid.openIssues)],
    ];
    const bw = (W - margin * 2 - 5 * 8) / 6;
    boxes.forEach(([k, v], i) => {
      const bx = margin + i * (bw + 8);
      rect(bx, y, bw, 38, light);
      text(fit(k, bw - 8, font, 6.5), bx + 5, y + 12, { size: 6.5, color: grey });
      text(fit(v, bw - 8, bold, 11), bx + 5, y + 30, { size: 11, f: bold, color: brand });
    });
    y += 56;
    text(L["Executive summary"], margin, y, { size: 11, f: bold, color: brand });
    y += 14;
    for (const line of report.highlights) {
      for (const l of wrap(`- ${line}`, W - margin * 2 - 10, font, 8.5)) {
        if (y > H - 46) { pageNo(pageNum++); newPage(); header(`${ws.name} - ${translateText("Weekly Status Report", report.lang, "en")}`); y = 72; }
        text(l, margin + 4, y, { size: 8.5 });
        y += 12;
      }
    }
    y += 6;
    if (y > H - 160) { pageNo(pageNum++); newPage(); header(`${ws.name} - ${translateText("Weekly Status Report", report.lang, "en")}`); y = 72; }
    text(L["Next steps"], margin, y, { size: 11, f: bold, color: brand });
    y += 14;
    for (const line of report.nextSteps) {
      for (const l of wrap(`- ${line}`, W - margin * 2 - 10, font, 8.5)) {
        if (y > H - 56) { pageNo(pageNum++); newPage(); header(`${ws.name} - ${translateText("Weekly Status Report", report.lang, "en")}`); y = 72; }
        text(l, margin + 4, y, { size: 8.5 });
        y += 12;
      }
    }
    y += 10;
    if (y > H - 130) { pageNo(pageNum++); newPage(); header(`${ws.name} - ${translateText("Weekly Status Report", report.lang, "en")}`); y = 72; }
    // Milestones
    text(L["Milestones"], margin, y, { size: 11, f: bold, color: brand });
    y += 14;
    for (const m of report.milestones) {
      if (y > H - 40) { pageNo(pageNum++); newPage(); header(`${ws.name} - ${translateText("Weekly Status Report", report.lang, "en")}`); y = 72; }
      text("*", margin + 4, y, { size: 8, f: bold, color: brand });
      text(fit(m.name, 380, font, 8), margin + 14, y, { size: 8 });
      rightText(m.date, margin + 480, y, { size: 8, color: grey });
      text(m.statusLabel, margin + 500, y, { size: 8, color: m.status === "at_risk" ? red : grey });
      y += 12;
    }
    y += 8;
    // Budget table
    if (y > H - 70) { pageNo(pageNum++); newPage(); header(`${ws.name} - ${translateText("Weekly Status Report", report.lang, "en")}`); y = 72; }
    text(`${L["Budget"]} (${ws.currency})`, margin, y, { size: 11, f: bold, color: brand });
    y += 12;
    const cols = [margin, margin + 200, margin + 330, margin + 440, margin + 540];
    text(L["Category"], cols[0], y, { size: 7.5, f: bold, color: grey });
    rightText(L["Planned"], cols[2], y, { size: 7.5, f: bold, color: grey });
    rightText(L["Actual"], cols[3], y, { size: 7.5, f: bold, color: grey });
    rightText(L["Remaining"], cols[4], y, { size: 7.5, f: bold, color: grey });
    y += 12;
    for (const c of [...report.budget.byCategory, { category: L["Total"], planned: report.budget.planned, actual: report.budget.actual }]) {
      if (y > H - 32) { pageNo(pageNum++); newPage(); header(`${ws.name} - ${translateText("Weekly Status Report", report.lang, "en")}`); y = 72; }
      const isTotal = c.category === L["Total"];
      text(fit(c.category, 190, isTotal ? bold : font, 8), cols[0], y, { size: 8, f: isTotal ? bold : font });
      rightText(c.planned.toLocaleString(), cols[2], y, { size: 8 });
      rightText(c.actual.toLocaleString(), cols[3], y, { size: 8 });
      rightText((c.planned - c.actual).toLocaleString(), cols[4], y, { size: 8, color: c.planned - c.actual < 0 ? red : dark });
      y += 12;
    }
    pageNo(pageNum);
    return Buffer.from(await doc.save());
  }

  if (type === "craid") {
    header(`${ws.name} - ${translateText("CRAID log", report.lang, "en")}`);
    y = 70;
    const cx = [margin, margin + 60, margin + 250, margin + 560, margin + 630, margin + 720];
    const drawHead = () => {
      rect(margin, y - 4, W - margin * 2, 16, light);
      text(L["Type"], cx[0], y + 7, { size: 7.5, f: bold, color: grey });
      text(L["Title"], cx[1], y + 7, { size: 7.5, f: bold, color: grey });
      text(L["Description"], cx[2], y + 7, { size: 7.5, f: bold, color: grey });
      text(L["Owner"], cx[3], y + 7, { size: 7.5, f: bold, color: grey });
      text(L["Status"], cx[4], y + 7, { size: 7.5, f: bold, color: grey });
      text(L["Due date"], cx[5], y + 7, { size: 7.5, f: bold, color: grey });
      y += 20;
    };
    drawHead();
    for (const c of ws.craid) {
      const titleLines = wrap(c.title, 170, bold, 7.5);
      const descLines = wrap(c.description, 295, font, 7);
      const rows = Math.max(titleLines.length, descLines.length, 1);
      const hgt = rows * 10 + 8;
      if (y + hgt > H - 40) { pageNo(pageNum++); newPage(); header(`${ws.name} - ${translateText("CRAID log", report.lang, "en")}`); y = 70; drawHead(); }
      text(translateText(c.type, report.lang, "en"), cx[0], y + 6, { size: 7.5, color: brand, f: bold });
      titleLines.forEach((l, i) => text(l, cx[1], y + 6 + i * 10, { size: 7.5, f: bold }));
      descLines.forEach((l, i) => text(l, cx[2], y + 6 + i * 10, { size: 7 }));
      text(fit(c.owner, 64, font, 7), cx[3], y + 6, { size: 7 });
      text(translateText(c.status === "mitigating" ? "Mitigating" : c.status === "closed" ? "Closed" : "Open", report.lang, "en"), cx[4], y + 6, { size: 7, color: grey });
      text(c.dueDate || "-", cx[5], y + 6, { size: 7, color: grey });
      page.drawLine({ start: { x: margin, y: H - (y + hgt - 2) }, end: { x: W - margin, y: H - (y + hgt - 2) }, thickness: 0.4, color: light });
      y += hgt;
    }
    pageNo(pageNum);
    return Buffer.from(await doc.save());
  }

  // ---------- Plan PDF with Gantt ----------
  const title = `${ws.name} - ${translateText("Project plan", report.lang, "en")}`;
  header(title);
  y = 68;
  text(`${L["Client"]}: ${ws.client}   |   ${L["Start"]}: ${sched.projectStart}   |   ${L["Finish"]}: ${sched.projectFinish}   |   ${L["Methodology"]}: ${translateText(String(ws.methodology || "waterfall"), report.lang, "en")}`, margin, y, { size: 8, color: grey });
  y += 16;
  const day = 86400000;
  const toT = (iso: string) => new Date(`${iso}T00:00:00Z`).getTime();
  let minT = toT(sched.projectStart);
  let maxT = toT(sched.projectFinish);
  for (const t of ws.tasks) {
    const s = sched.tasks[t.id];
    if (s) {
      minT = Math.min(minT, toT(s.start));
      maxT = Math.max(maxT, toT(s.finish));
    }
  }
  for (const m of ws.milestones) {
    const t = toT(m.date);
    if (Number.isFinite(t)) {
      minT = Math.min(minT, t);
      maxT = Math.max(maxT, t);
    }
  }
  const totalDays = Math.max(1, Math.round((maxT - minT) / day) + 1);
  const ganttX = 500;
  const ganttW = W - margin - ganttX;
  const pxPerDay = ganttW / totalDays;

  const colX = { wbs: margin, task: margin + 26, start: 300, finish: 350, days: 398, float: 428, prog: 458 };
  const drawTableHead = () => {
    rect(margin - 4, y - 4, W - margin * 2 + 8, 15, light);
    text(L["WBS"], colX.wbs, y + 6, { size: 7, f: bold, color: grey });
    text(L["Task"], colX.task, y + 6, { size: 7, f: bold, color: grey });
    text(L["Start"], colX.start, y + 6, { size: 7, f: bold, color: grey });
    text(L["Finish"], colX.finish, y + 6, { size: 7, f: bold, color: grey });
    text(L["Days"], colX.days, y + 6, { size: 7, f: bold, color: grey });
    text(L["Total float"], colX.float, y + 6, { size: 7, f: bold, color: grey });
    // Gantt header: month/week labels every ~7 days
    const stepDays = totalDays > 120 ? 30 : totalDays > 45 ? 14 : 7;
    for (let d = 0; d < totalDays; d += stepDays) {
      const x = ganttX + d * pxPerDay;
      page.drawLine({ start: { x, y: H - y + 10 }, end: { x, y: H - (H - 40) }, thickness: 0.3, color: light });
      text(`+${d}d`, x + 1, y + 6, { size: 5.5, color: grey });
    }
    // Weekend shading for short projects
    if (totalDays <= 90) {
      for (let d = 0; d < totalDays; d++) {
        const dt = new Date(minT + d * day);
        const wd = dt.getUTCDay();
        const iso = dt.toISOString().slice(0, 10);
        const isHol = (ws.calendar?.holidays || []).includes(iso);
        const working = (ws.calendar?.workingDays || [1, 2, 3, 4, 5]).includes(wd) && !isHol;
        if (!working) {
          page.drawRectangle({ x: ganttX + d * pxPerDay, y: H - (H - 40), width: pxPerDay, height: H - 40 - y + 2, color: rgb(0.97, 0.97, 0.97) });
        }
      }
    }
    y += 18;
  };
  text(`${L["Project brief"]}: ${fit(ws.brief, W - margin * 2 - 70, font, 8)}`, margin, y, { size: 8, color: grey });
  y += 14;
  drawTableHead();

  const barH = 7;
  for (let i = 0; i < ws.tasks.length; i++) {
    const t = ws.tasks[i];
    const s = sched.tasks[t.id];
    if (y > H - 42) {
      pageNo(pageNum++);
      newPage();
      header(title);
      y = 62;
      drawTableHead();
    }
    const rowY = y;
    if (t.id === "pre") continue;
    if (s?.critical) rect(margin - 4, rowY - 8, 420, 13, rgb(1, 0.965, 0.965));
    text(t.wbs, colX.wbs, rowY, { size: 6.5, color: grey, f: bold });
    text(fit(t.name, 195, font, 7), colX.task, rowY, { size: 7, f: s?.critical ? bold : font });
    text(s?.start || t.start, colX.start, rowY, { size: 6.5, color: grey });
    text(s?.finish || t.finish, colX.finish, rowY, { size: 6.5, color: grey });
    text(String(t.duration), colX.days, rowY, { size: 6.5, color: grey });
    text(String(s?.totalFloat ?? 0), colX.float, rowY, { size: 6.5, color: s?.critical ? red : grey });
    // Progress
    rect(colX.prog, rowY - 5, 30, 4, light);
    rect(colX.prog, rowY - 5, (30 * Math.max(0, Math.min(100, t.progress))) / 100, 4, brand);
    // Gantt bar
    if (s) {
      const sx = ganttX + ((toT(s.start) - minT) / day) * pxPerDay;
      const ex = ganttX + (((toT(s.finish) - minT) / day) + 1) * pxPerDay;
      const bwBar = Math.max(2, ex - sx);
      // baseline bar (thin, under)
      if (t.baselineStart && t.baselineFinish) {
        const bsx = ganttX + ((toT(t.baselineStart) - minT) / day) * pxPerDay;
        const bex = ganttX + (((toT(t.baselineFinish) - minT) / day) + 1) * pxPerDay;
        rect(bsx, rowY + 1, Math.max(1, bex - bsx), 1.2, rgb(0.75, 0.78, 0.8));
      }
      rect(sx, rowY - barH + 1, bwBar, barH, s.critical ? rgb(0.75, 0.22, 0.22) : rgb(0.12, 0.55, 0.45));
      const doneW = (bwBar * Math.max(0, Math.min(100, t.progress))) / 100;
      if (doneW > 0.5) rect(sx, rowY - barH + 1, doneW, barH, s.critical ? rgb(0.55, 0.1, 0.1) : brand);
    }
    // Milestone diamonds on this row
    for (const m of ws.milestones.filter((x) => x.taskId === t.id)) {
      const mx = ganttX + ((toT(m.date) - minT) / day) * pxPerDay + pxPerDay / 2;
      const my = H - (rowY - 3);
      page.drawSvgPath("M 0 -4 L 4 0 L 0 4 L -4 0 Z", { x: mx, y: my, color: rgb(0.85, 0.55, 0.05), borderWidth: 0 });
    }
    y += 13;
  }

  // Milestones without a linked task
  const freeMilestones = ws.milestones.filter((m) => !m.taskId || !ws.tasks.some((t) => t.id === m.taskId));
  if (freeMilestones.length) {
    if (y > H - 60) { pageNo(pageNum++); newPage(); header(title); y = 62; }
    text(L["Milestones"], margin, y + 8, { size: 9, f: bold, color: brand });
    y += 18;
    for (const m of freeMilestones) {
      if (y > H - 40) { pageNo(pageNum++); newPage(); header(title); y = 62; }
      const mx = ganttX + ((toT(m.date) - minT) / day) * pxPerDay + pxPerDay / 2;
      const my = H - (y - 3);
      page.drawSvgPath("M 0 -4 L 4 0 L 0 4 L -4 0 Z", { x: mx, y: my, color: rgb(0.85, 0.55, 0.05), borderWidth: 0 });
      text(`* ${fit(m.name, 260, font, 7.5)}`, colX.wbs, y, { size: 7.5 });
      text(m.date, colX.finish, y, { size: 6.5, color: grey });
      y += 12;
    }
  }

  // Legend + critical path
  if (y > H - 70) { pageNo(pageNum++); newPage(); header(title); y = 62; }
  y += 8;
  rect(margin, y - 6, 14, 6, rgb(0.12, 0.55, 0.45));
  text(translateText("Total float", report.lang, "en") + " > 0", margin + 18, y, { size: 7, color: grey });
  rect(margin + 110, y - 6, 14, 6, rgb(0.75, 0.22, 0.22));
  text(L["Critical"] + ` (${L["Critical path"]}: ${sched.criticalPath.length})`, margin + 128, y, { size: 7, color: grey });
  rect(margin + 300, y - 6, 14, 3, rgb(0.75, 0.78, 0.8));
  text(L["Baseline"], margin + 318, y, { size: 7, color: grey });
  const cpWbs = sched.criticalPath.map((id) => ws.tasks.find((t) => t.id === id)?.wbs || "?").join(" -> ");
  y += 14;
  for (const l of wrap(`${L["Critical path"]}: ${cpWbs}`, W - margin * 2, font, 7.5)) {
    if (y > H - 32) { pageNo(pageNum++); newPage(); header(title); y = 62; }
    text(l, margin, y, { size: 7.5, color: grey });
    y += 11;
  }
  pageNo(pageNum);
  return Buffer.from(await doc.save());
}

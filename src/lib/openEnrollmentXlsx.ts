/** Build the Open Enrollment Excel workbook (server only). */
import { formatLongDate, OPEN_ENROLLMENT_BENEFITS, openEnrollmentReadiness, type OpenEnrollmentPlan } from "./openEnrollment";

/**
 * Four tabs: Open Enrollment Timeline, Task Tracker, Communications, Readiness.
 * Dates are the calculated dates from the plan. Nothing is recalculated here.
 */
export async function buildOpenEnrollmentXlsx(plan: OpenEnrollmentPlan, todayIso: string = new Date().toISOString().slice(0, 10)): Promise<Buffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "ClearPath Project & Benefits Solutions";
  wb.title = plan.projectName;
  wb.created = new Date();

  const styleHeader = (row: import("exceljs").Row) => {
    row.font = { bold: true, color: { argb: "FFFFFFFF" } };
    row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B6F56" } };
    row.alignment = { vertical: "middle" };
  };

  const addSheet = (name: string, headers: string[], rows: (string | number)[][], widths: number[], wrapColumns: number[] = []) => {
    const sh = wb.addWorksheet(name);
    sh.columns = headers.map((h, i) => ({ header: h, key: `c${i}`, width: widths[i] || Math.max(14, h.length + 4) }));
    styleHeader(sh.getRow(1));
    rows.forEach((r) => sh.addRow(r));
    sh.views = [{ state: "frozen", ySplit: 1 }];
    sh.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
    for (const col of wrapColumns) {
      sh.getColumn(col).alignment = { wrapText: true, vertical: "top" };
    }
    return sh;
  };

  // 1. Open Enrollment Timeline
  addSheet(
    "Open Enrollment Timeline",
    ["#", "Milestone", "Date", "Task ID"],
    plan.milestones.map((m, i) => [i + 1, m.name, m.date, m.taskId || ""]),
    [6, 52, 14, 20],
    [2],
  );

  // 2. Task Tracker
  addSheet(
    "Task Tracker",
    ["WBS", "Task ID", "Phase", "Task", "Owner", "Start", "Due", "Days", "Dependencies", "Status"],
    plan.tasks.map((t) => [t.wbs, t.id, t.phase, t.name, t.owner, t.start, t.due, t.duration, t.dependencies.length ? t.dependencies.join(", ") : "None", t.status]),
    [7, 20, 16, 56, 22, 12, 12, 7, 34, 13],
    [4, 9],
  );

  // 3. Communications
  addSheet(
    "Communications",
    ["#", "Send date", "Audience", "Channel", "Subject"],
    plan.comms.map((c, i) => [i + 1, c.sendDate, c.audience, c.channel, c.subject]),
    [6, 13, 20, 24, 64],
    [5],
  );

  // 4. Readiness
  const input = plan.input;
  const readiness = openEnrollmentReadiness(plan, todayIso);
  const benefits = OPEN_ENROLLMENT_BENEFITS.filter((b) => input.benefits.includes(b.id)).map((b) => b.label);
  const rows: (string | number)[][] = [
    ["Project", plan.projectName],
    ["Company", plan.companyLabel],
    ["Plan year", input.planYear],
    ["Open enrollment start", input.oeStart],
    ["Open enrollment end", input.oeEnd],
    ["Plan year start", input.planYearStart],
    ["Open enrollment working days", plan.windowWorkingDays],
    ["Readiness date", todayIso],
    ["Days until open enrollment", readiness.daysUntilOpenEnrollment],
    ["Readiness note", readiness.label],
    ["Total tasks", plan.tasks.length],
    ["Plan tasks", plan.counts.byPhase.Plan],
    ["Compliance tasks", plan.counts.byPhase.Compliance],
    ["Systems tasks", plan.counts.byPhase.Systems],
    ["Communications and readiness tasks", plan.counts.byPhase["Communications and readiness"]],
    ["During open enrollment tasks", plan.counts.byPhase.During],
    ["After open enrollment tasks", plan.counts.byPhase.After],
    ["First task start", plan.firstTaskStart],
    ["Last task finish", plan.lastTaskFinish],
    ["Communications messages", plan.comms.length],
    ["Milestones", plan.milestones.length],
    ["Benefits offered", benefits.join(", ")],
    ["Employees", input.employees],
    ["Broker or TPA", input.broker === "yes" ? "Yes" : "No"],
    ["Dates note", "All dates are working days (Monday to Friday) calculated from the open enrollment and plan year start dates."],
    ["Dependencies note", "Every dependency is finish-to-start. The predecessor task must finish before the successor task starts."],
  ];
  addSheet("Readiness", ["Item", "Value"], rows, [34, 78], [2]);

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

/** Plain-text summary used in file names and messages. */
export function openEnrollmentFileBase(plan: OpenEnrollmentPlan): string {
  const company = plan.input.company ? `-${plan.input.company}` : "";
  const safe = `${company}`.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase();
  return `open-enrollment-plan-${plan.input.planYear}${safe}-${formatLongDate(plan.input.oeStart).replace(/[^a-z0-9]+/gi, "-")}`.replace(/-+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
}

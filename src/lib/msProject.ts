/**
 * Microsoft Project (MSPDI) XML serialization.
 * Element order follows the Microsoft Office Project 2007 MSPDI schema.
 * The XML namespace is the standard http://schemas.microsoft.com/project.
 */
import { workspaceSchedule } from "./schedule";
import type { ScheduleResult } from "./engine";
import type { Workspace } from "./types";
import { buildMsProjectModel, mspDurationIso, type MsProjectTask } from "./msProjectModel";

export * from "./msProjectModel";

const TENTHS_PER_DAY = 4800; // 8 hours * 60 minutes * 10
const MSP_LINK_TYPE: Record<string, number> = { FF: 0, FS: 1, SF: 2, SS: 3 };

/* ---------------- XML serialization (MSPDI element order) ---------------- */

function esc(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function tag(name: string, value: string | number): string {
  return `<${name}>${esc(String(value))}</${name}>`;
}

function dateTime(date: string, time: string): string {
  return `${date}T${time}`;
}

function taskToXml(t: MsProjectTask): string {
  const ms = t.milestone;
  const startTime = ms ? "17:00:00" : "08:00:00";
  const finishTime = "17:00:00";
  const parts: string[] = [];
  // Element order follows the Microsoft Office Project 2007 MSPDI schema (Task sequence).
  parts.push(tag("UID", t.uid));
  parts.push(tag("ID", t.id));
  parts.push(tag("Name", t.name));
  parts.push(tag("Type", t.type));
  parts.push(tag("IsNull", t.isNull));
  parts.push(tag("WBS", t.wbs));
  parts.push(tag("OutlineNumber", t.outlineNumber));
  parts.push(tag("OutlineLevel", t.outlineLevel));
  parts.push(tag("Start", dateTime(t.start, startTime)));
  parts.push(tag("Finish", dateTime(t.finish, finishTime)));
  parts.push(tag("Duration", mspDurationIso(t.duration)));
  parts.push(tag("DurationFormat", t.durationFormat));
  parts.push(tag("Work", t.work));
  parts.push(tag("Milestone", t.milestone ? 1 : 0));
  parts.push(tag("Summary", t.summary ? 1 : 0));
  parts.push(tag("Critical", t.critical ? 1 : 0));
  parts.push(tag("EarlyStart", dateTime(t.earlyStart, startTime)));
  parts.push(tag("EarlyFinish", dateTime(t.earlyFinish, finishTime)));
  parts.push(tag("LateStart", dateTime(t.lateStart, startTime)));
  parts.push(tag("LateFinish", dateTime(t.lateFinish, finishTime)));
  parts.push(tag("FreeSlack", Math.round(t.freeSlack * TENTHS_PER_DAY)));
  parts.push(tag("TotalSlack", Math.round(t.totalSlack * TENTHS_PER_DAY)));
  parts.push(tag("FixedCost", t.fixedCost));
  parts.push(tag("FixedCostAccrual", t.fixedCostAccrual));
  parts.push(tag("PercentComplete", Math.round(t.percentComplete)));
  parts.push(tag("Cost", t.cost));
  parts.push(tag("RemainingCost", t.remainingCost));
  parts.push(tag("ConstraintType", t.constraintType));
  if (t.constraintDate) parts.push(tag("ConstraintDate", t.constraintDate));
  parts.push(tag("Notes", t.notes));
  for (const p of t.predecessors) {
    const link = [
      tag("PredecessorUID", p.predecessorUid),
      tag("Type", MSP_LINK_TYPE[p.type] ?? 1),
      tag("CrossProject", 0),
      tag("LinkLag", Math.round(p.lag * TENTHS_PER_DAY)),
      tag("LagFormat", 7),
    ].join("");
    parts.push(`<PredecessorLink>${link}</PredecessorLink>`);
  }
  if (t.baseline) {
    const b = [
      tag("Number", 0),
      tag("Start", dateTime(t.baseline.start, "08:00:00")),
      tag("Finish", dateTime(t.baseline.finish, "17:00:00")),
      tag("Duration", mspDurationIso(t.baseline.duration)),
      tag("DurationFormat", 7),
    ].join("");
    parts.push(`<Baseline>${b}</Baseline>`);
  }
  return `    <Task>${parts.join("")}</Task>`;
}

/** Build Microsoft Project XML (MSPDI namespace http://schemas.microsoft.com/project). */
export function buildMsProjectXml(ws: Workspace, sched: ScheduleResult = workspaceSchedule(ws), labels: Record<string, string> = {}): string {
  const model = buildMsProjectModel(ws, sched, labels);
  const cal = ws.calendar || { workingDays: [1, 2, 3, 4, 5], holidays: [] };
  const workingSet = new Set(cal.workingDays);

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    // MS Project DayType: 1 Sunday ... 7 Saturday. JS getUTCDay: 0 Sunday ... 6 Saturday.
    const working = workingSet.has(i);
    const times = "<WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime><WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes>";
    return `      <WeekDay>${tag("DayType", i + 1)}${tag("DayWorking", working ? 1 : 0)}${working ? times : ""}</WeekDay>`;
  }).join("\n");

  const exceptions = cal.holidays
    .map((h, i) => {
      const inner = [
        tag("EnteredByOccurrences", 0),
        `<TimePeriod><FromDate>${dateTime(h, "00:00:00")}</FromDate><ToDate>${dateTime(h, "23:59:00")}</ToDate></TimePeriod>`,
        tag("Occurrences", 1),
        tag("Name", "Holiday"),
        tag("Type", 1),
        tag("DayWorking", 0),
        "",
      ].join("");
      void i;
      return `      <Exception>${inner}</Exception>`;
    })
    .join("\n");

  const resources = model.resources
    .map((r) => {
      const inner = [
        tag("UID", r.uid),
        tag("ID", r.id),
        tag("Name", r.name),
        tag("Type", r.type),
        tag("IsNull", r.isNull),
        tag("Initials", r.initials),
        tag("MaxUnits", r.maxUnits),
        tag("StandardRate", r.standardRate),
        tag("OvertimeRate", r.overtimeRate),
        tag("CostPerUse", r.costPerUse),
      ].join("");
      return `    <Resource>${inner}</Resource>`;
    })
    .join("\n");

  const assignments = model.assignments
    .map((a) => {
      const inner = [
        tag("UID", a.uid),
        tag("TaskUID", a.taskUid),
        tag("ResourceUID", a.resourceUid),
        tag("PercentWorkComplete", Math.round(a.percentWorkComplete)),
        tag("Cost", a.cost),
        tag("Finish", dateTime(a.finish, "17:00:00")),
        tag("Start", dateTime(a.start, "08:00:00")),
        tag("Units", a.units),
        tag("Work", a.work),
      ].join("");
      return `    <Assignment>${inner}</Assignment>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Project xmlns="http://schemas.microsoft.com/project">
  ${tag("SaveVersion", 14)}
  ${tag("Name", model.project.name)}
  ${tag("Title", model.project.title)}
  ${tag("Subject", model.project.subject)}
  ${tag("Author", model.project.author)}
  ${tag("CreationDate", model.project.created)}
  ${tag("ScheduleFromStart", 1)}
  ${tag("StartDate", dateTime(model.project.start, "08:00:00"))}
  ${tag("FinishDate", dateTime(model.project.finish, "17:00:00"))}
  ${tag("CurrencyDigits", 2)}
  ${tag("CurrencySymbol", model.project.currencySymbol)}
  ${tag("CurrencyCode", model.project.currency)}
  ${tag("CurrencySymbolPosition", 0)}
  ${tag("CalendarUID", model.project.calendarUid)}
  ${tag("DefaultStartTime", "08:00:00")}
  ${tag("DefaultFinishTime", "17:00:00")}
  ${tag("MinutesPerDay", model.project.minutesPerDay)}
  ${tag("MinutesPerWeek", model.project.minutesPerWeek)}
  ${tag("DaysPerMonth", model.project.daysPerMonth)}
  ${tag("DefaultTaskType", 1)}
  ${tag("DurationFormat", 7)}
  ${tag("WeekStartDay", 1)}
  <Calendars>
    <Calendar>
      ${tag("UID", model.calendar.uid)}
      ${tag("Name", model.calendar.name)}
      ${tag("IsBaseCalendar", model.calendar.isBaseCalendar ? 1 : 0)}
      ${tag("BaseCalendarUID", -1)}
      <WeekDays>
${weekDays}
      </WeekDays>
${exceptions ? `      <Exceptions>\n${exceptions}\n      </Exceptions>\n` : ""}    </Calendar>
  </Calendars>
  <Tasks>
${model.tasks.map(taskToXml).join("\n")}
  </Tasks>
  <Resources>
${resources}
  </Resources>
  <Assignments>
${assignments}
  </Assignments>
</Project>
`;
}

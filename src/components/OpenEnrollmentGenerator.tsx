"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  defaultOpenEnrollmentInput,
  EMPLOYEE_BANDS,
  generateOpenEnrollmentPlan,
  openEnrollmentReadiness,
  OPEN_ENROLLMENT_BENEFITS,
  OPEN_ENROLLMENT_PHASES,
  validateOpenEnrollmentInput,
  type BenefitId,
  type BrokerChoice,
  type EmployeeBand,
  type OpenEnrollmentInput,
  type OpenEnrollmentPlan,
} from "@/lib/openEnrollment";

function todayIso(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function OpenEnrollmentGenerator() {
  const router = useRouter();
  const [form, setForm] = useState<OpenEnrollmentInput>(() => defaultOpenEnrollmentInput(todayIso()));
  const [planYearText, setPlanYearText] = useState<string>(() => String(form.planYear));
  const [formError, setFormError] = useState<string | null>(null);
  const [plan, setPlan] = useState<OpenEnrollmentPlan | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);

  const today = useMemo(() => todayIso(), []);
  const readiness = plan ? openEnrollmentReadiness(plan, today) : null;

  function toggleBenefit(id: BenefitId) {
    setForm((f) => ({
      ...f,
      benefits: f.benefits.includes(id) ? f.benefits.filter((b) => b !== id) : [...f.benefits, id],
    }));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setActionError(null);
    setNeedsSignIn(false);
    const raw = { ...form, planYear: Number(planYearText) };
    const checked = validateOpenEnrollmentInput(raw);
    if (!checked.ok) {
      setFormError(checked.error);
      setPlan(null);
      return;
    }
    const generated = generateOpenEnrollmentPlan(checked.value);
    if (!generated.ok) {
      setFormError(generated.error);
      setPlan(null);
      return;
    }
    setForm(checked.value);
    setPlan(generated.plan);
  }

  async function download(format: "xlsx" | "xml") {
    if (!plan) return;
    setBusy(`download-${format}`);
    setActionError(null);
    setNeedsSignIn(false);
    try {
      const res = await fetch(`/api/open-enrollment/export?format=${format}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(plan.input),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "The file could not be generated. Please try again.");
      }
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename = match?.[1] || `open-enrollment-plan-${plan.input.planYear}.${format}`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "The file could not be generated. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function openInPlanner() {
    if (!plan) return;
    setBusy("save");
    setActionError(null);
    setNeedsSignIn(false);
    try {
      const res = await fetch("/api/open-enrollment/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(plan.input),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setNeedsSignIn(true);
        setActionError("Sign in first, then choose Open in planner again.");
        return;
      }
      if (!res.ok) {
        setActionError(data.error || data.message || "The plan could not be opened in the planner. Please try again.");
        return;
      }
      router.push(`/workspaces/${data.workspace.id}`);
    } catch {
      setActionError("The plan could not be opened in the planner. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-8">
      <form onSubmit={submit} className="card space-y-5" noValidate>
        <div>
          <h2 className="text-xl font-bold">Plan details</h2>
          <p className="mt-1 text-sm text-slate-600">Enter your dates. The generator calculates every task date and dependency.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="label" htmlFor="oe-company">Company name (optional)</label>
            <input
              id="oe-company"
              className="input"
              value={form.company}
              maxLength={120}
              onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))}
              autoComplete="organization"
            />
          </div>
          <div>
            <label className="label" htmlFor="oe-year">Plan year *</label>
            <input
              id="oe-year"
              type="number"
              className="input"
              value={planYearText}
              min={2000}
              max={2100}
              onChange={(e) => setPlanYearText(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="oe-employees">Number of employees *</label>
            <select
              id="oe-employees"
              className="input"
              value={form.employees}
              onChange={(e) => setForm((f) => ({ ...f, employees: e.target.value as EmployeeBand }))}
            >
              {EMPLOYEE_BANDS.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="oe-start">Open enrollment start date *</label>
            <input
              id="oe-start"
              type="date"
              className="input"
              value={form.oeStart}
              onChange={(e) => setForm((f) => ({ ...f, oeStart: e.target.value }))}
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="oe-end">Open enrollment end date *</label>
            <input
              id="oe-end"
              type="date"
              className="input"
              value={form.oeEnd}
              onChange={(e) => setForm((f) => ({ ...f, oeEnd: e.target.value }))}
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="oe-plan-start">Plan year start date *</label>
            <input
              id="oe-plan-start"
              type="date"
              className="input"
              value={form.planYearStart}
              onChange={(e) => setForm((f) => ({ ...f, planYearStart: e.target.value }))}
              required
            />
          </div>
        </div>

        <fieldset>
          <legend className="label">Benefits offered *</legend>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {OPEN_ENROLLMENT_BENEFITS.map((b) => (
              <label key={b.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
                <input type="checkbox" checked={form.benefits.includes(b.id)} onChange={() => toggleBenefit(b.id)} />
                {b.label}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-500">All benefits use the same task list. Only HSA or FSA adds the HSA and FSA contribution task.</p>
        </fieldset>

        <div className="sm:max-w-xs">
          <label className="label" htmlFor="oe-broker">Do you use a broker or TPA? *</label>
          <select
            id="oe-broker"
            className="input"
            value={form.broker}
            onChange={(e) => setForm((f) => ({ ...f, broker: e.target.value as BrokerChoice }))}
          >
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
          <p className="mt-1 text-xs text-slate-500">The carrier comparison task changes when a broker or TPA is used.</p>
        </div>

        {formError ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {formError}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn-primary px-5 py-2.5">Build my plan</button>
          <span className="text-xs text-slate-500">Working days only (Monday to Friday). Dependencies are finish-to-start.</span>
        </div>
      </form>

      {plan && readiness ? (
        <div className="space-y-8">
          <section className="space-y-4">
            <div>
              <h2 className="text-2xl font-bold">Your open enrollment plan</h2>
              <p className="mt-1 text-sm text-slate-600">
                {plan.projectName} · Open enrollment {plan.input.oeStart} to {plan.input.oeEnd} · Plan year starts {plan.input.planYearStart}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="card">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Open enrollment</div>
                <div className="mt-1 text-2xl font-extrabold text-brand-700">{readiness.daysUntilOpenEnrollment}</div>
                <div className="text-xs text-slate-600">{readiness.label}</div>
              </div>
              <div className="card">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tasks</div>
                <div className="mt-1 text-2xl font-extrabold text-brand-700">{readiness.totalTasks}</div>
                <div className="text-xs text-slate-600">All tasks have an owner and a status</div>
              </div>
              <div className="card">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Plan work window</div>
                <div className="mt-1 text-sm font-bold text-slate-900">{plan.firstTaskStart} to {plan.lastTaskFinish}</div>
                <div className="text-xs text-slate-600">{plan.windowWorkingDays} working days in the enrollment window</div>
              </div>
              <div className="card">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Messages and milestones</div>
                <div className="mt-1 text-2xl font-extrabold text-brand-700">{readiness.commsMessages} / {readiness.milestones}</div>
                <div className="text-xs text-slate-600">Communications messages / milestones</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 rounded-xl border border-brand-100 bg-brand-50 p-4">
              <button type="button" onClick={() => download("xlsx")} disabled={busy !== null} className="btn-primary px-5 py-2.5">
                {busy === "download-xlsx" ? "Building file..." : "⬇ Download Excel workbook (.xlsx)"}
              </button>
              <button type="button" onClick={() => download("xml")} disabled={busy !== null} className="btn-secondary px-5 py-2.5">
                {busy === "download-xml" ? "Building file..." : "⬇ Download MS Project XML"}
              </button>
              <button type="button" onClick={openInPlanner} disabled={busy !== null} className="btn-secondary px-5 py-2.5">
                {busy === "save" ? "Opening..." : "Open in planner"}
              </button>
              <p className="w-full text-xs text-slate-600">
                Open in planner saves this plan as a normal ClearPath project. You can then export it to MS Project, Trello, Monday, Asana and Jira.
              </p>
            </div>

            {actionError ? (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                {actionError}
                {needsSignIn ? (
                  <>
                    {" "}
                    <Link href="/login" className="font-medium underline">Sign in</Link>
                  </>
                ) : null}
              </div>
            ) : null}
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-bold">Timeline milestones</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3">Milestone</th>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2">Linked task</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.milestones.map((m) => (
                    <tr key={m.id} className="border-b border-slate-100">
                      <td className="py-2 pr-3 font-medium text-slate-900">{m.name}</td>
                      <td className="whitespace-nowrap py-2 pr-3 text-slate-700">{m.date}</td>
                      <td className="py-2 font-mono text-xs text-slate-500">{m.taskId || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xl font-bold">Task tracker</h2>
              <span className="text-xs text-slate-500">
                {OPEN_ENROLLMENT_PHASES.map((p) => `${p}: ${plan.counts.byPhase[p]}`).join(" · ")}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-2">WBS</th>
                    <th className="py-2 pr-2">Phase</th>
                    <th className="py-2 pr-2">Task</th>
                    <th className="py-2 pr-2">Owner</th>
                    <th className="py-2 pr-2">Start</th>
                    <th className="py-2 pr-2">Due</th>
                    <th className="py-2 pr-2">Days</th>
                    <th className="py-2 pr-2">Dependencies</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.tasks.map((t) => (
                    <tr key={t.id} className="border-b border-slate-100 align-top">
                      <td className="py-2 pr-2 text-slate-500">{t.wbs}</td>
                      <td className="whitespace-nowrap py-2 pr-2">
                        <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">{t.phase}</span>
                      </td>
                      <td className="py-2 pr-2">
                        <div className="font-medium text-slate-900">{t.name}</div>
                        <div className="font-mono text-xs text-slate-400">{t.id}</div>
                      </td>
                      <td className="py-2 pr-2 text-slate-700">{t.owner}</td>
                      <td className="whitespace-nowrap py-2 pr-2 text-slate-700">{t.start}</td>
                      <td className="whitespace-nowrap py-2 pr-2 text-slate-700">{t.due}</td>
                      <td className="py-2 pr-2 text-slate-700">{t.duration}</td>
                      <td className="py-2 pr-2 font-mono text-xs text-slate-600">{t.dependencies.length ? t.dependencies.join(", ") : "—"}</td>
                      <td className="whitespace-nowrap py-2 text-xs text-slate-600">{t.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-bold">Communications schedule</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-2">#</th>
                    <th className="py-2 pr-2">Send date</th>
                    <th className="py-2 pr-2">Audience</th>
                    <th className="py-2 pr-2">Channel</th>
                    <th className="py-2">Subject</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.comms.map((c, i) => (
                    <tr key={c.id} className="border-b border-slate-100">
                      <td className="py-2 pr-2 text-slate-500">{i + 1}</td>
                      <td className="whitespace-nowrap py-2 pr-2 font-medium text-slate-900">{c.sendDate}</td>
                      <td className="py-2 pr-2 text-slate-700">{c.audience}</td>
                      <td className="py-2 pr-2 text-slate-700">{c.channel}</td>
                      <td className="py-2 text-slate-700">{c.subject}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

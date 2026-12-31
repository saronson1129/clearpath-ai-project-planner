"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { PlanBlocked, planErrorKey, planNameKey } from "@/components/PlanNotice";
import { ProgressBar, todayIso } from "@/components/ui";
import { parseBriefDuration } from "@/lib/briefDuration";
import { LANGUAGES, LANGUAGE_NAMES, METHODOLOGIES, type Language, type Methodology, type Workspace } from "@/lib/types";

const CAL_PRESETS: { key: string; days: number[] }[] = [
  { key: "ui.calMonFri", days: [1, 2, 3, 4, 5] },
  { key: "ui.calMonSat", days: [1, 2, 3, 4, 5, 6] },
  { key: "ui.calSunThu", days: [0, 1, 2, 3, 4] },
  { key: "ui.cal24x7", days: [0, 1, 2, 3, 4, 5, 6] },
];

export default function DashboardPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [sharedWorkspaces, setSharedWorkspaces] = useState<(Workspace & { sharedByEmail?: string })[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<{ code?: string; plan?: string } | null>(null);
  const [plan, setPlan] = useState<string | null>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState(1);
  const [stepError, setStepError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    client: "",
    inputLanguage: "en" as Language,
    outputLanguage: "en" as Language,
    brief: "",
    durationWeeks: 8,
    startDate: todayIso(),
    currency: "USD",
    methodology: "waterfall" as Methodology,
    calPreset: "ui.calMonFri",
    holidays: "",
    team: "",
  });
  const [durationEdited, setDurationEdited] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/workspaces", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const data = await res.json();
      setWorkspaces(data.workspaces || []);
      setSharedWorkspaces(data.sharedWorkspaces || []);
      try {
        const sres = await fetch("/api/billing/status", { cache: "no-store" });
        if (sres.ok) {
          const sdata = await sres.json();
          if (typeof sdata?.profile?.plan === "string") setPlan(sdata.profile.plan);
        }
      } catch {
        // plan label is optional
      }
    } catch {
      setError(t("common.error"));
    } finally {
      setLoading(false);
    }
  }, [router, t]);

  useEffect(() => {
    load();
  }, [load]);

  function nextFromStep1(e: React.FormEvent) {
    e.preventDefault();
    if (form.brief.trim().length < 10) {
      setStepError(t("dash.briefPlaceholder"));
      return;
    }
    setStepError(null);
    setStep(2);
  }

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setBlocked(null);
    const briefDuration = parseBriefDuration(form.brief);
    const weeksToSend = !durationEdited && briefDuration ? briefDuration.weeks : form.durationWeeks;
    try {
      const cal = CAL_PRESETS.find((c) => c.key === form.calPreset) || CAL_PRESETS[0];
      const holidays = form.holidays
        .split(/[\s,;]+/)
        .map((x) => x.trim())
        .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x));
      const team = form.team.split(",").map((x) => x.trim()).filter(Boolean);
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          client: form.client,
          brief: form.brief,
          startDate: form.startDate,
          currency: form.currency,
          durationWeeks: weeksToSend,
          durationWeeksIsDefault: !durationEdited && !briefDuration,
          methodology: form.methodology,
          calendar: { workingDays: cal.days, holidays },
          team,
          inputLanguage: form.inputLanguage,
          outputLanguage: form.outputLanguage,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (planErrorKey(data.code, data.plan)) {
          setBlocked({ code: data.code, plan: data.plan });
          setBusy(false);
          return;
        }
        throw new Error(data.error || "Failed");
      }
      router.push(`/workspaces/${data.workspace.id}`);
    } catch (err) {
      setError(err instanceof Error && err.message !== "Failed" ? err.message : t("common.error"));
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm(t("common.confirmDelete"))) return;
    const res = await fetch(`/api/workspaces/${id}`, { method: "DELETE" });
    if (res.ok) setWorkspaces((ws) => ws.filter((w) => w.id !== id));
  }

  async function importFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportMsg(null);
    setError(null);
    setBlocked(null);
    try {
      const text = await file.text();
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        setError(t("ui.importInvalid"));
        return;
      }
      const res = await fetch("/api/workspaces/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(json),
      });
      const data = await res.json();
      if (!res.ok) {
        if (planErrorKey(data.code, data.plan)) {
          setBlocked({ code: data.code, plan: data.plan });
          return;
        }
        setError(data.error || t("ui.importInvalid"));
        return;
      }
      setImportMsg(t("ui.imported"));
      router.push(`/workspaces/${data.workspace.id}`);
    } catch {
      setError(t("ui.importInvalid"));
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const calDays = (CAL_PRESETS.find((c) => c.key === form.calPreset) || CAL_PRESETS[0]).days;
  const weekdayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const briefDuration = parseBriefDuration(form.brief);
  const displayedWeeks = !durationEdited && briefDuration ? briefDuration.weeks : form.durationWeeks;
  const briefDurationKept = Boolean(briefDuration && durationEdited && form.durationWeeks !== briefDuration.weeks);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_440px]">
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-2xl font-bold">{t("dash.title")}</h1>
          <div className="flex items-center gap-2">
            {plan ? (
              <span className="badge bg-brand-50 text-brand-700">
                {t("pl.planLabel")}: {t(planNameKey(plan))}
              </span>
            ) : null}
            <span className="text-sm text-slate-500">{workspaces.length}</span>
          </div>
        </div>
        {blocked ? <PlanBlocked messageKey={planErrorKey(blocked.code, blocked.plan) || "pl.msgTrialEnded"} /> : null}
        {loading ? (
          <p className="text-sm text-slate-500">{t("common.loading")}</p>
        ) : workspaces.length === 0 ? (
          <div className="card text-center">
            <p className="font-semibold text-slate-700">{t("dash.empty")}</p>
            <p className="mt-1 text-sm text-slate-500">{t("dash.emptyHint")}</p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {workspaces.map((ws) => {
              const tasks = ws.tasks.filter((x) => !x.milestone);
              const pct = tasks.length ? Math.round(tasks.reduce((s, x) => s + (x.progress || 0), 0) / tasks.length) : 0;
              const planned = ws.budget.reduce((s, b) => s + (Number(b.planned) || 0), 0);
              const actual = ws.budget.reduce((s, b) => s + (Number(b.actual) || 0), 0);
              return (
                <div key={ws.id} className="card flex flex-col gap-3">
                  <div>
                    <Link href={`/workspaces/${ws.id}`} className="text-lg font-semibold text-brand-700 hover:underline">
                      {ws.name}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {t("dash.client")}: {ws.client} · {t("dash.created")} {ws.createdAt.slice(0, 10)} · {String(ws.methodology || "waterfall")}
                    </div>
                  </div>
                  <p className="line-clamp-2 text-sm text-slate-600">{ws.brief}</p>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-500">
                      <span>{t("plan.progress")}</span>
                      <span>{pct}%</span>
                    </div>
                    <ProgressBar value={pct} />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>
                      {tasks.length} {t("plan.tasks").toLowerCase()} · {planned.toLocaleString()} {ws.currency} / {actual.toLocaleString()} {ws.currency}
                    </span>
                    <span>{String(ws.outputLanguage || "en").toUpperCase()}</span>
                  </div>
                  <div className="mt-auto flex gap-2">
                    <Link href={`/workspaces/${ws.id}`} className="btn-primary !py-1.5 text-xs">
                      {t("dash.open")}
                    </Link>
                    <button onClick={() => remove(ws.id)} className="btn-danger !py-1.5 text-xs">
                      {t("common.delete")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {sharedWorkspaces.length ? (
          <div className="space-y-3">
            <h2 className="text-lg font-bold">{t("team.sharedWithMe")}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {sharedWorkspaces.map((ws) => (
                <div key={ws.id} className="card flex flex-col gap-2 border-brand-200">
                  <div>
                    <Link href={`/workspaces/${ws.id}`} className="text-lg font-semibold text-brand-700 hover:underline">
                      {ws.name}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {t("team.sharedBy").replace("{email}", ws.sharedByEmail || "—")}
                    </div>
                  </div>
                  <p className="line-clamp-2 text-sm text-slate-600">{ws.brief}</p>
                  <div className="mt-auto">
                    <Link href={`/workspaces/${ws.id}`} className="btn-primary !py-1.5 text-xs">
                      {t("dash.open")}
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="card space-y-2">
          <h2 className="font-semibold">{t("ui.importJson")}</h2>
          <p className="text-xs text-slate-500">{t("ui.integrationsPlaceholder")}</p>
          <input ref={fileRef} type="file" accept="application/json,.json" onChange={importFile} className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-600 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-brand-700" />
          {importMsg ? <p className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">{importMsg}</p> : null}
        </div>
      </section>

      <aside>
        <form className="card space-y-3" onSubmit={step === 1 ? nextFromStep1 : generate}>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">{t("dash.new")}</h2>
            <span className="text-xs font-medium text-slate-500">{t("ui.step")} {step} {t("ui.of")} 2</span>
          </div>
          <div className="flex gap-1">
            <div className={`h-1.5 flex-1 rounded-full ${step >= 1 ? "bg-brand-600" : "bg-slate-200"}`} />
            <div className={`h-1.5 flex-1 rounded-full ${step >= 2 ? "bg-brand-600" : "bg-slate-200"}`} />
          </div>

          {step === 1 ? (
            <>
              <div>
                <div className="text-sm font-semibold text-brand-700">1 · {t("ui.intakeStep1")}</div>
                <p className="mt-0.5 text-xs text-slate-500">{t("ui.intakeSub")}</p>
              </div>
              <div>
                <label className="label" htmlFor="ws-name">{t("dash.name")}</label>
                <input id="ws-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Benefits platform migration" required />
              </div>
              <div>
                <label className="label" htmlFor="ws-client">{t("dash.client")}</label>
                <input id="ws-client" className="input" value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })} placeholder="Acme Corp" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="in-lang">{t("ui.inputLanguage")}</label>
                  <select id="in-lang" className="input" value={form.inputLanguage} onChange={(e) => setForm({ ...form, inputLanguage: e.target.value as Language })}>
                    {LANGUAGES.map((l) => <option key={l} value={l}>{LANGUAGE_NAMES[l]}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="out-lang">{t("ui.outputLanguage")}</label>
                  <select id="out-lang" className="input" value={form.outputLanguage} onChange={(e) => setForm({ ...form, outputLanguage: e.target.value as Language })}>
                    {LANGUAGES.map((l) => <option key={l} value={l}>{LANGUAGE_NAMES[l]}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="label" htmlFor="ws-brief">{t("dash.brief")}</label>
                <textarea
                  id="ws-brief"
                  className="input min-h-36"
                  value={form.brief}
                  onChange={(e) => setForm({ ...form, brief: e.target.value })}
                  placeholder="Example: Develop a project plan for implementing a new employee benefits administration platform for 5,000 employees, about six months, including requirements gathering, configuration, data migration, testing, training and implementation."
                  required
                  minLength={10}
                />
                <p className="mt-1 text-[11px] text-slate-500">{t("ui.briefDurationHelp")}</p>
              </div>
              {stepError ? <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{stepError}</p> : null}
              <button type="submit" className="btn-primary w-full">{t("ui.next")} →</button>
            </>
          ) : (
            <>
              <div>
                <div className="text-sm font-semibold text-brand-700">2 · {t("ui.intakeStep2")}</div>
                <p className="mt-0.5 text-xs text-slate-500">{t("ui.intakeSub")}</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="ws-weeks">{t("ui.duration")}</label>
                  <input
                    id="ws-weeks"
                    type="number"
                    min={1}
                    max={104}
                    className="input"
                    value={displayedWeeks}
                    onChange={(e) => {
                      setDurationEdited(true);
                      setForm({ ...form, durationWeeks: Number(e.target.value) });
                    }}
                  />
                  <p className="mt-1 text-[11px] text-slate-500">{t("ui.durationHint")}</p>
                </div>
                <div>
                  <label className="label" htmlFor="ws-start">{t("dash.startDate")}</label>
                  <input id="ws-start" type="date" className="input" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} required />
                </div>
                <div>
                  <label className="label" htmlFor="ws-method">{t("ui.methodology")}</label>
                  <select id="ws-method" className="input" value={form.methodology} onChange={(e) => setForm({ ...form, methodology: e.target.value as Methodology })}>
                    {METHODOLOGIES.map((m) => <option key={m} value={m}>{t(`ui.methodology.${m}`)}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="ws-currency">{t("dash.currency")}</label>
                  <select id="ws-currency" className="input" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                    {["USD", "EUR", "GBP", "CAD", "AUD", "MXN", "BRL"].map((c) => <option key={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              {briefDuration ? (
                <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
                  {(briefDurationKept ? t("ui.briefDurationKept") : t("ui.briefDurationAuto"))
                    .replace("{months}", String(briefDuration.months))
                    .replace("{weeks}", String(briefDuration.weeks))
                    .replace("{fieldWeeks}", String(form.durationWeeks))}
                </p>
              ) : null}
              <div>
                <label className="label" htmlFor="ws-cal">{t("ui.businessCalendar")} — {t("ui.calWorkWeek")}</label>
                <select id="ws-cal" className="input" value={form.calPreset} onChange={(e) => setForm({ ...form, calPreset: e.target.value })}>
                  {CAL_PRESETS.map((c) => <option key={c.key} value={c.key}>{t(c.key)}</option>)}
                </select>
                <div className="mt-1 text-[11px] text-slate-500">{calDays.map((d) => weekdayNames[d]).join(", ")}</div>
              </div>
              <div>
                <label className="label" htmlFor="ws-holidays">{t("ui.holidays")} <span className="normal-case text-slate-400">(YYYY-MM-DD)</span></label>
                <textarea id="ws-holidays" className="input min-h-16" value={form.holidays} onChange={(e) => setForm({ ...form, holidays: e.target.value })} placeholder={"2027-01-01\n2027-12-25"} />
              </div>
              <div>
                <label className="label" htmlFor="ws-team">{t("ui.team")}</label>
                <input id="ws-team" className="input" value={form.team} onChange={(e) => setForm({ ...form, team: e.target.value })} placeholder="Ann (Project Manager), Luis (Developer), Priya (QA Analyst)" />
              </div>
              <p className="rounded-lg bg-brand-50 p-2 text-xs text-brand-700">{t("ui.plannerRules")}</p>
              {blocked ? <PlanBlocked messageKey={planErrorKey(blocked.code, blocked.plan) || "pl.msgTrialEnded"} /> : null}
              {error ? <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p> : null}
              <div className="flex gap-2">
                <button type="button" onClick={() => setStep(1)} className="btn-secondary">{t("ui.back")}</button>
                <button type="submit" disabled={busy} className="btn-primary flex-1">{busy ? t("dash.generating") : t("ui.generate")}</button>
              </div>
            </>
          )}
        </form>
      </aside>
    </div>
  );
}

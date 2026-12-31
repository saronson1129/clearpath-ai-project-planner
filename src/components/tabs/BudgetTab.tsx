"use client";

import { useMemo, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { Collapsible, ProgressBar, Stat, money } from "@/components/ui";
import type { BudgetItem } from "@/lib/types";
import type { TabProps } from "./types";

export function BudgetTab({ ws, access, saveItem, patchItem, removeItem }: TabProps) {
  const { t } = useI18n();
  const readOnly = access.role !== "owner";
  const cur = ws.currency;
  const [form, setForm] = useState({ category: "Delivery", description: "", planned: 0, actual: 0 });

  const totals = useMemo(() => {
    const planned = ws.budget.reduce((s, b) => s + (Number(b.planned) || 0), 0);
    const actual = ws.budget.reduce((s, b) => s + (Number(b.actual) || 0), 0);
    const byCat = new Map<string, { planned: number; actual: number }>();
    for (const b of ws.budget) {
      const c = byCat.get(b.category) || { planned: 0, actual: 0 };
      c.planned += Number(b.planned) || 0;
      c.actual += Number(b.actual) || 0;
      byCat.set(b.category, c);
    }
    return { planned, actual, remaining: planned - actual, spentPct: planned ? Math.round((actual / planned) * 100) : 0, byCat: Array.from(byCat.entries()) };
  }, [ws.budget]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!form.description.trim()) return;
    const saved = await saveItem("budget", {
      category: form.category || "Other",
      description: form.description,
      planned: Number(form.planned) || 0,
      actual: Number(form.actual) || 0,
    });
    if (saved) setForm({ category: form.category, description: "", planned: 0, actual: 0 });
  }

  const over = totals.planned > 0 && totals.actual > totals.planned;

  return (
    <div className="space-y-6">
      {readOnly ? <p className="rounded-lg bg-slate-100 p-3 text-xs text-slate-600">{t("team.editOwnerOnly")}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("bud.planned")} value={money(totals.planned, cur)} />
        <Stat label={t("bud.actual")} value={money(totals.actual, cur)} tone={over ? "bad" : "default"} />
        <Stat label={t("bud.remaining")} value={money(totals.remaining, cur)} tone={over ? "bad" : "good"} />
        <Stat label={t("bud.spent")} value={`${totals.spentPct}%`} tone={over ? "bad" : totals.spentPct > 80 ? "warn" : "good"} hint={over ? t("bud.overBudget") : undefined} />
      </div>

      <div className="card !p-4">
        <div className="mb-2 flex justify-between text-xs text-slate-500">
          <span>{t("bud.actual")} / {t("bud.planned")}</span>
          <span>{totals.spentPct}%</span>
        </div>
        <ProgressBar value={totals.spentPct} tone={over ? "bad" : totals.spentPct > 80 ? "warn" : "good"} />
      </div>

      {totals.byCat.length ? (
        <section className="space-y-3">
          <h2 className="text-lg font-bold">{t("bud.byCategory")}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {totals.byCat.map(([cat, v]) => {
              const pct = v.planned ? Math.round((v.actual / v.planned) * 100) : 0;
              return (
                <div key={cat} className="card !p-4">
                  <div className="flex items-baseline justify-between">
                    <span className="font-semibold">{cat}</span>
                    <span className="text-xs text-slate-500">
                      {money(v.actual, cur)} / {money(v.planned, cur)}
                    </span>
                  </div>
                  <div className="mt-2"><ProgressBar value={pct} tone={pct > 100 ? "bad" : pct > 80 ? "warn" : "good"} /></div>
                  <div className="mt-1 text-right text-xs text-slate-500">{pct}%</div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-bold">{t("bud.title")} ({ws.budget.length})</h2>
        {!readOnly ? (
        <Collapsible label={t("bud.add")}>
          <form onSubmit={add} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="label">{t("bud.category")}</label>
              <input className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} list="bud-cats" />
              <datalist id="bud-cats">
                {["Initiation", "Design", "Build", "Test", "Deploy", "Reserve", "Tools", "Other"].map((c) => <option key={c} value={c} />)}
              </datalist>
            </div>
            <div className="sm:col-span-2">
              <label className="label">{t("bud.desc")}</label>
              <input required className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div>
              <label className="label">{t("bud.planned")} ({cur})</label>
              <input type="number" min={0} step="1" className="input" value={form.planned} onChange={(e) => setForm({ ...form, planned: Number(e.target.value) })} />
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="label">{t("bud.actual")} ({cur})</label>
                <input type="number" min={0} step="1" className="input" value={form.actual} onChange={(e) => setForm({ ...form, actual: Number(e.target.value) })} />
              </div>
              <button type="submit" className="btn-primary">{t("common.add")}</button>
            </div>
          </form>
        </Collapsible>
        ) : null}

        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("bud.category")}</th>
                <th>{t("bud.desc")}</th>
                <th className="text-right">{t("bud.planned")} ({cur})</th>
                <th className="text-right">{t("bud.actual")} ({cur})</th>
                <th className="text-right">{t("bud.remaining")}</th>
                <th>{t("common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {ws.budget.length === 0 ? (
                <tr><td colSpan={6} className="py-6 text-center text-slate-400">{t("dash.empty")}</td></tr>
              ) : null}
              {ws.budget.map((b: BudgetItem) => {
                const diff = (Number(b.planned) || 0) - (Number(b.actual) || 0);
                return (
                  <tr key={b.id}>
                    <td className="whitespace-nowrap">
                      <input
                        disabled={readOnly}
                        className="input !w-28 !py-1 text-xs"
                        defaultValue={b.category}
                        key={`cat-${b.id}-${b.category}`}
                        onBlur={(e) => { if (e.target.value !== b.category) patchItem("budget", b.id, { category: e.target.value }); }}
                      />
                    </td>
                    <td className="min-w-56">
                      <input
                        disabled={readOnly}
                        className="input !py-1 text-sm"
                        defaultValue={b.description}
                        key={`desc-${b.id}-${b.description}`}
                        onBlur={(e) => { if (e.target.value !== b.description) patchItem("budget", b.id, { description: e.target.value }); }}
                      />
                    </td>
                    <td className="text-right">
                      <input
                        type="number"
                        disabled={readOnly}
                        className="input !w-28 !py-1 text-right text-sm"
                        defaultValue={b.planned}
                        key={`pl-${b.id}-${b.planned}`}
                        onBlur={(e) => { const v = Number(e.target.value) || 0; if (v !== b.planned) patchItem("budget", b.id, { planned: v }); }}
                      />
                    </td>
                    <td className="text-right">
                      <input
                        type="number"
                        disabled={readOnly}
                        className="input !w-28 !py-1 text-right text-sm"
                        defaultValue={b.actual}
                        key={`ac-${b.id}-${b.actual}`}
                        onBlur={(e) => { const v = Number(e.target.value) || 0; if (v !== b.actual) patchItem("budget", b.id, { actual: v }); }}
                      />
                    </td>
                    <td className={`whitespace-nowrap text-right font-medium ${diff < 0 ? "text-red-600" : "text-slate-700"}`}>
                      {money(diff, cur)}
                    </td>
                    <td>
                      {readOnly ? <span className="text-slate-400">—</span> : <button onClick={() => removeItem("budget", b.id)} className="btn-danger !px-2 !py-1 text-xs">{t("common.delete")}</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {ws.budget.length ? (
              <tfoot>
                <tr className="bg-slate-50 font-semibold">
                  <td colSpan={2} className="px-3 py-2 text-right text-xs uppercase tracking-wide text-slate-500">Total</td>
                  <td className="px-3 py-2 text-right">{money(totals.planned, cur)}</td>
                  <td className="px-3 py-2 text-right">{money(totals.actual, cur)}</td>
                  <td className={`px-3 py-2 text-right ${totals.remaining < 0 ? "text-red-600" : ""}`}>{money(totals.remaining, cur)}</td>
                  <td />
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      </section>
    </div>
  );
}

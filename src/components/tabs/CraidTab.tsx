"use client";

import { useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { Collapsible, badgeCls, todayIso } from "@/components/ui";
import { CRAID_TYPES, type CraidItem, type CraidType, type Level } from "@/lib/types";
import type { TabProps } from "./types";

const EMPTY: Omit<CraidItem, "id"> = {
  type: "risk",
  title: "",
  description: "",
  owner: "Project Manager",
  probability: "medium",
  impact: "medium",
  status: "open",
  dueDate: "",
};

export function CraidTab({ ws, view, saveItem, patchItem, removeItem }: TabProps) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<"all" | CraidType>("all");
  const [form, setForm] = useState<Omit<CraidItem, "id">>({ ...EMPTY });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const items = view.craid.filter((c) => filter === "all" || c.type === filter);
  const counts: Record<string, number> = { all: ws.craid.length };
  CRAID_TYPES.forEach((ty) => (counts[ty] = ws.craid.filter((c) => c.type === ty).length));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    if (editingId) {
      await patchItem("craid", editingId, form as unknown as Record<string, unknown>);
    } else {
      const saved = await saveItem("craid", form as unknown as Record<string, unknown>);
      if (!saved) return;
    }
    setForm({ ...EMPTY });
    setEditingId(null);
    setOpen(false);
  }

  async function toggleStatus(item: CraidItem) {
    const next = item.status === "open" ? "mitigating" : item.status === "mitigating" ? "closed" : "open";
    await patchItem("craid", item.id, { status: next });
  }

  function startEdit(item: CraidItem) {
    const original = ws.craid.find((x) => x.id === item.id) || item;
    setEditingId(original.id);
    setForm({ ...original });
    setOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(["all", ...CRAID_TYPES] as const).map((ty) => (
          <button
            key={ty}
            onClick={() => setFilter(ty)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${
              filter === ty ? "bg-brand-600 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {ty === "all" ? "CRAID" : t(`type.${ty}` as const)} ({counts[ty] || 0})
          </button>
        ))}
      </div>

      <Collapsible label={editingId ? `${t("common.edit")}: ${form.title}` : t("craid.add")} defaultOpen={open} key={`${editingId}-${open}`}>
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label">{t("craid.type")}</label>
            <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as CraidType })}>
              {CRAID_TYPES.map((ty) => (
                <option key={ty} value={ty}>{t(`type.${ty}` as const)}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="label">{t("craid.title")}</label>
            <input required className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div>
            <label className="label">{t("craid.owner")}</label>
            <input className="input" value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })} />
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <label className="label">{t("craid.desc")}</label>
            <textarea className="input" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div>
            <label className="label">{t("craid.prob")}</label>
            <select className="input" value={form.probability || ""} onChange={(e) => setForm({ ...form, probability: (e.target.value || undefined) as Level | undefined })}>
              <option value="">—</option>
              {(["low", "medium", "high"] as Level[]).map((l) => (
                <option key={l} value={l}>{t(`level.${l}` as const)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">{t("craid.impact")}</label>
            <select className="input" value={form.impact || ""} onChange={(e) => setForm({ ...form, impact: (e.target.value || undefined) as Level | undefined })}>
              <option value="">—</option>
              {(["low", "medium", "high"] as Level[]).map((l) => (
                <option key={l} value={l}>{t(`level.${l}` as const)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">{t("craid.status")}</label>
            <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as CraidItem["status"] })}>
              <option value="open">{t("status.open")}</option>
              <option value="mitigating">{t("status.mitigating")}</option>
              <option value="closed">{t("status.closed")}</option>
            </select>
          </div>
          <div>
            <label className="label">{t("craid.due")} <span className="normal-case text-slate-400">({t("common.optional")})</span></label>
            <input type="date" className="input" value={form.dueDate || ""} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
          </div>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
            <button type="submit" className="btn-primary">{editingId ? t("common.save") : t("common.add")}</button>
            {editingId ? (
              <button type="button" className="btn-secondary" onClick={() => { setEditingId(null); setForm({ ...EMPTY }); setOpen(false); }}>
                {t("common.cancel")}
              </button>
            ) : null}
          </div>
        </form>
      </Collapsible>

      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>{t("craid.type")}</th>
              <th>{t("craid.title")}</th>
              <th>{t("craid.owner")}</th>
              <th>{t("craid.prob")} / {t("craid.impact")}</th>
              <th>{t("craid.status")}</th>
              <th>{t("craid.due")}</th>
              <th>{t("common.actions")}</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td colSpan={7} className="py-6 text-center text-slate-400">{t("dash.empty")}</td></tr>
            ) : null}
            {items.map((c) => (
              <tr key={c.id}>
                <td>
                  <span className={`badge ${badgeCls[c.type] || ""}`}>{t(`type.${c.type}` as const)}</span>
                </td>
                <td className="min-w-64">
                  <div className="font-medium">{c.title}</div>
                  {c.description ? <div className="mt-0.5 text-xs text-slate-500">{c.description}</div> : null}
                </td>
                <td className="whitespace-nowrap text-slate-600">{c.owner}</td>
                <td className="whitespace-nowrap">
                  {c.probability ? <span className={`badge mr-1 ${badgeCls[c.probability]}`}>{t(`level.${c.probability}` as const)}</span> : null}
                  {c.impact ? <span className={`badge ${badgeCls[c.impact]}`}>{t(`level.${c.impact}` as const)}</span> : null}
                  {!c.probability && !c.impact ? <span className="text-slate-400">—</span> : null}
                </td>
                <td>
                  <button
                    onClick={() => toggleStatus(c)}
                    className={`badge cursor-pointer ${badgeCls[c.status] || "bg-slate-100 text-slate-700"}`}
                    title="Click to change status"
                  >
                    {t(`status.${c.status}` as const)}
                  </button>
                </td>
                <td className={`whitespace-nowrap text-xs ${c.dueDate && c.dueDate < todayIso() && c.status !== "closed" ? "font-semibold text-red-600" : "text-slate-500"}`}>
                  {c.dueDate || "—"}
                </td>
                <td className="whitespace-nowrap">
                  <div className="flex gap-1">
                    <button onClick={() => startEdit(c)} className="btn-secondary !px-2 !py-1 text-xs">{t("common.edit")}</button>
                    <button onClick={() => removeItem("craid", c.id)} className="btn-danger !px-2 !py-1 text-xs">{t("common.delete")}</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

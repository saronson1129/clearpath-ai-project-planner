"use client";

import { useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { Collapsible, badgeCls, todayIso } from "@/components/ui";
import type { CommEntry, Level, Stakeholder } from "@/lib/types";
import type { TabProps } from "./types";

const EMPTY_STAKE: Omit<Stakeholder, "id"> = {
  name: "",
  role: "",
  organization: "",
  email: "",
  influence: "medium",
  interest: "medium",
  communication: "",
};

const EMPTY_COMM: Omit<CommEntry, "id"> = {
  date: "",
  type: "email",
  audience: "",
  subject: "",
  summary: "",
  followUp: "",
};

const COMM_TYPES: CommEntry["type"][] = ["email", "meeting", "call", "report", "other"];

export function CommsTab({ ws, view, access, saveItem, patchItem, removeItem }: TabProps) {
  const { t } = useI18n();
  const readOnly = access.role !== "owner";
  const [sk, setSk] = useState<Omit<Stakeholder, "id">>({ ...EMPTY_STAKE });
  const [skEdit, setSkEdit] = useState<string | null>(null);
  const [cm, setCm] = useState<Omit<CommEntry, "id">>({ ...EMPTY_COMM });
  const [cmEdit, setCmEdit] = useState<string | null>(null);

  async function submitStakeholder(e: React.FormEvent) {
    e.preventDefault();
    if (!sk.name.trim() && !sk.role.trim()) return;
    if (skEdit) await patchItem("stakeholders", skEdit, sk as unknown as Record<string, unknown>);
    else await saveItem("stakeholders", sk as unknown as Record<string, unknown>);
    setSk({ ...EMPTY_STAKE });
    setSkEdit(null);
  }

  async function submitComm(e: React.FormEvent) {
    e.preventDefault();
    const payload = { ...cm, date: cm.date || todayIso() };
    if (!payload.subject.trim()) return;
    if (cmEdit) await patchItem("comms", cmEdit, payload as unknown as Record<string, unknown>);
    else await saveItem("comms", payload as unknown as Record<string, unknown>);
    setCm({ ...EMPTY_COMM });
    setCmEdit(null);
  }

  const sortedComms = [...view.comms].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const originalStake = (id: string) => ws.stakeholders.find((x) => x.id === id);
  const originalComm = (id: string) => ws.comms.find((x) => x.id === id);

  return (
    <div className="space-y-8">
      {readOnly ? <p className="rounded-lg bg-slate-100 p-3 text-xs text-slate-600">{t("team.editOwnerOnly")}</p> : null}
      <section className="space-y-4">
        <h2 className="text-lg font-bold">{t("com.stakeholders")} ({ws.stakeholders.length})</h2>
        {!readOnly ? (
        <Collapsible label={skEdit ? `${t("common.edit")}: ${sk.name || sk.role}` : t("com.addStakeholder")} key={`sk-${skEdit ?? "new"}`}>
          <form onSubmit={submitStakeholder} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="label">{t("common.name")}</label>
              <input className="input" value={sk.name} onChange={(e) => setSk({ ...sk, name: e.target.value })} />
            </div>
            <div>
              <label className="label">{t("com.role")}</label>
              <input className="input" value={sk.role} onChange={(e) => setSk({ ...sk, role: e.target.value })} required />
            </div>
            <div>
              <label className="label">{t("com.org")}</label>
              <input className="input" value={sk.organization} onChange={(e) => setSk({ ...sk, organization: e.target.value })} />
            </div>
            <div>
              <label className="label">{t("com.email")}</label>
              <input type="email" className="input" value={sk.email} onChange={(e) => setSk({ ...sk, email: e.target.value })} />
            </div>
            <div>
              <label className="label">{t("com.influence")}</label>
              <select className="input" value={sk.influence} onChange={(e) => setSk({ ...sk, influence: e.target.value as Level })}>
                {(["low", "medium", "high"] as Level[]).map((l) => <option key={l} value={l}>{t(`level.${l}` as const)}</option>)}
              </select>
            </div>
            <div>
              <label className="label">{t("com.interest")}</label>
              <select className="input" value={sk.interest} onChange={(e) => setSk({ ...sk, interest: e.target.value as Level })}>
                {(["low", "medium", "high"] as Level[]).map((l) => <option key={l} value={l}>{t(`level.${l}` as const)}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="label">{t("com.strategy")}</label>
              <input className="input" value={sk.communication} onChange={(e) => setSk({ ...sk, communication: e.target.value })} />
            </div>
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
              <button type="submit" className="btn-primary">{skEdit ? t("common.save") : t("common.add")}</button>
              {skEdit ? (
                <button type="button" className="btn-secondary" onClick={() => { setSkEdit(null); setSk({ ...EMPTY_STAKE }); }}>{t("common.cancel")}</button>
              ) : null}
            </div>
          </form>
        </Collapsible>
        ) : null}

        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("common.name")}</th>
                <th>{t("com.role")}</th>
                <th>{t("com.org")}</th>
                <th>{t("com.email")}</th>
                <th>{t("com.influence")} / {t("com.interest")}</th>
                <th>{t("com.strategy")}</th>
                <th>{t("common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {ws.stakeholders.length === 0 ? (
                <tr><td colSpan={7} className="py-6 text-center text-slate-400">{t("dash.empty")}</td></tr>
              ) : null}
              {view.stakeholders.map((s) => (
                <tr key={s.id}>
                  <td className="font-medium">{s.name || "—"}</td>
                  <td className="text-slate-600">{s.role}</td>
                  <td className="text-slate-600">{s.organization || "—"}</td>
                  <td className="text-slate-600">{s.email || "—"}</td>
                  <td className="whitespace-nowrap">
                    <span className={`badge mr-1 ${badgeCls[s.influence]}`}>{t(`level.${s.influence}` as const)}</span>
                    <span className={`badge ${badgeCls[s.interest]}`}>{t(`level.${s.interest}` as const)}</span>
                  </td>
                  <td className="max-w-56 text-xs text-slate-500">{s.communication || "—"}</td>
                  <td className="whitespace-nowrap">
                    {readOnly ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <div className="flex gap-1">
                        <button onClick={() => { const o = originalStake(s.id) || s; setSkEdit(o.id); setSk({ ...o }); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="btn-secondary !px-2 !py-1 text-xs">{t("common.edit")}</button>
                        <button onClick={() => removeItem("stakeholders", s.id)} className="btn-danger !px-2 !py-1 text-xs">{t("common.delete")}</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-bold">{t("com.log")} ({ws.comms.length})</h2>
        {!readOnly ? (
        <Collapsible label={cmEdit ? `${t("common.edit")}: ${cm.subject}` : t("com.addEntry")} key={`cm-${cmEdit ?? "new"}`}>
          <form onSubmit={submitComm} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="label">{t("common.date")}</label>
              <input type="date" className="input" value={cm.date || todayIso()} onChange={(e) => setCm({ ...cm, date: e.target.value })} />
            </div>
            <div>
              <label className="label">{t("com.type")}</label>
              <select className="input" value={cm.type} onChange={(e) => setCm({ ...cm, type: e.target.value as CommEntry["type"] })}>
                {COMM_TYPES.map((ty) => (
                  <option key={ty} value={ty}>{ty === "email" ? t("com.email") : t(`com.${ty}` as const)}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="label">{t("com.audience")}</label>
              <input className="input" value={cm.audience} onChange={(e) => setCm({ ...cm, audience: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className="label">{t("com.subject")}</label>
              <input required className="input" value={cm.subject} onChange={(e) => setCm({ ...cm, subject: e.target.value })} />
            </div>
            <div>
              <label className="label">{t("com.followUp")} <span className="normal-case text-slate-400">({t("common.optional")})</span></label>
              <input className="input" value={cm.followUp || ""} onChange={(e) => setCm({ ...cm, followUp: e.target.value })} />
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="label">{t("com.summary")}</label>
              <textarea className="input" rows={2} value={cm.summary} onChange={(e) => setCm({ ...cm, summary: e.target.value })} />
            </div>
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
              <button type="submit" className="btn-primary">{cmEdit ? t("common.save") : t("common.add")}</button>
              {cmEdit ? (
                <button type="button" className="btn-secondary" onClick={() => { setCmEdit(null); setCm({ ...EMPTY_COMM }); }}>{t("common.cancel")}</button>
              ) : null}
            </div>
          </form>
        </Collapsible>
        ) : null}

        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("common.date")}</th>
                <th>{t("com.type")}</th>
                <th>{t("com.audience")}</th>
                <th>{t("com.subject")}</th>
                <th>{t("com.summary")}</th>
                <th>{t("common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {sortedComms.length === 0 ? (
                <tr><td colSpan={6} className="py-6 text-center text-slate-400">{t("dash.empty")}</td></tr>
              ) : null}
              {sortedComms.map((c) => (
                <tr key={c.id}>
                  <td className="whitespace-nowrap text-slate-600">{c.date}</td>
                  <td><span className="badge bg-slate-100 text-slate-700">{c.type === "email" ? t("com.email") : t(`com.${c.type}` as const)}</span></td>
                  <td className="text-slate-600">{c.audience || "—"}</td>
                  <td className="font-medium">{c.subject}</td>
                  <td className="max-w-72 text-xs text-slate-600">
                    {c.summary}
                    {c.followUp ? <div className="mt-1 text-slate-500"><strong>{t("com.followUp")}:</strong> {c.followUp}</div> : null}
                  </td>
                  <td className="whitespace-nowrap">
                    {readOnly ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <div className="flex gap-1">
                        <button onClick={() => { const o = originalComm(c.id) || c; setCmEdit(o.id); setCm({ ...o }); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="btn-secondary !px-2 !py-1 text-xs">{t("common.edit")}</button>
                        <button onClick={() => removeItem("comms", c.id)} className="btn-danger !px-2 !py-1 text-xs">{t("common.delete")}</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

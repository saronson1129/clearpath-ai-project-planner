"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useI18n } from "@/components/I18nProvider";
import type { TabProps } from "./types";

type TeamMember = {
  id: string;
  email: string;
  status: "active" | "pending";
  invitedAt?: string;
  acceptedAt?: string | null;
};

type TeamData = {
  ownerEmail: string;
  seatLimit: number;
  seatsUsed: number;
  members: TeamMember[];
};

const CODE_KEYS: Record<string, string> = {
  seat_limit: "team.seatLimit",
  invalid_email: "team.invalidEmail",
  cannot_invite_owner: "team.cannotInviteOwner",
  already_invited: "team.alreadyInvited",
};

export function TeamTab({ ws }: TabProps) {
  const { t } = useI18n();
  const [data, setData] = useState<TeamData | null>(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/workspaces/${ws.id}/team`, { cache: "no-store" });
      if (!res.ok) throw new Error("team");
      setData((await res.json()) as TeamData);
    } catch {
      setNotice({ kind: "error", text: t("team.loadError") });
    } finally {
      setLoading(false);
    }
  }, [ws.id, t]);

  useEffect(() => {
    load();
  }, [load]);

  async function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy("invite");
    setNotice(null);
    try {
      const res = await fetch(`/api/workspaces/${ws.id}/team`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const key = CODE_KEYS[body.code as string];
        setNotice({ kind: "error", text: key ? t(key) : t("team.inviteError") });
        return;
      }
      const sentTo = email.trim().toLowerCase();
      setEmail("");
      setNotice({ kind: "ok", text: t("team.invitedOk").replace("{email}", sentTo) });
      await load();
    } catch {
      setNotice({ kind: "error", text: t("team.inviteError") });
    } finally {
      setBusy(null);
    }
  }

  async function remove(member: TeamMember) {
    setBusy(member.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/workspaces/${ws.id}/team/${member.id}`, { method: "DELETE" });
      if (!res.ok) {
        setNotice({ kind: "error", text: t("team.removeError") });
        return;
      }
      await load();
    } catch {
      setNotice({ kind: "error", text: t("team.removeError") });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">{t("team.title")}</h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">{t("team.subtitle")}</p>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">{t("common.loading")}</p>
      ) : data ? (
        <>
          <div className="card space-y-2 !p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm">
                <span className="text-slate-500">{t("team.ownerLabel")}:</span>{" "}
                <span className="font-semibold text-slate-900">{data.ownerEmail || "—"}</span>
              </div>
              <span className="badge bg-brand-50 text-brand-700">
                {t("team.seatsUsed").replace("{used}", String(data.seatsUsed)).replace("{limit}", String(data.seatLimit))}
              </span>
            </div>
            <p className="text-xs text-slate-500">{t("team.noEmailNote")}</p>
          </div>

          <div className="card space-y-3 !p-4">
            <form onSubmit={invite} className="space-y-2">
              <label className="label" htmlFor="team-invite-email">{t("team.inviteLabel")}</label>
              <div className="flex flex-wrap gap-2">
                <input
                  id="team-invite-email"
                  type="email"
                  autoComplete="off"
                  className="input max-w-sm"
                  placeholder={t("team.invitePlaceholder")}
                  value={email}
                  disabled={busy !== null}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                <button type="submit" disabled={busy !== null || !email.trim()} className="btn-primary !py-1.5 text-xs">
                  {busy === "invite" ? t("team.inviting") : t("team.inviteButton")}
                </button>
              </div>
            </form>
            {notice ? (
              <p className={`rounded-lg p-2 text-xs ${notice.kind === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
                {notice.text}
              </p>
            ) : null}
          </div>

          <section className="space-y-2">
            <h3 className="text-sm font-bold">{t("team.membersHeading")}</h3>
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Email</th>
                    <th>{t("common.status")}</th>
                    <th>{t("common.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="font-medium">{data.ownerEmail || "—"}</td>
                    <td>
                      <span className="badge bg-emerald-100 text-emerald-800">{t("team.ownerLabel")}</span>
                    </td>
                    <td className="text-xs text-slate-400">—</td>
                  </tr>
                  {data.members.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-5 text-center text-slate-400">{t("team.empty")}</td>
                    </tr>
                  ) : null}
                  {data.members.map((m) => (
                    <tr key={m.id}>
                      <td className="font-medium">{m.email}</td>
                      <td>
                        <span className={`badge ${m.status === "active" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                          {m.status === "active" ? t("team.statusActive") : t("team.statusPending")}
                        </span>
                      </td>
                      <td>
                        <button type="button" disabled={busy !== null} onClick={() => remove(m)} className="btn-danger !px-2 !py-1 text-xs">
                          {m.status === "active" ? t("team.remove") : t("team.cancelInvite")}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}

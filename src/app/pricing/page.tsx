"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { PlanBlocked, planNameKey, type ClientPlanAccess } from "@/components/PlanNotice";

type PlanName = "trial" | "starter" | "pro" | "team";
type PaidPlan = "starter" | "pro" | "team";

type BillingStatus = {
  profile: { plan: PlanName; status: string; trialEndsAt: string; stripeCustomerId?: string };
  access?: ClientPlanAccess;
  stripeConfigured: boolean;
  stripeMode?: "live" | "test";
  demoMode: boolean;
};

const PAID: { key: PaidPlan; priceKey: string; descKey: string; features: string[]; highlight?: boolean }[] = [
  { key: "starter", priceKey: "pl.starterPrice", descKey: "pl.starterDesc", features: ["pl.starterF1", "pl.starterF2", "pl.starterF3"] },
  { key: "pro", priceKey: "pri.proPrice", descKey: "pl.proDesc", features: ["pl.proF1", "pl.proF2", "pl.proF3", "pl.proF4"], highlight: true },
  { key: "team", priceKey: "pl.teamPrice", descKey: "pl.teamDesc", features: ["pl.teamF1", "pl.teamF2", "pl.teamF3"] },
];

// Team seats are not built yet. Set this to true to turn the Team card back into a Checkout button.
const TEAM_CHECKOUT_OPEN = false;

export default function PricingPage() {
  const { t } = useI18n();
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [busy, setBusy] = useState<PaidPlan | null>(null);
  const [portalBusy, setPortalBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "warn" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/billing/status", { cache: "no-store" });
      if (!res.ok) return;
      setStatus(await res.json());
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    load();
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get("checkout");
    const sessionId = params.get("session_id");
    if (checkout === "success" && sessionId) {
      fetch("/api/billing/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
      })
        .then(async (res) => {
          const data = await res.json();
          if (res.ok) {
            setNotice({ kind: "ok", text: t("pl.checkoutSuccess") });
            load();
          } else {
            setNotice({ kind: "error", text: data.error || t("common.error") });
          }
        })
        .catch(() => setNotice({ kind: "error", text: t("common.error") }));
      window.history.replaceState({}, "", "/pricing");
    } else if (checkout === "cancel") {
      setNotice({ kind: "warn", text: t("pri.checkoutCancel") });
      window.history.replaceState({}, "", "/pricing");
    }
  }, [load, t]);

  async function choosePlan(plan: PaidPlan) {
    setBusy(plan);
    setNotice(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      const data = await res.json();
      if (data.configured && data.url) {
        window.location.href = data.url;
        return;
      }
      if (data.configured === false) {
        setNotice({ kind: "warn", text: t("pri.stripeNoteLive") });
      } else {
        setNotice({ kind: "error", text: data.error || t("common.error") });
      }
    } catch {
      setNotice({ kind: "error", text: t("common.error") });
    } finally {
      setBusy(null);
    }
  }

  async function openPortal() {
    setPortalBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const data = await res.json();
      if (data.configured && data.url) {
        window.location.href = data.url;
        return;
      }
      if (data.configured === false) {
        setNotice({ kind: "warn", text: t("pri.stripeNoteLive") });
      } else {
        setNotice({ kind: "error", text: data.error || t("pri.portalError") });
      }
    } catch {
      setNotice({ kind: "error", text: t("pri.portalError") });
    } finally {
      setPortalBusy(false);
    }
  }

  const plan = status?.profile.plan || "trial";
  const access = status?.access;
  const isPaid = plan === "starter" || plan === "pro" || plan === "team";
  const isPaidActive = isPaid && status?.profile.status === "active";
  const hasCustomer = Boolean(status?.profile.stripeCustomerId);
  const showPortal = Boolean(status?.stripeConfigured) && (hasCustomer || isPaid);
  const planName = t(planNameKey(plan));

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h1 className="text-3xl font-bold">{t("pri.title")}</h1>
        <p className="mt-1 text-slate-600">{t("pri.subtitle")}</p>
      </div>

      {notice ? (
        <div
          className={`mx-auto max-w-2xl rounded-xl border p-4 text-sm ${
            notice.kind === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : notice.kind === "warn"
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-red-200 bg-red-50 text-red-700"
          }`}
          role="status"
        >
          {notice.text}
        </div>
      ) : null}

      <div className="card mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 !p-4">
        <div className="text-sm">
          <span className="text-slate-500">{t("pri.currentPlan")}:</span>{" "}
          <span className="font-semibold text-slate-900">{planName}</span>
          {plan === "trial" && status?.profile.trialEndsAt ? (
            <span className="ml-2 text-xs text-slate-500">
              · {t("pri.trialEnds")}: {status.profile.trialEndsAt.slice(0, 10)}
            </span>
          ) : null}
          <p className="mt-1 text-xs text-slate-600">{plan === "trial" ? t("pl.trialSummary") : t("pl.pricingNote")}</p>
          {access?.expired ? <PlanBlocked messageKey="pl.expiredNote" /> : null}
        </div>
        {showPortal ? (
          <button onClick={openPortal} disabled={portalBusy} className="btn-secondary text-sm">
            {portalBusy ? t("pri.manageProcessing") : t("pl.manage")}
          </button>
        ) : null}
      </div>

      {isPaidActive ? (
        <p className="mx-auto max-w-4xl rounded-lg bg-brand-50 p-3 text-center text-sm text-brand-800">
          {t("pl.switchNote").replace("{plan}", planName)}
        </p>
      ) : null}

      <div className="mx-auto grid max-w-5xl gap-5 md:grid-cols-3">
        {PAID.map((p) => {
          const name = t(p.key === "starter" ? "pl.planStarter" : p.key === "pro" ? "pl.planPro" : "pl.planTeam");
          const isCurrent = plan === p.key;
          return (
            <div
              key={p.key}
              className={`card flex flex-col space-y-4 ${p.highlight ? "border-brand-500 ring-2 ring-brand-100" : ""}`}
            >
              <div>
                <h2 className="text-lg font-bold">{name}</h2>
                <div className="mt-2 text-3xl font-extrabold">
                  {t(p.priceKey)}
                  <span className="ml-1 text-sm font-normal text-slate-500">{t("pri.perMonth")}</span>
                </div>
                <p className="mt-2 text-sm text-slate-600">{t(p.descKey)}</p>
              </div>
              <ul className="space-y-1 text-sm text-slate-700">
                {p.features.map((f) => (
                  <li key={f}>✓ {t(f)}</li>
                ))}
              </ul>
              <div className="mt-auto space-y-2">
                {isCurrent ? (
                  <span className="badge bg-emerald-100 text-emerald-800">
                    {t("pri.currentPlan")}: {name}
                  </span>
                ) : null}
                {!isPaidActive ? (
                  p.key === "team" && !TEAM_CHECKOUT_OPEN ? (
                    <div className="space-y-1">
                      <span className="block w-full cursor-not-allowed rounded-lg bg-slate-100 px-3 py-2 text-center text-sm font-semibold text-slate-500">
                        {t("pl.teamComingSoon")}
                      </span>
                      <p className="text-xs text-slate-500">{t("pl.teamComingSoonNote")}</p>
                    </div>
                  ) : (
                    <button
                      onClick={() => choosePlan(p.key)}
                      disabled={busy !== null}
                      className={`${p.highlight ? "btn-primary" : "btn-secondary"} w-full`}
                    >
                      {busy === p.key ? t("pri.processing") : t("pl.choose").replace("{plan}", name)}
                    </button>
                  )
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mx-auto max-w-4xl space-y-2 text-center text-xs text-slate-500">
        {status && !status.stripeConfigured ? (
          <p className="rounded-lg bg-amber-50 p-3 text-amber-900">{t("pri.stripeNoteLive")}</p>
        ) : status?.stripeMode === "test" ? (
          <p className="rounded-lg bg-slate-100 p-3 text-slate-600">{t("pri.testMode")}</p>
        ) : status?.stripeConfigured ? (
          <p className="rounded-lg bg-slate-100 p-3 text-slate-600">{t("pri.liveNote")}</p>
        ) : null}
        <p>
          <Link href="/dashboard" className="text-brand-700 underline">
            {t("nav.dashboard")}
          </Link>
        </p>
      </div>
    </div>
  );
}

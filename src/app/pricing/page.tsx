"use client";

import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";

type BillingStatus = {
  profile: { plan: "trial" | "pro"; status: string; trialEndsAt: string; stripeCustomerId?: string };
  stripeConfigured: boolean;
  stripeMode?: "live" | "test";
  demoMode: boolean;
};

export default function PricingPage() {
  const { t } = useI18n();
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [busy, setBusy] = useState(false);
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
            setNotice({ kind: "ok", text: t("pri.checkoutSuccess") });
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

  async function upgrade() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/billing/checkout", { method: "POST" });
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
      setBusy(false);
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
  const hasCustomer = Boolean(status?.profile.stripeCustomerId);
  const showPortal = Boolean(status?.stripeConfigured) && (plan === "pro" || hasCustomer);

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

      <div className="mx-auto grid max-w-4xl gap-5 md:grid-cols-2">
        <div className="card flex flex-col space-y-4">
          <div>
            <h2 className="text-lg font-bold">{t("pri.trial")}</h2>
            <div className="mt-2 text-3xl font-extrabold">
              {t("pri.trialPrice")}
              <span className="ml-1 text-sm font-normal text-slate-500">/ 14 days</span>
            </div>
            <p className="mt-2 text-sm text-slate-600">{t("pri.trialDesc")}</p>
          </div>
          <ul className="space-y-1 text-sm text-slate-700">
            <li>✓ {t("home.f1")}</li>
            <li>✓ {t("home.f2")}</li>
            <li>✓ {t("home.f3")}</li>
            <li>✓ {t("home.f4")}</li>
          </ul>
          <div className="mt-auto">
            {plan === "trial" ? (
              <span className="badge bg-brand-100 text-brand-700">{t("pri.currentPlan")}</span>
            ) : null}
            {status?.profile.trialEndsAt ? (
              <p className="mt-2 text-xs text-slate-500">
                {t("pri.trialEnds")}: {status.profile.trialEndsAt.slice(0, 10)}
              </p>
            ) : null}
          </div>
        </div>

        <div className="card flex flex-col space-y-4 border-brand-500 ring-2 ring-brand-100">
          <div>
            <h2 className="text-lg font-bold">{t("pri.pro")}</h2>
            <div className="mt-2 text-3xl font-extrabold">
              {t("pri.proPrice")}
              <span className="ml-1 text-sm font-normal text-slate-500">{t("pri.perMonth")}</span>
            </div>
            <p className="mt-2 text-sm text-slate-600">{t("pri.proDesc")}</p>
          </div>
          <ul className="space-y-1 text-sm text-slate-700">
            <li>✓ Unlimited workspaces</li>
            <li>✓ Excel and Word exports</li>
            <li>✓ PM tool connectors</li>
            <li>✓ Priority support</li>
          </ul>
          <div className="mt-auto space-y-2">
            {plan === "pro" ? (
              <span className="badge bg-emerald-100 text-emerald-800">{t("pri.currentPlan")}: Pro</span>
            ) : null}
            {showPortal ? (
              <button onClick={openPortal} disabled={portalBusy} className="btn-primary w-full">
                {portalBusy ? t("pri.manageProcessing") : t("pri.manage")}
              </button>
            ) : null}
            {plan !== "pro" ? (
              <button onClick={upgrade} disabled={busy} className="btn-primary w-full">
                {busy ? t("pri.processing") : t("pri.upgrade")}
              </button>
            ) : null}
            {status && !status.stripeConfigured ? (
              <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">{t("pri.stripeNoteLive")}</p>
            ) : status?.stripeMode === "test" ? (
              <p className="rounded-lg bg-slate-100 p-3 text-xs text-slate-600">{t("pri.testMode")}</p>
            ) : status?.stripeConfigured ? (
              <p className="rounded-lg bg-slate-100 p-3 text-xs text-slate-600">{t("pri.liveNote")}</p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

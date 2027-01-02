"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useI18n } from "./I18nProvider";
import { LOCALES, LOCALE_NAMES, type Locale } from "@/lib/i18n";

const supabaseOn = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

export function Header() {
  const { locale, setLocale, t } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);
  const [plan, setPlan] = useState<string | null>(null);

  useEffect(() => {
    if (!supabaseOn) return;
    import("@/lib/supabase/client").then(({ createSupabaseBrowserClient }) => {
      const supabase = createSupabaseBrowserClient();
      supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
    });
  }, []);

  useEffect(() => {
    if (!supabaseOn) return;
    let live = true;
    fetch("/api/billing/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const p = data?.profile?.plan;
        if (live && typeof p === "string") setPlan(p);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  function planKey(p: string): string {
    if (p === "starter") return "pl.planStarter";
    if (p === "pro") return "pl.planPro";
    if (p === "team") return "pl.planTeam";
    return "pl.planTrial";
  }

  async function signOut() {
    if (supabaseOn) {
      const { createSupabaseBrowserClient } = await import("@/lib/supabase/client");
      await createSupabaseBrowserClient().auth.signOut();
    }
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
        <Link href="/" aria-label="ClearPath Project & Benefits Solutions" className="flex items-center gap-2 font-bold text-brand-700">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-sm font-black text-white">CP</span>
          <span className="hidden sm:inline">ClearPath</span>
        </Link>
        <nav className="ml-2 flex items-center gap-1 text-sm">
          <Link href="/dashboard" className="rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900">
            {t("nav.dashboard")}
          </Link>
          <Link href="/pricing" className="rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900">
            {t("nav.pricing")}
          </Link>
          <Link href="/proposalpro" className="rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900">
            ProposalPro
          </Link>
          <Link href="/open-enrollment" className="rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900">
            Open Enrollment
          </Link>
          <Link href="/benefits" className="rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900">
            Benefits Review
          </Link>
          {plan ? (
            <span className="hidden rounded-lg bg-brand-50 px-2 py-1 text-xs font-medium text-brand-700 sm:inline">
              {t("pl.planLabel")}: {t(planKey(plan))}
            </span>
          ) : null}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <label className="sr-only" htmlFor="lang-select">{t("lang.label")}</label>
          <select
            id="lang-select"
            aria-label={t("lang.label")}
            value={locale}
            onChange={(e) => setLocale(e.target.value as Locale)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700"
          >
            {LOCALES.map((l) => (
              <option key={l} value={l}>
                {LOCALE_NAMES[l]}
              </option>
            ))}
          </select>
          {supabaseOn ? (
            email ? (
              <>
                <span className="hidden text-xs text-slate-500 md:inline">{email}</span>
                <button onClick={signOut} className="btn-secondary !py-1.5 text-xs">
                  {t("nav.signOut")}
                </button>
              </>
            ) : (
              <Link href="/login" className="btn-primary !py-1.5 text-xs">
                {t("nav.signIn")}
              </Link>
            )
          ) : null}
        </div>
      </div>
    </header>
  );
}

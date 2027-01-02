"use client";

import Link from "next/link";
import { useI18n } from "@/components/I18nProvider";

export default function HomePage() {
  const { t } = useI18n();
  const features = [t("home.f1"), t("home.f2"), t("home.f3"), t("home.f4")];
  return (
    <div className="space-y-10">
      <section className="rounded-2xl bg-gradient-to-br from-brand-700 via-brand-600 to-emerald-500 px-6 py-14 text-white shadow-lg sm:px-12">
        <div className="max-w-3xl space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-100 sm:text-sm">{t("tagline")}</p>
          <h1 className="text-3xl font-extrabold leading-tight sm:text-5xl">{t("home.hero")}</h1>
          <p className="text-base text-emerald-50 sm:text-lg">{t("home.sub")}</p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link href="/dashboard" className="btn bg-white px-5 py-2.5 font-semibold text-brand-700 hover:bg-emerald-50">
              {t("home.cta")} →
            </Link>
            <Link href="/pricing" className="btn border border-white/40 bg-white/10 px-5 py-2.5 text-white hover:bg-white/20">
              {t("nav.pricing")}
            </Link>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {features.map((f, i) => (
          <div key={i} className="card flex items-start gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-700">
              {i + 1}
            </span>
            <p className="text-sm text-slate-700">{f}</p>
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        {t("home.demoMode")}
      </section>
    </div>
  );
}

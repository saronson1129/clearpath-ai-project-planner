"use client";

import { useState } from "react";

export function Stat({ label, value, hint, tone = "default" }: { label: string; value: string; hint?: string; tone?: "default" | "good" | "warn" | "bad" }) {
  const toneCls =
    tone === "good" ? "text-emerald-700" : tone === "warn" ? "text-amber-600" : tone === "bad" ? "text-red-600" : "text-slate-900";
  return (
    <div className="card !p-4">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-bold ${toneCls}`}>{value}</div>
      {hint ? <div className="mt-1 text-xs text-slate-500">{hint}</div> : null}
    </div>
  );
}

export function ProgressBar({ value, tone }: { value: number; tone?: "good" | "warn" | "bad" }) {
  const v = Math.max(0, Math.min(100, value));
  const color = tone === "bad" ? "bg-red-500" : tone === "warn" ? "bg-amber-500" : "bg-brand-600";
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${v}%` }} />
    </div>
  );
}

export function Collapsible({ label, children, defaultOpen = false }: { label: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="card !p-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold text-brand-700 hover:bg-slate-50"
      >
        <span>{open ? "− " : "+ "}{label}</span>
      </button>
      {open ? <div className="border-t border-slate-200 p-4">{children}</div> : null}
    </div>
  );
}

export function money(n: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(n || 0);
  } catch {
    return `${currency} ${Math.round(n || 0).toLocaleString()}`;
  }
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export const badgeCls: Record<string, string> = {
  open: "bg-amber-100 text-amber-800",
  mitigating: "bg-blue-100 text-blue-800",
  closed: "bg-emerald-100 text-emerald-800",
  planned: "bg-slate-100 text-slate-700",
  at_risk: "bg-red-100 text-red-700",
  done: "bg-emerald-100 text-emerald-800",
  high: "bg-red-100 text-red-700",
  medium: "bg-amber-100 text-amber-800",
  low: "bg-slate-100 text-slate-600",
  risk: "bg-red-50 text-red-700",
  issue: "bg-orange-100 text-orange-800",
  constraint: "bg-purple-100 text-purple-800",
  assumption: "bg-sky-100 text-sky-800",
  dependency: "bg-teal-100 text-teal-800",
};

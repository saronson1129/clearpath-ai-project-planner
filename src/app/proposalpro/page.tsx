import type { Metadata } from "next";
import Link from "next/link";
import { ProposalProForm } from "@/components/ProposalProForm";
import { PROPOSALPRO_EMAIL, PROPOSAL_PACKAGES } from "@/lib/proposalPro";

export const metadata: Metadata = {
  title: "ProposalPro · ClearPath Project & Benefits Solutions",
  description:
    "ClearPath Project & Benefits Solutions writes your proposal, RFP response, or statement of work for you. Drafted with the ClearPath planner and reviewed by a PMP-certified project manager.",
};

const STEPS: { title: string; text: string }[] = [
  { title: "Send your notes", text: "Share the RFP, requirements, or rough notes and your target deadline." },
  { title: "Get an outline", text: "I send a short outline and confirm the scope, page limit, and package." },
  { title: "Get the draft", text: "The document is drafted with the ClearPath planner and sent for your review." },
  { title: "Quality check", text: "A PMP-certified project manager checks accuracy, consistency, requirements coverage, tone, formatting, and unsupported claims." },
  { title: "Final files", text: "You get the reviewed final files in the format you need, after your edit rounds." },
];

export default function ProposalProPage() {
  return (
    <div className="space-y-10">
      <section className="rounded-2xl bg-gradient-to-br from-brand-700 via-brand-600 to-emerald-500 px-6 py-12 text-white shadow-lg sm:px-12">
        <div className="max-w-3xl space-y-4">
          <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-emerald-50">
            ProposalPro · Done-for-you writing
          </span>
          <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">
            I will turn your RFP, requirements, or rough notes into a client-ready proposal, RFP response, or SOW.
          </h1>
          <p className="text-base text-emerald-50 sm:text-lg">
            ClearPath writes the document for you. Every document is drafted with the ClearPath planner, then reviewed and
            improved by a PMP-certified project manager before you get it. You never receive raw AI output.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link href="#intake" className="btn bg-white px-5 py-2.5 font-semibold text-brand-700 hover:bg-emerald-50">
              Request a proposal →
            </Link>
            <Link href="#packages" className="btn border border-white/40 bg-white/10 px-5 py-2.5 text-white hover:bg-white/20">
              See the packages
            </Link>
          </div>
        </div>
      </section>

      <section id="packages" className="space-y-5">
        <div className="text-center">
          <h2 className="text-2xl font-bold">Fixed packages</h2>
          <p className="mt-1 text-slate-600">One fixed price per package. Choose the size that fits your document.</p>
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          {PROPOSAL_PACKAGES.map((p) => (
            <div
              key={p.id}
              className={`card flex flex-col space-y-4 ${p.id === "response" ? "border-brand-500 ring-2 ring-brand-100" : ""}`}
            >
              <div>
                <h3 className="text-lg font-bold">{p.name}</h3>
                <div className="mt-2 text-3xl font-extrabold">{p.price}</div>
                <p className="mt-2 text-sm text-slate-600">{p.summary}</p>
              </div>
              <ul className="space-y-1 text-sm text-slate-700">
                {p.features.map((f) => (
                  <li key={f}>✓ {f}</li>
                ))}
              </ul>
              <div className="mt-auto">
                <Link href={`#intake`} className={`${p.id === "response" ? "btn-primary" : "btn-secondary"} w-full`}>
                  Choose {p.name}
                </Link>
              </div>
            </div>
          ))}
        </div>
        <p className="text-center text-xs text-slate-500">
          Prices are in USD. Payment is arranged by email after intake. If your document is larger than the package limits, I will
          suggest the right package before any work starts.
        </p>
      </section>

      <section className="space-y-5">
        <div className="text-center">
          <h2 className="text-2xl font-bold">How it works</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {STEPS.map((s, i) => (
            <div key={s.title} className="card flex flex-col gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-700">
                {i + 1}
              </span>
              <h3 className="text-sm font-semibold text-slate-900">{s.title}</h3>
              <p className="text-sm text-slate-600">{s.text}</p>
            </div>
          ))}
        </div>
        <div className="mx-auto max-w-4xl rounded-xl border border-brand-100 bg-brand-50 p-4 text-sm text-brand-800">
          <strong>Quality check:</strong> every document is reviewed by a PMP-certified project manager for accuracy, consistency,
          requirements coverage, tone, formatting, and unsupported claims.
        </div>
      </section>

      <section id="intake" className="mx-auto max-w-3xl space-y-5 scroll-mt-20">
        <div className="text-center">
          <h2 className="text-2xl font-bold">Request your document</h2>
          <p className="mt-1 text-slate-600">Tell me what you need. I will reply by email with the next steps and payment details.</p>
        </div>
        <ProposalProForm />
        <p className="text-center text-sm text-slate-600">
          Prefer email? Write to{" "}
          <a href={`mailto:${PROPOSALPRO_EMAIL}`} className="font-medium text-brand-700 underline">
            {PROPOSALPRO_EMAIL}
          </a>
          .
        </p>
      </section>

      <section className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Prefer to write it yourself?</h2>
        <p className="mt-1">
          ClearPath Project & Benefits Solutions builds the plan, budget, risk log, and reports in the app.{" "}
          <Link href="/pricing" className="font-medium text-brand-700 underline">
            See planner plans
          </Link>
          .
        </p>
      </section>
    </div>
  );
}

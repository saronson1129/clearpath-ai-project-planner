import type { Metadata } from "next";
import Link from "next/link";
import { BenefitsAiHelper } from "@/components/BenefitsAiHelper";
import { BenefitsReviewForm } from "@/components/BenefitsReviewForm";
import {
  BENEFITS_REVIEW_EMAIL,
  BENEFITS_REVIEW_PHONE,
  BENEFITS_REVIEW_PHONE_TEL,
} from "@/lib/benefitsReview";

export const metadata: Metadata = {
  title: "Free Benefits Review for Florida Employers · ClearPath Project & Benefits Solutions",
  description:
    "Supplemental benefits for Florida employers that work alongside your current health plan. No disruption. No wait for open enrollment. Request a free benefits review.",
};

const EMPLOYEE_ITEMS: { title: string; text: string }[] = [
  { title: "Virtual urgent & primary care", text: "$0 copay. 24/7. Ages 12 and up." },
  { title: "Prescriptions", text: "1,000+ meds at $0 copay. 70,000+ pharmacies." },
  { title: "Lab testing", text: "80+ screenings at $0 copay." },
  { title: "Mental health support", text: "Therapy, psychiatry and counseling." },
  { title: "Care navigation", text: "Help with bills, claims and referrals." },
  { title: "Cash benefits", text: "Hospital indemnity or accident plan payments." },
];

const EMPLOYER_ITEMS: string[] = [
  "No change to your current health plan.",
  "Enroll now. No need to wait for open enrollment.",
  "Pre-tax premium runs through your payroll system.",
  "Free projection: gross savings, admin fee and net savings.",
  "Implementation in about 5 to 8 weeks.",
];

export default function BenefitsPage() {
  return (
    <div className="space-y-10">
      <section className="rounded-2xl bg-gradient-to-br from-brand-700 via-brand-600 to-emerald-500 px-6 py-12 text-white shadow-lg sm:px-12">
        <div className="max-w-3xl space-y-4">
          <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-emerald-50">
            ClearPath · Licensed in Florida
          </span>
          <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">
            A better benefits story for your hourly team.
          </h1>
          <p className="text-base text-emerald-50 sm:text-lg">
            Supplemental benefits that work alongside your current health plan. No disruption. No wait for open
            enrollment.
          </p>
          <p className="text-sm text-emerald-50">Serving employers in Florida.</p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link href="#review" className="btn bg-white px-5 py-2.5 font-semibold text-brand-700 hover:bg-emerald-50">
              Free benefits review →
            </Link>
            <Link href="#flyer" className="btn border border-white/40 bg-white/10 px-5 py-2.5 text-white hover:bg-white/20">
              View the flyer
            </Link>
          </div>
        </div>
      </section>

      <section className="space-y-5">
        <div className="text-center">
          <h2 className="text-2xl font-bold">What employees get</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {EMPLOYEE_ITEMS.map((item) => (
            <div key={item.title} className="card flex gap-3">
              <span
                aria-hidden
                className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white"
              >
                ✓
              </span>
              <div>
                <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                <p className="mt-1 text-sm text-slate-600">{item.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-brand-100 bg-white p-6 shadow-sm">
        <h2 className="text-sm font-bold uppercase tracking-wide text-brand-700">For the employer</h2>
        <ul className="mt-4 space-y-2 text-slate-700">
          {EMPLOYER_ITEMS.map((item) => (
            <li key={item} className="flex gap-3">
              <span aria-hidden className="text-brand-600">
                •
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      <section id="review" className="scroll-mt-20 space-y-5">
        <div className="rounded-2xl bg-brand-700 px-6 py-8 text-white shadow-lg sm:px-10">
          <h2 className="text-2xl font-extrabold sm:text-3xl">Free benefits review</h2>
          <p className="mt-2 text-base text-emerald-50">
            Send your census or a payroll report. We send back a savings projection.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-x-8 gap-y-2 text-sm sm:text-base">
            <span className="font-semibold">ClearPath</span>
            <a href={`tel:${BENEFITS_REVIEW_PHONE_TEL}`} className="font-semibold underline hover:text-emerald-100">
              {BENEFITS_REVIEW_PHONE}
            </a>
            <a href={`mailto:${BENEFITS_REVIEW_EMAIL}`} className="font-semibold underline hover:text-emerald-100">
              {BENEFITS_REVIEW_EMAIL}
            </a>
          </div>
          <p className="mt-3 text-sm text-emerald-50">Licensed in Florida · Serving employers in Florida.</p>
        </div>

        <div className="mx-auto max-w-3xl space-y-4">
          <div className="text-center">
            <h3 className="text-xl font-bold">Request your free benefits review</h3>
            <p className="mt-1 text-sm text-slate-600">
              Tell us about your team. ClearPath will contact you to arrange the review.
            </p>
          </div>
          <BenefitsReviewForm />
          <p className="text-center text-sm text-slate-600">
            Prefer to call or email?{" "}
            <a href={`tel:${BENEFITS_REVIEW_PHONE_TEL}`} className="font-medium text-brand-700 underline">
              {BENEFITS_REVIEW_PHONE}
            </a>{" "}
            ·{" "}
            <a href={`mailto:${BENEFITS_REVIEW_EMAIL}`} className="font-medium text-brand-700 underline">
              {BENEFITS_REVIEW_EMAIL}
            </a>
          </p>
        </div>
      </section>

      <section id="ask" className="mx-auto max-w-3xl scroll-mt-20 space-y-5">
        <div className="text-center">
          <h2 className="text-2xl font-bold">Ask about these programs</h2>
          <p className="mt-1 text-slate-600">
            Have a question about how these supplemental benefits work? Enter your name and work email, then ask.
          </p>
        </div>
        <BenefitsAiHelper />
        <p className="text-center text-xs text-slate-500">
          This is an AI helper. It answers from the approved facts on this page only. For plan-specific details, prices,
          eligibility or enrollment, ClearPath will follow up. AI answers are general information, not plan documents,
          and not tax or legal advice.
        </p>
      </section>

      <section id="flyer" className="scroll-mt-20 space-y-5">
        <div className="text-center">
          <h2 className="text-2xl font-bold">The flyer</h2>
          <p className="mt-1 text-slate-600">View, save or print the benefits flyer to share with your team.</p>
        </div>
        <div className="mx-auto max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-white p-2 shadow-sm sm:p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/benefits-flyer.svg"
            alt="ClearPath Project & Benefits Solutions flyer: A better benefits story for your hourly team. Free benefits review with ClearPath, (352) 724-5025, clearpathsolutions14@gmail.com."
            width={1128}
            height={1500}
            className="h-auto w-full"
          />
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <a
            href="/benefits-flyer.svg"
            target="_blank"
            rel="noreferrer"
            className="btn-secondary px-5 py-2.5"
          >
            Open the flyer
          </a>
          <a href="/benefits-flyer.svg" download="clearpath-benefits-flyer.svg" className="btn-primary px-5 py-2.5">
            Save the flyer
          </a>
        </div>
      </section>

      <p className="mx-auto max-w-3xl text-center text-xs text-slate-500">
        Supplemental benefits only. They do not replace major medical insurance. Plan details, exclusions and state
        availability are set by the plan documents. Savings figures are illustrations and depend on your payroll,
        enrollment and state. AI helper answers are general information only: they are not plan documents and not tax
        or legal advice.
      </p>
    </div>
  );
}

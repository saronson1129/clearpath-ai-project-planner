import type { Metadata } from "next";
import Link from "next/link";
import { OpenEnrollmentGenerator } from "@/components/OpenEnrollmentGenerator";

export const metadata: Metadata = {
  title: "Open Enrollment Plan Generator · ClearPath Project & Benefits Solutions",
  description:
    "Build a tailored open enrollment project plan with calculated dates, dependencies, an Excel workbook and MS Project XML.",
};

export default function OpenEnrollmentPage() {
  return (
    <div className="space-y-10">
      <section className="rounded-2xl bg-gradient-to-br from-brand-700 via-brand-600 to-teal-500 px-6 py-12 text-white shadow-lg sm:px-12">
        <div className="max-w-3xl space-y-4">
          <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-teal-50">
            Free tool · Open Enrollment Plan Generator
          </span>
          <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">Build your open enrollment project plan in one minute.</h1>
          <p className="text-base text-teal-50 sm:text-lg">
            Enter your open enrollment dates and plan year start date. The generator builds a 42-task project plan with owners,
            working-day dates, dependencies, a communications schedule and milestones. Download it as an Excel workbook or
            MS Project XML, or open it in ClearPath.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link href="#generator" className="btn bg-white px-5 py-2.5 font-semibold text-brand-700 hover:bg-teal-50">
              Build my plan →
            </Link>
            <Link href="/pricing" className="btn border border-white/40 bg-white/10 px-5 py-2.5 text-white hover:bg-white/20">
              See ClearPath plans
            </Link>
          </div>
        </div>
      </section>

      <section id="generator" className="scroll-mt-20">
        <OpenEnrollmentGenerator />
      </section>

      <section className="card space-y-2 text-sm text-slate-600">
        <h2 className="text-base font-semibold text-slate-900">How the dates and dependencies work</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>All dates use working days (Monday to Friday) and start from your open enrollment start date, open enrollment end date and plan year start date.</li>
          <li>Every task has an owner role, a start date, a due date and a status of Not started.</li>
          <li>Every dependency is finish-to-start: the predecessor task finishes before the next task starts. If your dates cannot fit the task sequence, the generator shows a clear error with the date to change.</li>
          <li>The Excel workbook has four tabs: Open Enrollment Timeline, Task Tracker, Communications and Readiness.</li>
          <li>Open in planner saves the plan as a normal ClearPath project. You can then export it to MS Project, Trello, Monday, Asana and Jira.</li>
        </ul>
        <p className="pt-1">
          Want a done-for-you proposal or RFP response? See{" "}
          <Link href="/proposalpro" className="font-medium text-brand-700 underline">
            ProposalPro
          </Link>
          .
        </p>
      </section>
    </div>
  );
}

"use client";

import { useState } from "react";
import { BENEFITS_LIMITS, BENEFITS_REVIEW_EMAIL, BENEFITS_REVIEW_PHONE } from "@/lib/benefitsReview";

export function BenefitsReviewForm() {
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [employees, setEmployees] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/benefits-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, company, email, phone, employees, message }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setResult({
          kind: "ok",
          text: `Thank you, ${name.trim().split(/\s+/)[0] || "there"}. Your request is in. ClearPath will contact you to arrange your free benefits review and savings projection.`,
        });
        setName("");
        setCompany("");
        setEmail("");
        setPhone("");
        setEmployees("");
        setMessage("");
        return;
      }
      setResult({
        kind: "error",
        text: data.error || `Your request could not be sent. Please try again, or email ${BENEFITS_REVIEW_EMAIL}.`,
      });
    } catch {
      setResult({
        kind: "error",
        text: `Your request could not be sent. Check your connection and try again, or email ${BENEFITS_REVIEW_EMAIL}.`,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-4" noValidate={false}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="br-name">Name *</label>
          <input
            id="br-name"
            name="name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            minLength={BENEFITS_LIMITS.nameMin}
            maxLength={BENEFITS_LIMITS.nameMax}
            autoComplete="name"
          />
        </div>
        <div>
          <label className="label" htmlFor="br-company">Company *</label>
          <input
            id="br-company"
            name="company"
            className="input"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            required
            minLength={BENEFITS_LIMITS.companyMin}
            maxLength={BENEFITS_LIMITS.companyMax}
            autoComplete="organization"
          />
        </div>
        <div>
          <label className="label" htmlFor="br-email">Work email *</label>
          <input
            id="br-email"
            name="email"
            type="email"
            className="input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            maxLength={BENEFITS_LIMITS.emailMax}
            autoComplete="email"
          />
        </div>
        <div>
          <label className="label" htmlFor="br-phone">Phone *</label>
          <input
            id="br-phone"
            name="phone"
            type="tel"
            className="input"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            maxLength={BENEFITS_LIMITS.phoneMax}
            autoComplete="tel"
            placeholder="(352) 555-0100"
          />
        </div>
        <div className="sm:max-w-xs">
          <label className="label" htmlFor="br-employees">Number of employees *</label>
          <input
            id="br-employees"
            name="employees"
            type="number"
            inputMode="numeric"
            min={BENEFITS_LIMITS.employeesMin}
            max={BENEFITS_LIMITS.employeesMax}
            step={1}
            className="input"
            value={employees}
            onChange={(e) => setEmployees(e.target.value)}
            required
          />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="br-message">Message (optional)</label>
        <textarea
          id="br-message"
          name="message"
          className="input min-h-[120px]"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={BENEFITS_LIMITS.messageMax}
          placeholder="Tell us about your team, or how you would like to send your census or payroll report."
        />
        <p className="mt-1 text-xs text-slate-500">
          {message.length}/{BENEFITS_LIMITS.messageMax} characters
        </p>
      </div>

      {result ? (
        <div
          role="status"
          className={`rounded-xl border p-4 text-sm ${
            result.kind === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {result.text}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="btn-primary px-5 py-2.5">
          {busy ? "Sending..." : "Request my free benefits review"}
        </button>
        <span className="text-xs text-slate-500">
          No payment is taken here. You can also call{" "}
          <a href="tel:+13527245025" className="underline">{BENEFITS_REVIEW_PHONE}</a>.
        </span>
      </div>
    </form>
  );
}

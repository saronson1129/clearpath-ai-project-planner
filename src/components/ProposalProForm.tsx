"use client";

import { useState } from "react";
import { LEAD_LIMITS, PROPOSALPRO_EMAIL, PROPOSAL_PACKAGES, type ProposalPackageId } from "@/lib/proposalPro";

const PACKAGES: ProposalPackageId[] = ["draft", "response", "full"];

export function ProposalProForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [pkg, setPkg] = useState<ProposalPackageId>("response");
  const [deadline, setDeadline] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/proposalpro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, company, package: pkg, deadline, details }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setResult({
          kind: "ok",
          text: `Thank you, ${name.trim().split(/\s+/)[0] || "there"}. Your request is in. I will reply by email within one business day with the next steps and payment details.`,
        });
        setName("");
        setEmail("");
        setCompany("");
        setPkg("response");
        setDeadline("");
        setDetails("");
        return;
      }
      setResult({
        kind: "error",
        text: data.error || `Your request could not be sent. Please try again, or email ${PROPOSALPRO_EMAIL}.`,
      });
    } catch {
      setResult({ kind: "error", text: `Your request could not be sent. Check your connection and try again, or email ${PROPOSALPRO_EMAIL}.` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-4" noValidate={false}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="pp-name">Name *</label>
          <input
            id="pp-name"
            name="name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            minLength={LEAD_LIMITS.nameMin}
            maxLength={LEAD_LIMITS.nameMax}
            autoComplete="name"
          />
        </div>
        <div>
          <label className="label" htmlFor="pp-email">Work email *</label>
          <input
            id="pp-email"
            name="email"
            type="email"
            className="input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            maxLength={LEAD_LIMITS.emailMax}
            autoComplete="email"
          />
        </div>
        <div>
          <label className="label" htmlFor="pp-company">Company (optional)</label>
          <input
            id="pp-company"
            name="company"
            className="input"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            maxLength={LEAD_LIMITS.companyMax}
            autoComplete="organization"
          />
        </div>
        <div>
          <label className="label" htmlFor="pp-package">Package *</label>
          <select
            id="pp-package"
            name="package"
            className="input"
            value={pkg}
            onChange={(e) => setPkg(e.target.value as ProposalPackageId)}
            required
          >
            {PACKAGES.map((id) => {
              const p = PROPOSAL_PACKAGES.find((x) => x.id === id)!;
              return (
                <option key={id} value={id}>
                  {p.name} ({p.price})
                </option>
              );
            })}
          </select>
        </div>
        <div className="sm:col-span-2 sm:max-w-xs">
          <label className="label" htmlFor="pp-deadline">Target deadline *</label>
          <input
            id="pp-deadline"
            name="deadline"
            type="date"
            className="input"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            required
          />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="pp-details">RFP details, requirements, or a link to the document *</label>
        <textarea
          id="pp-details"
          name="details"
          className="input min-h-[160px]"
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          required
          minLength={LEAD_LIMITS.detailsMin}
          maxLength={LEAD_LIMITS.detailsMax}
          placeholder="Paste the scope, key requirements, page limit, and any format rules. Or add a link to the RFP or your notes."
        />
        <p className="mt-1 text-xs text-slate-500">
          {details.length}/{LEAD_LIMITS.detailsMax} characters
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
          {busy ? "Sending..." : "Send my request"}
        </button>
        <span className="text-xs text-slate-500">No payment is taken here. I will send the payment details after I review your request.</span>
      </div>
    </form>
  );
}

"use client";

import { useState } from "react";
import { AI_INTRO_TEXT, AI_LIMITS, FOLLOW_UP_ANSWER } from "@/lib/benefitsAi";

export function BenefitsAiHelper() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ kind: "answer" | "error"; text: string; followUp?: boolean } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/benefits-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, question }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok && typeof data.answer === "string") {
        setResult({ kind: "answer", text: data.answer, followUp: data.answer === FOLLOW_UP_ANSWER });
        setQuestion("");
        return;
      }
      setResult({
        kind: "error",
        text: data.error || "The AI helper could not answer right now. Please try again, or request the free benefits review below.",
      });
    } catch {
      setResult({
        kind: "error",
        text: "The AI helper could not answer right now. Check your connection and try again, or request the free benefits review below.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-4" noValidate={false}>
      <p className="rounded-xl border border-brand-100 bg-brand-50 p-3 text-xs text-brand-800">{AI_INTRO_TEXT}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="ai-name">Name *</label>
          <input
            id="ai-name"
            name="name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            minLength={AI_LIMITS.nameMin}
            maxLength={AI_LIMITS.nameMax}
            autoComplete="name"
          />
        </div>
        <div>
          <label className="label" htmlFor="ai-email">Work email *</label>
          <input
            id="ai-email"
            name="email"
            type="email"
            className="input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            maxLength={AI_LIMITS.emailMax}
            autoComplete="email"
          />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="ai-question">Your question *</label>
        <textarea
          id="ai-question"
          name="question"
          className="input min-h-[100px]"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          required
          minLength={AI_LIMITS.questionMin}
          maxLength={AI_LIMITS.questionMax}
          placeholder="Ask about the supplemental benefits on this page."
        />
        <p className="mt-1 text-xs text-slate-500">
          {question.length}/{AI_LIMITS.questionMax} characters
        </p>
      </div>

      {result ? (
        <div
          role="status"
          className={`rounded-xl border p-4 text-sm ${
            result.kind === "answer"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">AI helper answer</p>
          <p>{result.text}</p>
          {result.followUp ? (
            <p className="mt-2">
              <a href="#review" className="font-medium text-brand-700 underline">
                Request the free benefits review
              </a>
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="btn-primary px-5 py-2.5">
          {busy ? "Thinking..." : "Ask"}
        </button>
        <span className="text-xs text-slate-500">
          AI answers are general information only. They are not plan documents and not tax or legal advice.
        </span>
      </div>
    </form>
  );
}

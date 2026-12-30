/**
 * Free deterministic translation layer.
 *
 * Input language and output language are separate. Project text (task names, phases,
 * milestones, CRAID text, reports) passes through the bundled phrase dictionaries in
 * src/lib/lexicon. Task IDs, dependencies, dates, durations and resources are never
 * changed. Text that is not in the dictionary stays as written.
 *
 * A real translation API can be plugged in later: replace translateText() with an API
 * call and keep the same function signatures.
 */
import { LEXICONS } from "./lexicon";
import type { CommEntry, CraidItem, Language, Milestone, Stakeholder, Task, Workspace } from "./types";

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/* ---------------- Reverse indexes (other language -> English) ---------------- */

const reverseCache: Partial<Record<Language, Map<string, string>>> = {};

function reverseIndex(lang: Language): Map<string, string> {
  if (reverseCache[lang]) return reverseCache[lang]!;
  const map = new Map<string, string>();
  const dict = LEXICONS[lang] || {};
  for (const [key, value] of Object.entries(dict)) {
    if (key.startsWith("ui.")) continue;
    const k = norm(value);
    if (k && !map.has(k)) map.set(k, key);
  }
  reverseCache[lang] = map;
  return map;
}

/** Sort phrase keys longest first so multi-word phrases win over single words. */
const sortedKeysCache: Partial<Record<Language, string[]>> = {};
function sortedPhraseKeys(lang: Language): string[] {
  if (sortedKeysCache[lang]) return sortedKeysCache[lang]!;
  const keys = Object.keys(LEXICONS[lang] || {})
    .filter((k) => !k.startsWith("ui."))
    .sort((a, b) => b.length - a.length);
  sortedKeysCache[lang] = keys;
  return keys;
}

function toEnglish(text: string, from: Language): string {
  if (!text || from === "en") return text;
  const idx = reverseIndex(from);
  const exact = idx.get(norm(text));
  if (exact) return exact;
  // Phrase substitution, longest phrases first
  let out = text;
  for (const k of sortedPhraseKeys(from)) {
    if (k.includes("{")) continue;
    const native = LEXICONS[from][k];
    if (!native || native.length < 3) continue;
    if (out.includes(native)) {
      out = out.split(native).join(k);
    }
  }
  return out;
}

function fromEnglish(text: string, to: Language): string {
  if (!text || to === "en") return text;
  const dict = LEXICONS[to] || {};
  const exactKey = Object.keys(dict).find((k) => !k.startsWith("ui.") && norm(k) === norm(text));
  if (exactKey) return dict[exactKey];
  let out = text;
  for (const k of sortedPhraseKeys("en")) {
    if (k.includes("{") || k.length < 4) continue;
    if (out.includes(k)) {
      const tr = dict[k];
      if (tr) out = out.split(k).join(tr);
    }
  }
  return out;
}

/** Translate any phrase or sentence between two languages using the bundled dictionary. */
export function translateText(text: string, to: Language, from: Language = "en"): string {
  if (!text || from === to) return text;
  const english = toEnglish(text, from);
  return fromEnglish(english, to);
}

/** Look up the translated value of a UI extra key (falls back to English). */
export function uiText(key: string, lang: Language): string {
  return LEXICONS[lang]?.[key] ?? LEXICONS.en[key] ?? key;
}

/** Translate a template sentence with {placeholders}. */
export function tr(template: string, params: Record<string, string | number> = {}, lang: Language = "en"): string {
  const translated = LEXICONS[lang]?.[template] ?? template;
  return translated.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ""));
}

/** Translate a list of phrases. Unknown phrases stay unchanged. */
export function translateList(items: string[], to: Language, from: Language = "en"): string[] {
  return items.map((x) => translateText(x, to, from));
}

/* ---------------- Localized labels ---------------- */

const STATUS_KEYS: Record<string, string> = {
  planned: "Planned",
  at_risk: "At risk",
  done: "Done",
  open: "Open",
  mitigating: "Mitigating",
  closed: "Closed",
};

export function statusLabel(status: string, lang: Language): string {
  const key = STATUS_KEYS[status] || status;
  return LEXICONS[lang]?.[key] ?? key;
}

export function phaseLabel(status: string, lang: Language): string {
  return translateText(status, lang, "en");
}

/* ---------------- Project text localization ---------------- */

/**
 * Return a copy of the workspace with all text shown to people translated into `lang`.
 * IDs, dependency links, dates, durations, progress and resource names stay identical.
 */
export function localizeWorkspace(wsInput: Workspace, lang: Language): Workspace {
  // Stored project text is always the English source text. `lang` is the display/output language.
  if (!lang || lang === "en") return wsInput;
  const tx = (s: string) => translateText(s, lang, "en");
  const ws = wsInput;

  const tasks: Task[] = ws.tasks.map((t) => ({
    ...t,
    name: tx(t.name),
    phase: t.phase ? tx(t.phase) : t.phase,
    notes: t.notes ? tx(t.notes) : t.notes,
    deliverable: t.deliverable ? tx(t.deliverable) : t.deliverable,
  }));

  const milestones: Milestone[] = ws.milestones.map((m) => ({ ...m, name: tx(m.name) }));

  const craid: CraidItem[] = ws.craid.map((c) => ({
    ...c,
    title: tx(c.title),
    description: tx(c.description),
  }));

  const stakeholders: Stakeholder[] = ws.stakeholders.map((s) => ({
    ...s,
    role: tx(s.role),
    communication: tx(s.communication),
  }));

  const comms: CommEntry[] = ws.comms.map((c) => ({
    ...c,
    subject: tx(c.subject),
    summary: tx(c.summary),
    followUp: c.followUp ? tx(c.followUp) : c.followUp,
  }));

  return {
    ...ws,
    scope: ws.scope ? tx(ws.scope) : ws.scope,
    objectives: (ws.objectives || []).map(tx),
    deliverables: (ws.deliverables || []).map(tx),
    tasks,
    milestones,
    craid,
    stakeholders,
    comms,
  };
}

/**
 * Dependency inference for generated plans. The planner proposes links only;
 * the scheduling engine computes every date.
 */
import type { DependencyType } from "./types";

export type DependencyRef = { i: number; type?: DependencyType; lag?: number };
export type DependencyTask = { name: string; phase?: string; deps?: DependencyRef[] };

/* ---------------- Brief dependency inference ---------------- */

const DEP_STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "of", "to", "for", "with", "in", "on", "at", "by", "from", "into", "as", "when", "while", "during", "also", "each", "every", "new", "using", "use", "used",
  "is", "are", "was", "were", "be", "been", "being", "will", "must", "should", "can", "could", "may", "might", "would", "has", "have", "had", "do", "does", "did", "not", "no", "but", "so", "if", "up", "out", "about", "than", "more", "most", "some", "any", "such", "own", "same", "other", "another", "there", "here", "where", "which", "who", "what", "why", "how",
  "only", "all", "then", "first", "done", "complete", "completed", "finished", "ready", "approved", "available", "signed", "off", "needed", "need", "needs", "required", "requires", "require", "start", "starts", "begin", "begins", "go", "live", "work", "task", "tasks", "phase", "project", "plan", "plans", "make", "made", "get", "ensure", "please", "we", "our", "it", "its", "this", "that", "their", "them", "they", "you", "your", "before", "after", "once", "until", "wait", "waiting", "depend", "depends", "depending", "blocked", "until", "already", "still", "fully", "place", "together", "parallel", "simultaneously", "time", "same", "both", "well",
]);

const DEP_SYNONYMS: Record<string, string> = {
  written: "write", wrote: "write", writing: "write",
  built: "build", building: "build", rebuild: "build",
  training: "train", trained: "train", trainer: "train",
  testing: "test", tested: "test", tester: "test",
  deployment: "deploy", deployed: "deploy", deploying: "deploy", release: "deploy", released: "deploy",
  configuration: "config", configure: "config", configured: "config", configuring: "config",
  requirements: "requirement", requirement: "requirement",
  approval: "approve", approved: "approve", approving: "approve", signoff: "approve",
  planning: "plan", planned: "plan", planner: "plan",
  migration: "migrate", migrating: "migrate", migrated: "migrate",
  cutover: "cutover", golive: "launch", launch: "launch", launched: "launch", launching: "launch",
  design: "design", designs: "design", designer: "design", wireframe: "design", wireframes: "design", prototype: "design", mockup: "design", mockups: "design",
  content: "content", copy: "content", copywriting: "content",
  layout: "layout", layouts: "layout", page: "page", pages: "page",
  test: "test", tests: "test", qa: "test",
  setup: "setup", install: "setup", installation: "setup",
  data: "data", database: "data",
  research: "research", discovery: "discover",
  recommend: "recommend", recommendations: "recommend", recommendation: "recommend",
  communicate: "communication", communication: "communication", communications: "communication",
  invite: "invitation", invitations: "invitation", registration: "register",
};

function stemDepToken(w: string): string {
  const low = w.toLowerCase();
  if (DEP_SYNONYMS[low]) return DEP_SYNONYMS[low];
  let s = low;
  if (s.length > 4 && s.endsWith("ies")) s = s.slice(0, -3) + "y";
  else if (s.length > 4 && s.endsWith("ing")) {
    s = s.slice(0, -3);
    if (s.length > 2 && s[s.length - 1] === s[s.length - 2]) s = s.slice(0, -1);
  } else if (s.length > 4 && s.endsWith("ed")) {
    s = s.slice(0, -2);
    if (s.length > 2 && s[s.length - 1] === s[s.length - 2]) s = s.slice(0, -1);
  } else if (s.length > 5 && s.endsWith("ment")) s = s.slice(0, -4);
  else if (s.length > 3 && s.endsWith("s") && !s.endsWith("ss")) s = s.slice(0, -1);
  return DEP_SYNONYMS[s] || s;
}

function depTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\bgo[- ]live\b/g, "launch")
    .replace(/\bsign[- ]off\b/g, "approve")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !DEP_STOPWORDS.has(w))
    .map(stemDepToken)
    .filter((w) => w.length > 1 && !DEP_STOPWORDS.has(w));
}

/** Strip helper words around a phrase like "the written content is ready" -> "the written content". */
function cleanDepPhrase(p: string): string {
  return p
    .replace(/\b(?:is|are|was|were|has\s+been|have\s+been|will\s+be|must\s+be|should\s+be)\s+(?:fully\s+)?(?:done|complete|completed|finished|ready|approved|available|signed\s+off|in\s+place|delivered|live)\b/gi, " ")
    .replace(/^(?:and|then|also|finally|first|only|both|all)\s+/i, "")
    .replace(/^(?:the|a|an)\s+/i, "")
    .replace(/\s+/g, " ")
    .replace(/^[,;:\s]+|[,;:\s]+$/g, "")
    .trim();
}

function matchTaskIndex(phrase: string, taskTokens: Map<string, number>[]): number {
  const toks = depTokens(phrase);
  if (!toks.length) return -1;
  let best = -1;
  let bestScore = 0;
  let bestNameScore = 0;
  taskTokens.forEach((map, i) => {
    let score = 0;
    let nameScore = 0;
    for (const tok of new Set(toks)) {
      const w = map.get(tok) || 0;
      score += w;
      if (w >= 3) nameScore++;
    }
    if (score > bestScore || (score === bestScore && score > 0 && nameScore > bestNameScore)) {
      best = i;
      bestScore = score;
      bestNameScore = nameScore;
    }
  });
  // Require a real match on a task name (not only its phase heading).
  return bestScore >= 3 ? best : -1;
}

type RawBriefEdge = { predecessor: string; successor: string; type: DependencyType };

function rawBriefEdges(brief: string): RawBriefEdge[] {
  const out: RawBriefEdge[] = [];
  const sentences = brief.split(/[.!?\n;]+/).map((s) => s.trim()).filter(Boolean);
  for (const sentence of sentences) {
    // "X then Y" and "X, then Y, then Z" chains
    if (/\bthen\b/i.test(sentence)) {
      const parts = sentence.split(/\s*\bthen\b\s*/i).map(cleanDepPhrase).filter(Boolean);
      for (let k = 0; k < parts.length - 1; k++) {
        out.push({ predecessor: parts[k], successor: parts[k + 1], type: "FS" });
      }
      continue;
    }
    const s = sentence.replace(/\s+/g, " ").trim();
    let m: RegExpMatchArray | null = null;
    // Parallel work: SS by default, FF when the words say the work finishes together.
    const finishTogether = /\b(?:finish(?:es)?|end(?:s)?|complete(?:s)?)\b[^.]*\b(?:together|same\s+time|simultaneously)\b|\b(?:together|same\s+time|simultaneously)\b[^.]*\b(?:finish(?:es)?|end(?:s)?|complete(?:s)?)\b/i.test(s);
    if ((m = s.match(/^(.+?)\s+(?:in\s+parallel\s+with|alongside|while|at\s+the\s+same\s+time\s+as)\s+(.+)$/i))) {
      out.push({ successor: cleanDepPhrase(m[1]), predecessor: cleanDepPhrase(m[2]), type: finishTogether ? "FF" : "SS" });
      continue;
    }
    if ((m = s.match(/^(.+?)\s+(?:and|&)\s+(.+?)\s+(?:in\s+parallel|at\s+the\s+same\s+time|simultaneously|alongside)\b/i))) {
      out.push({ predecessor: cleanDepPhrase(m[1]), successor: cleanDepPhrase(m[2]), type: finishTogether ? "FF" : "SS" });
      continue;
    }
    // "Once / When Y is done, X"
    if ((m = s.match(/^(?:once|when)\s+(.+?)\s+(?:is|are|has|have)\s+.+?[,;]\s*(?:then\s+)?(.+)$/i))) {
      out.push({ predecessor: cleanDepPhrase(m[1]), successor: cleanDepPhrase(m[2]), type: "FS" });
      continue;
    }
    // "After Y, X"
    if ((m = s.match(/^after\s+(.+?)\s*[,;]\s*(?:then\s+)?(.+)$/i))) {
      out.push({ predecessor: cleanDepPhrase(m[1]), successor: cleanDepPhrase(m[2]), type: "FS" });
      continue;
    }
    // "X needs / requires / depends on Y first" and "X cannot start until Y"
    if ((m = s.match(/^(.+?)\s+(?:can(?:'|’)?t|can\s+not|cannot|must\s+not|should\s+not)\s+(?:start|begin|launch|go\s+live|proceed)\s+until\s+(.+)$/i))) {
      out.push({ successor: cleanDepPhrase(m[1]), predecessor: cleanDepPhrase(m[2]), type: "FS" });
      continue;
    }
    if ((m = s.match(/^(.+?)\s+(?:needs?|requires?|depends?\s+on|relies?\s+on|must\s+wait\s+for)\s+(.+?)(?:\s+first)?$/i))) {
      out.push({ successor: cleanDepPhrase(m[1]), predecessor: cleanDepPhrase(m[2]), type: "FS" });
      continue;
    }
    // "X before Y"
    if ((m = s.match(/^(.+?)\s+before\s+(.+)$/i))) {
      out.push({ predecessor: cleanDepPhrase(m[1]), successor: cleanDepPhrase(m[2]), type: "FS" });
      continue;
    }
    // "X only after Y" / "X after Y" / "X must start after Y" / "X can begin once Y is done"
    if ((m = s.match(/^(.+?)\s+(?:(?:must|should|can|will|may)\s+)?(?:start|begin|launch|run|happen|take\s+place)?\s*(?:only\s+)?(?:after|once|when)\s+(.+)$/i))) {
      out.push({ successor: cleanDepPhrase(m[1]), predecessor: cleanDepPhrase(m[2]), type: "FS" });
      continue;
    }
  }
  return out.filter((e) => e.predecessor && e.successor);
}

/**
 * Infer dependency links from the brief wording ("after X", "needs Y first", "then", "once").
 * Returns edges between task indexes. FS is the default; SS or FF is used for parallel wording.
 */
export function inferDependenciesFromBrief(
  brief: string,
  tasks: { name: string; phase?: string }[],
): { predecessor: number; successor: number; type: DependencyType }[] {
  if (!brief || tasks.length < 2) return [];
  const taskTokens = tasks.map((t) => {
    const map = new Map<string, number>();
    for (const tok of depTokens(t.name)) map.set(tok, Math.max(map.get(tok) || 0, 3));
    for (const tok of depTokens(t.phase || "")) map.set(tok, Math.max(map.get(tok) || 0, 1));
    return map;
  });
  const edges: { predecessor: number; successor: number; type: DependencyType }[] = [];
  for (const raw of rawBriefEdges(brief)) {
    const pred = matchTaskIndex(raw.predecessor, taskTokens);
    const succ = matchTaskIndex(raw.successor, taskTokens);
    if (pred < 0 || succ < 0 || pred === succ) continue;
    if (edges.some((e) => e.predecessor === pred && e.successor === succ)) continue;
    edges.push({ predecessor: pred, successor: succ, type: raw.type });
  }
  return edges;
}

/**
 * Merge brief-inferred dependencies into the task template, then make sure the network is
 * connected: one start task, one finish task, and no isolated task. All links point in a
 * direction that keeps the graph acyclic. The scheduling engine still computes every date.
 */
export function applyBriefDependencies(tpl: DependencyTask[], brief: string): void {
  const n = tpl.length;
  if (!n) return;
  for (let i = 0; i < n; i++) {
    const seen = new Set<number>();
    tpl[i].deps = (tpl[i].deps || [])
      .filter((d) => d && Number.isInteger(d.i) && d.i >= 0 && d.i < n && d.i !== i && !seen.has(d.i) && seen.add(d.i))
      .map((d) => ({ i: d.i, type: d.type || "FS", lag: Math.round(Number(d.lag) || 0) || 0 }));
  }
  tpl[0].deps = [];

  const reaches = (from: number, to: number): boolean => {
    const stack = [from];
    const seen = new Set<number>([from]);
    while (stack.length) {
      const cur = stack.pop()!;
      if (cur === to) return true;
      for (let s = 0; s < n; s++) {
        if (!seen.has(s) && tpl[s].deps!.some((d) => d.i === cur)) {
          seen.add(s);
          stack.push(s);
        }
      }
    }
    return false;
  };
  const addEdge = (pred: number, succ: number, type: DependencyType): boolean => {
    if (pred === succ || pred < 0 || succ < 0 || pred >= n || succ >= n) return false;
    if (succ === 0) return false;
    if (tpl[succ].deps!.some((d) => d.i === pred)) return false;
    if (reaches(succ, pred)) return false;
    tpl[succ].deps!.push({ i: pred, type, lag: 0 });
    return true;
  };

  // 1. Dependencies stated in the brief.
  for (const e of inferDependenciesFromBrief(brief, tpl)) addEdge(e.predecessor, e.successor, e.type);

  // 2. Connectivity: every task except the first has a predecessor.
  for (let i = 1; i < n; i++) {
    if (tpl[i].deps!.length) continue;
    for (let j = i - 1; j >= 0; j--) if (addEdge(j, i, "FS")) break;
    if (!tpl[i].deps!.length) {
      for (let j = i + 1; j < n; j++) if (addEdge(j, i, "FS")) break;
    }
  }
  // 3. Connectivity: every task except the last has a successor.
  for (let i = 0; i < n - 1; i++) {
    const hasSucc = tpl.some((t, si) => si !== i && t.deps!.some((d) => d.i === i));
    if (hasSucc) continue;
    for (let j = i + 1; j < n; j++) if (addEdge(i, j, "FS")) break;
    if (!tpl.some((t, si) => si !== i && t.deps!.some((d) => d.i === i))) {
      for (let j = 0; j < i; j++) if (addEdge(i, j, "FS")) break;
    }
  }
  // Keep the last task as the single finish point when possible.
  for (let i = 0; i < n - 1; i++) {
    const hasSucc = tpl.some((t, si) => si !== i && t.deps!.some((d) => d.i === i));
    if (!hasSucc) addEdge(i, n - 1, "FS");
  }
}


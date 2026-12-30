/**
 * Optional AI planning adapter. Off unless OPENAI_API_KEY is set.
 * The AI only proposes task names, durations and dependency links. It never sets dates:
 * the scheduling engine computes every date from the proposal.
 */
import type { DependencyType } from "./types";

export type AIProposalTask = {
  name: string;
  phase?: string;
  assignee?: string;
  duration?: number;
  dependsOn?: { index: number; type?: DependencyType; lag?: number }[];
  milestone?: string;
};

export type AIProposal = {
  tasks: AIProposalTask[];
  risks?: { title: string; description?: string }[];
};

const ALLOWED_TYPES = new Set(["FS", "SS", "FF", "SF"]);

export function aiPlannerEnabled(): boolean {
  return Boolean(process.env.OPENAI_API_KEY) && process.env.CLEARPATH_DISABLE_AI !== "1";
}

export async function proposeWithAI(
  brief: string,
  answers: { durationWeeks?: number; methodology?: string; team?: string[] },
): Promise<AIProposal | null> {
  if (!aiPlannerEnabled()) return null;
  const base = process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
  const prompt = [
    "You are a project planning assistant. Propose a work breakdown for the project below.",
    "Return ONLY JSON with this shape:",
    '{"tasks":[{"name":"...","phase":"...","assignee":"role","duration":5,"dependsOn":[{"index":0,"type":"FS","lag":0}],"milestone":"optional milestone name"}],"risks":[{"title":"...","description":"..."}]}',
    "Rules: 8 to 20 tasks, realistic durations in working days (1-30), dependsOn indexes refer to earlier tasks only, type is FS, SS, FF or SF, lag is an integer number of days (may be 0). Do not include dates. Phases are short headings.",
    `Brief: ${brief}`,
    answers.durationWeeks ? `Target duration: about ${answers.durationWeeks} weeks.` : "",
    answers.methodology ? `Methodology: ${answers.methodology}.` : "",
    answers.team && answers.team.length ? `Team roles: ${answers.team.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "You output strict JSON for project plans. You never calculate dates." },
          { role: "user", content: prompt },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string") return null;
    const parsed = JSON.parse(content) as AIProposal;
    if (!parsed || !Array.isArray(parsed.tasks) || parsed.tasks.length < 3) return null;

    const tasks: AIProposalTask[] = parsed.tasks.slice(0, 40).map((t, i) => {
      const deps = Array.isArray(t.dependsOn)
        ? t.dependsOn
            .filter((d) => d && Number.isInteger(d.index) && d.index >= 0 && d.index < i)
            .map((d) => ({
              index: d.index,
              type: ALLOWED_TYPES.has(String(d.type)) ? (d.type as DependencyType) : "FS",
              lag: Math.max(-30, Math.min(60, Math.round(Number(d.lag) || 0))),
            }))
        : [];
      return {
        name: String(t.name || `Task ${i + 1}`).slice(0, 120),
        phase: String(t.phase || "General").slice(0, 60),
        assignee: String(t.assignee || "Project Manager").slice(0, 60),
        duration: Math.max(1, Math.min(60, Math.round(Number(t.duration) || 3))),
        dependsOn: deps,
        milestone: t.milestone ? String(t.milestone).slice(0, 80) : undefined,
      };
    });
    const risks = Array.isArray(parsed.risks)
      ? parsed.risks
          .filter((r) => r && r.title)
          .slice(0, 5)
          .map((r) => ({ title: String(r.title).slice(0, 120), description: String(r.description || "").slice(0, 300) }))
      : [];
    return { tasks, risks };
  } catch (e) {
    console.warn("AI planner unavailable, using the rule-based planner.", e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

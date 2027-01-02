import { aiPlannerEnabled, proposeWithAI, type AIProposal } from "./aiPlanner";
import { parseBriefDuration } from "./briefDuration";
import { applyBriefDependencies } from "./dependencyInference";
import { computeSchedule } from "./engine";
import { scheduleWorkspace } from "./schedule";
import {
  DEFAULT_CALENDAR,
  METHODOLOGIES,
  normalizeCalendar,
  TOOL_PROVIDERS,
  uid,
  type BudgetItem,
  type CraidItem,
  type CraidType,
  type DayType,
  type DependencyType,
  type Language,
  type Milestone,
  type ProjectCalendar,
  type Stakeholder,
  type Task,
  type ToolConnection,
  type Workspace,
} from "./types";

/* ---------------- Types ---------------- */

export type PlanInput = {
  name: string;
  client: string;
  brief: string;
  startDate: string;
  currency: string;
  ownerId: string;
  durationWeeks?: number;
  methodology?: string;
  calendar?: Partial<ProjectCalendar>;
  team?: string[];
  inputLanguage?: Language;
  outputLanguage?: Language;
  targetEndDate?: string;
};

type DepRef = { i: number; type?: DependencyType; lag?: number };

type TemplateTask = {
  name: string;
  phase: string;
  role: string;
  days: number;
  deps?: DepRef[];
  ms?: string;
  durType?: DayType;
};

export type ProjectKind = "software" | "website" | "hr_system" | "migration" | "office_move" | "marketing" | "event" | "consulting" | "generic";
export const PROJECT_KINDS: ProjectKind[] = ["software", "website", "hr_system", "migration", "office_move", "marketing", "event", "consulting", "generic"];

const KIND_WORDS: Record<ProjectKind, string> = {
  software: "software application",
  website: "website",
  hr_system: "HR system rollout",
  migration: "platform migration",
  office_move: "office move",
  marketing: "marketing campaign",
  event: "event",
  consulting: "consulting engagement",
  generic: "project",
};

const ROLE_RATES: Record<string, number> = {
  "Project Manager": 110,
  "Business Analyst": 95,
  "Lead Developer": 120,
  "Developer": 95,
  "UX Designer": 95,
  "QA Analyst": 85,
  "Marketing Specialist": 85,
  "Content Writer": 70,
  "Event Coordinator": 80,
  "Consultant": 120,
  "Facilities Lead": 90,
  "HR Specialist": 90,
  "Change Manager": 105,
  "Trainer": 85,
};

/* ---------------- Templates (names are English source phrases in the lexicon) ---------------- */

function templateFor(kind: ProjectKind): TemplateTask[] {
  const fs = (i: number, extra: Partial<DepRef> = {}): DepRef => ({ i, type: "FS", lag: 0, ...extra });
  switch (kind) {
    case "software":
      return [
        { name: "Project kickoff and charter", phase: "Initiation", role: "Project Manager", days: 2 },
        { name: "Requirements workshop and scope baseline", phase: "Initiation", role: "Business Analyst", days: 4, deps: [fs(0)], ms: "Scope approved" },
        { name: "Solution architecture and data model", phase: "Design", role: "Lead Developer", days: 4, deps: [fs(1)] },
        { name: "UX wireframes and clickable prototype", phase: "Design", role: "UX Designer", days: 5, deps: [fs(1), { i: 2, type: "SS", lag: 1 }] },
        { name: "Design review sign-off", phase: "Design", role: "Project Manager", days: 1, deps: [fs(2), fs(3)], ms: "Design approved" },
        { name: "Backend API and database setup", phase: "Build", role: "Developer", days: 8, deps: [fs(4)] },
        { name: "Frontend screens and user flows", phase: "Build", role: "Lead Developer", days: 8, deps: [fs(4)] },
        { name: "Integration and feature completion", phase: "Build", role: "Developer", days: 5, deps: [fs(5), fs(6)], ms: "Feature complete" },
        { name: "System testing and bug fixing", phase: "Test", role: "QA Analyst", days: 5, deps: [fs(7)] },
        { name: "User acceptance testing (UAT)", phase: "Test", role: "Business Analyst", days: 3, deps: [fs(8)], ms: "UAT sign-off" },
        { name: "Production deployment and handover", phase: "Deploy", role: "Lead Developer", days: 2, deps: [fs(9)] },
        { name: "Training, documentation and project closeout", phase: "Deploy", role: "Project Manager", days: 2, deps: [fs(10)], ms: "Project closed" },
      ];
    case "website":
      return [
        { name: "Project kickoff and goal setting", phase: "Initiation", role: "Project Manager", days: 1 },
        { name: "Content inventory and sitemap", phase: "Initiation", role: "Business Analyst", days: 3, deps: [fs(0)], ms: "Sitemap approved" },
        { name: "Brand and visual direction", phase: "Design", role: "UX Designer", days: 4, deps: [fs(1)] },
        { name: "Page layouts and prototype", phase: "Design", role: "UX Designer", days: 5, deps: [fs(2)], ms: "Design approved" },
        { name: "Write and prepare page content", phase: "Build", role: "Content Writer", days: 6, deps: [fs(1)] },
        { name: "Build pages and components", phase: "Build", role: "Lead Developer", days: 7, deps: [fs(3)] },
        { name: "SEO, analytics and forms", phase: "Build", role: "Developer", days: 3, deps: [fs(4), fs(5)] },
        { name: "Cross-browser and mobile testing", phase: "Test", role: "QA Analyst", days: 3, deps: [fs(6)], ms: "Site ready for review" },
        { name: "Launch to production", phase: "Deploy", role: "Lead Developer", days: 1, deps: [fs(7)], ms: "Website live" },
        { name: "Post-launch support and training", phase: "Deploy", role: "Project Manager", days: 2, deps: [fs(8)], ms: "Project closed" },
      ];
    case "hr_system":
      return [
        { name: "Project kickoff and charter", phase: "Initiation", role: "Project Manager", days: 2 },
        { name: "HR process and requirements workshops", phase: "Initiation", role: "Business Analyst", days: 5, deps: [fs(0)], ms: "Requirements approved" },
        { name: "Solution design and configuration plan", phase: "Design", role: "Consultant", days: 5, deps: [fs(1)] },
        { name: "Data mapping and integration design", phase: "Design", role: "Lead Developer", days: 5, deps: [fs(1)] },
        { name: "Configure HR modules and workflows", phase: "Build", role: "Consultant", days: 8, deps: [fs(2)] },
        { name: "Build integrations and data migration scripts", phase: "Build", role: "Developer", days: 7, deps: [fs(3)] },
        { name: "Roles and security setup", phase: "Build", role: "Business Analyst", days: 4, deps: [fs(2)] },
        { name: "System and integration testing", phase: "Test", role: "QA Analyst", days: 5, deps: [fs(4), fs(5), fs(6)] },
        { name: "User acceptance testing (UAT)", phase: "Test", role: "Business Analyst", days: 4, deps: [fs(7)], ms: "UAT sign-off" },
        { name: "Train HR team and administrators", phase: "Train", role: "Trainer", days: 4, deps: [fs(8)] },
        { name: "Cutover and go-live", phase: "Deploy", role: "Lead Developer", days: 2, deps: [fs(9)], ms: "Go-live" },
        { name: "Post go-live support and project closeout", phase: "Close", role: "Project Manager", days: 3, deps: [fs(10)], ms: "Project closed" },
      ];
    case "migration":
      return [
        { name: "Project kickoff and charter", phase: "Initiation", role: "Project Manager", days: 2 },
        { name: "Current-state analysis and data audit", phase: "Discovery", role: "Business Analyst", days: 5, deps: [fs(0)], ms: "Data audit complete" },
        { name: "Migration strategy and target design", phase: "Discovery", role: "Consultant", days: 4, deps: [fs(1)] },
        { name: "Configure target platform", phase: "Build", role: "Consultant", days: 6, deps: [fs(2)] },
        { name: "Map and clean legacy data", phase: "Build", role: "Business Analyst", days: 6, deps: [fs(2)] },
        { name: "Run data migration to test environment", phase: "Build", role: "Developer", days: 5, deps: [fs(3), fs(4)] },
        { name: "Test migration results and reconcile data", phase: "Test", role: "QA Analyst", days: 5, deps: [fs(5)], ms: "Test migration verified" },
        { name: "Train administrators and support team", phase: "Train", role: "Trainer", days: 4, deps: [fs(6)] },
        { name: "Production cutover and data migration", phase: "Deploy", role: "Lead Developer", days: 2, deps: [fs(6), fs(7)], ms: "Cutover complete" },
        { name: "Post-migration support and project closeout", phase: "Close", role: "Project Manager", days: 3, deps: [fs(8)], ms: "Project closed" },
      ];
    case "office_move":
      return [
        { name: "Project kickoff and move objectives", phase: "Initiation", role: "Project Manager", days: 2 },
        { name: "Space survey and requirements", phase: "Planning", role: "Business Analyst", days: 4, deps: [fs(0)] },
        { name: "Budget and site selection", phase: "Planning", role: "Project Manager", days: 4, deps: [fs(1)], ms: "Site selected" },
        { name: "Move plan and risk assessment", phase: "Planning", role: "Project Manager", days: 3, deps: [fs(2)] },
        { name: "Floor plan and IT infrastructure design", phase: "Design", role: "Developer", days: 5, deps: [fs(3)] },
        { name: "Order furniture, IT and services", phase: "Execute", role: "Facilities Lead", days: 4, deps: [fs(4)] },
        { name: "Pack, tag and prepare assets", phase: "Execute", role: "Facilities Lead", days: 4, deps: [fs(4), { i: 5, type: "SS", lag: 2 }] },
        { name: "IT setup at new office", phase: "Execute", role: "Developer", days: 4, deps: [fs(5)] },
        { name: "Move day and transport", phase: "Execute", role: "Facilities Lead", days: 2, deps: [fs(6), fs(7)], ms: "Move complete" },
        { name: "Set up, test and label new office", phase: "Execute", role: "Facilities Lead", days: 3, deps: [fs(8)] },
        { name: "Close out, handover and lessons learned", phase: "Close", role: "Project Manager", days: 2, deps: [fs(9)], ms: "Project closed" },
      ];
    case "marketing":
      return [
        { name: "Campaign kickoff and objectives", phase: "Initiation", role: "Project Manager", days: 1 },
        { name: "Audience and competitor research", phase: "Research", role: "Marketing Specialist", days: 4, deps: [fs(0)] },
        { name: "Campaign strategy and channel plan", phase: "Strategy", role: "Marketing Specialist", days: 3, deps: [fs(1)], ms: "Strategy approved" },
        { name: "Messaging and copywriting", phase: "Create", role: "Content Writer", days: 5, deps: [fs(2)] },
        { name: "Visual assets and landing pages", phase: "Create", role: "UX Designer", days: 5, deps: [fs(2)] },
        { name: "Set up tracking and automation", phase: "Launch", role: "Marketing Specialist", days: 2, deps: [fs(3), fs(4)] },
        { name: "Campaign launch", phase: "Launch", role: "Project Manager", days: 1, deps: [fs(5)], ms: "Campaign live" },
        { name: "Monitor, test and optimize", phase: "Optimize", role: "Marketing Specialist", days: 8, deps: [fs(6)] },
        { name: "Results report and recommendations", phase: "Optimize", role: "Business Analyst", days: 2, deps: [fs(7)], ms: "Campaign closed" },
      ];
    case "event":
      return [
        { name: "Define event goals and budget", phase: "Initiation", role: "Project Manager", days: 2 },
        { name: "Venue and vendor selection", phase: "Planning", role: "Event Coordinator", days: 5, deps: [fs(0)], ms: "Venue booked" },
        { name: "Speaker and program schedule", phase: "Planning", role: "Event Coordinator", days: 4, deps: [fs(1)] },
        { name: "Invitations and registration page", phase: "Marketing", role: "Marketing Specialist", days: 5, deps: [fs(1)] },
        { name: "Promotion campaign", phase: "Marketing", role: "Marketing Specialist", days: 6, deps: [fs(3), { i: 2, type: "SS", lag: 2 }] },
        { name: "Logistics, materials and catering plan", phase: "Execution", role: "Event Coordinator", days: 4, deps: [fs(2)] },
        { name: "Run the event", phase: "Delivery", role: "Event Coordinator", days: 2, deps: [fs(4), fs(5)], ms: "Event delivered" },
        { name: "Attendee survey and final report", phase: "Close", role: "Project Manager", days: 2, deps: [fs(6)], ms: "Event closed" },
      ];
    case "consulting":
      return [
        { name: "Kickoff and scope agreement", phase: "Initiation", role: "Project Manager", days: 1 },
        { name: "Stakeholder interviews", phase: "Discovery", role: "Consultant", days: 4, deps: [fs(0)] },
        { name: "Current-state assessment", phase: "Discovery", role: "Business Analyst", days: 4, deps: [fs(1)], ms: "Assessment complete" },
        { name: "Gap analysis and root causes", phase: "Analysis", role: "Consultant", days: 4, deps: [fs(2)] },
        { name: "Recommendations and roadmap", phase: "Analysis", role: "Consultant", days: 4, deps: [fs(3)], ms: "Draft recommendations" },
        { name: "Final report and executive presentation", phase: "Delivery", role: "Project Manager", days: 2, deps: [fs(4)], ms: "Final report delivered" },
        { name: "Implementation support and handover", phase: "Close", role: "Consultant", days: 4, deps: [fs(5)] },
        { name: "Project closeout and lessons learned", phase: "Close", role: "Project Manager", days: 1, deps: [fs(6)], ms: "Project closed" },
      ];
    case "generic":
    default:
      return [
        { name: "Project charter and kickoff", phase: "Initiation", role: "Project Manager", days: 2 },
        { name: "Stakeholder and requirements analysis", phase: "Discovery", role: "Business Analyst", days: 4, deps: [fs(0)], ms: "Scope approved" },
        { name: "Work plan and resource plan", phase: "Planning", role: "Project Manager", days: 3, deps: [fs(1)] },
        { name: "Risk and budget plan", phase: "Planning", role: "Project Manager", days: 2, deps: [fs(1)] },
        { name: "Prepare materials and tools", phase: "Execute", role: "Consultant", days: 4, deps: [fs(2), fs(3)] },
        { name: "Execute main project activities", phase: "Execute", role: "Consultant", days: 8, deps: [fs(4)] },
        { name: "Coordinate stakeholders and status reporting", phase: "Monitoring", role: "Project Manager", days: 4, deps: [fs(1)] },
        { name: "Track progress and manage issues", phase: "Monitoring", role: "Project Manager", days: 4, deps: [fs(5), fs(6)] },
        { name: "Final review and acceptance", phase: "Delivery", role: "Business Analyst", days: 2, deps: [fs(5)], ms: "Final acceptance" },
        { name: "Handover and lessons learned", phase: "Close", role: "Project Manager", days: 2, deps: [fs(7), fs(8)], ms: "Project closed" },
      ];
  }
}

export function detectKind(brief: string): ProjectKind {
  const t = brief.toLowerCase();
  if (/(office move|office relocation|relocat|move (to a |to the |our )?(new )?office|new office|fit-?out|moving offices)/.test(t)) return "office_move";
  if (/(benefits|migrat|legacy system|data transfer|platform upgrade|cutover|erp|consolidat)/.test(t)) return "migration";
  if (/(hr system|hris|human resources|payroll|workday|onboarding system|employee (system|portal|records)|people system|hr platform|time and attendance)/.test(t)) return "hr_system";
  if (/(event|conference|workshop|summit|meetup|festival|wedding|launch party|seminar)/.test(t)) return "event";
  if (/(marketing|campaign|seo|social media|ads|advertis|brand awareness|lead generation)/.test(t)) return "marketing";
  if (/(website|landing page|web site|e-commerce|ecommerce|web shop|webstore|blog|redesign.*web|online shop)/.test(t)) return "website";
  if (/(consult|advisory|assessment|audit|strategy|coaching|training program|transformation)/.test(t)) return "consulting";
  if (/(software|app|application|platform|system|api|saas|portal|dashboard|tool|product|feature|integration|mvp)/.test(t)) return "software";
  return "generic";
}

export function kindLabel(brief: string): string {
  return KIND_WORDS[detectKind(brief)];
}

const CRAID_TEMPLATES: Record<CraidType, { title: string; description: string; owner: string }[]> = {
  constraint: [
    { title: "Fixed budget approval", description: "Total budget must stay within the approved amount. Changes need sponsor approval.", owner: "Project Manager" },
    { title: "Limited team availability", description: "Key team members are only available part-time during this project.", owner: "Project Manager" },
  ],
  risk: [
    { title: "Scope creep", description: "New requests may arrive during delivery and increase the schedule.", owner: "Project Manager" },
    { title: "Key person dependency", description: "A single specialist holds critical knowledge. Absence would delay the work.", owner: "Project Manager" },
    { title: "Late stakeholder feedback", description: "Reviews may take longer than planned and delay the next phase.", owner: "Business Analyst" },
    { title: "Data quality problems", description: "Source data may be incomplete or incorrect, which can delay migration and testing.", owner: "Business Analyst" },
  ],
  assumption: [
    { title: "Sponsor available for approvals", description: "The client sponsor can respond to decisions within 2 business days.", owner: "Project Manager" },
    { title: "Access provided on time", description: "The client provides access to systems, data and people in week 1.", owner: "Business Analyst" },
  ],
  issue: [
    { title: "Requirements not fully defined", description: "Some details of the brief are open. Confirm them in the kickoff workshop.", owner: "Business Analyst" },
  ],
  dependency: [
    { title: "Client content and data", description: "Content, data or brand assets must be ready before the build phase starts.", owner: "Project Manager" },
    { title: "Third-party vendor", description: "External vendors must confirm timelines before integration work begins.", owner: "Project Manager" },
  ],
};

const STAKEHOLDER_TEMPLATE: Omit<Stakeholder, "id" | "name">[] = [
  { role: "Client Sponsor", organization: "Client", email: "sponsor@example.com", influence: "high", interest: "high", communication: "Weekly status report and monthly steering meeting" },
  { role: "Product Owner", organization: "Client", email: "owner@example.com", influence: "high", interest: "high", communication: "Weekly review meeting" },
  { role: "Project Manager", organization: "ClearPath Project & Benefits Solutions", email: "steve@clearpath.example", influence: "high", interest: "high", communication: "Daily team standup and weekly report" },
  { role: "End Users", organization: "Client", email: "", influence: "medium", interest: "high", communication: "Demo sessions and feedback surveys" },
  { role: "Finance Contact", organization: "Client", email: "finance@example.com", influence: "medium", interest: "low", communication: "Monthly budget report" },
];

const OBJECTIVES = [
  "Deliver the agreed scope on time and within budget.",
  "Keep stakeholders informed with a clear communication plan.",
  "Manage risks, issues and changes in a controlled way.",
  "Hand over complete documentation and trained users.",
];

/* ---------------- Helpers ---------------- */

function pickAssignee(role: string, team: string[], index: number): string {
  if (!team.length) return role;
  const patterns: [RegExp, RegExp][] = [
    [/project manager|coordinator|scrum master/i, /manager|pm\b|lead|director|coordinator/i],
    [/business analyst|consultant/i, /analyst|consult|ba\b|specialist/i],
    [/developer|lead developer/i, /dev|engineer|it\b|architect|technical/i],
    [/ux designer/i, /design|ux|creative/i],
    [/qa analyst/i, /qa|test|quality/i],
    [/trainer|change/i, /train|change|hr|people/i],
    [/hr specialist/i, /hr|people|human/i],
    [/facilities lead/i, /facilit|office|admin|operations/i],
  ];
  for (const [roleRe, memberRe] of patterns) {
    if (roleRe.test(role)) {
      const hit = team.find((m) => memberRe.test(m));
      if (hit) return hit;
    }
  }
  return team[index % team.length];
}

function wrappingText(scopeKind: string, brief: string): string {
  const firstSentence = brief.split(/[.!?\n]/)[0]?.trim();
  return firstSentence ? `Deliver the approved scope for this ${scopeKind}: ${firstSentence.slice(0, 160)}.` : `Deliver the approved scope for this ${scopeKind}.`;
}

/* ---------------- Plan generation ---------------- */

function buildPlan(input: PlanInput, kind: ProjectKind, proposal: AIProposal | null): Workspace {
  const currency = (input.currency || "USD").toUpperCase().slice(0, 3);
  const cal = normalizeCalendar(input.calendar || DEFAULT_CALENDAR);
  const methodology = METHODOLOGIES.includes((input.methodology || "") as never) ? (input.methodology as string) : "waterfall";
  const team = (input.team || []).map((x) => x.trim()).filter(Boolean).slice(0, 20);
  const startDate = input.startDate || new Date().toISOString().slice(0, 10);

  // Tasks come from the AI proposal (when enabled and valid) or from the rule-based template.
  let tpl: TemplateTask[];
  let aiRisks: { title: string; description?: string }[] = [];
  let plannerMode: "rules" | "ai" = "rules";
  if (proposal && proposal.tasks.length >= 3) {
    plannerMode = "ai";
    aiRisks = proposal.risks || [];
    tpl = proposal.tasks.map((t, i) => ({
      name: t.name,
      phase: t.phase || "General",
      role: t.assignee || "Project Manager",
      days: Math.max(1, Math.min(60, Math.round(Number(t.duration) || 3))),
      deps: (t.dependsOn || []).filter((d) => d.index >= 0 && d.index < i).map((d) => ({ i: d.index, type: d.type || "FS", lag: Math.round(Number(d.lag) || 0) })),
      ms: t.milestone,
    }));
  } else {
    tpl = templateFor(kind);
  }

  // Add dependencies stated in the brief and connect the network so no task is isolated.
  applyBriefDependencies(tpl, input.brief);

  // Scale durations toward the requested duration in working days.
  // A month duration in the brief uses 1 month = 4 weeks (Standard Mon-Fri calendar).
  const daysPerWeek = Math.max(1, cal.workingDays.length);
  const targetWeeks = input.durationWeeks && input.durationWeeks > 0 ? input.durationWeeks : parseBriefDuration(input.brief)?.weeks;
  let scale = 1;
  if (targetWeeks && targetWeeks > 0) {
    const raw = tpl.map((t, i) => ({
      id: `t${i}`,
      duration: t.days,
      durationType: t.durType || ("working" as DayType),
      dependencies: (t.deps || []).map((d) => ({ taskId: `t${d.i}`, type: d.type || ("FS" as DependencyType), lag: d.lag || 0 })),
    }));
    const probe = computeSchedule({ tasks: raw, calendar: cal, projectStart: startDate });
    const length = probe.order.length ? Math.max(1, workingDayCount(startDate, probe.projectFinish, cal)) : 1;
    const target = targetWeeks * daysPerWeek;
    scale = Math.max(0.4, Math.min(4, target / length));
  }

  const tasks: Task[] = [];
  const milestones: Milestone[] = [];
  const budget: BudgetItem[] = [];
  const start = new Date().toISOString();
  const taskIds = tpl.map(() => uid("tsk"));

  tpl.forEach((t, i) => {
    const id = taskIds[i];
    const assignee = pickAssignee(t.role, team, i);
    const isCal = t.durType === "calendar";
    const duration = isCal ? t.days : Math.max(1, Math.round(t.days * scale));
    tasks.push({
      id,
      wbs: `${i + 1}`,
      name: t.name,
      phase: t.phase,
      assignee,
      start: "",
      finish: "",
      duration,
      durationType: isCal ? "calendar" : "working",
      dependencies: (t.deps || [])
        .filter((d) => d.i >= 0 && d.i < tpl.length && d.i !== i)
        .map((d) => ({ taskId: taskIds[d.i], type: d.type || "FS", lag: d.lag || 0 })),
      progress: 0,
      milestone: false,
      notes: t.ms ? undefined : undefined,
    });
    if (t.ms) {
      milestones.push({ id: uid("ms"), name: t.ms, date: "", status: "planned", taskId: id });
    }
    const rate = ROLE_RATES[t.role] || 95;
    budget.push({
      id: uid("bud"),
      category: t.phase,
      description: `${t.name} (${assignee}, ${duration} ${duration === 1 ? "day" : "days"})`,
      planned: Math.round(duration * rate),
      actual: 0,
    });
  });

  const laborTotal = budget.reduce((s, b) => s + b.planned, 0);
  budget.push(
    { id: uid("bud"), category: "Reserve", description: "Contingency reserve (10%)", planned: Math.round(laborTotal * 0.1), actual: 0 },
    { id: uid("bud"), category: "Tools", description: "Software, tools and licences", planned: ["software", "hr_system", "migration"].includes(kind) ? 300 : 120, actual: 0 },
    { id: uid("bud"), category: "Other", description: "Travel and miscellaneous costs", planned: kind === "event" || kind === "office_move" ? 1500 : 150, actual: 0 },
  );

  const craid: CraidItem[] = [];
  (Object.keys(CRAID_TEMPLATES) as CraidType[]).forEach((type) => {
    CRAID_TEMPLATES[type].forEach((c) => {
      // Data quality risk fits migration / HR system projects best
      if (c.title === "Data quality problems" && !["migration", "hr_system", "software"].includes(kind)) return;
      craid.push({
        id: uid("crd"),
        type,
        title: c.title,
        description: c.description,
        owner: c.owner,
        probability: type === "risk" ? "medium" : undefined,
        impact: type === "risk" ? "high" : undefined,
        status: "open",
      });
    });
  });
  aiRisks.forEach((r) => {
    craid.push({ id: uid("crd"), type: "risk", title: r.title, description: r.description || "", owner: "Project Manager", probability: "medium", impact: "medium", status: "open" });
  });

  const stakeholders: Stakeholder[] = STAKEHOLDER_TEMPLATE.map((s) => ({
    ...s,
    id: uid("stk"),
    name: s.role === "Project Manager" ? "Steve Aronson" : s.role === "HR Lead" ? "" : "",
  }));
  if (kind === "hr_system" || kind === "migration") {
    stakeholders.push({ id: uid("stk"), name: "", role: "HR Lead", organization: "Client", email: "", influence: "high", interest: "high", communication: "Bi-weekly update meeting" });
  }

  const comms = [
    {
      id: uid("com"),
      date: startDate,
      type: "meeting" as const,
      audience: "Client Sponsor, Product Owner, Project Manager",
      subject: "Project kickoff",
      summary: `Kickoff for the ${KIND_WORDS[kind]}: confirm goals, scope, roles, schedule and communication rules.`,
      followUp: "Send charter and RACI to all stakeholders within 1 day.",
    },
  ];

  const connections: ToolConnection[] = TOOL_PROVIDERS.map((provider) => ({
    id: uid("con"),
    provider,
    status: "not_connected",
    note: "Placeholder connection. Add API details later.",
  }));

  const ws: Workspace = {
    schemaVersion: 1,
    id: uid("ws"),
    name: input.name || "New project",
    client: input.client || "Client",
    brief: input.brief,
    startDate,
    currency,
    createdAt: start,
    ownerId: input.ownerId,
    methodology,
    calendar: cal,
    team,
    inputLanguage: input.inputLanguage || "en",
    outputLanguage: input.outputLanguage || "en",
    targetEndDate: input.targetEndDate,
    scope: wrappingText(KIND_WORDS[kind], input.brief),
    objectives: [...OBJECTIVES],
    deliverables: milestones.map((m) => m.name),
    plannerMode,
    tasks,
    milestones,
    craid,
    budget,
    stakeholders,
    comms,
    connections,
  };

  // The engine alone computes dates. Then the initial schedule becomes the baseline.
  const scheduled = scheduleWorkspace(ws).workspace;
  const base = scheduled.tasks.map((t) => ({ ...t, baselineStart: t.start, baselineFinish: t.finish }));
  return { ...scheduled, tasks: base, baselineSetAt: new Date().toISOString() };
}

function workingDayCount(fromIso: string, toIso: string, cal: ProjectCalendar): number {
  const a = new Date(`${fromIso}T00:00:00Z`).getTime();
  const b = new Date(`${toIso}T00:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 1;
  const holidays = new Set(cal.holidays);
  let count = 1;
  for (let d = a + 86400000; d <= b; d += 86400000) {
    const iso = new Date(d).toISOString().slice(0, 10);
    const wd = new Date(d).getUTCDay();
    if (cal.workingDays.includes(wd) && !holidays.has(iso)) count++;
  }
  return count;
}

/** Rule-based plan generation (always available, free). */
export function generatePlan(input: PlanInput): Workspace {
  return buildPlan(input, detectKind(input.brief), null);
}

/** Plan generation used by the API: uses the optional AI proposal when OPENAI_API_KEY is set. */
export async function generatePlanAsync(input: PlanInput): Promise<Workspace> {
  const kind = detectKind(input.brief);
  let proposal: AIProposal | null = null;
  if (aiPlannerEnabled()) {
    const durationWeeks = input.durationWeeks && input.durationWeeks > 0 ? input.durationWeeks : parseBriefDuration(input.brief)?.weeks;
    proposal = await proposeWithAI(input.brief, { durationWeeks, methodology: input.methodology, team: input.team });
  }
  return buildPlan(input, kind, proposal);
}

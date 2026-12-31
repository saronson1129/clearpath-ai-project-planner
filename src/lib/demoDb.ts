import fs from "fs";
import path from "path";
import { SetupRequiredError, setupRequired } from "./env";
import type { Workspace } from "./types";

export type DemoProfile = {
  id: string;
  email?: string;
  plan: "trial" | "starter" | "pro" | "team";
  status: string;
  trialEndsAt: string;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
};

export type DemoTrelloToken = {
  token: string;
  memberId?: string;
  username?: string;
  connectedAt: string;
};

export type DemoMondayToken = {
  token: string;
  mondayUserId?: string;
  mondayUserName?: string;
  connectedAt: string;
};

export type DemoAsanaToken = {
  token: string;
  asanaUserGid?: string;
  asanaUserName?: string;
  connectedAt: string;
};

export type DemoJiraToken = {
  siteUrl: string;
  email: string;
  token: string;
  jiraAccountId?: string;
  jiraDisplayName?: string;
  connectedAt: string;
};

export type DemoWorkspaceMember = {
  id: string;
  workspaceId: string;
  email: string;
  userId?: string | null;
  role?: string;
  invitedAt: string;
  acceptedAt?: string | null;
};

export type DemoDB = {
  workspaces: Workspace[];
  profiles: Record<string, DemoProfile>;
  /** Local demo only: per-user Trello tokens. Hosted mode uses the Supabase table trello_tokens. */
  trelloTokens?: Record<string, DemoTrelloToken>;
  /** Local demo only: per-user Monday API tokens. Hosted mode uses the Supabase table monday_tokens. */
  mondayTokens?: Record<string, DemoMondayToken>;
  /** Local demo only: per-user Asana access tokens. Hosted mode uses the Supabase table asana_tokens. */
  asanaTokens?: Record<string, DemoAsanaToken>;
  /** Local demo only: per-user Jira connections. Hosted mode uses the Supabase table jira_tokens. */
  jiraTokens?: Record<string, DemoJiraToken>;
  /** Local demo only: team seats for shared workspaces. Hosted mode uses the Supabase table workspace_members. */
  workspaceMembers?: DemoWorkspaceMember[];
};

const DATA_DIR = path.join(process.cwd(), ".data");
const DB_FILE = path.join(DATA_DIR, "db.json");

/** The local file store is for demo mode on your own computer. It is not used for hosted mode. */
function assertLocalDemo() {
  if (setupRequired()) throw new SetupRequiredError();
}

export function readDemoDb(): DemoDB {
  assertLocalDemo();
  try {
    const raw = fs.readFileSync(DB_FILE, "utf8");
    const parsed = JSON.parse(raw) as DemoDB;
    return {
      workspaces: parsed.workspaces || [],
      profiles: parsed.profiles || {},
      trelloTokens: parsed.trelloTokens || {},
      mondayTokens: parsed.mondayTokens || {},
      asanaTokens: parsed.asanaTokens || {},
      jiraTokens: parsed.jiraTokens || {},
      workspaceMembers: parsed.workspaceMembers || [],
    };
  } catch {
    return { workspaces: [], profiles: {}, trelloTokens: {}, mondayTokens: {}, asanaTokens: {}, jiraTokens: {}, workspaceMembers: [] };
  }
}

export function writeDemoDb(db: DemoDB) {
  assertLocalDemo();
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf8");
  } catch {
    throw new SetupRequiredError();
  }
}

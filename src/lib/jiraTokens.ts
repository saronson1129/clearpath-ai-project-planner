/**
 * Per-user Jira Cloud connection details. Server only.
 *
 * Hosted mode uses the Supabase table jira_tokens through the service role key.
 * The table has row level security on and no user policies, so a browser client
 * cannot read any row. Local demo mode stores rows in .data/db.json.
 */
import { createClient } from "@supabase/supabase-js";
import { readDemoDb, writeDemoDb, type DemoJiraToken } from "./demoDb";
import { supabaseConfigured } from "./env";

export type JiraTokenRecord = {
  userId: string;
  siteUrl: string;
  email: string;
  token: string;
  jiraAccountId?: string;
  jiraDisplayName?: string;
  connectedAt: string;
};

function requireServiceKey(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is missing. Jira connections are stored on the server and need this key. See docs/INTEGRATIONS.md.",
    );
  }
  return key;
}

function adminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, requireServiceKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type TokenRow = {
  user_id: string;
  site_url: string;
  email: string;
  token: string;
  jira_account_id?: string | null;
  jira_display_name?: string | null;
  connected_at?: string | null;
};

function rowToRecord(row: TokenRow): JiraTokenRecord {
  return {
    userId: row.user_id,
    siteUrl: row.site_url,
    email: row.email,
    token: row.token,
    jiraAccountId: row.jira_account_id || undefined,
    jiraDisplayName: row.jira_display_name || undefined,
    connectedAt: row.connected_at || new Date().toISOString(),
  };
}

export async function saveJiraToken(
  userId: string,
  data: {
    siteUrl: string;
    email: string;
    token: string;
    jiraAccountId?: string;
    jiraDisplayName?: string;
  },
): Promise<JiraTokenRecord> {
  const now = new Date().toISOString();
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const tokens = db.jiraTokens || {};
    const existing = tokens[userId] as DemoJiraToken | undefined;
    const record: DemoJiraToken = {
      siteUrl: data.siteUrl,
      email: data.email,
      token: data.token,
      jiraAccountId: data.jiraAccountId,
      jiraDisplayName: data.jiraDisplayName,
      connectedAt: existing?.connectedAt || now,
    };
    tokens[userId] = record;
    db.jiraTokens = tokens;
    writeDemoDb(db);
    return {
      userId,
      siteUrl: record.siteUrl,
      email: record.email,
      token: record.token,
      jiraAccountId: record.jiraAccountId,
      jiraDisplayName: record.jiraDisplayName,
      connectedAt: record.connectedAt,
    };
  }

  const admin = adminClient();
  const { data: row, error } = await admin
    .from("jira_tokens")
    .upsert(
      {
        user_id: userId,
        site_url: data.siteUrl,
        email: data.email,
        token: data.token,
        jira_account_id: data.jiraAccountId ?? null,
        jira_display_name: data.jiraDisplayName ?? null,
        connected_at: now,
        updated_at: now,
      },
      { onConflict: "user_id" },
    )
    .select()
    .single();
  if (error) throw error;
  return rowToRecord(row as TokenRow);
}

export async function getJiraToken(userId: string): Promise<JiraTokenRecord | null> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const record = db.jiraTokens?.[userId] as DemoJiraToken | undefined;
    if (!record?.token || !record.siteUrl || !record.email) return null;
    return {
      userId,
      siteUrl: record.siteUrl,
      email: record.email,
      token: record.token,
      jiraAccountId: record.jiraAccountId,
      jiraDisplayName: record.jiraDisplayName,
      connectedAt: record.connectedAt,
    };
  }
  const admin = adminClient();
  const { data, error } = await admin.from("jira_tokens").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data?.token) return null;
  return rowToRecord(data as TokenRow);
}

export async function deleteJiraToken(userId: string): Promise<void> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    if (db.jiraTokens && db.jiraTokens[userId]) {
      delete db.jiraTokens[userId];
      writeDemoDb(db);
    }
    return;
  }
  const admin = adminClient();
  const { error } = await admin.from("jira_tokens").delete().eq("user_id", userId);
  if (error) throw error;
}

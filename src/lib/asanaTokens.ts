/**
 * Per-user Asana personal access tokens. Server only.
 *
 * Hosted mode uses the Supabase table asana_tokens through the service role key.
 * The table has row level security on and no user policies, so a browser client
 * cannot read any token. Local demo mode stores tokens in .data/db.json.
 */
import { createClient } from "@supabase/supabase-js";
import { readDemoDb, writeDemoDb, type DemoAsanaToken } from "./demoDb";
import { supabaseConfigured } from "./env";

export type AsanaTokenRecord = {
  userId: string;
  token: string;
  asanaUserGid?: string;
  asanaUserName?: string;
  connectedAt: string;
};

function requireServiceKey(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is missing. Asana tokens are stored on the server and need this key. See docs/INTEGRATIONS.md.",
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
  token: string;
  asana_user_gid?: string | null;
  asana_user_name?: string | null;
  connected_at?: string | null;
};

function rowToRecord(row: TokenRow): AsanaTokenRecord {
  return {
    userId: row.user_id,
    token: row.token,
    asanaUserGid: row.asana_user_gid || undefined,
    asanaUserName: row.asana_user_name || undefined,
    connectedAt: row.connected_at || new Date().toISOString(),
  };
}

export async function saveAsanaToken(
  userId: string,
  data: { token: string; asanaUserGid?: string; asanaUserName?: string },
): Promise<AsanaTokenRecord> {
  const now = new Date().toISOString();
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const tokens = db.asanaTokens || {};
    const existing = tokens[userId] as DemoAsanaToken | undefined;
    const record: DemoAsanaToken = {
      token: data.token,
      asanaUserGid: data.asanaUserGid,
      asanaUserName: data.asanaUserName,
      connectedAt: existing?.connectedAt || now,
    };
    tokens[userId] = record;
    db.asanaTokens = tokens;
    writeDemoDb(db);
    return {
      userId,
      token: record.token,
      asanaUserGid: record.asanaUserGid,
      asanaUserName: record.asanaUserName,
      connectedAt: record.connectedAt,
    };
  }

  const admin = adminClient();
  const { data: row, error } = await admin
    .from("asana_tokens")
    .upsert(
      {
        user_id: userId,
        token: data.token,
        asana_user_gid: data.asanaUserGid ?? null,
        asana_user_name: data.asanaUserName ?? null,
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

export async function getAsanaToken(userId: string): Promise<AsanaTokenRecord | null> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const record = db.asanaTokens?.[userId] as DemoAsanaToken | undefined;
    if (!record?.token) return null;
    return {
      userId,
      token: record.token,
      asanaUserGid: record.asanaUserGid,
      asanaUserName: record.asanaUserName,
      connectedAt: record.connectedAt,
    };
  }
  const admin = adminClient();
  const { data, error } = await admin.from("asana_tokens").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data?.token) return null;
  return rowToRecord(data as TokenRow);
}

export async function deleteAsanaToken(userId: string): Promise<void> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    if (db.asanaTokens && db.asanaTokens[userId]) {
      delete db.asanaTokens[userId];
      writeDemoDb(db);
    }
    return;
  }
  const admin = adminClient();
  const { error } = await admin.from("asana_tokens").delete().eq("user_id", userId);
  if (error) throw error;
}

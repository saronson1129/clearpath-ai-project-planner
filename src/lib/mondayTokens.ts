/**
 * Per-user Monday.com API tokens. Server only.
 *
 * Hosted mode uses the Supabase table monday_tokens through the service role key.
 * The table has row level security on and no user policies, so a browser client
 * cannot read any token. Local demo mode stores tokens in .data/db.json.
 */
import { createClient } from "@supabase/supabase-js";
import { readDemoDb, writeDemoDb, type DemoMondayToken } from "./demoDb";
import { supabaseConfigured } from "./env";

export type MondayTokenRecord = {
  userId: string;
  token: string;
  mondayUserId?: string;
  mondayUserName?: string;
  connectedAt: string;
};

function requireServiceKey(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is missing. Monday tokens are stored on the server and need this key. See docs/INTEGRATIONS.md.",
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
  monday_user_id?: string | null;
  monday_user_name?: string | null;
  connected_at?: string | null;
};

function rowToRecord(row: TokenRow): MondayTokenRecord {
  return {
    userId: row.user_id,
    token: row.token,
    mondayUserId: row.monday_user_id || undefined,
    mondayUserName: row.monday_user_name || undefined,
    connectedAt: row.connected_at || new Date().toISOString(),
  };
}

export async function saveMondayToken(
  userId: string,
  data: { token: string; mondayUserId?: string; mondayUserName?: string },
): Promise<MondayTokenRecord> {
  const now = new Date().toISOString();
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const tokens = db.mondayTokens || {};
    const existing = tokens[userId] as DemoMondayToken | undefined;
    const record: DemoMondayToken = {
      token: data.token,
      mondayUserId: data.mondayUserId,
      mondayUserName: data.mondayUserName,
      connectedAt: existing?.connectedAt || now,
    };
    tokens[userId] = record;
    db.mondayTokens = tokens;
    writeDemoDb(db);
    return {
      userId,
      token: record.token,
      mondayUserId: record.mondayUserId,
      mondayUserName: record.mondayUserName,
      connectedAt: record.connectedAt,
    };
  }

  const admin = adminClient();
  const { data: row, error } = await admin
    .from("monday_tokens")
    .upsert(
      {
        user_id: userId,
        token: data.token,
        monday_user_id: data.mondayUserId ?? null,
        monday_user_name: data.mondayUserName ?? null,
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

export async function getMondayToken(userId: string): Promise<MondayTokenRecord | null> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const record = db.mondayTokens?.[userId] as DemoMondayToken | undefined;
    if (!record?.token) return null;
    return {
      userId,
      token: record.token,
      mondayUserId: record.mondayUserId,
      mondayUserName: record.mondayUserName,
      connectedAt: record.connectedAt,
    };
  }
  const admin = adminClient();
  const { data, error } = await admin.from("monday_tokens").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data?.token) return null;
  return rowToRecord(data as TokenRow);
}

export async function deleteMondayToken(userId: string): Promise<void> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    if (db.mondayTokens && db.mondayTokens[userId]) {
      delete db.mondayTokens[userId];
      writeDemoDb(db);
    }
    return;
  }
  const admin = adminClient();
  const { error } = await admin.from("monday_tokens").delete().eq("user_id", userId);
  if (error) throw error;
}

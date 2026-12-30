/**
 * Per-user Trello access tokens. Server only.
 *
 * Hosted mode uses the Supabase table trello_tokens through the service role key.
 * The table has row level security on and no user policies, so a browser client
 * cannot read any token. Local demo mode stores tokens in .data/db.json.
 */
import { createClient } from "@supabase/supabase-js";
import { readDemoDb, writeDemoDb, type DemoTrelloToken } from "./demoDb";
import { supabaseConfigured } from "./env";

export type TrelloTokenRecord = {
  userId: string;
  token: string;
  memberId?: string;
  username?: string;
  connectedAt: string;
};

function requireServiceKey(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing. Trello tokens are stored on the server and need this key. See docs/INTEGRATIONS.md.");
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
  trello_member_id?: string | null;
  trello_username?: string | null;
  connected_at?: string | null;
};

function rowToRecord(row: TokenRow): TrelloTokenRecord {
  return {
    userId: row.user_id,
    token: row.token,
    memberId: row.trello_member_id || undefined,
    username: row.trello_username || undefined,
    connectedAt: row.connected_at || new Date().toISOString(),
  };
}

export async function saveTrelloToken(
  userId: string,
  data: { token: string; memberId?: string; username?: string },
): Promise<TrelloTokenRecord> {
  const now = new Date().toISOString();
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const tokens = db.trelloTokens || {};
    const existing = tokens[userId] as DemoTrelloToken | undefined;
    const record: DemoTrelloToken = {
      token: data.token,
      memberId: data.memberId,
      username: data.username,
      connectedAt: existing?.connectedAt || now,
    };
    tokens[userId] = record;
    db.trelloTokens = tokens;
    writeDemoDb(db);
    return { userId, token: record.token, memberId: record.memberId, username: record.username, connectedAt: record.connectedAt };
  }

  const admin = adminClient();
  const { data: row, error } = await admin
    .from("trello_tokens")
    .upsert(
      {
        user_id: userId,
        token: data.token,
        trello_member_id: data.memberId ?? null,
        trello_username: data.username ?? null,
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

export async function getTrelloToken(userId: string): Promise<TrelloTokenRecord | null> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const record = db.trelloTokens?.[userId] as DemoTrelloToken | undefined;
    if (!record?.token) return null;
    return { userId, token: record.token, memberId: record.memberId, username: record.username, connectedAt: record.connectedAt };
  }
  const admin = adminClient();
  const { data, error } = await admin.from("trello_tokens").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data?.token) return null;
  return rowToRecord(data as TokenRow);
}

export async function deleteTrelloToken(userId: string): Promise<void> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    if (db.trelloTokens && db.trelloTokens[userId]) {
      delete db.trelloTokens[userId];
      writeDemoDb(db);
    }
    return;
  }
  const admin = adminClient();
  const { error } = await admin.from("trello_tokens").delete().eq("user_id", userId);
  if (error) throw error;
}

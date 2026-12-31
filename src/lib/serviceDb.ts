/**
 * Service-role Supabase client for server-only tables (tokens, workspace_members).
 * Never import this file from a client component.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function serviceKey(): string | null {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || null;
}

export function serviceClient(): SupabaseClient {
  const key = serviceKey();
  if (!key) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing. Shared workspaces need this key on the server.");
  }
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

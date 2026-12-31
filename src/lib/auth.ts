import { NextResponse } from "next/server";
import { DEMO_USER_ID, setupRequired, supabaseConfigured } from "./env";
import { createSupabaseServerClient } from "./supabase/server";
import { acceptPendingInvites } from "./workspaceMembers";

export type CurrentUser = { id: string; email: string; isDemo: boolean };

/** JSON reply for API routes when the hosted site is missing its Supabase keys. */
export function setupRequiredResponse() {
  return NextResponse.json(
    {
      error: "Setup required",
      code: "setup_required",
      message: "This site needs Supabase keys. Open /setup or read DEPLOY.md.",
    },
    { status: 503 },
  );
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  if (setupRequired()) return null;
  if (!supabaseConfigured()) {
    return { id: DEMO_USER_ID, email: "demo@clearpath.local", isDemo: true };
  }
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  return { id: data.user.id, email: data.user.email || "", isDemo: false };
}

export type AuthResult = { user: CurrentUser; response?: never } | { user?: never; response: NextResponse };

/**
 * Use at the top of every API route.
 * - Hosted site without Supabase keys: 503 with a clear "Setup required" message.
 * - Not signed in: 401.
 * - Local demo mode: the local demo user.
 */
export async function requireUser(): Promise<AuthResult> {
  if (setupRequired()) return { response: setupRequiredResponse() };
  const user = await getCurrentUser();
  if (!user) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  // A pending team invitation becomes active when the person signs in with that email.
  if (!user.isDemo) {
    try {
      await acceptPendingInvites(user.id, user.email);
    } catch (e) {
      console.warn("acceptPendingInvites failed", e instanceof Error ? e.message : e);
    }
  }
  return { user };
}

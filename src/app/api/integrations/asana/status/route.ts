import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getAsanaToken } from "@/lib/asanaTokens";

/**
 * GET /api/integrations/asana/status
 * Returns whether this user is connected and the Asana user name.
 * Asana needs no shared app key: each user pastes their own personal access token.
 * The token itself is never sent to the browser.
 */
export async function GET() {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  let connected = false;
  let userName: string | null = null;
  let storageError: string | null = null;
  try {
    const record = await getAsanaToken(auth.user.id);
    connected = Boolean(record?.token);
    userName = record?.asanaUserName || null;
  } catch (e) {
    storageError = e instanceof Error ? e.message : "Asana token storage failed.";
  }

  return NextResponse.json({ configured: true, connected, userName, storageError });
}

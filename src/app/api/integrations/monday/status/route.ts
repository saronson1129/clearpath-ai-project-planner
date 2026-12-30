import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getMondayToken } from "@/lib/mondayTokens";

/**
 * GET /api/integrations/monday/status
 * Returns whether this user is connected and the Monday user name.
 * Monday needs no shared app key: each user pastes their own API token.
 * The token itself is never sent to the browser.
 */
export async function GET() {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  let connected = false;
  let userName: string | null = null;
  let storageError: string | null = null;
  try {
    const record = await getMondayToken(auth.user.id);
    connected = Boolean(record?.token);
    userName = record?.mondayUserName || null;
  } catch (e) {
    storageError = e instanceof Error ? e.message : "Monday token storage failed.";
  }

  return NextResponse.json({ configured: true, connected, userName, storageError });
}

import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { jiraHost } from "@/lib/jiraMapping";
import { getJiraToken } from "@/lib/jiraTokens";

/**
 * GET /api/integrations/jira/status
 * Returns whether this user is connected, the Jira display name and the site host.
 * Jira needs no shared app key: each user connects their own Jira Cloud site.
 * The API token and email are never sent to the browser.
 */
export async function GET() {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  let connected = false;
  let displayName: string | null = null;
  let siteUrl: string | null = null;
  let host: string | null = null;
  let storageError: string | null = null;
  try {
    const record = await getJiraToken(auth.user.id);
    connected = Boolean(record?.token);
    displayName = record?.jiraDisplayName || null;
    siteUrl = record?.siteUrl || null;
    host = record?.siteUrl ? jiraHost(record.siteUrl) : null;
  } catch (e) {
    storageError = e instanceof Error ? e.message : "Jira connection storage failed.";
  }

  return NextResponse.json({ configured: true, connected, displayName, siteUrl, host, storageError });
}

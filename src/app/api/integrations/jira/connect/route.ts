import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enforcePlan } from "@/lib/planGuard";
import { getJiraMyself, jiraStep, JiraApiError } from "@/lib/jiraApi";
import { normalizeJiraSiteUrl } from "@/lib/jiraMapping";
import { saveJiraToken } from "@/lib/jiraTokens";

/**
 * POST /api/integrations/jira/connect
 * Body: { siteUrl: string, email: string, token: string }
 * Checks the site URL (https, host ends with .atlassian.net), then checks the
 * email and API token with GET /rest/api/3/myself, then saves them on the server.
 */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const denied = await enforcePlan(auth.user, "tool_connect");
  if (denied) return denied;

  let body: { siteUrl?: unknown; email?: unknown; token?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const rawSite = typeof body.siteUrl === "string" ? body.siteUrl : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const rawToken = typeof body.token === "string" ? body.token.trim() : "";
  const token = rawToken.replace(/^Bearer\s+/i, "").trim();

  if (!rawSite.trim() || !email || !token) {
    return NextResponse.json(
      { error: "Fill in the Jira site URL, email and API token first.", code: "missing_fields" },
      { status: 400 },
    );
  }

  const site = normalizeJiraSiteUrl(rawSite);
  if (!site.ok) {
    return NextResponse.json({ error: site.error, code: "invalid_site" }, { status: 400 });
  }
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "The email address is not valid.", code: "invalid_email" }, { status: 400 });
  }
  if (token.length > 4000 || /\s/.test(token)) {
    return NextResponse.json(
      { error: "The Jira API token is missing or not valid.", code: "invalid_token" },
      { status: 400 },
    );
  }

  try {
    const cfg = { siteUrl: site.siteUrl, email, token };
    const me = await jiraStep("myself", () => getJiraMyself(cfg), "Jira connect");
    const saved = await saveJiraToken(auth.user.id, {
      siteUrl: site.siteUrl,
      email,
      token,
      jiraAccountId: me.accountId,
      jiraDisplayName: me.displayName,
    });
    return NextResponse.json({
      connected: true,
      name: saved.jiraDisplayName || me.displayName,
      siteUrl: site.siteUrl,
      host: site.host,
    });
  } catch (e) {
    if (e instanceof JiraApiError && e.status === 401) {
      return NextResponse.json({ error: e.message, code: "invalid_token" }, { status: 400 });
    }
    const message = e instanceof Error ? e.message : "Could not connect Jira.";
    console.error("Jira connect failed", message);
    return NextResponse.json({ error: message, code: "jira_connect_failed" }, { status: 502 });
  }
}

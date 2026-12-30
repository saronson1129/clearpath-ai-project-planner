import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { jiraStep, listJiraProjects, JiraApiError } from "@/lib/jiraApi";
import { getJiraToken } from "@/lib/jiraTokens";

/**
 * GET /api/integrations/jira/projects
 * Lists the Jira projects ({ key, name }) the connected user can see, so the
 * Jira card can offer them in a select. The token is never sent to the browser.
 */
export async function GET() {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  let record;
  try {
    record = await getJiraToken(auth.user.id);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Jira connection storage failed.";
    console.error("Jira projects: token read failed", message);
    return NextResponse.json({ error: message, code: "token_storage_failed" }, { status: 500 });
  }
  if (!record?.token || !record.siteUrl || !record.email) {
    return NextResponse.json({ error: "Connect Jira first, then try again.", code: "not_connected" }, { status: 400 });
  }

  try {
    const cfg = { siteUrl: record.siteUrl, email: record.email, token: record.token };
    const projects = await jiraStep("projects", () => listJiraProjects(cfg), "Jira projects");
    return NextResponse.json({ projects });
  } catch (e) {
    if (e instanceof JiraApiError && e.status === 401) {
      return NextResponse.json({ error: e.message, code: "invalid_token" }, { status: 400 });
    }
    const step = e instanceof JiraApiError ? e.step : undefined;
    const message = e instanceof Error ? e.message : "Could not load Jira projects.";
    console.error("Jira projects failed", message);
    return NextResponse.json({ error: message, code: "jira_projects_failed", step }, { status: 502 });
  }
}

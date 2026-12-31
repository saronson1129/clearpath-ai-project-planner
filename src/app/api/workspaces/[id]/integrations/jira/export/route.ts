import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enforcePlan } from "@/lib/planGuard";
import { JiraApiError } from "@/lib/jiraApi";
import { exportWorkspaceToJira } from "@/lib/jiraExport";
import { getJiraToken } from "@/lib/jiraTokens";
import { jiraLabelSet } from "@/lib/lexicon/integrations";
import { getWorkspace, upsertItem } from "@/lib/store";
import { canUseToolConnectors } from "@/lib/teamAccess";
import { getWorkspaceActor, ownerOnlyResponse, workspaceNotFound } from "@/lib/workspaceActor";
import { localizeWorkspace } from "@/lib/translate";
import { LANGUAGES, uid, type Language } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/workspaces/:id/integrations/jira/export
 * Body: { projectKey: string }
 * Creates one Jira issue per task in the chosen project and returns the project link
 * and the first issue link. The chosen project key is saved on the connection record.
 */
export async function POST(request: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;

  const { id } = await params;
  const actor = await getWorkspaceActor(user, id);
  if (!actor) return workspaceNotFound();
  if (!canUseToolConnectors(actor.role)) return ownerOnlyResponse();

  const denied = await enforcePlan(user, "tool_export");
  if (denied) return denied;

  const ws = await getWorkspace(user.id, id);
  if (!ws) return workspaceNotFound();

  let body: { projectKey?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const projectKey = typeof body.projectKey === "string" ? body.projectKey.trim() : "";
  if (!projectKey) {
    return NextResponse.json({ error: "Choose a Jira project first.", code: "project_required" }, { status: 400 });
  }

  let tokenRecord;
  try {
    tokenRecord = await getJiraToken(user.id);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Jira connection storage failed.";
    console.error("Jira export: token read failed", message);
    return NextResponse.json({ error: message, code: "token_storage_failed" }, { status: 500 });
  }
  if (!tokenRecord?.token || !tokenRecord.siteUrl || !tokenRecord.email) {
    return NextResponse.json(
      { error: "Connect Jira first, then export again.", code: "not_connected" },
      { status: 400 },
    );
  }

  const outLang =
    ws.outputLanguage && LANGUAGES.includes(ws.outputLanguage as Language) ? (ws.outputLanguage as Language) : "en";
  const localized = localizeWorkspace(ws, outLang);
  const labels = jiraLabelSet(outLang);

  try {
    const result = await exportWorkspaceToJira(
      { siteUrl: tokenRecord.siteUrl, email: tokenRecord.email, token: tokenRecord.token },
      localized,
      projectKey,
      labels,
    );

    const now = new Date().toISOString();
    const existing = ws.connections.find((c) => c.provider === "jira");
    const connection = {
      ...(existing || { id: uid("con"), provider: "jira" as const, status: "connected" as const }),
      status: "connected" as const,
      workspaceName: result.projectKey,
      externalId: result.projectKey,
      lastSync: now,
      note: result.projectUrl,
    };
    const saved = await upsertItem(user.id, id, "connections", connection as unknown as Record<string, unknown>);

    return NextResponse.json({
      ok: true,
      projectKey: result.projectKey,
      projectUrl: result.projectUrl,
      issueKeys: result.issueKeys,
      firstIssueKey: result.firstIssueKey,
      firstIssueUrl: result.firstIssueUrl,
      issues: result.issues,
      connection: saved,
    });
  } catch (e) {
    const step = e instanceof JiraApiError ? e.step : undefined;
    if (e instanceof JiraApiError && e.status === 401) {
      return NextResponse.json({ error: e.message, code: "invalid_token", step }, { status: 400 });
    }
    const message = e instanceof Error ? e.message : "Jira export failed.";
    console.error("Jira export failed", message);
    return NextResponse.json({ error: message, code: "jira_export_failed", step }, { status: 502 });
  }
}

import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enforcePlan } from "@/lib/planGuard";
import { getWorkspace, upsertItem } from "@/lib/store";
import { canUseToolConnectors } from "@/lib/teamAccess";
import { getWorkspaceActor, ownerOnlyResponse, workspaceNotFound } from "@/lib/workspaceActor";

type Ctx = { params: Promise<{ id: string; connectionId: string }> };

/**
 * POST /api/workspaces/:id/connections/:connectionId/sync
 * Legacy route for the old placeholder tool connections. All four tools (Trello, Monday, Asana
 * and Jira) are live connectors and use /api/integrations/<tool> and their export endpoints.
 * Body: { action: "connect" | "disconnect" | "export" | "import", workspaceName?, externalId? }
 */
export async function POST(request: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const { id, connectionId } = await params;
  const actor = await getWorkspaceActor(user, id);
  if (!actor) return workspaceNotFound();
  if (!canUseToolConnectors(actor.role)) return ownerOnlyResponse();
  let body: { action?: string; workspaceName?: string; externalId?: string } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const ws = await getWorkspace(user.id, id);
  if (!ws) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  const conn = ws.connections.find((c) => c.id === connectionId);
  if (!conn) return NextResponse.json({ error: "Connection not found" }, { status: 404 });
  const action = body.action || "connect";
  // Disconnect stays allowed for everyone. Connect, export and import follow the plan rules.
  if (action !== "disconnect") {
    const denied = await enforcePlan(user, "tool_export");
    if (denied) return denied;
  }

  // Trello is a live integration now. It connects and exports through /api/integrations/trello.
  if (conn.provider === "trello") {
    return NextResponse.json(
      { error: "Trello uses the live Trello connection. Connect Trello and use Export to Trello.", code: "use_trello_integration" },
      { status: 400 },
    );
  }

  // Monday is a live integration now. It connects and exports through /api/integrations/monday.
  if (conn.provider === "monday") {
    return NextResponse.json(
      { error: "Monday uses the live Monday connection. Connect Monday and use Export to Monday.", code: "use_monday_integration" },
      { status: 400 },
    );
  }

  // Asana is a live integration now. It connects and exports through /api/integrations/asana.
  if (conn.provider === "asana") {
    return NextResponse.json(
      { error: "Asana uses the live Asana connection. Connect Asana and use Export to Asana.", code: "use_asana_integration" },
      { status: 400 },
    );
  }

  // Jira is a live integration now. It connects and exports through /api/integrations/jira.
  if (conn.provider === "jira") {
    return NextResponse.json(
      { error: "Jira uses the live Jira connection. Connect Jira and use Export to Jira.", code: "use_jira_integration" },
      { status: 400 },
    );
  }

  const now = new Date().toISOString();
  const updated = { ...conn };

  if (action === "disconnect") {
    updated.status = "not_connected";
    updated.note = "Disconnected. Connection record kept for later.";
  } else if (action === "connect") {
    updated.status = "pending";
    updated.workspaceName = body.workspaceName || conn.workspaceName || `${ws.name} (${conn.provider})`;
    updated.externalId = body.externalId || conn.externalId || "";
    updated.note = "Placeholder connection saved. Real API sync will be added later.";
  } else if (action === "export" || action === "import") {
    if (conn.status === "not_connected") {
      return NextResponse.json({ error: "Connect the tool first." }, { status: 400 });
    }
    updated.status = "connected";
    updated.lastSync = now;
    updated.note = `Placeholder ${action} recorded. ${action === "export" ? `${ws.tasks.length} task(s) and ${ws.milestones.length} milestone(s) are ready to send.` : "Import will map external tasks to this workspace."} No real API call was made.`;
  } else {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  const saved = await upsertItem(user.id, id, "connections", updated as unknown as Record<string, unknown>);
  return NextResponse.json({ connection: saved });
}

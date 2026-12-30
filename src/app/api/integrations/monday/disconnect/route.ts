import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { deleteMondayToken } from "@/lib/mondayTokens";
import { getWorkspace, upsertItem } from "@/lib/store";

/**
 * POST /api/integrations/monday/disconnect
 * Body: { workspaceId?: string }
 * Deletes the saved Monday API token for this user and marks the workspace connection record.
 */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  let body: { workspaceId?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const workspaceId = typeof body.workspaceId === "string" ? body.workspaceId : "";

  try {
    await deleteMondayToken(auth.user.id);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Could not delete the Monday token.";
    console.error("Monday disconnect failed", message);
    return NextResponse.json({ error: message, code: "monday_disconnect_failed" }, { status: 500 });
  }

  let connection: Record<string, unknown> | null = null;
  if (workspaceId) {
    try {
      const ws = await getWorkspace(auth.user.id, workspaceId);
      const existing = ws?.connections.find((c) => c.provider === "monday");
      if (existing) {
        const updated = {
          ...existing,
          status: "not_connected",
          externalId: "",
          note: "",
        };
        connection =
          (await upsertItem(auth.user.id, workspaceId, "connections", updated as unknown as Record<string, unknown>)) ||
          null;
      }
    } catch (e) {
      console.error("Monday disconnect: could not update the connection record", e);
    }
  }

  return NextResponse.json({ connected: false, connection });
}

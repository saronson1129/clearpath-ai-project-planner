import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enforcePlan } from "@/lib/planGuard";
import { mondayLabelSet } from "@/lib/lexicon/integrations";
import { MondayApiError } from "@/lib/mondayApi";
import { exportWorkspaceToMonday } from "@/lib/mondayExport";
import { getMondayToken } from "@/lib/mondayTokens";
import { getWorkspace, upsertItem } from "@/lib/store";
import { canUseToolConnectors } from "@/lib/teamAccess";
import { getWorkspaceActor, ownerOnlyResponse, workspaceNotFound } from "@/lib/workspaceActor";
import { localizeWorkspace } from "@/lib/translate";
import { LANGUAGES, uid, type Language } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/workspaces/:id/integrations/monday/export
 * Creates a new Monday board for this plan and returns the board URL.
 */
export async function POST(_request: Request, { params }: Ctx) {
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

  let tokenRecord;
  try {
    tokenRecord = await getMondayToken(user.id);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Monday token storage failed.";
    console.error("Monday export: token read failed", message);
    return NextResponse.json({ error: message, code: "token_storage_failed" }, { status: 500 });
  }
  if (!tokenRecord?.token) {
    return NextResponse.json(
      { error: "Connect Monday first, then export again.", code: "not_connected" },
      { status: 400 },
    );
  }

  const outLang =
    ws.outputLanguage && LANGUAGES.includes(ws.outputLanguage as Language) ? (ws.outputLanguage as Language) : "en";
  const localized = localizeWorkspace(ws, outLang);
  const labels = mondayLabelSet(outLang);

  try {
    const result = await exportWorkspaceToMonday(tokenRecord.token, localized, labels);

    const now = new Date().toISOString();
    const existing = ws.connections.find((c) => c.provider === "monday");
    const connection = {
      ...(existing || { id: uid("con"), provider: "monday" as const, status: "connected" as const }),
      status: "connected" as const,
      workspaceName: result.boardName,
      externalId: result.boardId,
      lastSync: now,
      note: result.boardUrl,
    };
    const saved = await upsertItem(user.id, id, "connections", connection as unknown as Record<string, unknown>);

    return NextResponse.json({
      ok: true,
      boardUrl: result.boardUrl,
      boardName: result.boardName,
      boardId: result.boardId,
      groups: result.groups,
      items: result.items,
      columns: result.columns,
      connection: saved,
    });
  } catch (e) {
    const step = e instanceof MondayApiError ? e.step : undefined;
    if (e instanceof MondayApiError && e.status === 401) {
      return NextResponse.json({ error: e.message, code: "invalid_token", step }, { status: 400 });
    }
    const message = e instanceof Error ? e.message : "Monday export failed.";
    console.error("Monday export failed", message);
    return NextResponse.json({ error: message, code: "monday_export_failed", step }, { status: 502 });
  }
}

import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enforcePlan } from "@/lib/planGuard";
import { AsanaApiError } from "@/lib/asanaApi";
import { exportWorkspaceToAsana } from "@/lib/asanaExport";
import { getAsanaToken } from "@/lib/asanaTokens";
import { asanaLabelSet } from "@/lib/lexicon/integrations";
import { getWorkspace, upsertItem } from "@/lib/store";
import { canUseToolConnectors } from "@/lib/teamAccess";
import { getWorkspaceActor, ownerOnlyResponse, workspaceNotFound } from "@/lib/workspaceActor";
import { localizeWorkspace } from "@/lib/translate";
import { LANGUAGES, uid, type Language } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/workspaces/:id/integrations/asana/export
 * Creates a new Asana project for this plan and returns the project URL.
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
    tokenRecord = await getAsanaToken(user.id);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Asana token storage failed.";
    console.error("Asana export: token read failed", message);
    return NextResponse.json({ error: message, code: "token_storage_failed" }, { status: 500 });
  }
  if (!tokenRecord?.token) {
    return NextResponse.json(
      { error: "Connect Asana first, then export again.", code: "not_connected" },
      { status: 400 },
    );
  }

  const outLang =
    ws.outputLanguage && LANGUAGES.includes(ws.outputLanguage as Language) ? (ws.outputLanguage as Language) : "en";
  const localized = localizeWorkspace(ws, outLang);
  const labels = asanaLabelSet(outLang);

  try {
    const result = await exportWorkspaceToAsana(tokenRecord.token, localized, labels);

    const now = new Date().toISOString();
    const existing = ws.connections.find((c) => c.provider === "asana");
    const connection = {
      ...(existing || { id: uid("con"), provider: "asana" as const, status: "connected" as const }),
      status: "connected" as const,
      workspaceName: result.projectName,
      externalId: result.projectGid,
      lastSync: now,
      note: result.projectUrl,
    };
    const saved = await upsertItem(user.id, id, "connections", connection as unknown as Record<string, unknown>);

    return NextResponse.json({
      ok: true,
      projectUrl: result.projectUrl,
      projectName: result.projectName,
      projectGid: result.projectGid,
      sections: result.sections,
      tasks: result.tasks,
      connection: saved,
    });
  } catch (e) {
    const step = e instanceof AsanaApiError ? e.step : undefined;
    if (e instanceof AsanaApiError && e.status === 401) {
      return NextResponse.json({ error: e.message, code: "invalid_token", step }, { status: 400 });
    }
    const message = e instanceof Error ? e.message : "Asana export failed.";
    console.error("Asana export failed", message);
    return NextResponse.json({ error: message, code: "asana_export_failed", step }, { status: 502 });
  }
}

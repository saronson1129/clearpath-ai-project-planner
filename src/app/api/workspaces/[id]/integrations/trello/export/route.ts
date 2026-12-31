import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enforcePlan } from "@/lib/planGuard";
import { trelloConfigured } from "@/lib/env";
import { trelloLabelSet } from "@/lib/lexicon/integrations";
import { getWorkspace, upsertItem } from "@/lib/store";
import { canUseToolConnectors } from "@/lib/teamAccess";
import { getWorkspaceActor, ownerOnlyResponse, workspaceNotFound } from "@/lib/workspaceActor";
import { localizeWorkspace } from "@/lib/translate";
import { exportWorkspaceToTrello } from "@/lib/trelloExport";
import { getTrelloToken } from "@/lib/trelloTokens";
import { LANGUAGES, uid, type Language } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/workspaces/:id/integrations/trello/export
 * Creates a new Trello board for this plan and returns the board URL.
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

  if (!trelloConfigured()) {
    return NextResponse.json(
      {
        error: "Trello is not set up yet. Add TRELLO_API_KEY in Vercel, then redeploy. See docs/INTEGRATIONS.md.",
        code: "trello_not_configured",
      },
      { status: 503 },
    );
  }

  const ws = await getWorkspace(user.id, id);
  if (!ws) return workspaceNotFound();

  let tokenRecord;
  try {
    tokenRecord = await getTrelloToken(user.id);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Trello token storage failed.";
    console.error("Trello export: token read failed", message);
    return NextResponse.json({ error: message, code: "token_storage_failed" }, { status: 500 });
  }
  if (!tokenRecord?.token) {
    return NextResponse.json(
      { error: "Connect Trello first, then export again.", code: "not_connected" },
      { status: 400 },
    );
  }

  const outLang = ws.outputLanguage && LANGUAGES.includes(ws.outputLanguage as Language) ? (ws.outputLanguage as Language) : "en";
  const localized = localizeWorkspace(ws, outLang);
  const labels = trelloLabelSet(outLang);

  try {
    const result = await exportWorkspaceToTrello(tokenRecord.token, localized, labels);

    const now = new Date().toISOString();
    const existing = ws.connections.find((c) => c.provider === "trello");
    const connection = {
      ...(existing || { id: uid("con"), provider: "trello" as const, status: "connected" as const }),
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
      lists: result.lists,
      cards: result.cards,
      checklists: result.checklists,
      connection: saved,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Trello export failed.";
    console.error("Trello export failed", message);
    return NextResponse.json({ error: message, code: "trello_export_failed" }, { status: 502 });
  }
}

import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { generateReport } from "@/lib/report";
import { getWorkspaceForActor } from "@/lib/store";
import { LANGUAGES, type Language } from "@/lib/types";
import { actorAccess, getWorkspaceActor, workspaceNotFound } from "@/lib/workspaceActor";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const { id } = await params;
  const actor = await getWorkspaceActor(user, id);
  if (!actor) return workspaceNotFound();
  const ws = await getWorkspaceForActor(actorAccess(actor), id);
  if (!ws) return workspaceNotFound();
  const url = new URL(request.url);
  const langParam = url.searchParams.get("lang");
  const lang = LANGUAGES.includes(langParam as Language) ? (langParam as Language) : ws.outputLanguage || "en";
  return NextResponse.json({ report: generateReport(ws, { lang }) });
}

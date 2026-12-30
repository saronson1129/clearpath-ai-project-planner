import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { generateReport } from "@/lib/report";
import { getWorkspace } from "@/lib/store";
import { LANGUAGES, type Language } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const { id } = await params;
  const ws = await getWorkspace(user.id, id);
  if (!ws) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  const url = new URL(request.url);
  const langParam = url.searchParams.get("lang");
  const lang = LANGUAGES.includes(langParam as Language) ? (langParam as Language) : ws.outputLanguage || "en";
  return NextResponse.json({ report: generateReport(ws, { lang }) });
}

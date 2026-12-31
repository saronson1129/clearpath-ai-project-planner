import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { buildExport, exportContentType, exportFilename, type ExportFormat, type ExportType } from "@/lib/export";
import { fileExportDenial, getPlanAccess, planDenialBody } from "@/lib/planAccess";
import { generateReport } from "@/lib/report";
import { getWorkspaceForActor } from "@/lib/store";
import { LANGUAGES, type Language } from "@/lib/types";
import { actorAccess, getWorkspaceActor, workspaceNotFound } from "@/lib/workspaceActor";

type Ctx = { params: Promise<{ id: string }> };

const TYPES: ExportType[] = ["plan", "report", "craid", "json"];
const FORMATS: ExportFormat[] = ["xlsx", "csv", "docx", "pdf", "xml", "json"];

export async function GET(request: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const { id } = await params;
  const actor = await getWorkspaceActor(user, id);
  if (!actor) return workspaceNotFound();
  // Owners use their own plan. Members use the workspace owner's Team access.
  const denial = fileExportDenial(getPlanAccess(actor.ownerProfile, new Date()));
  if (denial) return NextResponse.json(planDenialBody(denial), { status: 403 });
  const url = new URL(request.url);
  let type = (url.searchParams.get("type") || "plan") as ExportType;
  let format = (url.searchParams.get("format") || "xlsx") as ExportFormat;
  if (format === "json") type = "json";
  if (type === "json") format = "json";
  if (!TYPES.includes(type) || !FORMATS.includes(format)) {
    return NextResponse.json({ error: "Supported: type=plan|report|craid|json, format=xlsx|csv|docx|pdf|xml|json" }, { status: 400 });
  }
  const ws = await getWorkspaceForActor(actorAccess(actor), id);
  if (!ws) return workspaceNotFound();
  const langParam = url.searchParams.get("lang");
  const lang = LANGUAGES.includes(langParam as Language) ? (langParam as Language) : ws.outputLanguage || "en";
  try {
    const report = generateReport(ws, { lang });
    const buf = await buildExport(ws, report, type, format);
    const filename = exportFilename(ws, type, format);
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": exportContentType(format),
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("export failed", e);
    return NextResponse.json({ error: "Export failed." }, { status: 500 });
  }
}

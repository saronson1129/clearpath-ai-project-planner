import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enforcePlan } from "@/lib/planGuard";
import { buildExport, exportContentType, exportFilename, type ExportFormat, type ExportType } from "@/lib/export";
import { generateReport } from "@/lib/report";
import { getWorkspace } from "@/lib/store";
import { LANGUAGES, type Language } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

const TYPES: ExportType[] = ["plan", "report", "craid", "json"];
const FORMATS: ExportFormat[] = ["xlsx", "csv", "docx", "pdf", "xml", "json"];

export async function GET(request: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const denied = await enforcePlan(user, "file_export");
  if (denied) return denied;
  const { id } = await params;
  const url = new URL(request.url);
  let type = (url.searchParams.get("type") || "plan") as ExportType;
  let format = (url.searchParams.get("format") || "xlsx") as ExportFormat;
  if (format === "json") type = "json";
  if (type === "json") format = "json";
  if (!TYPES.includes(type) || !FORMATS.includes(format)) {
    return NextResponse.json({ error: "Supported: type=plan|report|craid|json, format=xlsx|csv|docx|pdf|xml|json" }, { status: 400 });
  }
  const ws = await getWorkspace(user.id, id);
  if (!ws) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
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

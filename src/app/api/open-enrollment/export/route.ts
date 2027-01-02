import { NextResponse } from "next/server";
import { exportContentType } from "@/lib/export";
import { buildMsProjectXml } from "@/lib/msProject";
import { generateOpenEnrollmentPlan, openEnrollmentWorkspace, validateOpenEnrollmentInput } from "@/lib/openEnrollment";
import { buildOpenEnrollmentXlsx, openEnrollmentFileBase } from "@/lib/openEnrollmentXlsx";
import { workspaceSchedule } from "@/lib/schedule";

/**
 * POST /api/open-enrollment/export?format=xlsx|xml
 * Builds the generated open enrollment plan as an Excel workbook or MS Project XML.
 * No sign-in is needed. The plan is not saved. Dates come from the generator only.
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const format = url.searchParams.get("format") || "xlsx";
  if (format !== "xlsx" && format !== "xml") {
    return NextResponse.json({ error: "Supported: format=xlsx or format=xml." }, { status: 400 });
  }
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Send the plan details as JSON." }, { status: 400 });
  }
  const checked = validateOpenEnrollmentInput(raw);
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
  const generated = generateOpenEnrollmentPlan(checked.value);
  if (!generated.ok) return NextResponse.json({ error: generated.error }, { status: 400 });
  const plan = generated.plan;
  const base = openEnrollmentFileBase(plan);
  try {
    if (format === "xml") {
      const ws = openEnrollmentWorkspace(plan, "export");
      const xml = buildMsProjectXml(ws, workspaceSchedule(ws));
      return new NextResponse(xml, {
        status: 200,
        headers: {
          "Content-Type": exportContentType("xml"),
          "Content-Disposition": `attachment; filename="${base}.xml"`,
          "Cache-Control": "no-store",
        },
      });
    }
    const buf = await buildOpenEnrollmentXlsx(plan);
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": exportContentType("xlsx"),
        "Content-Disposition": `attachment; filename="${base}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("open enrollment export failed", e);
    return NextResponse.json({ error: "The file could not be generated. Please try again." }, { status: 500 });
  }
}

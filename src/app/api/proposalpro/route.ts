import { NextResponse } from "next/server";
import { PROPOSALPRO_EMAIL, validateProposalLead } from "@/lib/proposalPro";
import { saveProposalLead } from "@/lib/proposalLeads";

/**
 * POST /api/proposalpro
 * Public ProposalPro intake form. Validates the fields on the server and saves
 * the lead to proposalpro_leads with the service role. No read route: leads
 * are not exposed to the public.
 */
export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Send the form as JSON." }, { status: 400 });
  }
  const checked = validateProposalLead(raw);
  if (!checked.ok) {
    return NextResponse.json({ ok: false, error: checked.error }, { status: 400 });
  }
  try {
    await saveProposalLead(checked.value);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (e) {
    console.error("ProposalPro lead save failed", e);
    return NextResponse.json(
      { ok: false, error: `Your request could not be saved right now. Please try again, or email ${PROPOSALPRO_EMAIL}.` },
      { status: 500 },
    );
  }
}

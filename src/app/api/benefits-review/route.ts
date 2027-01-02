import { NextResponse } from "next/server";
import { BENEFITS_REVIEW_EMAIL, validateBenefitsLead } from "@/lib/benefitsReview";
import { saveBenefitsLead } from "@/lib/benefitsLeads";

/**
 * POST /api/benefits-review
 * Public free benefits review form. Validates the fields on the server and saves
 * the lead to benefits_review_leads with the service role. No read route: leads
 * are not exposed to the public.
 */
export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Send the form as JSON." }, { status: 400 });
  }
  const checked = validateBenefitsLead(raw);
  if (!checked.ok) {
    return NextResponse.json({ ok: false, error: checked.error }, { status: 400 });
  }
  try {
    await saveBenefitsLead(checked.value);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (e) {
    console.error("Benefits review lead save failed", e);
    return NextResponse.json(
      { ok: false, error: `Your request could not be saved right now. Please try again, or email ${BENEFITS_REVIEW_EMAIL}.` },
      { status: 500 },
    );
  }
}

/**
 * Free benefits review leads: server-only writes with the Supabase service role.
 * The benefits_review_leads table has row level security on and no policies,
 * so browsers cannot read it. Never import this file from a client component.
 */
import { serviceClient, serviceKey } from "./serviceDb";
import type { BenefitsLeadInput } from "./benefitsReview";

export async function saveBenefitsLead(lead: BenefitsLeadInput): Promise<void> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !serviceKey()) {
    throw new Error(
      "Supabase service role is not set up. Benefits review leads need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
    );
  }
  const { error } = await serviceClient()
    .from("benefits_review_leads")
    .insert({
      name: lead.name,
      company: lead.company,
      email: lead.email,
      phone: lead.phone,
      employees: lead.employees,
      message: lead.message,
      source: lead.source,
      status: "new",
    });
  if (error) throw error;
}

/**
 * ProposalPro leads: server-only writes with the Supabase service role.
 * The proposalpro_leads table has row level security on and no policies,
 * so browsers cannot read it. Never import this file from a client component.
 */
import { serviceClient, serviceKey } from "./serviceDb";
import type { ProposalLeadInput } from "./proposalPro";

export async function saveProposalLead(lead: ProposalLeadInput): Promise<void> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !serviceKey()) {
    throw new Error("Supabase service role is not set up. ProposalPro leads need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  }
  const { error } = await serviceClient()
    .from("proposalpro_leads")
    .insert({
      name: lead.name,
      email: lead.email,
      company: lead.company,
      package: lead.package,
      deadline: lead.deadline,
      details: lead.details,
      status: "new",
    });
  if (error) throw error;
}

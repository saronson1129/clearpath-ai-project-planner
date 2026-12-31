import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { stripeConfigured, stripeMode } from "@/lib/env";
import { PLANS } from "@/lib/stripe";
import { getPlanAccess } from "@/lib/planAccess";
import { getProfile } from "@/lib/store";

export async function GET() {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const profile = await getProfile(user.id, user.email);
  return NextResponse.json({
    profile,
    access: getPlanAccess(profile, new Date()),
    stripeConfigured: stripeConfigured(),
    stripeMode: stripeMode(),
    plans: PLANS,
    demoMode: user.isDemo,
  });
}

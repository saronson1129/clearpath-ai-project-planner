import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enforcePlan } from "@/lib/planGuard";
import { getMondayMe, MondayApiError } from "@/lib/mondayApi";
import { saveMondayToken } from "@/lib/mondayTokens";

/**
 * POST /api/integrations/monday/connect
 * Body: { token: string }
 * Checks the token with Monday ({ me { id name } }), then saves it for this user on the server.
 */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const denied = await enforcePlan(auth.user, "tool_connect");
  if (denied) return denied;

  let body: { token?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const raw = typeof body.token === "string" ? body.token.trim() : "";
  const token = raw.replace(/^Bearer\s+/i, "").trim();
  if (!token || token.length > 2000 || !/^[A-Za-z0-9._-]+$/.test(token)) {
    return NextResponse.json(
      { error: "Monday API token is missing or not valid.", code: "invalid_token" },
      { status: 400 },
    );
  }

  try {
    const me = await getMondayMe(token);
    const saved = await saveMondayToken(auth.user.id, {
      token,
      mondayUserId: me.id,
      mondayUserName: me.name,
    });
    return NextResponse.json({ connected: true, name: saved.mondayUserName || me.name });
  } catch (e) {
    if (e instanceof MondayApiError && e.status === 401) {
      return NextResponse.json({ error: e.message, code: "invalid_token" }, { status: 400 });
    }
    const message = e instanceof Error ? e.message : "Could not connect Monday.";
    console.error("Monday connect failed", message);
    return NextResponse.json({ error: message, code: "monday_connect_failed" }, { status: 502 });
  }
}

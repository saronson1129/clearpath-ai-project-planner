import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enforcePlan } from "@/lib/planGuard";
import { AsanaApiError, getAsanaMe } from "@/lib/asanaApi";
import { saveAsanaToken } from "@/lib/asanaTokens";

/**
 * POST /api/integrations/asana/connect
 * Body: { token: string }
 * Checks the token with Asana (GET /users/me?opt_fields=name,email), then saves it for this user on the server.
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
  // Asana personal access tokens look like "1/1234567890:abcdef..." (printable, no spaces).
  if (!token || token.length > 2000 || !/^[\x21-\x7E]+$/.test(token)) {
    return NextResponse.json(
      { error: "Asana personal access token is missing or not valid.", code: "invalid_token" },
      { status: 400 },
    );
  }

  try {
    const me = await getAsanaMe(token);
    const saved = await saveAsanaToken(auth.user.id, {
      token,
      asanaUserGid: me.gid,
      asanaUserName: me.name,
    });
    return NextResponse.json({ connected: true, name: saved.asanaUserName || me.name });
  } catch (e) {
    if (e instanceof AsanaApiError && e.status === 401) {
      return NextResponse.json({ error: e.message, code: "invalid_token" }, { status: 400 });
    }
    const message = e instanceof Error ? e.message : "Could not connect Asana.";
    console.error("Asana connect failed", message);
    return NextResponse.json({ error: message, code: "asana_connect_failed" }, { status: 502 });
  }
}

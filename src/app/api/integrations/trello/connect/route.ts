import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enforcePlan } from "@/lib/planGuard";
import { trelloConfigured } from "@/lib/env";
import { getTrelloMember } from "@/lib/trelloApi";
import { saveTrelloToken } from "@/lib/trelloTokens";

/**
 * POST /api/integrations/trello/connect
 * Body: { token: string }
 * Checks the token with Trello, then saves it for this user on the server.
 */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const denied = await enforcePlan(auth.user, "tool_connect");
  if (denied) return denied;

  if (!trelloConfigured()) {
    return NextResponse.json(
      {
        error: "Trello is not set up yet. Add TRELLO_API_KEY in Vercel, then redeploy. See docs/INTEGRATIONS.md.",
        code: "trello_not_configured",
      },
      { status: 503 },
    );
  }

  let body: { token?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!token || token.length > 200 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    return NextResponse.json({ error: "Trello token is missing or not valid.", code: "invalid_token" }, { status: 400 });
  }

  try {
    const member = await getTrelloMember(token);
    const saved = await saveTrelloToken(auth.user.id, {
      token,
      memberId: member.id,
      username: member.username,
    });
    return NextResponse.json({ connected: true, username: saved.username || member.username });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Could not connect Trello.";
    console.error("Trello connect failed", message);
    return NextResponse.json({ error: message, code: "trello_connect_failed" }, { status: 502 });
  }
}

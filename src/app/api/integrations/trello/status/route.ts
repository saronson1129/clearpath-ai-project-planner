import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { trelloConfigured } from "@/lib/env";
import { getAppUrl } from "@/lib/stripe";
import { trelloAuthorizeUrl } from "@/lib/trello";
import { getTrelloToken } from "@/lib/trelloTokens";

/**
 * GET /api/integrations/trello/status
 * Returns whether Trello is set up, whether this user is connected and the authorize URL.
 * The Trello token itself is never sent to the browser.
 */
export async function GET(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;

  if (!trelloConfigured()) {
    return NextResponse.json({ configured: false, connected: false, username: null, authorizeUrl: null });
  }

  let connected = false;
  let username: string | null = null;
  let storageError: string | null = null;
  try {
    const record = await getTrelloToken(auth.user.id);
    connected = Boolean(record?.token);
    username = record?.username || null;
  } catch (e) {
    storageError = e instanceof Error ? e.message : "Trello token storage failed.";
  }

  const origin = new URL(request.url).origin;
  const returnUrl = `${getAppUrl(origin)}/api/integrations/trello/callback`;
  return NextResponse.json({
    configured: true,
    connected,
    username,
    authorizeUrl: trelloAuthorizeUrl(returnUrl),
    storageError,
  });
}

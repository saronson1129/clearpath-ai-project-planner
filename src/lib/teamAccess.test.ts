import { test } from "node:test";
import assert from "node:assert/strict";
import { getPlanAccess, type PlanProfile } from "./planAccess";
import {
  canEditCollection,
  canManageTeam,
  canUseToolConnectors,
  inviteDenial,
  inviteMatchesEmail,
  isValidEmail,
  memberAccessAllowed,
  normalizeEmail,
  resolveWorkspaceRole,
  SEAT_LIMIT_MESSAGE,
  seatsUsed,
  TEAM_SEAT_LIMIT,
  type MembershipLike,
  type TeamMemberLike,
} from "./teamAccess";

const NOW = new Date("2027-01-10T12:00:00.000Z");

function profile(plan: string, status: string): PlanProfile {
  return { plan, status, trialEndsAt: "2027-01-20T12:00:00.000Z" };
}

function members(count: number): TeamMemberLike[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `m${i + 1}`,
    email: `person${i + 1}@example.com`,
    acceptedAt: i === 0 ? "2027-01-02T00:00:00.000Z" : null,
  }));
}

/* ---------------- Seat limit ---------------- */

test("Team has 5 seats total: owner plus 4 invited people", () => {
  assert.equal(TEAM_SEAT_LIMIT, 5);
  assert.equal(seatsUsed([]), 1);
  assert.equal(seatsUsed(members(4)), 5);
});

test("seats 1 to 5 are allowed and the 6th person is refused with the clear message", () => {
  for (let invited = 0; invited <= 3; invited += 1) {
    const denial = inviteDenial(members(invited), "owner@example.com", `new${invited}@example.com`);
    assert.equal(denial, null, `invite ${invited + 1} should be allowed`);
  }
  // Owner + 4 rows = 5 seats used. The next invite is the 6th person.
  const denial = inviteDenial(members(4), "owner@example.com", "sixth@example.com");
  assert.deepEqual(denial, { code: "seat_limit", message: "Team includes 5 seats, including you." });
  assert.equal(denial?.message, SEAT_LIMIT_MESSAGE);
});

test("pending invitations count toward the 5 seat limit", () => {
  const allPending = members(4).map((m) => ({ ...m, acceptedAt: null }));
  assert.equal(inviteDenial(allPending, "owner@example.com", "new@example.com")?.code, "seat_limit");
});

test("invite checks email format, own email and duplicates", () => {
  assert.equal(isValidEmail("not-an-email"), false);
  assert.equal(inviteDenial([], "owner@example.com", "bad")?.code, "invalid_email");
  assert.equal(inviteDenial([], "Owner@Example.com", " owner@example.com ")?.code, "cannot_invite_owner");
  assert.equal(inviteDenial(members(2), "owner@example.com", "PERSON1@example.com")?.code, "already_invited");
});

/* ---------------- Invite accept by matching email ---------------- */

test("an invitation matches the sign-in email, ignoring case and spaces", () => {
  assert.equal(inviteMatchesEmail(" Ann@Example.com ", "ann@example.com"), true);
  assert.equal(inviteMatchesEmail("ann@example.com", "bob@example.com"), false);
  assert.equal(inviteMatchesEmail("", ""), false);
  assert.equal(normalizeEmail("  Maria@Example.COM "), "maria@example.com");
});

/* ---------------- Workspace access: owner, member, other workspaces ---------------- */

const WS_A = { id: "ws-a", ownerId: "owner-1" };
const WS_B = { id: "ws-b", ownerId: "owner-1" };
const ACCEPTED_A: MembershipLike = { workspaceId: "ws-a", userId: "member-1", acceptedAt: "2027-01-03T00:00:00.000Z" };

test("member is allowed on the invited workspace and blocked on another workspace of the owner", () => {
  assert.equal(resolveWorkspaceRole(WS_A, "member-1", ACCEPTED_A), "member");
  assert.equal(resolveWorkspaceRole(WS_B, "member-1", ACCEPTED_A), null);
  // A membership on B does not open A either.
  const acceptedB: MembershipLike = { workspaceId: "ws-b", userId: "member-1", acceptedAt: "2027-01-03T00:00:00.000Z" };
  assert.equal(resolveWorkspaceRole(WS_A, "member-1", acceptedB), null);
  assert.equal(resolveWorkspaceRole(WS_A, "member-1", null), null);
});

test("pending invitation (not accepted) gives no access", () => {
  const pending: MembershipLike = { workspaceId: "ws-a", userId: "member-1", acceptedAt: null };
  assert.equal(resolveWorkspaceRole(WS_A, "member-1", pending), null);
});

test("owner role is unchanged: any owner id gets the owner role", () => {
  assert.equal(resolveWorkspaceRole(WS_A, "owner-1", null), "owner");
  assert.equal(resolveWorkspaceRole(WS_B, "owner-1", null), "owner");
  assert.equal(resolveWorkspaceRole(WS_A, "someone-else", null), null);
});

test("member access stops after Remove (membership row gone)", () => {
  assert.equal(resolveWorkspaceRole(WS_A, "member-1", ACCEPTED_A), "member");
  const afterRemove: MembershipLike | null = null;
  assert.equal(resolveWorkspaceRole(WS_A, "member-1", afterRemove), null);
});

test("member access stops when the owner's Team subscription is no longer active", () => {
  assert.equal(memberAccessAllowed(profile("team", "active"), NOW), true);
  assert.equal(memberAccessAllowed(profile("team", "canceled"), NOW), false);
  assert.equal(memberAccessAllowed(profile("team", "past_due"), NOW), false);
  assert.equal(memberAccessAllowed(profile("team", "unpaid"), NOW), false);
  // Downgrade or trial does not give Team seat access.
  assert.equal(memberAccessAllowed(profile("pro", "active"), NOW), false);
  assert.equal(memberAccessAllowed(profile("starter", "active"), NOW), false);
  assert.equal(memberAccessAllowed(profile("trial", "trialing"), NOW), false);
});

/* ---------------- Team-only UI and member permissions ---------------- */

test("Team tab is shown to an active Team owner only", () => {
  const team = getPlanAccess(profile("team", "active"), NOW);
  assert.equal(canManageTeam(team, "owner"), true);
  assert.equal(canManageTeam(team, "member"), false);
  for (const [plan, status] of [["trial", "trialing"], ["starter", "active"], ["pro", "active"], ["team", "canceled"]] as const) {
    const access = getPlanAccess(profile(plan, status), NOW);
    assert.equal(canManageTeam(access, "owner"), false, `${plan} ${status}`);
  }
});

test("members edit tasks and CRAID items only", () => {
  assert.equal(canEditCollection("owner", "tasks"), true);
  assert.equal(canEditCollection("owner", "budget"), true);
  assert.equal(canEditCollection("member", "tasks"), true);
  assert.equal(canEditCollection("member", "craid"), true);
  for (const c of ["budget", "milestones", "stakeholders", "comms", "connections"]) {
    assert.equal(canEditCollection("member", c), false, c);
  }
});

test("tool connectors stay owner-only", () => {
  assert.equal(canUseToolConnectors("owner"), true);
  assert.equal(canUseToolConnectors("member"), false);
});

/* ---------------- workspace_members server functions (REST mocked) ---------------- */

type Call = { url: string; method: string; headers: Record<string, string>; body?: string };

async function withMockedSupabase<T>(handler: (call: Call) => unknown, run: () => Promise<T>): Promise<T> {
  const prev = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, anon: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key-test";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const headers: Record<string, string> = {};
    if (init?.headers instanceof Headers) {
      init.headers.forEach((v, k) => {
        headers[k.toLowerCase()] = v;
      });
    } else if (Array.isArray(init?.headers)) {
      for (const [k, v] of init.headers) headers[String(k).toLowerCase()] = String(v);
    } else if (init?.headers) {
      const h = init.headers as Record<string, string>;
      for (const k of Object.keys(h)) headers[k.toLowerCase()] = String(h[k]);
    }
    const method = (init?.method || "GET").toUpperCase();
    const body = typeof init?.body === "string" ? init.body : undefined;
    const result = handler({ url, method, headers, body });
    return new Response(JSON.stringify(result ?? null), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  try {
    return await run();
  } finally {
    globalThis.fetch = originalFetch;
    if (prev.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = prev.url;
    if (prev.anon === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY; else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prev.anon;
    if (prev.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = prev.key;
  }
}

test("workspace_members queries use the service role and are scoped to one workspace", async () => {
  const { getAcceptedMembership, listAcceptedWorkspaceIds, listWorkspaceMembers } = await import("./workspaceMembers");
  const calls: Call[] = [];
  const row = { id: "row-1", workspace_id: "ws-a", member_email: "ann@example.com", member_user_id: "member-1", role: "member", invited_at: "2027-01-01T00:00:00.000Z", accepted_at: "2027-01-02T00:00:00.000Z" };
  await withMockedSupabase(
    (call) => {
      calls.push(call);
      if (call.url.includes("workspace_members") && call.headers["accept"]?.includes("vnd.pgrst.object")) return row;
      if (call.url.includes("select=workspace_id")) return [{ workspace_id: "ws-a" }];
      return [row];
    },
    async () => {
      const membership = await getAcceptedMembership("ws-a", "member-1");
      assert.equal(membership?.workspaceId, "ws-a");
      assert.equal(membership?.userId, "member-1");
      const ids = await listAcceptedWorkspaceIds("member-1");
      assert.deepEqual(ids, ["ws-a"]);
      const list = await listWorkspaceMembers("ws-a");
      assert.equal(list.length, 1);
    },
  );
  assert.equal(calls.length, 3);
  for (const c of calls) {
    assert.equal(c.headers["apikey"], "service-key-test");
    assert.ok(c.url.includes("workspace_id=eq.ws-a") || c.url.includes("member_user_id=eq.member-1"), c.url);
    // A membership query is always scoped to one workspace or one user id.
    assert.ok(c.url.includes("member_user_id=eq.member-1") || c.url.includes("workspace_id=eq.ws-a"));
  }
});

test("invite stores the lower-case email and pending state (accepted_at null)", async () => {
  const { inviteWorkspaceMember } = await import("./workspaceMembers");
  let posted: Record<string, unknown> | null = null;
  const saved = {
    id: "row-2",
    workspace_id: "ws-a",
    member_email: "ann@example.com",
    member_user_id: null,
    role: "member",
    invited_at: "2027-01-05T00:00:00.000Z",
    accepted_at: null,
  };
  const result = await withMockedSupabase(
    (call) => {
      if (call.method === "POST" && call.body) posted = JSON.parse(call.body) as Record<string, unknown>;
      return saved;
    },
    () => inviteWorkspaceMember("ws-a", " Ann@Example.COM "),
  );
  assert.deepEqual(posted, { workspace_id: "ws-a", member_email: "ann@example.com", role: "member" });
  assert.equal(result.email, "ann@example.com");
  assert.equal(result.acceptedAt, null);
});

test("acceptPendingInvites only accepts pending rows with the matching email", async () => {
  const { acceptPendingInvites } = await import("./workspaceMembers");
  let patchUrl = "";
  const count = await withMockedSupabase(
    (call) => {
      if (call.method === "PATCH") patchUrl = call.url;
      return [{ id: "row-2" }];
    },
    () => acceptPendingInvites("member-1", "Ann@Example.com"),
  );
  assert.equal(count, 1);
  assert.ok(patchUrl.includes("member_email=eq.ann%40example.com"), patchUrl);
  assert.ok(patchUrl.includes("member_user_id=is.null"), patchUrl);
  assert.ok(patchUrl.includes("accepted_at=is.null"), patchUrl);
});

test("removeWorkspaceMember deletes by member id inside that workspace only", async () => {
  const { removeWorkspaceMember } = await import("./workspaceMembers");
  const calls: Call[] = [];
  const removed = await withMockedSupabase(
    (call) => {
      calls.push(call);
      return [{ id: "row-2" }];
    },
    () => removeWorkspaceMember("ws-a", "row-2"),
  );
  assert.equal(removed, true);
  assert.equal(calls[0].method, "DELETE");
  assert.ok(calls[0].url.includes("workspace_id=eq.ws-a"));
  assert.ok(calls[0].url.includes("id=eq.row-2"));
});

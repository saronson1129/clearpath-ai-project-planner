# ClearPath AI Project Planner - Plans, payments and limits

This app sells three plans, billed monthly in USD through Stripe:

| Plan | Price | Product ID | Price ID | Env var for the price ID | Workspaces | Exports and tool connectors |
| --- | --- | --- | --- | --- | --- | --- |
| Starter | $19 / month | `prod_VuM0WqNbAYAOWE` | `price_1UsXIQJOHWKYkIYjq0uP9Hru` | `STRIPE_PRICE_ID_STARTER` | 3 | No. File exports and tool exports need Pro. |
| Pro | $49 / month | `prod_VuHUdVIRy12puQ` | `price_1UsSvdJOHWKYkIYj0sdkXkVm` | `STRIPE_PRICE_ID` | Unlimited | Yes, all file exports and all four connectors. |
| Team | $99 / month | `prod_VuM1tBYzmykAZ3` | `price_1UsXJBJOHWKYkIYjKuwHzRVO` | `STRIPE_PRICE_ID_TEAM` | Unlimited | Yes, same as Pro for now. Team seats come later. |

Every new account starts on `trial` with status `trialing` for 14 days.
The Stripe customer portal lets a customer switch between the three prices.
The app uses Stripe Checkout for new subscribers and the portal for plan changes.

Live site: https://clearpath-ai-project-planner.vercel.app

## 1. Profile fields and plan rules

`profiles.plan` is one of `trial`, `starter`, `pro`, `team`.
`profiles.status` keeps the Stripe-like values: `trialing`, `active`, `canceled`, `past_due`, `unpaid`, `incomplete_expired`, ...

All access rules live in one pure module: `src/lib/planAccess.ts`.
The server routes use `src/lib/planGuard.ts` (`enforcePlan`). The UI uses the same rules through `/api/billing/status`.

- **trial**: active while `now < trial_ends_at` and status is `trialing`.
  Full Pro features (all exports) but a limit of **2 workspaces**.
- **starter**: active when status is `active`. Limit of **3 workspaces**.
  Core features only. File exports (Excel, Word, PDF, MS Project, CSV, JSON) and tool exports and connections are blocked.
- **pro**: active when status is `active`. Unlimited workspaces. All exports and tools.
- **team**: same as pro for now. Unlimited workspaces. All exports and tools. Seats are not built.
- **Expired**: any other status (`past_due`, `canceled`, `unpaid`, `incomplete_expired`) or an ended trial.
  The user can still sign in and open and view existing workspaces and plans.
  The user cannot create workspaces, generate a new plan, export anything or connect tools.

## 2. What the server blocks

Every blocked reply is HTTP 403 with a short user-readable message:

| Action | Blocked for | Code | Message (English) |
| --- | --- | --- | --- |
| Create workspace (`POST /api/workspaces`, `POST /api/workspaces/import`) | expired | `trial_expired` | Your 14 day trial has ended. Upgrade to keep creating plans and using exports. |
| Create workspace | trial at 2 workspaces | `workspace_limit` | The free trial includes 2 workspaces. |
| Create workspace | starter at 3 workspaces | `workspace_limit` | Starter includes 3 workspaces. Upgrade to Pro for unlimited workspaces. |
| Generate plan (`POST /api/plan`) | expired | `trial_expired` | Your 14 day trial has ended. Upgrade to keep creating plans and using exports. |
| File download (`GET /api/workspaces/:id/export`) | starter | `upgrade_required` | Exports are included in Pro. |
| File download | expired | `trial_expired` | Your 14 day trial has ended. Upgrade to keep creating plans and using exports. |
| Tool export (Trello, Monday, Asana, Jira) and legacy sync route | starter | `upgrade_required` | Tool exports are included in Pro. |
| Tool export | expired | `trial_expired` | Your 14 day trial has ended. Upgrade to keep creating plans and using exports. |
| Tool connect (Trello, Monday, Asana, Jira) | starter | `upgrade_required` | Tool connections are included in Pro. |
| Tool connect | expired | `trial_expired` | Your 14 day trial has ended. Upgrade to keep creating plans and using exports. |

Disconnect stays allowed for everyone. Viewing a workspace and its report stays allowed for everyone.

## 3. Values to add in Vercel

Add these in Vercel: your project -> **Settings -> Environment Variables**.
Add each one to **Production** (and Preview if you want to test there), then **Redeploy**.

| Name | Value | Where it comes from |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | Secret key, starts with `sk_live_...` or `rk_live_...` (restricted key) | Stripe dashboard (live mode) -> Developers -> API keys |
| `STRIPE_PRICE_ID_STARTER` | Starter price ID, starts with `price_...` | Stripe dashboard -> Product catalog -> Starter $19/month price |
| `STRIPE_PRICE_ID` | Pro price ID, starts with `price_...` | Stripe dashboard -> Product catalog -> Pro $49/month price |
| `STRIPE_PRICE_ID_TEAM` | Team price ID, starts with `price_...` | Stripe dashboard -> Product catalog -> Team $99/month price |
| `STRIPE_WEBHOOK_SECRET` | Signing secret, starts with `whsec_...` | Stripe dashboard -> Developers -> Webhooks -> your endpoint -> Signing secret |
| `NEXT_PUBLIC_APP_URL` | `https://clearpath-ai-project-planner.vercel.app` | Your live site address. Used for Checkout success, cancel and portal return URLs |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret key | Supabase dashboard -> Project Settings -> API -> `service_role` key. It lets the webhook update profiles |

`STRIPE_PRICE_ID_STARTER` and `STRIPE_PRICE_ID_TEAM` are required for Starter and Team Checkout.
Pro falls back to a built-in $49 USD monthly price when `STRIPE_PRICE_ID` is empty.
`APP_URL` works as an alias for `NEXT_PUBLIC_APP_URL`.

Never put real keys in the repo or in `.env.example`.

## 4. Database

Run `supabase/schema.sql` again in the Supabase SQL Editor.
It drops the old `profiles_plan_check` constraint and adds the new one:

```sql
alter table public.profiles drop constraint if exists profiles_plan_check;
alter table public.profiles
  add constraint profiles_plan_check check (plan in ('trial', 'starter', 'pro', 'team'));
```

## 5. Checkout and the customer portal

`POST /api/billing/checkout` takes `{ "plan": "starter" | "pro" | "team" }`.
The server maps the plan to its env price ID and rejects any other plan name (`400 invalid_plan`).
If the env price ID for that plan is empty, the reply is `503 plan_not_configured`.
The checkout session and the subscription carry `metadata.plan` and `metadata.userId`.

`POST /api/billing/portal` opens the Stripe customer portal so a customer can
switch between Starter, Pro and Team, update the payment method or cancel.
In the Stripe dashboard (live mode): **Settings -> Billing -> Customer portal**.

1. Activate the portal.
2. Allow the customer to switch between the Starter, Pro and Team prices.
3. Keep the cancel option on.
4. Save.

The **Manage billing** button on `/pricing` opens this portal for anyone with a Stripe customer.

## 6. Stripe webhook

In the Stripe dashboard (live mode): **Developers -> Webhooks -> Add endpoint**.

- Endpoint URL: https://clearpath-ai-project-planner.vercel.app/api/billing/webhook
- Events to select:
  - `checkout.session.completed`
  - `customer.subscription.created`
  - `customer.subscription.updated`
  - `customer.subscription.deleted`
- Save, then copy **Signing secret** (`whsec_...`) into `STRIPE_WEBHOOK_SECRET`.

The webhook checks the Stripe signature with `STRIPE_WEBHOOK_SECRET`. Mapping in `src/lib/billingMapping.ts`:

- `STRIPE_PRICE_ID_STARTER` -> `starter`
- `STRIPE_PRICE_ID` -> `pro`
- `STRIPE_PRICE_ID_TEAM` -> `team`

What each event does to the profile:

- `checkout.session.completed`: plan from the subscription price ID (or `metadata.plan` when the price is not mapped), status `active`.
- `customer.subscription.created` and `customer.subscription.updated`: plan from the subscription price ID, status = the Stripe subscription status.
  The portal switch between Starter, Pro and Team arrives here.
  `past_due`, `unpaid` and `canceled` make the account expired but keep its data.
- `customer.subscription.deleted`: plan `trial`, status `canceled`. The account becomes expired and keeps its data.

`POST /api/billing/confirm` still checks the Checkout session after the redirect and sets the plan from the subscription price ID or `metadata.plan`.

## 7. `/pricing` page

- Shows the current plan and the trial end date.
- Shows Starter ($19), Pro ($49) and Team ($99) side by side with a short feature list.
- Starter, Pro and Team buttons start Checkout for that plan.
- The Team card lists the real Team plan: everything in Pro, unlimited workspaces and 5 seats with shared workspaces.
- `TEAM_CHECKOUT_OPEN` in `src/app/pricing/page.tsx` is `true`. It is kept for future switches.
- Existing Team subscribers keep Pro access and now also get Team seats.
- If the user is on an active paid plan, the page says to switch plans in Manage billing.
- If the plan is expired, the page shows: "Your plan is not active. You can view your workspaces. Upgrade to create plans and use exports."
- Blocked actions in the app show the message inline and a link to `/pricing`.
- The header and the dashboard show the current plan name.

## 7.1 Team seats and shared workspaces (Team plan)

Team includes **5 seats total: the owner plus 4 invited people**. Pending invitations count as seats.
Starter, Pro and trial have one person only and show no Team tab.

- Table `workspace_members` (run `supabase/schema.sql` again): `workspace_id`, `member_email` (lower case),
  `member_user_id`, `role`, `invited_at`, `accepted_at`, unique on `(workspace_id, member_email)`.
  RLS is on with no user policies; the server uses the service role key only.
- No emails are sent. An invitation stays pending until that email signs in. On sign-in,
  `requireUser` sets `member_user_id` and `accepted_at` for matching pending rows.
- A member gets the workspace through the owner's active Team plan. Their own plan does not matter.
  Data reads and writes for members use the service role, always filtered by `workspace_id` and
  written with `user_id = owner id`. The owner path is unchanged (cookie client + RLS).
- Access stops at once when the owner removes the member (row deleted) or when the owner's Team
  plan is no longer active (plan not `team` or status not `active`). The workspace then leaves the
  member's dashboard and every route returns 404. Member edits stay in the owner's data.
- A member gets 404 on every other workspace of the owner.
- Members can read all workspace data, edit `tasks` and `craid` items, generate reports and file
  exports (plan check uses the owner's Team access). Other collections, baseline, workspace
  settings, tool connectors and Team management are owner-only.

Routes (all check the server with `getWorkspaceActor` in `src/lib/workspaceActor.ts`):

- `GET /api/workspaces` returns `{ workspaces, sharedWorkspaces }`. The dashboard shows shared
  workspaces under "Shared with me".
- `GET /api/workspaces/:id` returns `{ workspace, access }` where access is `{ role, ownerEmail, canManageTeam }`.
- `GET /api/workspaces/:id/team` (Team owner only): owner email, seats used, members and invitations.
- `POST /api/workspaces/:id/team` `{ email }`: invite. The seat count runs on the server. Above 5 seats
  it returns 403 `seat_limit` with "Team includes 5 seats, including you."
- `DELETE /api/workspaces/:id/team/:memberId`: remove a member or cancel a pending invite.
  The owner can never be removed.
- The Team tab appears in a workspace only for an active Team owner.

### Test Team seats with two accounts

1. Run `supabase/schema.sql` in the Supabase SQL Editor (adds `workspace_members`).
2. Deploy. Make sure `SUPABASE_SERVICE_ROLE_KEY` is set in Vercel (needed for Team seats).
3. Account A must be on Team. Switch the Pro test account to Team in Manage billing (portal),
   or set `plan = 'team', status = 'active'` for it in Supabase:
   `update public.profiles set plan = 'team', status = 'active' where email = 'a@example.com';`
4. Account A: open a workspace. The Team tab shows your email and "1 of 5 seats used".
   Invite account B's email. The row shows "Pending sign-in". Invite 4 more emails: the 5th invite
   (6th person) is refused with "Team includes 5 seats, including you." Remove one, then invite B again.
5. Account B (a trial or free account is fine): sign in with the invited email. The dashboard shows
   the workspace under "Shared with me". Open it: edit a task and a CRAID item, export Excel.
   Budget and Comms are read-only. No Integrations tab and no Team tab. Tool export returns 403 `owner_only`.
6. Account B: open `/workspaces/<another workspace id of A>` in the URL. It shows "Workspace not found" (404).
7. Account A: Team tab -> Remove account B. Account B reloads: the workspace is gone from the dashboard and its URL shows 404.
8. Account A: cancel or downgrade Team (`customer.subscription.deleted` or portal). With Team inactive,
   the Team tab is not shown and all members lose access at once. Data stays with account A.

## 8. Go live checklist

1. Confirm the three price IDs in Vercel: `STRIPE_PRICE_ID_STARTER`, `STRIPE_PRICE_ID`, `STRIPE_PRICE_ID_TEAM` (step 3).
2. Confirm the webhook endpoint has all four events and `STRIPE_WEBHOOK_SECRET` is in Vercel (step 6).
3. Confirm the customer portal allows switching between the three prices (step 5).
4. Run `supabase/schema.sql` again (step 4).
5. Redeploy the project in Vercel.
6. Open `/pricing`. The page shows the three plans and the current plan.

## 9. Test on the deployed app

1. Sign in with the test account (Pro via test subscription). The header and dashboard show `Plan: Pro`. Exports and connectors work.
2. Open `/pricing`. It shows `Pro` as the current plan and the Manage billing button. The page explains that plan changes use Manage billing.
3. Try Starter Checkout with the test account or a new account. After payment, open `/pricing` or the dashboard. The plan shows `Starter`.
   Starter: create a third workspace (allowed), then a fourth (blocked with `workspace_limit`).
   Starter: click an Excel export or a tool export (blocked with `upgrade_required` and a link to `/pricing`).
4. Fresh trial account: create 2 workspaces (allowed), the third is blocked with "The free trial includes 2 workspaces."
5. Expired trial: in Supabase SQL Editor, set the test profile to an ended trial:
   `update public.profiles set plan = 'trial', status = 'trialing', trial_ends_at = now() - interval '1 day' where email = 'you@example.com';`
   The user can still open and view existing workspaces and plans. Creating a workspace, generating a plan, exporting and connecting tools are blocked with `trial_expired`.
6. Cancel a test subscription in the portal. After `customer.subscription.deleted`, the profile is `plan = 'trial'`, `status = 'canceled'` and the account is expired. Its workspaces are still there.

## 10. When Stripe is not set up

If `STRIPE_SECRET_KEY` is not set, `/pricing` shows a clear note that Stripe is not set up.
The plan buttons return that note and make no charge. The app still works on the free trial.

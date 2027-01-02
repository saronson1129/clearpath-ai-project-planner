# ClearPath Project & Benefits Solutions

Benefits toolkits and project planning tools. A web app for **ClearPath Project & Benefits Solutions**. Describe a project in plain English, answer a few questions, and get a full project plan: scope, work breakdown structure, tasks with dependencies, a real schedule (critical path, float, baseline), CRAID log, budget, weekly status report, communications, an Executive Dashboard and a Gantt chart.

One standard project model goes out to **Excel, CSV, Word, PDF, MS Project XML and JSON** (JSON can be imported back).

It runs on free tiers only. **No keys are needed to try it.** Without keys the app starts in demo mode.

---

## 1. Run the app on your computer (5 minutes)

You need [Node.js 20 or newer](https://nodejs.org) (free). If you do not have it, install the "LTS" version and click Next until it finishes.

Open a terminal in this folder, then run:

```bash
npm install
npm run dev
```

Open **http://localhost:3000** in your browser.

That is it. The app starts in **demo mode**:

- No login is needed. You are logged in as a local demo user.
- Data is saved in the file `.data/db.json` on your computer.
- All features work: intake wizard, plan and Gantt, slip simulation, CRAID, budget, communications, reports, dashboard, exports, import, integrations, billing page.

> Demo mode is for your own computer only. When you put the app on the internet, add Supabase keys (section 2) so each client has a real account.

To stop the app, press `Ctrl + C`. To run the engine unit tests: `npm test`.

---

## 2. Add your own Supabase keys (free accounts and cloud database)

Supabase gives you free user login and a free Postgres database. The free plan is enough for this app.

1. Go to [supabase.com](https://supabase.com) and sign up (free). Click **New project**. Pick any name and a strong database password. Wait about 2 minutes.
2. In your project, open **SQL Editor → New query**. Paste the whole of [`supabase/schema.sql`](supabase/schema.sql). Click **Run**. You should see "Success".
   - **Already ran the old schema?** Run the file again. The "Upgrade from schema v1" block at the end adds the new scheduling and language columns. It is safe to run more than once.
3. Open **Project Settings → API**. Copy these two values:
   - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public** key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. In this folder, copy the file `.env.example` to a new file named `.env.local`. Fill in the two values:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
   ```

5. In Supabase, open **Authentication → Providers → Email**. Make sure Email is on. (**Confirm email** can be on or off. If it is on, you must confirm your email before you sign in.)
6. Stop the app (`Ctrl + C`) and start it again with `npm run dev`.

Now open http://localhost:3000/login. Create an account, sign in, and your workspaces are saved in Supabase.

**Never commit `.env.local`.** It is already in `.gitignore`.

---

## 2b. Put the app on a free public web address (Vercel Hobby + Supabase Free)

Step-by-step guide for a non-developer: [DEPLOY.md](DEPLOY.md).

- Hosted mode needs the two Supabase variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`). The local `.data/db.json` file cannot be written on a hosted site.
- When the site is hosted without those variables, it shows a friendly **Setup needed** page and API routes return `503 { code: "setup_required" }`. It does not crash.
- Local runs without keys still use demo mode with `.data/db.json`.
- No `vercel.json` is needed: the repo uses the default Next.js Vercel settings.
- No secrets go in the repo. Add keys only in Vercel → Settings → Environment Variables, then redeploy.

---

## 3. Add your Stripe keys (test mode is free)

The **Plans and billing** page has two plans: a free 14-day trial and **Pro ($49 per month)**. Checkout is real Stripe Checkout code. In test mode no real money moves.

1. Go to [stripe.com](https://stripe.com) and sign up (free). Switch the dashboard to **Test mode**.
2. Open **Product catalog → Add product**. Name it `ClearPath Pro`. Set the price to **$49 USD, recurring, monthly**. Save it.
3. Open that product's price and copy the **Price ID** (it starts with `price_`). This is `STRIPE_PRICE_ID`.
4. Open **Developers → API keys**. Reveal and copy the **Secret key** (it starts with `sk_test_`). This is `STRIPE_SECRET_KEY`.
5. Add these lines to `.env.local`:

   ```env
   STRIPE_SECRET_KEY=sk_test_...
   STRIPE_PRICE_ID=price_...
   ```

6. Restart the app (`Ctrl + C`, then `npm run dev`). Open **Plans and billing** and click **Upgrade to Pro**.
7. On the Stripe Checkout page use the test card **4242 4242 4242 4242**, any future date and any CVC, then pay.
8. Stripe sends you back to `/pricing`. The app confirms the payment and your plan changes to **Pro**.

### If the keys are missing

The app still works. The **Plans and billing** page shows a clear note that Stripe is not set up. The checkout API returns `{ "configured": false, "note": "..." }` and makes no charges.

### Optional: webhook (keeps the plan in sync after cancellations)

1. Install the [Stripe CLI](https://docs.stripe.com/stripe-cli) (free) or use the webhook page in the Stripe dashboard.
2. Run: `stripe listen --forward-to localhost:3000/api/billing/webhook`
3. Copy the `whsec_...` value into `.env.local` as `STRIPE_WEBHOOK_SECRET`.
4. For the webhook to update Supabase, also add `SUPABASE_SERVICE_ROLE_KEY` (Supabase **Project Settings → API → service_role**). Keep this key secret. Without it, the `/pricing` return step still upgrades the plan.

---

## 4. What is in the app

| Screen | What it does |
| --- | --- |
| Landing page (`/`) | Short overview and a link to the dashboard |
| Login (`/login`) | Email and password sign in / sign up with Supabase. In demo mode, a note and a direct link to the dashboard |
| Dashboard (`/dashboard`) | List your workspaces. **New workspace** asks 2 short steps: (1) name, client, input language, output language, project brief; (2) target duration in weeks (with a note that 1 month = 4 weeks), start date, currency, methodology, business calendar (working days + holiday list), team/resources. Then **Generate plan**. Also **Import project JSON** |
| Workspace → **Executive dashboard** | Project health (on track / at risk / off track) with health signals, progress, projected finish vs baseline and finish variance, critical tasks, overdue tasks, next milestone, open CRAID items by type, high risks, open issues, money indicators (planned, actual, remaining, percent spent, by category) and communications count |
| Workspace → **Plan and WBS** | Gantt chart with bars, dependency arrows, milestones, weekend/holiday shading and baseline bars. **What if this task slips?** control: pick a task and a number of days, rerun the engine, see the moved tasks and whether the project finish moves. Task table with WBS, phase, owner, engine start/finish, days, dependency type + lag, total float, critical flag, progress. Add/edit/delete tasks with all four dependency types and lead/lag. **Set baseline** button. Milestones |
| Workspace → **CRAID log** | Constraints, risks, assumptions, issues and dependencies. Type filter, probability/impact, owner, status (click to change), due date. Add/edit/delete |
| Workspace → **Budget** | Planned vs actual per line and per category, totals, spent %, over-budget warning. Edit cells inline. Add/delete lines |
| Workspace → **Communications** | Stakeholders (role, organization, influence, interest, communication plan) and a communication log (date, type, audience, subject, summary, follow-up) |
| Workspace → **Status report** | Weekly status report: health, progress, budget, baseline finish and variance, critical tasks, milestones, CRAID counts, highlights, next steps. Export to .xlsx, .csv, .pdf or .docx |
| Workspace → **Integrations** | Placeholder connections for Asana, Jira, Trello and Monday. Connect, disconnect, test export, test import. Saves the connection record only — no external API calls yet and no API keys needed. JSON copy and JSON import already work (see section 6) |
| Plans and billing (`/pricing`) | Free trial and Pro plans, Stripe Checkout, setup note when Stripe keys are missing |

**Exports** (top of each workspace, all use the output language):
- Project plan: **Excel .xlsx**, **CSV**, **Word .docx**, **PDF** (printable plan with Gantt), **MS Project XML .xml**, **JSON**
- CRAID log: .xlsx, .csv, .pdf, .docx
- Status report: .xlsx, .csv, .pdf, .docx
- **Copy JSON** button copies the standard project JSON to your clipboard.

**The MS Project XML** follows the Microsoft Project XML (MSPDI) format and the Microsoft Project data model (`src/lib/msProject.ts`): project dates, a Standard calendar with holidays, hierarchical WBS codes and outline levels (phase summary tasks with subtasks), task name, duration in working days, Start/Finish, predecessors with FS/SS/FF/SF links and lag, constraints (Start No Earlier Than), milestone flag (zero duration), resources and assignments, cost, % complete, notes and baseline dates. It uses an 8-hour working day (08:00-12:00, 13:00-17:00), 480 minutes per day, 2400 minutes per week and 20 days per month; the workspace calendar controls the working week and holidays. The XML is checked against the Microsoft Project 2007 MSPDI schema in this project's checks, but it was not opened in real Microsoft Project here.

---

## 5. How the planner and the scheduling engine work

### Intake to plan
The rule-based planner reads the brief and picks a template for the project type: software, website, HR system rollout, platform/data migration, office move, marketing campaign, event, consulting engagement, or a general template for any other project. It scales durations toward your target duration, assigns team members, and proposes tasks and dependency links. It also reads a duration in months from the brief (for example "6 months", "six months", "6-month", "half a year", "one year", "12 months") and converts it to working weeks: 1 month = 4 weeks = 20 working days on the Standard Mon-Fri calendar. When the weeks field is left at its default, the plan uses the month duration. When the user typed a different number of weeks, that value wins and the wizard shows a hint about the months in the brief.

**The planner never sets dates.** It only proposes tasks, durations and links. The scheduling engine computes every start date, finish date, float and the critical path.

### Engine rules (`src/lib/engine.ts`)
- Dates are ISO days (YYYY-MM-DD). Duration is inclusive: a 3-day task starting Monday ends Wednesday. Duration 0 is a milestone.
- **Working days vs calendar days**: `working` tasks count only working days from the project calendar and skip holidays. `calendar` tasks count every day, including weekends and holidays. Each task has its own day type.
- **Business calendar**: working weekdays (for example Monday–Friday, Monday–Saturday, Sunday–Thursday, or all 7 days) and a holiday list per project.
- **Dependency types** (predecessor P → successor S):
  - **FS** finish-to-start: S starts on the next allowed day after P finishes, plus lag.
  - **SS** start-to-start: S starts lag days after P starts.
  - **FF** finish-to-finish: S finishes lag days after P finishes.
  - **SF** start-to-finish: S finishes lag days after P starts.
- **Lead and lag**: lag is an integer number of days, counted in the successor's day type. A negative lag is a lead (overlap).
- **Forward pass** gives early start and early finish (each task starts no earlier than the project start, its start constraint, or its latest dependency).
- **Backward pass** from the project finish gives late start and late finish.
- **Total float** = allowed days between early start and late start. **Free float** = days a task can move without moving any successor. A task is **critical** when total float is 0. The critical path is the list of critical tasks in date order.
- **Slip simulation**: a slip of N days pushes one task's earliest start later by N of its working/calendar days. The engine reruns both passes and reports which tasks move, the new project finish, and by how many working days the finish moves. A slip within the task's float does not move the finish.
- **Baseline and variance**: "Set baseline" saves the current engine dates. Variance is the number of working days between baseline and current dates.
- Circular dependencies are reported as an error instead of a loop. Missing dependency targets are ignored with a warning.

### Unit tests (`src/lib/engine.test.ts`)
Run `npm test`. The engine suite uses fixed small cases: FS chain over a weekend, FS chain with a lag, SS/FF/SF links, holidays, calendar-day tasks, a 4-day week, critical path and float on a diamond network, a 5-working-day slip on a critical task (and a slip inside float), baseline variance, circular dependencies, milestones. The planner suite checks generated dependencies, brief wording, month durations in briefs and the weeks field default rule. The MS Project suite checks the standard model fields, hierarchy, predecessor types and lag, constraints, milestones, resources, assignments, XML element order and every export format. 26 tests.

### Optional AI planning (`OPENAI_API_KEY`, not required)
The free rule-based planner is the default. If you later add `OPENAI_API_KEY` to `.env.local`, the app asks an OpenAI-compatible model to propose tasks, durations and dependency links, validates the result, and falls back to the rule-based planner on any error. The engine still computes all dates. Set `CLEARPATH_DISABLE_AI=1` to force rules. If you use a non-OpenAI provider, set `OPENAI_BASE_URL` and `OPENAI_MODEL`. This is optional and costs money only if you choose to use it.

---

## 6. Standard project model, JSON round-trip and translations

### One project model
The single source of truth is the `Workspace` object in `src/lib/types.ts` (versioned with `schemaVersion: 1`): project details (brief, scope, objectives, deliverables, methodology, calendar, team, languages), tasks (WBS, dependencies with type and lag, duration and day type, dates, baseline, progress), milestones, CRAID items, budget lines, stakeholders, communications log, tool connections, and the engine schedule. Every exporter reads this model.

### Standard project JSON
`GET /api/workspaces/:id/export?format=json` (or **Copy JSON**) returns:
```json
{
  "format": "clearpath-project",
  "schemaVersion": 1,
  "project": { "name": "...", "startDate": "...", "calendar": { "workingDays": [1,2,3,4,5], "holidays": [] }, "...": "..." },
  "tasks": [ { "id": "tsk_...", "wbs": "1", "name": "...", "duration": 4, "dependencies": [{ "taskId": "tsk_...", "type": "FS", "lag": 0 }], "baselineStart": "...", "baselineFinish": "..." } ],
  "milestones": [], "craid": [], "budget": [], "stakeholders": [], "comms": [], "connections": [],
  "schedule": { "projectStart": "...", "projectFinish": "...", "criticalPath": ["tsk_..."], "finishVarianceDays": 0, "tasks": [] }
}
```
`POST /api/workspaces/import` (or **Import project JSON** on the dashboard) accepts this file back and creates a new workspace. Task IDs, dependency links, durations, progress and baseline dates are kept. Dates are recalculated by the engine. A raw older workspace file is also accepted.

### Input language and output language
You pick the **input language** (the language of your brief) and the **output language** (the language of the plan and reports) in the intake wizard. You can change the output language in the workspace header at any time. Supported: English, Spanish, French, German, Portuguese, Italian.

The **free deterministic translation layer** (`src/lib/translate.ts` + `src/lib/lexicon/`) uses bundled phrase dictionaries with all six languages. It covers task names, WBS phase headings, milestone names, CRAID text, stakeholder communication plans, objectives, report labels and sentences, status words, export labels and the new screens. The plan, WBS, milestones, CRAID text, reports and exports are translated; **task IDs, dependencies, dates, durations, progress and resources stay identical**. Text that is not in the dictionary (for example a task you typed yourself) stays as written.

**Plugging in a real translation API later**: replace `translateText()` in `src/lib/translate.ts` with an API call (for example DeepL or Google Translate). Keep the same function names and return shape; the rest of the app does not change. No paid service is used today.

---

## 7. Environment variables

Copy `.env.example` to `.env.local`.

| Variable | Needed for | Where to get it |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Real accounts + cloud database | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Real accounts + cloud database | Supabase → Project Settings → API |
| `STRIPE_SECRET_KEY` | Paid plan checkout | Stripe (test mode) → Developers → API keys |
| `STRIPE_PRICE_ID` | Paid plan checkout | Stripe → Product catalog → your $49/month price |
| `STRIPE_WEBHOOK_SECRET` | Optional webhook sync | Stripe CLI or dashboard webhook page |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional, webhook profile update | Supabase → Project Settings → API (secret) |
| `NEXT_PUBLIC_SITE_URL` | Optional, Stripe return URL | Your public site URL |
| `OPENAI_API_KEY` | Optional AI planning proposals (not required) | Your AI provider. Costs money. Leave empty for the free rule-based planner |
| `OPENAI_BASE_URL`, `OPENAI_MODEL` | Optional AI provider settings | Default: OpenAI, `gpt-4o-mini` |

---

## 8. API routes

| Method and path | Purpose |
| --- | --- |
| `POST /api/plan` | Generate a plan from the intake answers (brief, durationWeeks, methodology, calendar, team, languages) without saving |
| `GET /api/workspaces` | List your workspaces |
| `POST /api/workspaces` | Generate and save a workspace (`mode: "blank"` for an empty one) |
| `GET/PATCH/DELETE /api/workspaces/:id` | Read, update details (calendar, start date, methodology, languages, team...), delete. PATCH recalculates the schedule |
| `POST /api/workspaces/:id/items/:collection` | Add or update an item (`tasks`, `milestones`, `craid`, `budget`, `stakeholders`, `comms`, `connections`). Task changes return the recalculated workspace |
| `PATCH/DELETE /api/workspaces/:id/items/:collection/:itemId` | Update or delete one item |
| `GET /api/workspaces/:id/schedule` | Engine result: dates, float, critical path, variance. Add `?taskId=...&slipDays=5` to simulate a slip |
| `POST /api/workspaces/:id/baseline` | Save the current schedule as the baseline |
| `GET /api/workspaces/:id/report?lang=es` | Weekly status report as JSON, in the output language |
| `GET /api/workspaces/:id/export?type=plan\|report\|craid\|json&format=xlsx\|csv\|docx\|pdf\|xml\|json&lang=fr` | Download an editable file |
| `POST /api/workspaces/import` | Import a ClearPath project JSON and create a new workspace |
| `POST /api/workspaces/:id/connections/:connectionId/sync` | Placeholder action: `connect`, `disconnect`, `export`, `import` |
| `GET /api/billing/status` | Plan, trial end date, Stripe setup state |
| `POST /api/billing/checkout` | Create a Stripe Checkout session (or a setup note when not configured) |
| `POST /api/billing/confirm` | Verify the checkout session after Stripe redirects back |
| `POST /api/billing/webhook` | Stripe subscription events |

---

## 9. Free-tier and cost notes

- **Next.js, React, Tailwind**: free, open source.
- **Supabase free plan**: login + Postgres. Free tier limits apply (for example, the free project pauses after a period of no activity — open the dashboard to wake it).
- **Stripe**: no monthly fee. Test mode is free. Live mode takes a small fee per payment.
- **Exports**: free open-source packages (`exceljs`, `docx`, `pdf-lib`).
- **Translation**: free bundled dictionaries. No translation API is called.
- **Planner**: free rule-based engine. **No paid AI service is required.** The optional AI adapter is off unless you add `OPENAI_API_KEY`.

---

## 10. Troubleshooting

- **"Could not save the workspace"** when Supabase keys are set: run `supabase/schema.sql` again in the SQL Editor (it adds the new columns). Check that the URL and anon key are correct in `.env.local`.
- **Sign up does not sign me in**: turn off **Confirm email** in Supabase → Authentication → Providers → Email, or click the link in the email you get.
- **Stripe button shows the setup note**: `STRIPE_SECRET_KEY` or `STRIPE_PRICE_ID` is missing in `.env.local`, or you did not restart the app.
- **Stripe says "No such price"**: copy the Price ID from the $49 monthly price you created in test mode, not the Product ID.
- **A task date did not change when I edited a duration**: dates come from the engine and ignore manual `start` values unless you set a start constraint (edit the task, field "Start" in the editor sets the constraint). Check for circular dependency warnings on the Plan tab.
- **Import says the file is not valid**: use a JSON file from **Copy JSON** or the `.json` export.
- **I want to reset demo data**: stop the app and delete the `.data` folder.

---

## 11. Project structure

```
src/
  app/
    page.tsx                     landing page
    login/page.tsx               Supabase sign in / sign up
    dashboard/page.tsx           workspaces + 2-step intake wizard + JSON import
    workspaces/[id]/page.tsx     workspace screen
    pricing/page.tsx             plans + Stripe checkout
    auth/callback/route.ts       Supabase email confirmation
    api/                         plan, workspaces, items, schedule, baseline, report, export, import, connections, billing
  components/
    Header.tsx, I18nProvider.tsx, WorkspaceView.tsx, Gantt.tsx, ui.tsx
    tabs/                        ExecTab, PlanTab, CraidTab, BudgetTab, CommsTab, ReportTab, IntegrationsTab
  lib/
    engine.ts                    scheduling engine (FS/SS/FF/SF, lag, calendars, CPM, float, slip)
    engine.test.ts               engine unit tests (npm test)
    schedule.ts                  workspace <-> engine glue, baseline helpers
    planner.ts                   brief + answers -> tasks/deps (rules) ; dates from engine
    aiPlanner.ts                 optional AI proposal adapter (off by default)
    translate.ts                 free deterministic translation layer
    lexicon/                     en, es, fr, de, pt, it phrase dictionaries
    export.ts                    standard JSON model, xlsx, csv, docx, pdf, import
    msProject.ts                 MS Project standard model, hierarchical WBS/summary tasks, MSPDI XML
    report.ts                    weekly status report (localized)
    store.ts                     data layer (Supabase or local demo file) + recalculation
    auth.ts, env.ts, stripe.ts, i18n.ts, types.ts
    supabase/                    server client, browser client, session middleware
  middleware.ts                  protects pages when Supabase is on
supabase/schema.sql              database tables, access rules, v1 upgrade block
```

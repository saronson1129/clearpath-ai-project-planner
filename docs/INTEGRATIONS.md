# ClearPath AI Project Planner - Tool integrations

Trello is a live connector. A user connects their own Trello account and exports a plan as a new Trello board.
Asana, Jira and Monday are still placeholders. Their buttons only save a connection record and make no external calls.

## 1. Set up the shared Trello API key (one time, admin)

ClearPath uses one shared app API key for all users. Each user then connects their own Trello account with their own token.

1. Sign in to Trello at https://trello.com.
2. Open the Trello Power-Ups admin page: https://trello.com/power-ups/admin.
3. Create a Power-Up (or open your existing ClearPath Power-Up). The name can be `ClearPath AI Project Planner`.
4. Open the **API Key** tab (or the API key section) and copy the **API Key** (not the secret).
5. In Vercel open your project -> **Settings -> Environment Variables**.
6. Add a variable named `TRELLO_API_KEY` with the API key value. Add it to **Production** (and **Preview** if you use it).
7. Click **Redeploy** so the running site reads the new value.
8. Local use only: put `TRELLO_API_KEY=...` in `.env.local` and restart the dev server.

Never put a real key in the repository or in `.env.example`.

If `TRELLO_API_KEY` is empty, the workspace **Integrations** tab shows "Trello is not set up yet" and the Connect button is disabled.
The rest of the app keeps working.

## 2. Database table for Trello tokens (one time)

The user token is stored on the server in the Supabase table `public.trello_tokens`, one row per user.
The app uses `SUPABASE_SERVICE_ROLE_KEY` to read and write this table. Row level security is on and there are no user
policies, so a browser cannot read any token. A user only ever gets their own connection status, never a token.

If you set up Supabase before this change, run `supabase/schema.sql` again in the Supabase SQL Editor.
It is safe to run again. It adds:

- the table `public.trello_tokens` (with row level security on and no user policies),
- the optional task columns `priority` and `subtasks` (used for Trello labels and checklists).

`SUPABASE_SERVICE_ROLE_KEY` is already needed for Stripe webhooks. Add it in Vercel if it is missing.

## 3. How a user connects Trello

1. Sign in and open a project.
2. Open the **Integrations** tab (the project management tool connections area).
3. Find the **Trello** card and click **Connect Trello**.
4. The browser goes to Trello (https://trello.com/1/authorize?...). Sign in to Trello if asked.
5. Click **Allow** to give ClearPath read and write access with no expiry.
6. Trello sends the browser back to `/api/integrations/trello/callback`. That page reads the token from the URL,
   sends it once to the server, and the server checks it with Trello and saves it for this user.
7. The browser returns to the project. The Trello card shows **Connected** and "Connected as @username".
8. To remove access, click **Disconnect Trello**. The saved token is deleted for this user.

## 4. Export a plan to Trello

1. In the same **Integrations** tab, with Trello connected, click **Export to Trello**.
2. ClearPath creates a new Trello board named after the project.
3. Lists:
   - one list per phase, in the order the phases first appear in the plan;
   - tasks with no phase go to a **General** list when other tasks have phases;
   - if no task has a phase, the board uses **To Do**, **In Progress** and **Done** (from task progress).
4. Cards: one card per task, in task order. Each card has:
   - the task name;
   - a description with owner, duration, start, finish, deliverable and notes (only fields that have a value);
   - a due date when the task has a finish date;
   - a priority label (red high, yellow medium, green low) when the task has a priority;
   - a **Subtasks** checklist when the task has subtasks.
5. The labels and list names follow the project output language (English, Spanish, French, German, Portuguese or Italian).
6. The page shows "The Trello board is ready." with an **Open board in Trello** link. The link is also saved on the
   workspace connection record and shown after a reload.
7. Clear error messages appear when Trello is not set up, the user is not connected, or the Trello API call fails.
   The export creates a new board each time, so you can export again after edits.

## 5. Files involved

- `src/lib/trello.ts`: authorize URL and app name.
- `src/lib/trelloMapping.ts`: pure plan-to-board mapping (lists, cards, descriptions, due dates, labels, checklists).
- `src/lib/trelloApi.ts`: Trello REST API calls (server only).
- `src/lib/trelloExport.ts`: creates the board, lists, labels, cards and checklists on Trello.
- `src/lib/trelloTokens.ts`: saves, reads and deletes the per-user token (Supabase service role or local demo file).
- `src/app/api/integrations/trello/status/route.ts`: connection status and authorize URL for the UI.
- `src/app/api/integrations/trello/connect/route.ts`: checks and saves the token.
- `src/app/api/integrations/trello/disconnect/route.ts`: deletes the token.
- `src/app/api/integrations/trello/callback/page.tsx`: return page that reads the token from the URL fragment.
- `src/app/api/workspaces/[id]/integrations/trello/export/route.ts`: export endpoint.
- `src/components/tabs/IntegrationsTab.tsx`: Connect, Disconnect and Export UI.
- `src/lib/lexicon/integrations.ts`: UI and export labels in six languages.
- `src/lib/trelloMapping.test.ts`: tests for the pure mapping code.

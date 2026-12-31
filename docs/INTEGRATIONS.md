# ClearPath AI Project Planner - Tool integrations

Trello, Monday, Asana and Jira are live connectors. A user connects their own account and exports a plan as a new board, project or set of issues.
There are no placeholder tools.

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

Monday, Asana and Jira need no shared app key. Each user enters their own token (see sections 5, 7 and 9).

## 2. Database tables for tool connections (one time)

User connections are stored on the server in four Supabase tables, one row per user:

- `public.trello_tokens`: the Trello access token, member id and username.
- `public.monday_tokens`: the Monday API token, Monday user id and user name.
- `public.asana_tokens`: the Asana personal access token, Asana user gid and user name.
- `public.jira_tokens`: the Jira site URL, email, API token, Jira account id and display name.

The app uses `SUPABASE_SERVICE_ROLE_KEY` to read and write these tables. Row level security is on and there are no user
policies, so a browser cannot read any token. A user only ever gets their own connection status, never a token.

If you set up Supabase before this change, run `supabase/schema.sql` again in the Supabase SQL Editor.
It is safe to run again. It adds:

- the table `public.trello_tokens` (with row level security on and no user policies),
- the table `public.monday_tokens` (with row level security on and no user policies),
- the table `public.asana_tokens` (with row level security on and no user policies),
- the table `public.jira_tokens` (with row level security on and no user policies),
- the optional task columns `priority` and `subtasks` (used for Trello labels and checklists, and Monday priority and subtasks).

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

## 5. How a user connects Monday

Each user pastes their own Monday personal API token. There is no shared app key.

How to get the token:

1. Sign in to Monday at https://monday.com.
2. Click your **avatar** (profile picture) in the top-right corner.
3. Open **Developers** -> **My apps** (or go to the developer center at https://developer.monday.com and open
   **API token**).
4. Open the **API token** section and copy your personal token.
5. In ClearPath, open a project -> **Integrations** -> **Monday** card.
6. Paste the token in the **Monday API token** field (it is a password field) and click **Connect Monday**.
7. ClearPath checks the token with Monday (`{ me { id name } }`) and saves it for this user on the server.
8. The card shows **Connected as &lt;name&gt;**. To remove access, click **Disconnect Monday**. The saved token is deleted.

If the token is not valid, ClearPath shows a clear error and does not save it.

## 6. Export a plan to Monday

1. In the **Integrations** tab, with Monday connected, click **Export to Monday**.
2. ClearPath creates a new public Monday board named after the project, in the first workspace the user has
   (or the default workspace when the user has none). Empty workspace ids and 0 are never sent.
3. Columns on the new board:
   - **Description** (long text),
   - **Due date** (date),
   - **Priority** (text: the priority word Low, Medium, High or Critical is written in the column),
   - **Owner** (text), only when at least one task has an owner.
4. Groups:
   - one group per phase, in the order the phases first appear in the plan;
   - tasks with no phase go to a **General** group when other tasks have phases;
   - if no task has a phase, the board uses **To Do**, **In Progress** and **Done** (from task progress).
5. Items: one item per task, in its group, in task order. Each item has:
   - the task name;
   - a description with owner, duration, start, finish, deliverable and notes, plus a subtask checklist
     (`- [ ] ...`) when the task has subtasks;
   - a due date set to the finish date (YYYY-MM-DD) when the task has one;
   - a priority text value (Low, Medium, High or Critical) when the task has a priority;
   - an owner text value when the task has an owner.
6. Column titles, group names, priority labels and item descriptions follow the project output language
   (English, Spanish, French, German, Portuguese or Italian).
7. The page shows "The Monday board is ready." with an **Open board in Monday** link
   (`https://<account>.monday.com/boards/<id>`). The link is also saved on the workspace connection record and
   shown after a reload.
8. Clear error messages appear when the user is not connected, the token is not valid, or the Monday API call fails.
   The message names the failing step (workspace, board, column, group or item).
   The export creates a new board each time, so you can export again after edits.

## 7. How a user connects Asana

Each user pastes their own Asana personal access token (PAT). There is no shared app key.

How to get the token:

1. Sign in to Asana at https://app.asana.com.
2. Go to the developer console: https://app.asana.com/0/my-apps (or open **My apps** from your profile).
3. Open the **Personal access tokens** section and click **Create new token**.
4. Copy the token (it looks like `1/1234567890:abcdef...`).
5. In ClearPath, open a project -> **Integrations** -> **Asana** card.
6. Paste the token in the **Asana personal access token** field (it is a password field) and click **Connect Asana**.
7. ClearPath checks the token with Asana (`GET /users/me?opt_fields=name,email`) and saves it for this user on the server.
8. The card shows **Connected as &lt;name&gt;**. To remove access, click **Disconnect Asana**. The saved token is deleted.

If the token is rejected, ClearPath shows a clear error and does not save it.

## 8. Export a plan to Asana

1. In the **Integrations** tab, with Asana connected, click **Export to Asana**.
2. ClearPath reads the user's workspaces (`GET /workspaces`) and uses the first workspace. If the user has no workspace,
   the export stops with a clear message and creates nothing.
3. ClearPath creates a new private project (`POST /projects`) named after the project.
4. Sections (`POST /sections`):
   - one section per phase, in the order the phases first appear in the plan;
   - tasks with no phase go to a **General** section when other tasks have phases;
   - if no task has a phase, the project uses **To Do**, **In Progress** and **Done** (from task progress).
5. Tasks (`POST /tasks`), in plan task order, one task per ClearPath task:
   - the task name;
   - notes with owner, duration, start, finish, deliverable, priority and notes, plus a subtask checklist
     (`- [ ] ...`) when the task has subtasks;
   - a due date (`due_on`) set to the finish date (YYYY-MM-DD) when the task has one;
   - the project in the `projects` array.
   Then ClearPath puts each task in its section with `POST /sections/<section gid>/addTask`.
   No assignee is set, because ClearPath does not have the Asana user ids of the plan owners.
6. Section names, priority labels and task notes follow the project output language
   (English, Spanish, French, German, Portuguese or Italian).
7. The page shows "The Asana project is ready." with an **Open project in Asana** link
   (`https://app.asana.com/0/<project gid>`). The link is also saved on the workspace connection record and
   shown after a reload.
8. Clear error messages appear when the user is not connected, the token is rejected (401), the rate limit is hit (429,
   retried up to 3 times), or the Asana API call fails. The message names the failing step
   (workspace, project, section or task).
   The export creates a new project each time, so you can export again after edits.

## 9. How a user connects Jira

Each user connects their own Jira Cloud site with their own email and API token. There is no shared app key.
ClearPath sends the Jira Cloud REST API v3 Basic auth header: Authorization: Basic base64(email:apiToken).

How to get an API token:

1. Sign in to your Atlassian account and open https://id.atlassian.com/manage-profile/security/api-tokens.
2. Click **Create API token**, give it a name (for example "ClearPath") and copy the token.
3. In ClearPath, open a project -> **Integrations** -> **Jira** card.
4. Fill in the three fields:
   - **Jira site URL**: for example `https://yourteam.atlassian.net`. It must start with `https://` and end with
     `.atlassian.net`. A trailing slash is removed.
   - **Email**: the email address of your Atlassian account.
   - **API token**: paste the token here (it is a password field).
5. Click **Connect Jira**. ClearPath checks the site URL, then checks the email and token with Jira
   (`GET /rest/api/3/myself`) and saves them for this user on the server.
6. The card shows **Connected as &lt;display name&gt; on &lt;host&gt;**. To remove access, click **Disconnect Jira**.
   The saved connection is deleted.

If the site URL is not valid or Jira rejects the email or token, ClearPath shows a clear error and does not save it.

## 10. Choose a Jira project and export a plan

1. After you connect Jira, the Jira card loads your projects (`GET /rest/api/3/project/search`) and shows a
   **Jira project** list with the project key and name. The first project is selected. Choose the project you want.
   If the account has no Jira project, the card shows a clear message.
2. Click **Export to Jira**. ClearPath sends one issue per task, in plan order.
3. Before the first issue, ClearPath reads the project (`GET /rest/api/3/project/<KEY>`) and looks for the issue type
   named **Task**. If the project has no Task issue type, the export stops with a clear message that lists the issue
   types the project does have.
4. Each issue (`POST /rest/api/3/issue`) has:
   - project key,
   - summary = the task name,
   - description as an Atlassian Document Format (ADF) document: one paragraph each for owner, duration, start,
     finish, deliverable, priority and notes, and a bullet list for the subtasks checklist (only fields with a value),
   - issue type **Task**,
   - labels: `clearpath`, then `phase-<phase name>` (lowercased, spaces replaced by hyphens, for example
     `phase-design`), then the priority word lowercased (`low`, `medium`, `high` or `critical`) when the task has one,
   - `duedate` (YYYY-MM-DD) from the task finish date when the task has one.
   No assignee is set, because ClearPath does not have the Jira account ids of the plan owners.
5. Description labels, priority words and the subtasks heading follow the project output language
   (English, Spanish, French, German, Portuguese or Italian).
6. The page shows "The Jira issues are ready." with an **Open project in Jira** link
   (`https://<host>/jira/software/projects/<KEY>/boards`) and an **Open first issue in Jira** link
   (`https://<host>/browse/<first issue key>`). The project key and the project link are saved on the workspace
   connection record and shown after a reload.
7. Clear error messages appear when the user is not connected, the token is rejected (401), the rate limit is hit
   (429, retried up to 3 times), or Jira rejects an issue type or a field. The message names the failing step
   (myself, projects, issue type or issue) and includes Jira's own message text.
   The export creates new issues each time, so you can export again after edits.

## 11. Files involved

- `src/lib/trello.ts`: authorize URL and app name.
- `src/lib/trelloMapping.ts`: pure plan-to-board mapping (lists, cards, descriptions, due dates, labels, checklists).
- `src/lib/trelloApi.ts`: Trello REST API calls (server only).
- `src/lib/trelloExport.ts`: creates the board, lists, labels, cards and checklists on Trello.
- `src/lib/trelloTokens.ts`: saves, reads and deletes the per-user Trello token (Supabase service role or local demo file).
- `src/lib/mondayMapping.ts`: pure plan-to-board mapping (groups, columns, items, column values).
- `src/lib/mondayApi.ts`: Monday GraphQL API calls (server only).
- `src/lib/mondayExport.ts`: creates the board, columns, groups and items on Monday.
- `src/lib/mondayTokens.ts`: saves, reads and deletes the per-user Monday token (Supabase service role or local demo file).
- `src/lib/asanaMapping.ts`: pure plan-to-project mapping (sections, tasks, notes, due dates).
- `src/lib/asanaApi.ts`: Asana REST API calls (server only).
- `src/lib/asanaExport.ts`: creates the project, sections and tasks on Asana, and adds each task to its section.
- `src/lib/asanaTokens.ts`: saves, reads and deletes the per-user Asana token (Supabase service role or local demo file).
- `src/lib/jiraMapping.ts`: pure plan-to-issue mapping (ADF description, labels, duedate, payload, site URL check, auth header).
- `src/lib/jiraApi.ts`: Jira Cloud REST API v3 calls (server only) and step-named errors.
- `src/lib/jiraExport.ts`: finds the Task issue type and creates the issues on Jira.
- `src/lib/jiraTokens.ts`: saves, reads and deletes the per-user Jira connection (Supabase service role or local demo file).
- `src/app/api/integrations/trello/*`: status, connect, disconnect routes and the callback page.
- `src/app/api/integrations/monday/*`: status, connect and disconnect routes.
- `src/app/api/integrations/asana/*`: status, connect and disconnect routes.
- `src/app/api/integrations/jira/*`: status, connect, disconnect and projects routes.
- `src/app/api/workspaces/[id]/integrations/trello/export/route.ts`: Trello export endpoint.
- `src/app/api/workspaces/[id]/integrations/monday/export/route.ts`: Monday export endpoint.
- `src/app/api/workspaces/[id]/integrations/asana/export/route.ts`: Asana export endpoint.
- `src/app/api/workspaces/[id]/integrations/jira/export/route.ts`: Jira export endpoint.
- `src/components/tabs/IntegrationsTab.tsx`: Trello, Monday and Asana cards (and the Jira card import).
- `src/components/tabs/JiraIntegrationCard.tsx`: Jira card (Connect, project list, Export, Disconnect).
- `src/lib/lexicon/integrations.ts`: Trello and Monday UI and export labels in six languages (re-exports Asana and Jira labels).
- `src/lib/lexicon/asana.ts`: Asana UI and export labels in six languages.
- `src/lib/lexicon/jira.ts`: Jira UI, export labels and the Integrations tab subtitle in six languages.
- `src/lib/trelloMapping.test.ts`: tests for the pure Trello mapping code.
- `src/lib/mondayMapping.test.ts`: tests for the pure Monday mapping code and requests.
- `src/lib/asanaMapping.test.ts`: tests for the pure Asana mapping code and requests.
- `src/lib/jiraMapping.test.ts`: tests for the pure Jira mapping code and requests.

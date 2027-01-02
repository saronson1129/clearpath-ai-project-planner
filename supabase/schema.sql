-- ============================================================
-- ClearPath Project & Benefits Solutions - Supabase (Postgres) schema
-- Run this once in: Supabase Dashboard -> SQL Editor -> New query -> Paste -> Run
-- Safe to run again (uses IF NOT EXISTS / DROP POLICY IF EXISTS).
-- ============================================================

create extension if not exists "pgcrypto";

-- ---------- Profiles (one row per user, holds plan/subscription) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  plan text not null default 'trial' check (plan in ('trial', 'starter', 'pro', 'team')),
  status text not null default 'trialing',
  trial_ends_at timestamptz not null default (now() + interval '14 days'),
  stripe_customer_id text,
  stripe_subscription_id text,
  updated_at timestamptz not null default now()
);

-- Plans: trial, starter, pro, team. Drop the old 2-plan check and add the 4-plan check
-- so a fresh run and an existing database get the same constraint.
alter table public.profiles drop constraint if exists profiles_plan_check;
alter table public.profiles
  add constraint profiles_plan_check check (plan in ('trial', 'starter', 'pro', 'team'));

-- ---------- Workspaces (one per client or project) ----------
create table if not exists public.workspaces (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  client text not null default '',
  brief text not null default '',
  start_date date,
  currency text not null default 'USD',
  created_at timestamptz not null default now()
);
create index if not exists workspaces_user_id_idx on public.workspaces (user_id);

-- ---------- Tasks (work breakdown structure) ----------
create table if not exists public.tasks (
  id text primary key,
  workspace_id text not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  wbs text not null default '',
  name text not null,
  phase text not null default '',
  assignee text not null default '',
  start date,
  duration integer not null default 1,
  dependencies jsonb not null default '[]'::jsonb,
  progress integer not null default 0,
  milestone boolean not null default false
);
create index if not exists tasks_workspace_id_idx on public.tasks (workspace_id);

-- ---------- Milestones ----------
create table if not exists public.milestones (
  id text primary key,
  workspace_id text not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  date date,
  status text not null default 'planned' check (status in ('planned', 'at_risk', 'done')),
  task_id text
);
create index if not exists milestones_workspace_id_idx on public.milestones (workspace_id);

-- ---------- CRAID log (constraints, risks, assumptions, issues, dependencies) ----------
create table if not exists public.craid_items (
  id text primary key,
  workspace_id text not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('constraint', 'risk', 'assumption', 'issue', 'dependency')),
  title text not null,
  description text not null default '',
  owner text not null default '',
  probability text check (probability in ('low', 'medium', 'high')),
  impact text check (impact in ('low', 'medium', 'high')),
  status text not null default 'open' check (status in ('open', 'mitigating', 'closed')),
  due_date date
);
create index if not exists craid_items_workspace_id_idx on public.craid_items (workspace_id);

-- ---------- Budget lines ----------
create table if not exists public.budget_items (
  id text primary key,
  workspace_id text not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  category text not null default 'Other',
  description text not null default '',
  planned numeric(14, 2) not null default 0,
  actual numeric(14, 2) not null default 0,
  date date
);
create index if not exists budget_items_workspace_id_idx on public.budget_items (workspace_id);

-- ---------- Stakeholders ----------
create table if not exists public.stakeholders (
  id text primary key,
  workspace_id text not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default '',
  role text not null default '',
  organization text not null default '',
  email text not null default '',
  influence text not null default 'medium' check (influence in ('low', 'medium', 'high')),
  interest text not null default 'medium' check (interest in ('low', 'medium', 'high')),
  communication text not null default ''
);
create index if not exists stakeholders_workspace_id_idx on public.stakeholders (workspace_id);

-- ---------- Communication log ----------
create table if not exists public.comm_entries (
  id text primary key,
  workspace_id text not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  date date,
  type text not null default 'other' check (type in ('email', 'meeting', 'call', 'report', 'other')),
  audience text not null default '',
  subject text not null default '',
  summary text not null default '',
  follow_up text
);
create index if not exists comm_entries_workspace_id_idx on public.comm_entries (workspace_id);

-- ---------- PM tool connections (placeholder integration records) ----------
create table if not exists public.tool_connections (
  id text primary key,
  workspace_id text not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('asana', 'jira', 'trello', 'monday')),
  status text not null default 'not_connected' check (status in ('not_connected', 'pending', 'connected')),
  workspace_name text,
  external_id text,
  last_sync timestamptz,
  note text
);
create index if not exists tool_connections_workspace_id_idx on public.tool_connections (workspace_id);

-- ---------- Trello tokens (one row per user, server-only) ----------
-- Tokens are read and written only by the server with the service role key.
-- Row level security is on and there are no user policies, so browsers cannot read tokens.
create table if not exists public.trello_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token text not null,
  trello_member_id text,
  trello_username text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.trello_tokens enable row level security;

-- ---------- Monday tokens (one row per user, server-only) ----------
-- Tokens are read and written only by the server with the service role key.
-- Row level security is on and there are no user policies, so browsers cannot read tokens.
create table if not exists public.monday_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token text not null,
  monday_user_id text,
  monday_user_name text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.monday_tokens enable row level security;

-- ---------- Asana tokens (one row per user, server-only) ----------
-- Tokens are read and written only by the server with the service role key.
-- Row level security is on and there are no user policies, so browsers cannot read tokens.
create table if not exists public.asana_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token text not null,
  asana_user_gid text,
  asana_user_name text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.asana_tokens enable row level security;

-- ---------- Jira connections (one row per user, server-only) ----------
-- Each user connects their own Jira Cloud site with site URL, email and API token.
-- Read and written only by the server with the service role key.
-- Row level security is on and there are no user policies, so browsers cannot read any row.
create table if not exists public.jira_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  site_url text not null,
  email text not null,
  token text not null,
  jira_account_id text,
  jira_display_name text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.jira_tokens enable row level security;

-- ---------- Team workspace members (shared workspaces, server-only) ----------
-- One row per invited person. A pending invitation has accepted_at = null and member_user_id = null.
-- When the person signs in with member_email, the server sets member_user_id and accepted_at.
-- Each workspace includes 5 seats: the owner plus 4 rows in this table (pending or accepted).
-- Read and written only by the server with the service role key. Row level security is on
-- and there are no user policies, so browsers cannot read or change any row.
create table if not exists public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id text not null references public.workspaces (id) on delete cascade,
  member_email text not null,
  member_user_id uuid references auth.users (id) on delete set null,
  role text not null default 'member' check (role in ('member')),
  invited_at timestamptz not null default now(),
  accepted_at timestamptz,
  unique (workspace_id, member_email)
);
create index if not exists workspace_members_workspace_id_idx on public.workspace_members (workspace_id);
create index if not exists workspace_members_user_id_idx on public.workspace_members (member_user_id);
alter table public.workspace_members enable row level security;

-- ---------- ProposalPro leads (intake form, server-only) ----------
-- One row per ProposalPro intake form request. Written only by the server with the
-- service role key. Row level security is on with no policies and public roles have
-- no table rights, so browsers cannot read or change any lead.
create table if not exists public.proposalpro_leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  email text not null,
  company text,
  package text not null check (package in ('draft', 'response', 'full')),
  deadline date,
  details text not null,
  status text not null default 'new'
);
create index if not exists proposalpro_leads_created_at_idx on public.proposalpro_leads (created_at desc);
alter table public.proposalpro_leads enable row level security;
revoke all on table public.proposalpro_leads from anon, authenticated;

-- ---------- Free benefits review leads (server-only) ----------
-- One row per free benefits review form request from /benefits. Written only by the
-- server with the service role key. Row level security is on with no policies and
-- public roles have no table rights, so browsers cannot read or change any lead.
-- source is 'benefits-review' for every row from the /benefits page.
create table if not exists public.benefits_review_leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  company text not null,
  email text not null,
  phone text not null,
  employees integer not null check (employees > 0),
  message text,
  source text not null default 'benefits-review',
  status text not null default 'new'
);
create index if not exists benefits_review_leads_created_at_idx on public.benefits_review_leads (created_at desc);
alter table public.benefits_review_leads enable row level security;
revoke all on table public.benefits_review_leads from anon, authenticated;

-- ---------- Benefits AI helper questions (server-only) ----------
-- One row per answered question from the /benefits AI helper. Written only by the
-- server with the service role key. Row level security is on with no policies and
-- public roles have no table rights, so browsers cannot read or change any row.
create table if not exists public.benefits_ai_questions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  email text not null,
  question text not null,
  answer text not null,
  source text not null default 'benefits-ai'
);
create index if not exists benefits_ai_questions_created_at_idx on public.benefits_ai_questions (created_at desc);
alter table public.benefits_ai_questions enable row level security;
revoke all on table public.benefits_ai_questions from anon, authenticated;

-- ============================================================
-- Row Level Security: each user sees and changes only their own rows
-- ============================================================
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.tasks enable row level security;
alter table public.milestones enable row level security;
alter table public.craid_items enable row level security;
alter table public.budget_items enable row level security;
alter table public.stakeholders enable row level security;
alter table public.comm_entries enable row level security;
alter table public.tool_connections enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles for select using (auth.uid() = id);
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles for insert with check (auth.uid() = id);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

do $$
declare
  t text;
begin
  foreach t in array array[
    'workspaces', 'tasks', 'milestones', 'craid_items', 'budget_items',
    'stakeholders', 'comm_entries', 'tool_connections'
  ] loop
    execute format('drop policy if exists "owner_select" on public.%I', t);
    execute format('create policy "owner_select" on public.%I for select using (auth.uid() = user_id)', t);
    execute format('drop policy if exists "owner_insert" on public.%I', t);
    execute format('create policy "owner_insert" on public.%I for insert with check (auth.uid() = user_id)', t);
    execute format('drop policy if exists "owner_update" on public.%I', t);
    execute format('create policy "owner_update" on public.%I for update using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format('drop policy if exists "owner_delete" on public.%I', t);
    execute format('create policy "owner_delete" on public.%I for delete using (auth.uid() = user_id)', t);
  end loop;
end $$;

-- ============================================================
-- Create a profile automatically when a new user signs up
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, trial_ends_at)
  values (new.id, new.email, now() + interval '14 days')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- Upgrade from schema v1 (safe to run on an existing database)
-- Adds the scheduling fields, project calendar and language settings.
-- ============================================================
alter table public.workspaces add column if not exists methodology text not null default 'waterfall';
alter table public.workspaces add column if not exists calendar jsonb;
alter table public.workspaces add column if not exists team jsonb not null default '[]'::jsonb;
alter table public.workspaces add column if not exists input_language text not null default 'en';
alter table public.workspaces add column if not exists output_language text not null default 'en';
alter table public.workspaces add column if not exists target_end_date date;
alter table public.workspaces add column if not exists scope text;
alter table public.workspaces add column if not exists objectives jsonb not null default '[]'::jsonb;
alter table public.workspaces add column if not exists deliverables jsonb not null default '[]'::jsonb;
alter table public.workspaces add column if not exists planner_mode text not null default 'rules';
alter table public.workspaces add column if not exists baseline_set_at timestamptz;

alter table public.tasks add column if not exists finish date;
alter table public.tasks add column if not exists duration_type text not null default 'working';
alter table public.tasks add column if not exists baseline_start date;
alter table public.tasks add column if not exists baseline_finish date;
alter table public.tasks add column if not exists constraint_start date;
alter table public.tasks add column if not exists notes text;
alter table public.tasks add column if not exists deliverable text;
alter table public.tasks add column if not exists priority text;
alter table public.tasks add column if not exists subtasks jsonb not null default '[]'::jsonb;

-- ============================================================
-- Done. Next: copy your Project URL and anon key into .env.local
-- ============================================================

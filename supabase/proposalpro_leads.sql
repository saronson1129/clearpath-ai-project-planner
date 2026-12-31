-- ============================================================
-- ProposalPro leads table (migration)
-- Run once in: Supabase Dashboard -> SQL Editor -> New query -> Paste -> Run
-- Safe to run again (uses IF NOT EXISTS).
-- Also included in supabase/schema.sql for fresh installs.
-- ============================================================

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

-- Server-only: row level security is on, there are no policies, and the public API
-- roles (anon, authenticated) have no table rights. Browsers cannot read or change leads.
-- The app writes rows with SUPABASE_SERVICE_ROLE_KEY; view leads in the Supabase
-- Table Editor or SQL Editor.
alter table public.proposalpro_leads enable row level security;
revoke all on table public.proposalpro_leads from anon, authenticated;

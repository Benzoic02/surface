create extension if not exists pgcrypto;

create table if not exists public.pull_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  github_repo_id bigint,
  repository_owner text not null,
  repository_name text not null,
  repository_full_name text not null,
  github_pr_number bigint not null,
  title text not null,
  author_login text,
  branch_name text,
  state text not null default 'open' check (state in ('open', 'closed', 'merged', 'draft')),
  review_state text,
  url text,
  body text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pull_requests_unique_user_pr unique (user_id, repository_full_name, github_pr_number)
);

create index if not exists idx_pull_requests_user_updated
  on public.pull_requests (user_id, updated_at desc);

create index if not exists idx_pull_requests_user_repo_number
  on public.pull_requests (user_id, repository_full_name, github_pr_number);

create index if not exists idx_pull_requests_user_title
  on public.pull_requests (user_id, title);

create table if not exists public.analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  pull_request_id uuid not null references public.pull_requests(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'failed')),
  surface_score numeric(4,1),
  risk_level text,
  risk_summary text,
  report jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_analyses_user_created
  on public.analyses (user_id, created_at desc);

create index if not exists idx_analyses_pull_request
  on public.analyses (pull_request_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_updated_at_pull_requests on public.pull_requests;
create trigger set_updated_at_pull_requests
before update on public.pull_requests
for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at_analyses on public.analyses;
create trigger set_updated_at_analyses
before update on public.analyses
for each row execute function public.set_updated_at();

alter table public.pull_requests enable row level security;
alter table public.analyses enable row level security;

create policy "Users can view their own pull requests"
on public.pull_requests
for select
using (auth.uid() = user_id);

create policy "Users can insert their own pull requests"
on public.pull_requests
for insert
with check (auth.uid() = user_id);

create policy "Users can update their own pull requests"
on public.pull_requests
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete their own pull requests"
on public.pull_requests
for delete
using (auth.uid() = user_id);

create policy "Users can view their own analyses"
on public.analyses
for select
using (auth.uid() = user_id);

create policy "Users can insert their own analyses"
on public.analyses
for insert
with check (auth.uid() = user_id);

create policy "Users can update their own analyses"
on public.analyses
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete their own analyses"
on public.analyses
for delete
using (auth.uid() = user_id);

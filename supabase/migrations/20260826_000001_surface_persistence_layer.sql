create extension if not exists pgcrypto;

create table if not exists public.repositories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  github_repository_id bigint not null,
  owner text not null,
  name text not null,
  full_name text not null,
  description text,
  private boolean not null default false,
  default_branch text,
  html_url text not null,
  open_pr_count integer not null default 0,
  github_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint repositories_user_repo_unique unique (user_id, github_repository_id),
  constraint repositories_user_full_name_unique unique (user_id, full_name),
  constraint repositories_id_user_unique unique (id, user_id)
);

alter table public.pull_requests
  add column if not exists repository_id uuid,
  add column if not exists github_pr_id bigint,
  add column if not exists number integer,
  add column if not exists author_avatar_url text,
  add column if not exists html_url text,
  add column if not exists created_at_github timestamptz,
  add column if not exists updated_at_github timestamptz,
  add column if not exists merged_at timestamptz,
  add column if not exists closed_at timestamptz,
  add column if not exists draft boolean;

insert into public.repositories (
  user_id, github_repository_id, owner, name, full_name, html_url, github_updated_at
)
select distinct on (user_id, repository_full_name)
  user_id,
  coalesce(github_repo_id, abs(hashtextextended(repository_full_name, 0))),
  repository_owner,
  repository_name,
  repository_full_name,
  coalesce(url, 'https://github.com/' || repository_full_name),
  updated_at
from public.pull_requests
where repository_full_name is not null
order by user_id, repository_full_name, updated_at desc
on conflict (user_id, full_name) do nothing;

update public.pull_requests pr
set repository_id = repo.id,
    github_pr_id = coalesce(pr.github_pr_id, pr.github_pr_number),
    number = coalesce(pr.number, pr.github_pr_number),
    html_url = coalesce(pr.html_url, pr.url, 'https://github.com/' || pr.repository_full_name || '/pull/' || pr.github_pr_number),
    created_at_github = coalesce(pr.created_at_github, (pr.metadata ->> 'createdAt')::timestamptz),
    updated_at_github = coalesce(pr.updated_at_github, (pr.metadata ->> 'updatedAt')::timestamptz, pr.updated_at),
    merged_at = coalesce(pr.merged_at, case when (pr.metadata ->> 'merged')::boolean then pr.updated_at else null end),
    closed_at = coalesce(pr.closed_at, case when pr.state in ('closed', 'merged') then pr.updated_at else null end),
    draft = coalesce(pr.draft, (pr.metadata ->> 'isDraft')::boolean, false)
from public.repositories repo
where repo.user_id = pr.user_id
  and repo.full_name = pr.repository_full_name;

alter table public.pull_requests
  alter column repository_id set not null,
  alter column github_pr_id set not null,
  alter column number set not null,
  alter column html_url set not null,
  alter column draft set not null,
  alter column draft set default false;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pull_requests_repository_fk') THEN
    ALTER TABLE public.pull_requests
      ADD CONSTRAINT pull_requests_repository_fk
      FOREIGN KEY (repository_id) REFERENCES public.repositories(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pull_requests_id_user_unique') THEN
    ALTER TABLE public.pull_requests ADD CONSTRAINT pull_requests_id_user_unique UNIQUE (id, user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pull_requests_repository_user_fk') THEN
    ALTER TABLE public.pull_requests
      ADD CONSTRAINT pull_requests_repository_user_fk
      FOREIGN KEY (repository_id, user_id) REFERENCES public.repositories(id, user_id) ON DELETE CASCADE;
  END IF;
END $$;

create unique index if not exists pull_requests_repository_github_pr_unique
  on public.pull_requests (repository_id, github_pr_id);
create unique index if not exists pull_requests_repository_number_unique
  on public.pull_requests (repository_id, number);

alter table public.profiles add column if not exists github_username text;
alter table public.profiles add column if not exists github_display_name text;
alter table public.profiles add column if not exists github_avatar_url text;
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists display_name text;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  github_username text,
  github_display_name text,
  github_avatar_url text,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.repositories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  github_repository_id bigint not null,
  owner text not null,
  name text not null,
  full_name text not null,
  description text,
  private boolean not null default false,
  default_branch text,
  html_url text not null,
  open_pr_count integer not null default 0,
  github_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint repositories_user_repo_unique unique (user_id, github_repository_id),
  constraint repositories_user_full_name_unique unique (user_id, full_name),
  constraint repositories_id_user_unique unique (id, user_id)
);

create table if not exists public.pull_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  repository_id uuid not null references public.repositories(id) on delete cascade,
  github_pr_id bigint not null,
  number integer not null,
  title text not null,
  body text,
  state text not null default 'open' check (state in ('open', 'closed', 'merged')),
  author_login text,
  author_avatar_url text,
  html_url text not null,
  created_at_github timestamptz,
  updated_at_github timestamptz,
  merged_at timestamptz,
  closed_at timestamptz,
  draft boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pull_requests_repository_pr_unique unique (repository_id, github_pr_id),
  constraint pull_requests_repository_number_unique unique (repository_id, number),
  constraint pull_requests_id_user_unique unique (id, user_id),
  constraint pull_requests_repository_user_fk foreign key (repository_id, user_id) references public.repositories(id, user_id) on delete cascade,
  constraint pull_requests_number_positive check (number > 0)
);

create table if not exists public.pull_request_files (
  id uuid primary key default gen_random_uuid(),
  pull_request_id uuid not null references public.pull_requests(id) on delete cascade,
  github_file_id bigint,
  filename text not null,
  previous_filename text,
  status text not null,
  additions integer not null default 0,
  deletions integer not null default 0,
  changes integer not null default 0,
  patch text,
  is_binary boolean not null default false,
  patch_available boolean not null default true,
  patch_truncated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pull_request_files_pull_request_filename_unique unique (pull_request_id, filename)
);

create table if not exists public.analysis_runs (
  id uuid primary key default gen_random_uuid(),
  pull_request_id uuid not null references public.pull_requests(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  model text,
  status text not null default 'pending' check (status in ('pending', 'running', 'completed', 'failed')),
  context_complete boolean not null default true,
  context_file_count integer not null default 0,
  context_token_estimate integer,
  started_at timestamptz,
  completed_at timestamptz,
  failed_at timestamptz,
  error_code text,
  error_message_safe text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint analysis_runs_user_pr_status_valid check (user_id is not null and pull_request_id is not null),
  constraint analysis_runs_pull_request_owner_fk foreign key (pull_request_id, user_id) references public.pull_requests(id, user_id) on delete cascade
);

create table if not exists public.analysis_results (
  id uuid primary key default gen_random_uuid(),
  analysis_run_id uuid not null unique references public.analysis_runs(id) on delete cascade,
  summary text not null,
  finding_count integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.findings (
  id uuid primary key default gen_random_uuid(),
  analysis_result_id uuid not null references public.analysis_results(id) on delete cascade,
  severity text not null check (severity in ('low', 'medium', 'high', 'critical')),
  title text not null,
  description text not null,
  file_path text,
  start_line integer,
  end_line integer,
  code_context text,
  recommendation text,
  created_at timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.set_updated_at_on_create()
returns trigger
language plpgsql
as $$
begin
  if new.updated_at is null then
    new.updated_at = now();
  end if;
  return new;
end;
$$;

drop trigger if exists set_updated_at_profiles on public.profiles;
create trigger set_updated_at_profiles
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at_repositories on public.repositories;
create trigger set_updated_at_repositories
before update on public.repositories
for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at_pull_requests on public.pull_requests;
create trigger set_updated_at_pull_requests
before update on public.pull_requests
for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at_pull_request_files on public.pull_request_files;
create trigger set_updated_at_pull_request_files
before update on public.pull_request_files
for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at_analysis_runs on public.analysis_runs;
create trigger set_updated_at_analysis_runs
before update on public.analysis_runs
for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.repositories enable row level security;
alter table public.pull_requests enable row level security;
alter table public.pull_request_files enable row level security;
alter table public.analysis_runs enable row level security;
alter table public.analysis_results enable row level security;
alter table public.findings enable row level security;

create policy "profiles_select_own" on public.profiles
for select
using (auth.uid() = id);

create policy "profiles_insert_own" on public.profiles
for insert
with check (auth.uid() = id);

create policy "profiles_update_own" on public.profiles
for update
using (auth.uid() = id)
with check (auth.uid() = id);

create policy "profiles_delete_own" on public.profiles
for delete
using (auth.uid() = id);

create policy "repositories_select_own" on public.repositories
for select
using (auth.uid() = user_id);

create policy "repositories_insert_own" on public.repositories
for insert
with check (auth.uid() = user_id);

create policy "repositories_update_own" on public.repositories
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "repositories_delete_own" on public.repositories
for delete
using (auth.uid() = user_id);

create policy "pull_requests_select_own" on public.pull_requests
for select
using (auth.uid() = user_id);

create policy "pull_requests_insert_own" on public.pull_requests
for insert
with check (auth.uid() = user_id);

create policy "pull_requests_update_own" on public.pull_requests
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "pull_requests_delete_own" on public.pull_requests
for delete
using (auth.uid() = user_id);

create policy "pull_request_files_select_own" on public.pull_request_files
for select
using (
  exists (
    select 1 from public.pull_requests pr
    where pr.id = pull_request_files.pull_request_id
      and pr.user_id = auth.uid()
  )
);

create policy "pull_request_files_insert_own" on public.pull_request_files
for insert
with check (
  exists (
    select 1 from public.pull_requests pr
    where pr.id = pull_request_files.pull_request_id
      and pr.user_id = auth.uid()
  )
);

create policy "pull_request_files_update_own" on public.pull_request_files
for update
using (
  exists (
    select 1 from public.pull_requests pr
    where pr.id = pull_request_files.pull_request_id
      and pr.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.pull_requests pr
    where pr.id = pull_request_files.pull_request_id
      and pr.user_id = auth.uid()
  )
);

create policy "pull_request_files_delete_own" on public.pull_request_files
for delete
using (
  exists (
    select 1 from public.pull_requests pr
    where pr.id = pull_request_files.pull_request_id
      and pr.user_id = auth.uid()
  )
);

create policy "analysis_runs_select_own" on public.analysis_runs
for select
using (auth.uid() = user_id);

create policy "analysis_runs_insert_own" on public.analysis_runs
for insert
with check (auth.uid() = user_id);

create policy "analysis_runs_update_own" on public.analysis_runs
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "analysis_runs_delete_own" on public.analysis_runs
for delete
using (auth.uid() = user_id);

create policy "analysis_results_select_own" on public.analysis_results
for select
using (
  exists (
    select 1 from public.analysis_runs ar
    where ar.id = analysis_results.analysis_run_id
      and ar.user_id = auth.uid()
  )
);

create policy "analysis_results_insert_own" on public.analysis_results
for insert
with check (
  exists (
    select 1 from public.analysis_runs ar
    where ar.id = analysis_results.analysis_run_id
      and ar.user_id = auth.uid()
  )
);

create policy "analysis_results_update_own" on public.analysis_results
for update
using (
  exists (
    select 1 from public.analysis_runs ar
    where ar.id = analysis_results.analysis_run_id
      and ar.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.analysis_runs ar
    where ar.id = analysis_results.analysis_run_id
      and ar.user_id = auth.uid()
  )
);

create policy "analysis_results_delete_own" on public.analysis_results
for delete
using (
  exists (
    select 1 from public.analysis_runs ar
    where ar.id = analysis_results.analysis_run_id
      and ar.user_id = auth.uid()
  )
);

create policy "findings_select_own" on public.findings
for select
using (
  exists (
    select 1 from public.analysis_results ar
    join public.analysis_runs run on run.id = ar.analysis_run_id
    where ar.id = findings.analysis_result_id
      and run.user_id = auth.uid()
  )
);

create policy "findings_insert_own" on public.findings
for insert
with check (
  exists (
    select 1 from public.analysis_results ar
    join public.analysis_runs run on run.id = ar.analysis_run_id
    where ar.id = findings.analysis_result_id
      and run.user_id = auth.uid()
  )
);

create policy "findings_update_own" on public.findings
for update
using (
  exists (
    select 1 from public.analysis_results ar
    join public.analysis_runs run on run.id = ar.analysis_run_id
    where ar.id = findings.analysis_result_id
      and run.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.analysis_results ar
    join public.analysis_runs run on run.id = ar.analysis_run_id
    where ar.id = findings.analysis_result_id
      and run.user_id = auth.uid()
  )
);

create policy "findings_delete_own" on public.findings
for delete
using (
  exists (
    select 1 from public.analysis_results ar
    join public.analysis_runs run on run.id = ar.analysis_run_id
    where ar.id = findings.analysis_result_id
      and run.user_id = auth.uid()
  )
);

create index if not exists idx_profiles_email on public.profiles (email);
create index if not exists idx_repositories_user_id on public.repositories (user_id);
create index if not exists idx_repositories_github_repository_id on public.repositories (github_repository_id);
create index if not exists idx_repositories_full_name on public.repositories (full_name);
create index if not exists idx_pull_requests_repository_id on public.pull_requests (repository_id);
create index if not exists idx_pull_requests_user_id on public.pull_requests (user_id);
create index if not exists idx_pull_requests_number on public.pull_requests (number);
create index if not exists idx_pull_requests_github_pr_id on public.pull_requests (github_pr_id);
create index if not exists idx_pull_request_files_pull_request_id on public.pull_request_files (pull_request_id);
create index if not exists idx_pull_request_files_filename on public.pull_request_files (filename);
create index if not exists idx_analysis_runs_pull_request_id on public.analysis_runs (pull_request_id);
create index if not exists idx_analysis_runs_user_id on public.analysis_runs (user_id);
create index if not exists idx_analysis_runs_status on public.analysis_runs (status);
create index if not exists idx_analysis_results_analysis_run_id on public.analysis_results (analysis_run_id);
create index if not exists idx_findings_analysis_result_id on public.findings (analysis_result_id);
create index if not exists idx_findings_severity on public.findings (severity);

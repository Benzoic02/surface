create table if not exists public.analysis_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  repository_id uuid not null references public.repositories(id) on delete cascade,
  pull_request_id uuid not null references public.pull_requests(id) on delete cascade,
  trigger_type text not null check (trigger_type in ('manual', 'pr_opened', 'pr_synchronized', 'pr_reopened', 'benchmark', 'reanalysis')),
  status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'failed', 'stale', 'cancelled')),
  head_sha text,
  base_sha text,
  analysis_version text not null default 'v1',
  idempotency_key text not null,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 3 check (max_attempts >= 1),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  requested_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  failed_at timestamptz,
  stale_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in ('GITHUB_RATE_LIMIT', 'GITHUB_AUTH', 'GEMINI_TIMEOUT', 'GEMINI_RATE_LIMIT', 'INVALID_PROVIDER_RESPONSE', 'STALE_HEAD', 'INCOMPLETE_CONTEXT')),
  last_error_safe text,
  analysis_run_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint analysis_jobs_user_repository_pr_unique unique (user_id, repository_id, pull_request_id, head_sha, analysis_version, trigger_type),
  constraint analysis_jobs_idempotency_key_unique unique (idempotency_key),
  constraint analysis_jobs_unique_job_owner foreign key (repository_id, user_id) references public.repositories(id, user_id) on delete cascade,
  constraint analysis_jobs_pull_request_owner_fk foreign key (pull_request_id, user_id) references public.pull_requests(id, user_id) on delete cascade,
  constraint analysis_jobs_attempt_bounds check (attempt_count <= max_attempts),
  constraint analysis_jobs_request_timestamps check (
    requested_at is not null and
    (
      (started_at is null or started_at >= requested_at) and
      (completed_at is null or completed_at >= requested_at) and
      (failed_at is null or failed_at >= requested_at) and
      (stale_at is null or stale_at >= requested_at)
    )
  )
);

create index if not exists idx_analysis_jobs_user_id on public.analysis_jobs (user_id);
create index if not exists idx_analysis_jobs_repository_id on public.analysis_jobs (repository_id);
create index if not exists idx_analysis_jobs_pull_request_id on public.analysis_jobs (pull_request_id);
create index if not exists idx_analysis_jobs_status on public.analysis_jobs (status);
create index if not exists idx_analysis_jobs_idempotency_key on public.analysis_jobs (idempotency_key);
create index if not exists idx_analysis_jobs_head_sha on public.analysis_jobs (head_sha);
create index if not exists idx_analysis_jobs_created_at on public.analysis_jobs (created_at);
create index if not exists idx_analysis_jobs_user_status_created_at on public.analysis_jobs (user_id, status, created_at);
create index if not exists idx_analysis_jobs_pull_request_created_at on public.analysis_jobs (pull_request_id, created_at desc);

drop trigger if exists set_updated_at_analysis_jobs on public.analysis_jobs;
create trigger set_updated_at_analysis_jobs
before update on public.analysis_jobs
for each row execute function public.set_updated_at();

alter table public.analysis_jobs enable row level security;

create policy "analysis_jobs_select_own" on public.analysis_jobs
for select
using (auth.uid() = user_id);

create policy "analysis_jobs_insert_own" on public.analysis_jobs
for insert
with check (auth.uid() = user_id);

create policy "analysis_jobs_update_own" on public.analysis_jobs
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "analysis_jobs_delete_own" on public.analysis_jobs
for delete
using (auth.uid() = user_id);

create or replace function public.ensure_analysis_job_idempotency_key()
returns trigger
language plpgsql
as $$
begin
  if new.idempotency_key is null or new.idempotency_key = '' then
    new.idempotency_key = concat(
      new.repository_id::text,
      ':',
      new.pull_request_id::text,
      ':',
      coalesce(new.head_sha, ''),
      ':',
      coalesce(new.analysis_version, 'v1'),
      ':',
      new.trigger_type
    );
  end if;

  return new;
end;
$$;

create trigger set_analysis_job_idempotency_key
before insert or update on public.analysis_jobs
for each row execute function public.ensure_analysis_job_idempotency_key();

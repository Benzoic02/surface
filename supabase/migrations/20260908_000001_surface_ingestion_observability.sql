alter table public.github_webhook_deliveries
  add column if not exists analysis_job_id uuid references public.analysis_jobs(id) on delete set null;

create index if not exists idx_github_webhook_deliveries_analysis_job_id
  on public.github_webhook_deliveries (analysis_job_id);

alter table public.analysis_jobs
  drop constraint if exists analysis_jobs_user_repository_pr_unique;

alter table public.analysis_jobs
  add constraint analysis_jobs_user_repository_pr_unique
  unique (user_id, repository_id, pull_request_id, head_sha, analysis_version);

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
      coalesce(new.analysis_version, 'v1')
    );
  end if;

  return new;
end;
$$;

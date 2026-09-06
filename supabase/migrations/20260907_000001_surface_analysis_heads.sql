alter table public.pull_requests
  add column if not exists head_sha text,
  add column if not exists base_sha text;

alter table public.analysis_runs
  add column if not exists head_sha text,
  add column if not exists analysis_version text not null default 'v1';

create index if not exists idx_analysis_runs_pull_request_head_status
  on public.analysis_runs (pull_request_id, head_sha, status, created_at desc);

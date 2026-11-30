alter table public.github_webhook_deliveries
  add column if not exists payload jsonb,
  add column if not exists attempt_count integer not null default 0,
  add column if not exists max_attempts integer not null default 8,
  add column if not exists next_attempt_at timestamptz,
  add column if not exists started_at timestamptz,
  add column if not exists lease_expires_at timestamptz,
  add column if not exists claim_token uuid,
  add column if not exists failed_at timestamptz,
  add column if not exists error_code text;

alter table public.github_webhook_deliveries
  drop constraint if exists github_webhook_deliveries_status_check;

update public.github_webhook_deliveries
set status = 'processed'
where status = 'duplicate';

update public.github_webhook_deliveries
set
  status = 'failed',
  failed_at = coalesce(failed_at, now()),
  error_code = 'LEGACY_PAYLOAD_UNAVAILABLE',
  error_message = coalesce(error_message, 'This legacy delivery was not stored with its payload and cannot be replayed.')
where status = 'received' and payload is null;

update public.github_webhook_deliveries
set status = 'queued'
where status = 'received' and payload is not null;

alter table public.github_webhook_deliveries
  alter column status set default 'queued',
  add constraint github_webhook_deliveries_status_check
    check (status in ('queued', 'processing', 'processed', 'failed')),
  add constraint github_webhook_deliveries_attempt_bounds
    check (attempt_count >= 0 and max_attempts >= 1 and attempt_count <= max_attempts),
  add constraint github_webhook_deliveries_payload_required
    check (status not in ('queued', 'processing') or payload is not null);

create index if not exists idx_github_webhook_deliveries_ready
  on public.github_webhook_deliveries (status, next_attempt_at, received_at);

create index if not exists idx_github_webhook_deliveries_expired_lease
  on public.github_webhook_deliveries (lease_expires_at)
  where status = 'processing';

create or replace function public.claim_next_github_webhook_delivery(p_lease_seconds integer default 300)
returns setof public.github_webhook_deliveries
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.github_webhook_deliveries
  set
    status = 'failed',
    failed_at = now(),
    lease_expires_at = null,
    claim_token = null,
    error_code = coalesce(error_code, 'WEBHOOK_ATTEMPTS_EXHAUSTED'),
    error_message = coalesce(error_message, 'The delivery processing lease expired after the maximum attempts.'),
    updated_at = now()
  where status = 'processing'
    and lease_expires_at <= now()
    and attempt_count >= max_attempts;

  return query
  with candidate as (
    select id
    from public.github_webhook_deliveries
    where (
      status = 'queued'
      and coalesce(next_attempt_at, received_at) <= now()
    ) or (
      status = 'processing'
      and lease_expires_at <= now()
      and attempt_count < max_attempts
    )
    order by received_at asc
    for update skip locked
    limit 1
  )
  update public.github_webhook_deliveries as delivery
  set
    status = 'processing',
    attempt_count = delivery.attempt_count + 1,
    started_at = now(),
    lease_expires_at = now() + make_interval(secs => greatest(30, least(p_lease_seconds, 3600))),
    claim_token = gen_random_uuid(),
    next_attempt_at = null,
    failed_at = null,
    updated_at = now()
  from candidate
  where delivery.id = candidate.id
  returning delivery.*;
end;
$$;

revoke all on function public.claim_next_github_webhook_delivery(integer) from public, anon, authenticated;
grant execute on function public.claim_next_github_webhook_delivery(integer) to service_role;

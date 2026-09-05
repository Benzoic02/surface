create table if not exists public.billing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  customer_id text,
  stripe_subscription_id text unique,
  stripe_price_id text,
  plan text not null check (plan in ('pro', 'teams')),
  interval text not null check (interval in ('monthly', 'yearly')),
  status text not null,
  seats integer not null default 1 check (seats >= 1),
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_billing_subscriptions_user_active
  on public.billing_subscriptions (user_id)
  where status in ('active', 'trialing', 'past_due', 'incomplete');

create index if not exists idx_billing_subscriptions_customer on public.billing_subscriptions (customer_id);

create table if not exists public.billing_monitored_prs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  billing_period_start date not null,
  repository_full_name text not null,
  pull_request_number bigint not null,
  first_monitored_at timestamptz not null default now(),
  unique (user_id, billing_period_start, repository_full_name, pull_request_number)
);

create index if not exists idx_billing_monitored_prs_period on public.billing_monitored_prs (user_id, billing_period_start);

alter table public.billing_subscriptions enable row level security;
alter table public.billing_monitored_prs enable row level security;

create policy "Users can view their own billing subscription"
on public.billing_subscriptions for select using (auth.uid() = user_id);

create policy "Users can view their own monitored PR usage"
on public.billing_monitored_prs for select using (auth.uid() = user_id);

create or replace function public.claim_monitored_pr(
  p_user_id uuid,
  p_repository_full_name text,
  p_pull_request_number bigint
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  active_plan text;
  period_start date;
  monitoring_limit integer;
  already_claimed boolean;
  usage_count integer;
begin
  if auth.uid() is not null and auth.uid() <> p_user_id then
    raise exception 'not authorized';
  end if;

  select s.plan, coalesce(s.current_period_start::date, date_trunc('month', now())::date)
    into active_plan, period_start
    from public.billing_subscriptions s
   where s.user_id = p_user_id
     and s.status in ('active', 'trialing')
   order by s.updated_at desc
   limit 1;

  if active_plan is null then
    active_plan := 'free';
    period_start := date_trunc('month', now())::date;
  end if;

  monitoring_limit := case active_plan when 'free' then 10 when 'pro' then 100 else null end;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || period_start::text, 0));

  select exists(
    select 1 from public.billing_monitored_prs
     where user_id = p_user_id
       and billing_period_start = period_start
       and repository_full_name = p_repository_full_name
       and pull_request_number = p_pull_request_number
  ) into already_claimed;

  if already_claimed then return true; end if;

  if monitoring_limit is not null then
    select count(*) into usage_count from public.billing_monitored_prs
     where user_id = p_user_id and billing_period_start = period_start;
    if usage_count >= monitoring_limit then return false; end if;
  end if;

  if active_plan = 'free' and exists(
    select 1 from public.billing_monitored_prs
     where user_id = p_user_id
       and billing_period_start = period_start
       and repository_full_name <> p_repository_full_name
  ) then
    return false;
  end if;

  insert into public.billing_monitored_prs (user_id, billing_period_start, repository_full_name, pull_request_number)
  values (p_user_id, period_start, p_repository_full_name, p_pull_request_number)
  on conflict do nothing;

  return true;
end;
$$;

grant execute on function public.claim_monitored_pr(uuid, text, bigint) to authenticated;

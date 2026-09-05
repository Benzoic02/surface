create table if not exists public.github_installations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  github_installation_id bigint not null,
  github_account_id text,
  github_account_login text,
  github_account_type text,
  status text not null default 'active' check (status in ('active', 'suspended', 'deleted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint github_installations_unique_installation unique (github_installation_id),
  constraint github_installations_unique_owner unique (user_id, github_installation_id)
);

create index if not exists idx_github_installations_user_id on public.github_installations (user_id);
create index if not exists idx_github_installations_status on public.github_installations (status);
create index if not exists idx_github_installations_account_login on public.github_installations (github_account_login);

create table if not exists public.github_webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  delivery_id text not null unique,
  event_type text not null,
  action text,
  installation_id bigint,
  repository_id bigint,
  repository_full_name text,
  pull_request_number integer,
  head_sha text,
  base_sha text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  status text not null default 'received' check (status in ('received', 'processed', 'duplicate', 'failed')),
  payload_sha256 text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_github_webhook_deliveries_event_type on public.github_webhook_deliveries (event_type);
create index if not exists idx_github_webhook_deliveries_installation_id on public.github_webhook_deliveries (installation_id);
create index if not exists idx_github_webhook_deliveries_repository_full_name on public.github_webhook_deliveries (repository_full_name);
create index if not exists idx_github_webhook_deliveries_received_at on public.github_webhook_deliveries (received_at);

alter table public.github_installations enable row level security;
alter table public.github_webhook_deliveries enable row level security;

create policy "github_installations_select_own" on public.github_installations
for select
using (auth.uid() = user_id);

create policy "github_installations_insert_own" on public.github_installations
for insert
with check (auth.uid() = user_id);

create policy "github_installations_update_own" on public.github_installations
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "github_webhook_deliveries_select_own" on public.github_webhook_deliveries
for select
using (exists (
  select 1 from public.github_installations gi
  where gi.github_installation_id = public.github_webhook_deliveries.installation_id
    and gi.user_id = auth.uid()
));

create policy "github_webhook_deliveries_insert_own" on public.github_webhook_deliveries
for insert
with check (true);

create policy "github_webhook_deliveries_update_own" on public.github_webhook_deliveries
for update
using (exists (
  select 1 from public.github_installations gi
  where gi.github_installation_id = public.github_webhook_deliveries.installation_id
    and gi.user_id = auth.uid()
))
with check (exists (
  select 1 from public.github_installations gi
  where gi.github_installation_id = public.github_webhook_deliveries.installation_id
    and gi.user_id = auth.uid()
));

create trigger set_updated_at_github_installations
before update on public.github_installations
for each row execute function public.set_updated_at();

create trigger set_updated_at_github_webhook_deliveries
before update on public.github_webhook_deliveries
for each row execute function public.set_updated_at();

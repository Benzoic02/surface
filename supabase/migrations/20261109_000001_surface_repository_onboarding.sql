alter table public.repositories
  add column if not exists is_active boolean not null default false,
  add column if not exists github_access_status text not null default 'inactive'
    check (github_access_status in ('inactive', 'unverified', 'connected', 'requires_attention', 'disconnected')),
  add column if not exists github_verified_at timestamptz;

create index if not exists idx_repositories_user_active
  on public.repositories (user_id, is_active);

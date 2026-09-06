alter table public.github_installations
  add column if not exists repository_selection text check (repository_selection in ('all', 'selected')),
  add column if not exists permissions jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'github_installations_id_user_unique') then
    alter table public.github_installations add constraint github_installations_id_user_unique unique (id, user_id);
  end if;
end $$;

create table if not exists public.github_installation_repositories (
  installation_id uuid not null references public.github_installations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  github_installation_id bigint not null,
  github_repository_id bigint not null,
  repository_full_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (github_installation_id, github_repository_id),
  constraint github_installation_repositories_user_fk foreign key (installation_id, user_id)
    references public.github_installations(id, user_id) on delete cascade
);

create index if not exists idx_github_installation_repositories_user
  on public.github_installation_repositories (user_id);
create index if not exists idx_github_installation_repositories_full_name
  on public.github_installation_repositories (repository_full_name);

alter table public.github_installation_repositories enable row level security;

create policy "github_installation_repositories_select_own"
  on public.github_installation_repositories for select
  using (auth.uid() = user_id);

create policy "github_installation_repositories_insert_own"
  on public.github_installation_repositories for insert
  with check (auth.uid() = user_id);

create policy "github_installation_repositories_update_own"
  on public.github_installation_repositories for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "github_installation_repositories_delete_own"
  on public.github_installation_repositories for delete
  using (auth.uid() = user_id);

create trigger set_updated_at_github_installation_repositories
before update on public.github_installation_repositories
for each row execute function public.set_updated_at();

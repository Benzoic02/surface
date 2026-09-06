alter table public.profiles
  add column if not exists company_name text,
  add column if not exists work_role text,
  add column if not exists work_email text;

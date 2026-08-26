# Hosted Supabase Verification

This procedure targets the linked hosted project only. It does not use Docker, `supabase start`, `db reset`, or fake production records.

## Schema inspection

Run the following in the Supabase Dashboard SQL Editor:

```sql
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in ('profiles', 'repositories', 'pull_requests', 'pull_request_files', 'analysis_runs', 'analysis_results', 'findings', 'analyses')
order by table_name;

select relname as table_name, relrowsecurity as rls_enabled
from pg_class
join pg_namespace on pg_namespace.oid = pg_class.relnamespace
where pg_namespace.nspname = 'public'
  and relname in ('profiles', 'repositories', 'pull_requests', 'pull_request_files', 'analysis_runs', 'analysis_results', 'findings')
order by relname;

select schemaname, tablename, policyname, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('profiles', 'repositories', 'pull_requests', 'pull_request_files', 'analysis_runs', 'analysis_results', 'findings')
order by tablename, policyname;

select conrelid::regclass as table_name, conname, contype, pg_get_constraintdef(oid)
from pg_constraint
where connamespace = 'public'::regnamespace
  and conrelid::regclass::text in ('public.profiles', 'public.repositories', 'public.pull_requests', 'public.pull_request_files', 'public.analysis_runs', 'public.analysis_results', 'public.findings')
order by table_name, conname;

select schemaname, tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename in ('profiles', 'repositories', 'pull_requests', 'pull_request_files', 'analysis_runs', 'analysis_results', 'findings')
order by tablename, indexname;
```

## Authenticated and RLS checks

Use two real Surface accounts, User A and User B. Do not insert fixture data into production. After logging in as each user through the application, verify in the browser that the user can view their own profile, repositories, PRs, changed files, analysis runs/results, and findings. A request made with no session must return no private rows and protected writes must fail.

For cross-user verification, use the application session or a short-lived browser test that signs in as User A, records an existing owned row ID, signs in as User B, and attempts a read/update/delete by that ID. The read must return no row and writes must be rejected. Repeat for one row in each canonical table.

## Persistence checks

1. Open a real GitHub PR through Surface and run analysis.
2. Refresh the report and confirm findings remain visible.
3. Navigate away and return to the same report.
4. Click re-analysis and confirm a second `analysis_runs` row exists for the same `pull_request_id`.
5. Confirm each run has at most one `analysis_results` row and each finding references the result for its own run.
6. Confirm the old `analyses` table is not queried by application code; it remains only for compatibility with existing hosted data.

The following read-only query can confirm run/result/finding relationships after a real analysis:

```sql
select
  run.id as analysis_run_id,
  run.pull_request_id,
  run.status,
  result.id as analysis_result_id,
  result.finding_count,
  count(finding.id) as persisted_findings
from public.analysis_runs run
left join public.analysis_results result on result.analysis_run_id = run.id
left join public.findings finding on finding.analysis_result_id = result.id
group by run.id, run.pull_request_id, run.status, result.id, result.finding_count
order by run.created_at;
```

Do not select or export auth provider tokens, Gemini keys, service-role keys, or raw session objects during verification.

do $$
declare
  table_name text;
begin
  foreach table_name in array array['analysis_jobs', 'analysis_runs', 'analysis_results', 'findings'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    exception
      when duplicate_object then null;
    end;
  end loop;
end
$$;
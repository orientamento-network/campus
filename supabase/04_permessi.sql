-- Permessi di base sulle tabelle (le regole fini restano quelle di 01_schema.sql)
grant usage on schema public to anon, authenticated;
grant select on public.courses to anon;
grant select, insert, update, delete on public.courses, public.enrollments to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert on public.events to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.my_role(), public.is_admin(), public.is_staff() to anon, authenticated;

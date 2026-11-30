-- Campus · 12: le date delle edizioni (non i dati degli iscritti) sono visibili anche a chi non ha fatto l'accesso,
-- per mostrare "Prossima edizione" / "Edizione in corso" nella scheda pubblica dei corsi dell'Accordo.
drop policy if exists edz_pub on public.edizioni;
create policy edz_pub on public.edizioni for select to anon using (true);
grant select on public.edizioni to anon;

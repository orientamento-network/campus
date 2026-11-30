-- Campus · 13: avviso via email quando inizia l'edizione scelta dalla persona
alter table public.enrollments add column if not exists avviso_inizio boolean not null default false;
alter table public.enrollments add column if not exists avviso_inizio_at timestamptz;

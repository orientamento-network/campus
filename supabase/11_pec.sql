-- Campus · 11: comunicazioni PEC all'ASP per i corsi e-learning dell'Accordo Stato-Regioni
-- Edizioni trimestrali, bozze PEC (avvio, iscritti del giorno, fine trimestre), impostazioni,
-- archivio allegati e controllo automatico giornaliero.
-- Si può eseguire più volte senza problemi.

-- 1. Corsi dell'Accordo: per ora solo "Formazione generale lavoratori"
update public.courses
   set data = data || jsonb_build_object('asr', case when id = 'lav-gen' then 1 else 0 end)
 where (data->>'ob') = '1';

-- 2. Impostazioni (dati del soggetto formatore, destinatari, testi delle PEC)
create table if not exists public.impostazioni (
  chiave     text primary key,
  valore     jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.impostazioni enable row level security;
drop policy if exists imp_admin on public.impostazioni;
create policy imp_admin on public.impostazioni for all using (public.is_admin()) with check (public.is_admin());

-- 3. Edizioni trimestrali dei corsi
create table if not exists public.edizioni (
  id               text primary key,             -- es. lav-gen-2027-T1
  course_id        text not null references public.courses(id) on delete cascade,
  anno             int  not null,
  trimestre        int  not null check (trimestre between 1 and 4),
  inizio           date not null,
  fine             date not null,
  codice           text,
  avvio_inviata_at timestamptz,
  fine_inviata_at  timestamptz,
  created_at       timestamptz not null default now(),
  unique (course_id, anno, trimestre)
);
alter table public.edizioni enable row level security;
drop policy if exists edz_sel on public.edizioni;
create policy edz_sel on public.edizioni for select to authenticated using (true);
drop policy if exists edz_admin on public.edizioni;
create policy edz_admin on public.edizioni for all using (public.is_admin()) with check (public.is_admin());

-- 4. Comunicazioni PEC
create table if not exists public.pec (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  tipo        text not null check (tipo in ('avvio','iscritti','fine')),
  course_id   text references public.courses(id) on delete set null,
  edizione_id text references public.edizioni(id) on delete set null,
  periodo     text,                                -- es. 2027-T1 oppure la data del riepilogo
  scadenza    date,
  stato       text not null default 'bozza' check (stato in ('bozza','inviata','errore','annullata')),
  oggetto     text,
  corpo       text,
  destinatari text,
  cc          text,
  iscritti    jsonb not null default '[]'::jsonb,
  allegati    jsonb not null default '[]'::jsonb,
  inviata_at  timestamptz,
  inviata_da  uuid references auth.users(id),
  errore      text
);
alter table public.pec enable row level security;
drop policy if exists pec_admin on public.pec;
create policy pec_admin on public.pec for all using (public.is_admin()) with check (public.is_admin());

-- 5. Iscrizioni: edizione assegnata e PEC con cui è stata comunicata
alter table public.enrollments add column if not exists edizione_id text references public.edizioni(id) on delete set null;
alter table public.enrollments add column if not exists pec_iscritti_id bigint references public.pec(id) on delete set null;

-- 6. Permessi
grant select, insert, update, delete on public.impostazioni, public.edizioni, public.pec to authenticated;
grant all on public.impostazioni, public.edizioni, public.pec to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- 7. Archivio privato degli allegati PEC
insert into storage.buckets (id, name, public) values ('pec', 'pec', false)
on conflict (id) do update set public = false;
drop policy if exists pec_files_admin on storage.objects;
create policy pec_files_admin on storage.objects for all to authenticated
  using (bucket_id = 'pec' and public.is_admin()) with check (bucket_id = 'pec' and public.is_admin());

-- 8. Controllo automatico giornaliero (ogni sera alle 19 ora italiana d'inverno, 20 d'estate)
insert into public.impostazioni (chiave, valore)
values ('cron', jsonb_build_object('segreto', replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')))
on conflict (chiave) do nothing;

create extension if not exists pg_net;
create extension if not exists pg_cron;

select cron.unschedule('campus-pec') where exists (select 1 from cron.job where jobname = 'campus-pec');
select cron.schedule('campus-pec', '0 18 * * *', $cron$
  select net.http_post(
    url     := 'https://rzozvqtdpthptxeahucd.supabase.co/functions/v1/pec',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron', (select valore->>'segreto' from public.impostazioni where chiave = 'cron')),
    body    := jsonb_build_object('azione', 'cron')
  );
$cron$);

-- Verifica: devono comparire il corso generale con asr = 1 e il controllo programmato
select id, data->>'asr' as accordo from public.courses where (data->>'ob') = '1' order by id;
select jobname, schedule from cron.job where jobname = 'campus-pec';

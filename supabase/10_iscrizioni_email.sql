-- Campus · 10: email di iscrizione ai corsi
-- Segna quando un'iscrizione è già stata notificata (così l'email parte una volta sola)
alter table public.enrollments add column if not exists notificata_at timestamptz;

-- Le funzioni del server (service_role) devono poter leggere e scrivere le tabelle
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;

-- Verifica: deve comparire la nuova colonna
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'enrollments' and column_name = 'notificata_at';

-- Email "corso completato" (inviata una sola volta)
alter table public.enrollments add column if not exists completato_notificato_at timestamptz;

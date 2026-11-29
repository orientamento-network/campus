-- Campus · 08: richieste dal modulo "Scrivici"
-- Chiunque può inviare una richiesta; solo l'amministratore può leggerle e gestirle.
-- Si può eseguire più volte senza problemi.

create table if not exists public.richieste (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  nome          text not null check (char_length(nome) between 2 and 120),
  azienda       text check (char_length(azienda) <= 160),
  email         text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 160),
  telefono      text check (char_length(telefono) <= 40),
  corso         text check (char_length(corso) <= 200),
  partecipanti  text check (char_length(partecipanti) <= 20),
  modalita      text check (char_length(modalita) <= 60),
  sede          text check (char_length(sede) <= 80),
  messaggio     text check (char_length(messaggio) <= 4000),
  privacy_at    timestamptz not null default now(),
  pagina        text check (char_length(pagina) <= 300),
  stato         text not null default 'nuova' check (stato in ('nuova','gestita')),
  gestita_at    timestamptz,
  gestita_da    uuid references auth.users(id)
);

alter table public.richieste enable row level security;

drop policy if exists ric_ins on public.richieste;
create policy ric_ins on public.richieste for insert to anon, authenticated
  with check (stato = 'nuova' and gestita_at is null and gestita_da is null);
drop policy if exists ric_sel on public.richieste;
create policy ric_sel on public.richieste for select using (public.is_admin());
drop policy if exists ric_upd on public.richieste;
create policy ric_upd on public.richieste for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists ric_del on public.richieste;
create policy ric_del on public.richieste for delete using (public.is_admin());

grant insert on public.richieste to anon, authenticated;
grant select, update, delete on public.richieste to authenticated;

-- Verifica: deve restituire 0 (nessuna richiesta ancora)
select count(*) as richieste from public.richieste;

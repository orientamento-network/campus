-- =====================================================================
-- CAMPUS – schema del database (Supabase / PostgreSQL)
-- Da eseguire una sola volta nell'editor SQL di Supabase.
-- =====================================================================

-- ---------- PROFILI ----------------------------------------------------
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  email         text not null,
  nome          text not null default '',
  cognome       text not null default '',
  cf            text,
  nascita       date,
  tel           text,
  azienda       text,
  piva          text,
  mansione      text,
  role          text not null default 'studente'
                check (role in ('studente','tutor','admin')),
  privacy_at    timestamptz,
  termini_at    timestamptz,
  marketing_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------- CORSI ------------------------------------------------------
-- I dati del corso (scheda, moduli, sottomoduli, test, impostazioni)
-- stanno in "data", con la stessa struttura del prototipo.
create table if not exists public.courses (
  id          text primary key,
  titolo      text not null default '',
  stato       text not null default 'bozza' check (stato in ('bozza','pubblicato')),
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id)
);

-- ---------- ISCRIZIONI -------------------------------------------------
create table if not exists public.enrollments (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  course_id    text not null references public.courses(id) on delete cascade,
  modalita     text not null default 'E-learning',
  progress     jsonb not null default '{}'::jsonb,   -- avanzamento per sottomodulo
  quiz         jsonb,                                -- esito ultimo test
  attempts     jsonb not null default '[]'::jsonb,   -- tutti i tentativi con le risposte
  enrolled_at  timestamptz not null default now(),
  enrolled_by  uuid references auth.users(id),
  updated_at   timestamptz not null default now(),
  unique (user_id, course_id)
);

-- ---------- EVENTI DI TRACCIAMENTO (solo aggiunta, mai modifica) -------
create table if not exists public.events (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  course_id   text,
  tipo        text not null,          -- es. accesso, ingresso_corso, lezione_completata, presenza_ok ...
  testo       text not null,          -- descrizione leggibile
  dati        jsonb,
  actor       uuid default auth.uid(),-- chi ha generato l'evento (studente o amministratore)
  created_at  timestamptz not null default now()   -- ora del server, non del browser
);
create index if not exists events_user_course on public.events(user_id, course_id, created_at);

-- ---------- FUNZIONI DI SUPPORTO ---------------------------------------
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as
$$ select coalesce((select role from public.profiles where id = auth.uid()), 'anon') $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select public.my_role() = 'admin' $$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as
$$ select public.my_role() in ('admin','tutor') $$;

-- Crea il profilo appena una persona si registra (dati passati dal modulo)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as
$$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, email, nome, cognome, cf, nascita, tel, azienda, piva, mansione,
                               privacy_at, termini_at, marketing_at)
  values (new.id, new.email,
          coalesce(m->>'nome',''), coalesce(m->>'cognome',''),
          upper(nullif(m->>'cf','')), nullif(m->>'nascita','')::date,
          nullif(m->>'tel',''), nullif(m->>'azienda',''), nullif(m->>'piva',''), nullif(m->>'mansione',''),
          case when (m->>'privacy')::boolean then now() end,
          case when (m->>'termini')::boolean then now() end,
          case when (m->>'marketing')::boolean then now() end)
  on conflict (id) do nothing;
  insert into public.events (user_id, tipo, testo, actor)
  values (new.id, 'registrazione', 'Registrazione al sito (' || new.email || ')', new.id);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Nessuno può darsi da solo il ruolo di amministratore
create or replace function public.protect_role() returns trigger
language plpgsql security definer set search_path = public as
$$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'Solo un amministratore può cambiare i ruoli';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists profiles_protect_role on public.profiles;
create trigger profiles_protect_role before update on public.profiles
  for each row execute function public.protect_role();

-- Gli eventi non si possono modificare né cancellare (nemmeno dall'amministratore)
create or replace function public.events_immutable() returns trigger
language plpgsql as
$$ begin raise exception 'Il registro eventi non è modificabile'; end $$;
drop trigger if exists events_no_update on public.events;
create trigger events_no_update before update or delete on public.events
  for each row execute function public.events_immutable();

-- Aggiorna automaticamente le date di modifica
create or replace function public.touch() returns trigger language plpgsql as
$$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists courses_touch on public.courses;
create trigger courses_touch before update on public.courses for each row execute function public.touch();
drop trigger if exists enrollments_touch on public.enrollments;
create trigger enrollments_touch before update on public.enrollments for each row execute function public.touch();

-- ---------- REGOLE DI ACCESSO (Row Level Security) ---------------------
alter table public.profiles    enable row level security;
alter table public.courses     enable row level security;
alter table public.enrollments enable row level security;
alter table public.events      enable row level security;

-- Profili: ognuno vede e modifica il proprio; tutor e admin vedono tutti; admin modifica tutti
drop policy if exists p_sel on public.profiles;
create policy p_sel on public.profiles for select using (id = auth.uid() or public.is_staff());
drop policy if exists p_upd on public.profiles;
create policy p_upd on public.profiles for update using (id = auth.uid() or public.is_admin());

-- Corsi: chiunque vede i pubblicati; lo staff vede anche le bozze; solo admin crea/modifica/elimina
drop policy if exists c_sel on public.courses;
create policy c_sel on public.courses for select using (stato = 'pubblicato' or public.is_staff());
drop policy if exists c_ins on public.courses;
create policy c_ins on public.courses for insert with check (public.is_admin());
drop policy if exists c_upd on public.courses;
create policy c_upd on public.courses for update using (public.is_admin());
drop policy if exists c_del on public.courses;
create policy c_del on public.courses for delete using (public.is_admin());

-- Iscrizioni: lo studente vede/aggiorna le proprie e può iscriversi ai corsi pubblicati;
-- lo staff vede tutte; l'admin iscrive, modifica e rimuove chiunque
drop policy if exists e_sel on public.enrollments;
create policy e_sel on public.enrollments for select using (user_id = auth.uid() or public.is_staff());
drop policy if exists e_ins on public.enrollments;
create policy e_ins on public.enrollments for insert with check (
  public.is_admin()
  or (user_id = auth.uid() and exists (select 1 from public.courses c where c.id = course_id and c.stato = 'pubblicato'))
);
drop policy if exists e_upd on public.enrollments;
create policy e_upd on public.enrollments for update using (user_id = auth.uid() or public.is_admin());
drop policy if exists e_del on public.enrollments;
create policy e_del on public.enrollments for delete using (public.is_admin());

-- Eventi: lo studente scrive e legge i propri; lo staff legge tutti; l'admin può scrivere per chiunque
drop policy if exists ev_sel on public.events;
create policy ev_sel on public.events for select using (user_id = auth.uid() or public.is_staff());
drop policy if exists ev_ins on public.events;
create policy ev_ins on public.events for insert with check (
  (user_id = auth.uid() or public.is_admin()) and actor = auth.uid()
);

-- Campus · 05: sesso e luogo di nascita nel profilo
-- Aggiunge i due campi e li salva anche alla registrazione.
-- Si può eseguire più volte senza problemi.

alter table public.profiles add column if not exists sesso text check (sesso in ('M','F'));
alter table public.profiles add column if not exists luogo_nascita text;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as
$$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, email, nome, cognome, cf, nascita, sesso, luogo_nascita, tel, azienda, piva, mansione,
                               privacy_at, termini_at, marketing_at)
  values (new.id, new.email,
          coalesce(m->>'nome',''), coalesce(m->>'cognome',''),
          upper(nullif(m->>'cf','')), nullif(m->>'nascita','')::date,
          case when m->>'sesso' in ('M','F') then m->>'sesso' end, nullif(m->>'luogo_nascita',''),
          nullif(m->>'tel',''), nullif(m->>'azienda',''), nullif(m->>'piva',''), nullif(m->>'mansione',''),
          case when (m->>'privacy')::boolean then now() end,
          case when (m->>'termini')::boolean then now() end,
          case when (m->>'marketing')::boolean then now() end)
  on conflict (id) do nothing;
  insert into public.events (user_id, tipo, testo, actor)
  values (new.id, 'registrazione', 'Registrazione al sito (' || new.email || ')', new.id);
  return new;
end $$;

-- Verifica: devono comparire le due nuove colonne
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'profiles' and column_name in ('sesso','luogo_nascita');

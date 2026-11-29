-- Campus · 06: dati anagrafici non modificabili dall'utente + email sincronizzata
-- Dopo la registrazione l'utente non può cambiare nome, cognome, codice fiscale,
-- data, sesso e luogo di nascita (può solo completarli se mancano).
-- L'amministratore può correggerli. L'email cambia solo con la conferma via email.
-- Si può eseguire più volte senza problemi.

create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as
$$
begin
  -- Aggiornamento dell'email fatto dal sistema dopo la conferma
  if current_setting('campus.sync_email', true) = '1' then
    return new;
  end if;
  if auth.uid() is not null and not public.is_admin() then
    if (coalesce(old.nome,'')          <> '' and new.nome          is distinct from old.nome)
    or (coalesce(old.cognome,'')       <> '' and new.cognome       is distinct from old.cognome)
    or (coalesce(old.cf,'')            <> '' and new.cf            is distinct from old.cf)
    or (old.nascita is not null              and new.nascita       is distinct from old.nascita)
    or (coalesce(old.sesso,'')         <> '' and new.sesso         is distinct from old.sesso)
    or (coalesce(old.luogo_nascita,'') <> '' and new.luogo_nascita is distinct from old.luogo_nascita) then
      raise exception 'I dati anagrafici non si possono modificare: contatta la segreteria';
    end if;
    if new.email is distinct from old.email then
      raise exception 'L''email si cambia solo con la conferma via email';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists profiles_protect_data on public.profiles;
create trigger profiles_protect_data before update on public.profiles
  for each row execute function public.protect_profile();

-- Quando il cambio email viene confermato, aggiorna il profilo e il registro
create or replace function public.sync_user_email() returns trigger
language plpgsql security definer set search_path = public as
$$
begin
  if new.email is distinct from old.email then
    perform set_config('campus.sync_email', '1', true);
    update public.profiles set email = new.email where id = new.id;
    perform set_config('campus.sync_email', '0', true);
    insert into public.events (user_id, tipo, testo, actor)
    values (new.id, 'email', 'Email cambiata da ' || coalesce(old.email,'-') || ' a ' || new.email || ' (confermata)', new.id);
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_email on auth.users;
create trigger on_auth_user_email after update of email on auth.users
  for each row execute function public.sync_user_email();

-- Verifica: devono comparire i due trigger
select tgname from pg_trigger where tgname in ('profiles_protect_data', 'on_auth_user_email');

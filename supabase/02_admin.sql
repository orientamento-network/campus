-- Permette di cambiare i ruoli anche dall'editor SQL di Supabase (dove non c'è un utente collegato);
-- dal sito resta vietato a chi non è amministratore.
create or replace function public.protect_role() returns trigger
language plpgsql security definer set search_path = public as
$$
begin
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_admin() then
    raise exception 'Solo un amministratore può cambiare i ruoli';
  end if;
  new.updated_at := now();
  return new;
end $$;

-- Assegna il ruolo di amministratore.
update public.profiles set role = 'admin' where email = 'bettobruno00@gmail.com';

-- Controllo: deve comparire una riga con role = admin.
select email, nome, cognome, role from public.profiles where email = 'bettobruno00@gmail.com';

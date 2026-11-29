-- Assegna il ruolo di amministratore (da eseguire dopo la registrazione sul sito).
update public.profiles set role = 'admin' where email = 'bettobruno00@gmail.com';

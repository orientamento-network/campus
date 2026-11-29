-- Campus · 09: le richieste del modulo "Scrivici" possono entrare SOLO dalla funzione "contatto"
-- (che verifica il controllo anti-bot). Eseguire DOPO aver creato la funzione e provato il modulo.
drop policy if exists ric_ins on public.richieste;
revoke insert on public.richieste from anon, authenticated;
-- Verifica: non deve comparire nessuna regola di inserimento
select policyname, cmd from pg_policies where tablename = 'richieste';

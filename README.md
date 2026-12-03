# Campus

Piattaforma di formazione su salute e sicurezza sul lavoro di **Orientamento Group s.r.l.**

## Contenuto dell'archivio

- `prototipo/` – prototipo funzionante (grafica, pagine pubbliche, area riservata, gestione corsi, iscritti, tracciamento, controllo presenza). È il riferimento per la versione definitiva. Aperto fuori da Claude funziona in modalità anteprima: i dati non vengono salvati.

## Versione definitiva (in preparazione)

| Componente | Servizio |
|---|---|
| Account, database, permessi | Supabase (regione UE – Francoforte) |
| Video dei corsi | Bunny Stream (funzione `video`, link di visione firmati; lettore hls.js 1.7.4, caricamento tus-js-client 4.3.1) |
| Pubblicazione del sito | Netlify, con dominio dello studio |

Funzioni da portare in produzione: registrazione con conferma email e recupero password, ruoli (studente, tutor, amministratore), tracciamento registrato lato server, conservazione decennale del fascicolo, report di tracciamento PDF/CSV.

## Configurazione

- Supabase: progetto `campus`, URL `https://rzozvqtdpthptxeahucd.supabase.co` (chiave pubblica nel codice del sito).
- `supabase/01_schema.sql` – tabelle, regole di accesso e registro eventi non modificabile. Da eseguire una volta nell'editor SQL.
- `supabase/03_video.sql` – spazio per i video dei corsi (max 50 MB a file).
- `supabase/04_permessi.sql` – permessi di base sulle tabelle.
- `supabase/05_nascita.sql` – sesso e luogo di nascita nel profilo.
- `supabase/06_blocco_anagrafica.sql` – dati anagrafici bloccati dopo la registrazione, email sincronizzata dopo la conferma.
- `supabase/07_categorie.sql` – categorie dei corsi gestite dall'amministratore.
- `site/fonts/` e `site/lib/` – caratteri e librerie (Supabase, jsPDF) ospitati sul sito: nessuna richiesta a servizi di terze parti.
- `supabase/08_richieste.sql` – richieste del modulo "Scrivici", visibili in Gestione corsi → Richieste.
- `supabase/functions/contatto/` – funzione che verifica il captcha (Cloudflare Turnstile) e salva le richieste.
- `supabase/09_richieste_solo_funzione.sql` – dopo aver attivato la funzione, blocca gli inserimenti diretti.
- `supabase/functions/iscrizione/` e `supabase/10_iscrizioni_email.sql` – email di iscrizione al corso (alla persona e, se si iscrive da sola, a campus@).
- `supabase/11_pec.sql` e `supabase/functions/pec/` – comunicazioni PEC all'ASP (corsi e-learning dell'Accordo): edizioni trimestrali, bozze, invio, controllo serale.
- `site/tpl/` – modelli AC1 (PDF) e verbale delle verifiche finali (Word) compilati in automatico.
- `supabase/email/` – modelli email in italiano da incollare in Supabase.
- `supabase/02_admin.sql` – assegna il ruolo di amministratore. Da eseguire dopo la prima registrazione.

## Sito

- `site/` – il sito pubblicato (Netlify, configurato da `netlify.toml`).

### Gru 3D della home
`site/lib/crane3d.js` è generato da `tools/crane3d.js` (three.js 0.170) con:
`esbuild tools/crane3d.js --bundle --minify --format=iife --outfile=site/lib/crane3d.js`
Viene caricato solo nella home, su schermi ≥ 700 px con WebGL e senza "riduci movimento"; altrimenti resta la gru disegnata in SVG.

## Video su Bunny Stream

- Funzione `supabase/functions/video` (Verify JWT disattivato). Segreti: `BUNNY_LIBRARY_ID`, `BUNNY_API_KEY`, `BUNNY_CDN_HOST`, `BUNNY_TOKEN_KEY` (CDN token authentication della libreria).
- Il caricamento va direttamente dal browser a Bunny (TUS) con una firma valida 24 ore creata dalla funzione: le chiavi non arrivano mai nel browser.
- Nei corsi la lezione salva `bunny:<guid>`; la funzione dà il link firmato solo a chi è iscritto al corso (o agli amministratori), valido 6 ore.
- Se la funzione non è configurata si torna allo spazio file di Supabase (max 50 MB a file).

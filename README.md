# Campus

Piattaforma di formazione su salute e sicurezza sul lavoro di **Orientamento Network s.r.l.**

## Contenuto dell'archivio

- `prototipo/` – prototipo funzionante (grafica, pagine pubbliche, area riservata, gestione corsi, iscritti, tracciamento, controllo presenza). È il riferimento per la versione definitiva. Aperto fuori da Claude funziona in modalità anteprima: i dati non vengono salvati.

## Versione definitiva (in preparazione)

| Componente | Servizio |
|---|---|
| Account, database, permessi | Supabase (regione UE – Francoforte) |
| Video dei corsi | Servizio di streaming (Bunny Stream o Vimeo) |
| Pubblicazione del sito | Netlify, con dominio dello studio |

Funzioni da portare in produzione: registrazione con conferma email e recupero password, ruoli (studente, tutor, amministratore), tracciamento registrato lato server, conservazione decennale del fascicolo, report di tracciamento PDF/CSV.

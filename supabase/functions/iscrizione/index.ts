// Campus · funzione "iscrizione"
// Email legate a un'iscrizione, chiamata dal sito:
//  tipo "iscrizione" (predefinito): email alla persona e, se si è iscritta da sola, avviso a campus@
//  tipo "completato": corso completato (test superato): email alla persona con il link all'attestato e avviso a campus@
// Ogni email parte una sola volta (colonne enrollments.notificata_at e completato_notificato_at).
// Segreti richiesti: GMAIL_USER, GMAIL_APP_PASSWORD. "Verify JWT" va disattivato:
// la funzione controlla da sola chi la chiama.
import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

const SITO = "https://campus-orientamento.netlify.app";
const LOGO = SITO + "/logo-campus.png";
const SEGRETERIA = "campus@orientamento-group.com";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (x: unknown) =>
  String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const dataIt = (d: Date) => d.toLocaleDateString("it-IT", { day: "2-digit", month: "long", year: "numeric", timeZone: "Europe/Rome" });

// Stessa grafica delle email di accesso
const F = "font-family:Helvetica,Arial,sans-serif";
function layout(titolo: string, corpo: string) {
  return `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f1ede6"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1ede6"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 8px 20px"><img src="${LOGO}" width="150" height="54" alt="Campus" style="display:block;border:0"></td></tr>
<tr><td style="background:#ffffff;border:1px solid #e7e1d6;border-radius:22px;padding:34px 32px">
<div style="width:44px;height:4px;background:#c42424;border-radius:4px;margin-bottom:22px"></div>
<h1 style="margin:0 0 14px;${F};font-size:22px;line-height:1.3;color:#1b1b1b">${titolo}</h1>${corpo}</td></tr>
<tr><td style="padding:22px 8px 0;${F};font-size:12px;line-height:1.7;color:#8a8a8a"><strong style="color:#5a5a5a">Orientamento Network s.r.l.</strong> · Piazza XXV Aprile 7, 98057 Milazzo (ME) · Tel. 090 9392041<br>Formazione accreditata con Orientamento Group s.r.l. · <a href="${SITO}" style="color:#c42424">${SITO.replace("https://", "")}</a></td></tr>
</table></td></tr></table></body></html>`;
}
const btn = (url: string, txt: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 0"><tr><td style="background:#c42424;border-radius:999px"><a href="${url}" style="display:inline-block;padding:13px 28px;${F};font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none">${txt}</a></td></tr></table>`;


Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  try {
    const { user_id, course_id, tipo, prossima, avvisa, rinnovo } = await req.json();
    if (typeof user_id !== "string" || typeof course_id !== "string") return json({ error: "dati" }, 400);
    let key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!key) { try { key = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? ""; } catch (_) { /* */ } }
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, key, { auth: { persistSession: false } });

    // Chi sta chiamando? Deve essere la persona iscritta o un amministratore
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await sb.auth.getUser(token);
    const caller = u?.user?.id;
    if (!caller) return json({ error: "accesso" }, 401);
    if (caller !== user_id) {
      const { data: me } = await sb.from("profiles").select("role").eq("id", caller).maybeSingle();
      if (me?.role !== "admin") return json({ error: "permesso" }, 403);
    }

    const { data: en } = await sb.from("enrollments").select("enrolled_at, enrolled_by, modalita, notificata_at, completato_notificato_at, quiz, progress, edizione_id, attempts").eq("user_id", user_id).eq("course_id", course_id).maybeSingle();
    if (!en) return json({ error: "iscrizione non trovata" }, 404);

    // Esito di un tentativo del test finale non superato (3 tentativi in tutto)
    if (tipo === "tentativo") {
      const att = (Array.isArray(en.attempts) ? en.attempts : []) as { ok?: unknown; corr?: number; tot?: number; at?: number }[];
      const ul = att[att.length - 1];
      if (!ul || ul.ok) return json({ ok: true, gia: true });
      const usati = Number((en.progress as { tent?: number })?.tent || 0), rimasti = Math.max(0, 3 - usati);
      const { data: pr } = await sb.from("profiles").select("nome, cognome, email, azienda").eq("id", user_id).maybeSingle();
      const { data: co } = await sb.from("courses").select("titolo, data").eq("id", course_id).maybeSingle();
      const user = Deno.env.get("GMAIL_USER"), pass = Deno.env.get("GMAIL_APP_PASSWORD");
      if (!pr?.email || !co || !user || !pass) return json({ error: "dati mancanti" }, 500);
      const titolo = (co.titolo || (co.data as Record<string, unknown>)?.t || "Corso") as string;
      const punti = ul.tot ? `${ul.corr}/${ul.tot} risposte corrette (ne servivano ${Math.ceil(ul.tot * 0.7)})` : "";
      const tx = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass: pass.replace(/\s/g, "") } });
      const from = `"Campus · Orientamento" <${user}>`, Pp = (t: string) => `<p style="margin:12px 0 0;${F};font-size:15px;line-height:1.6;color:#3a3a3a">${t}</p>`;
      if (rimasti > 0) {
        await tx.sendMail({
          from, to: pr.email, replyTo: SEGRETERIA,
          subject: `Test non superato: ${rimasti === 1 ? "ti resta 1 tentativo" : `ti restano ${rimasti} tentativi`} · ${titolo}`,
          html: layout(`Ciao ${esc(pr.nome || "")}, il test non è andato`,
            `<p style="margin:0;${F};font-size:18px;line-height:1.4;color:#1b1b1b"><b>${esc(titolo)}</b></p>` +
            Pp(`Tentativo ${usati} di 3: ${esc(punti)}.`) +
            (rimasti === 1
              ? `<p style="margin:16px 0 0;padding:12px 16px;border-radius:12px;background:#c42424;${F};font-size:15px;line-height:1.5;color:#ffffff"><b>Attenzione: ti resta un solo tentativo.</b> Se non superi il prossimo test il corso non sarà superato e dovrai iscriverti di nuovo.</p>`
              : Pp(`Hai ancora <b>${rimasti} tentativi</b>. Le domande cambiano a ogni tentativo: ti consigliamo di ripassare le lezioni prima di riprovare.`)) +
            btn(`${SITO}/#test-${encodeURIComponent(course_id)}`, "Riprova il test")),
        });
      } else {
        const nome = [pr.nome, pr.cognome].filter(Boolean).join(" ");
        await tx.sendMail({
          from, to: pr.email, replyTo: SEGRETERIA,
          subject: `Corso non superato · ${titolo}`,
          html: layout(`Ciao ${esc(pr.nome || "")}, il corso non è stato superato`,
            `<p style="margin:0;${F};font-size:18px;line-height:1.4;color:#1b1b1b"><b>${esc(titolo)}</b></p>` +
            Pp(`Anche il terzo tentativo del test finale non è stato superato (${esc(punti)}), quindi il corso risulta non superato.`) +
            Pp("Puoi iscriverti di nuovo e ripetere il corso dall'inizio dalla tua area riservata. Per qualsiasi dubbio rispondi a questa email o chiamaci al 090 9392041.") +
            btn(`${SITO}/#corsi`, "Vai ai miei corsi")),
        });
        await tx.sendMail({
          from, to: SEGRETERIA, replyTo: pr.email,
          subject: `Corso non superato: ${nome} · ${titolo}`,
          html: layout("Corso non superato (3 tentativi)", Pp(`${esc(nome)} (${esc(pr.email)}${pr.azienda ? ", " + esc(pr.azienda) : ""}) non ha superato il test finale di <b>${esc(titolo)}</b> nei 3 tentativi. Ultimo esito: ${esc(punti)}.`) + btn(`${SITO}/#utenti`, "Apri gli iscritti in Campus")),
        });
      }
      return json({ ok: true });
    }

    // Nuova iscrizione dopo il corso non superato: riparte da zero (nuova edizione, nuove email e comunicazioni)
    if (rinnovo) {
      const ora = new Date().toISOString();
      await sb.from("enrollments").update({ edizione_id: null, notificata_at: null, completato_notificato_at: null, pec_iscritti_id: null, enrolled_at: ora }).eq("user_id", user_id).eq("course_id", course_id);
      await sb.from("enrollments").update({ avviso_inizio: false, avviso_inizio_at: null }).eq("user_id", user_id).eq("course_id", course_id);
      Object.assign(en, { edizione_id: null, notificata_at: null, completato_notificato_at: null, enrolled_at: ora });
    }
    // Corsi e-learning dell'Accordo: assegna l'edizione trimestrale (quella in corso se già comunicata all'ASP, altrimenti la successiva)
    let disponibile = "", fineEd = "", edCod = "";
    if (en.edizione_id) {
      const { data: e0 } = await sb.from("edizioni").select("inizio, fine, codice").eq("id", en.edizione_id).maybeSingle();
      if (e0) { fineEd = e0.fine; edCod = e0.codice || ""; const oggi0 = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" }); if (e0.inizio > oggi0) disponibile = e0.inizio; }
    }
    if (!en.edizione_id && tipo !== "completato") {
      const { data: c0 } = await sb.from("courses").select("id, data").eq("id", course_id).maybeSingle();
      const cd = (c0?.data ?? {}) as Record<string, unknown>;
      if (String(cd.ob) === "1" && String(cd.asr) === "1" && (en.modalita || "E-learning") === "E-learning") {
        const oggi = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
        const a = +oggi.slice(0, 4), q = Math.floor((+oggi.slice(5, 7) - 1) / 3) + 1, n = q === 4 ? { a: a + 1, q: 1 } : { a, q: q + 1 };
        const pad = (x: number) => String(x).padStart(2, "0"), sg = String((cd.asp as Record<string, unknown>)?.sigla || course_id).toUpperCase();
        const riga = (aa: number, qq: number) => ({ id: `${course_id}-${aa}-T${qq}`, course_id, anno: aa, trimestre: qq, inizio: `${aa}-${pad(qq * 3 - 2)}-01`, fine: new Date(Date.UTC(aa, qq * 3, 0)).toISOString().slice(0, 10), codice: `${sg}-${aa}-T${qq}` });
        await sb.from("edizioni").upsert([riga(a, q), riga(n.a, n.q)], { onConflict: "id", ignoreDuplicates: true });
        const { data: cur } = await sb.from("edizioni").select("avvio_inviata_at").eq("id", `${course_id}-${a}-T${q}`).maybeSingle();
        // Edizione in corso solo se già comunicata all'ASP e se la persona non ha scelto la prossima
        const inCorso = !!cur?.avvio_inviata_at && !prossima;
        const ed = inCorso ? `${course_id}-${a}-T${q}` : `${course_id}-${n.a}-T${n.q}`;
        await sb.from("enrollments").update({ edizione_id: ed }).eq("user_id", user_id).eq("course_id", course_id);
        if (avvisa && !inCorso) await sb.from("enrollments").update({ avviso_inizio: true }).eq("user_id", user_id).eq("course_id", course_id);
        if (!inCorso) disponibile = riga(n.a, n.q).inizio;
        fineEd = inCorso ? riga(a, q).fine : riga(n.a, n.q).fine;
        edCod = inCorso ? riga(a, q).codice : riga(n.a, n.q).codice;
      }
    }
    if (tipo === "completato" ? en.completato_notificato_at || !(en.quiz && (en.quiz as { ok?: unknown }).ok) : en.notificata_at) return json({ ok: true, gia: true });
    const { data: pr } = await sb.from("profiles").select("nome, cognome, email, azienda").eq("id", user_id).maybeSingle();
    const { data: co } = await sb.from("courses").select("titolo, data").eq("id", course_id).maybeSingle();
    if (!pr?.email || !co) return json({ error: "dati mancanti" }, 404);

    const d = (co.data ?? {}) as Record<string, unknown>;
    const titolo = (co.titolo || d.t || "Corso") as string;
    let gg = parseInt(String(d.scad ?? ""), 10) > 0 ? parseInt(String(d.scad), 10) : 90;
    let scad = new Date((disponibile ? Date.parse(disponibile + "T00:00:00Z") : new Date(en.enrolled_at).getTime()) + gg * 864e5);
    // Corsi dell'Accordo: si completa entro la fine dell'edizione (fine trimestre)
    if (fineEd) {
      scad = new Date(fineEd + "T12:00:00Z");
      const da = disponibile ? Date.parse(disponibile + "T00:00:00Z") : Date.now();
      gg = Math.max(1, Math.ceil((Date.parse(fineEd + "T23:59:59Z") - da) / 864e5));
    }
    const durata = (d.hl || (d.h ? d.h + " ore" : "")) as string;
    const elearning = (en.modalita || "E-learning") === "E-learning";
    const nome = [pr.nome, pr.cognome].filter(Boolean).join(" ");

    const user = Deno.env.get("GMAIL_USER"), pass = Deno.env.get("GMAIL_APP_PASSWORD");
    if (!user || !pass) return json({ error: "email non configurate" }, 500);
    const tx = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass: pass.replace(/\s/g, "") } });
    const from = `"Campus · Orientamento" <${user}>`;
    const P = (t: string) => `<p style="margin:12px 0 0;${F};font-size:15px;line-height:1.6;color:#3a3a3a">${t}</p>`;
    const riga = (k: string, v: string) => v ? `<tr><td style="padding:7px 12px 7px 0;color:#8a8a8a;width:150px;border-top:1px solid #eee8df">${k}</td><td style="padding:7px 0;color:#1b1b1b;border-top:1px solid #eee8df">${esc(v)}</td></tr>` : "";

    if (tipo === "completato") {
      const q = en.quiz as { score?: number; at?: number };
      const quando = new Date(q.at || Date.now());
      const lez = ((en.progress as { lez?: Record<string, { sec?: number }> })?.lez) ?? {};
      const sec = Object.values(lez).reduce((a, l) => a + (l?.sec || 0), 0);
      const ore = sec ? `${Math.floor(sec / 3600)} h ${Math.round((sec % 3600) / 60)} min` : "";
      const punti = typeof q.score === "number" ? Math.round(q.score * 100) + "%" : "";
      await tx.sendMail({
        from, to: pr.email, replyTo: SEGRETERIA,
        subject: `Hai completato il corso ${titolo} · Campus`,
        html: layout(`Complimenti ${esc(pr.nome || "")}, hai completato il corso`,
          `<p style="margin:0;${F};font-size:18px;line-height:1.4;color:#1b1b1b"><b>${esc(titolo)}</b></p>` +
          `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:16px 0 0;${F};font-size:14px;line-height:1.5">` +
          riga("Completato il", dataIt(quando)) + riga("Test finale", punti ? "superato con il " + punti : "superato") + riga("Tempo registrato", ore) + `</table>` +
          P("Il tuo attestato è pronto: puoi scaricarlo quando vuoi dalla tua area riservata, dove resta sempre disponibile.") +
          btn(`${SITO}/#attestato-${encodeURIComponent(course_id)}`, "Scarica l'attestato") +
          `<p style="margin:22px 0 0;padding-top:16px;border-top:1px solid #eee8df;${F};font-size:13px;line-height:1.6;color:#6b6b6b">Ti avviseremo prima della scadenza dell'eventuale aggiornamento. Per domande puoi rispondere a questa email o chiamare il 090 9392041.</p>`),
      });
      await tx.sendMail({
        from, to: SEGRETERIA, replyTo: pr.email,
        subject: `Corso completato: ${nome} · ${titolo}${punti ? " · " + punti : ""}`,
        html: layout("Corso completato",
          `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:6px 0 0;${F};font-size:14px;line-height:1.5">` +
          riga("Persona", nome) + riga("Email", pr.email) + riga("Azienda", pr.azienda || "") + riga("Corso", titolo) +
          riga("Completato il", dataIt(quando)) + riga("Test finale", punti) + riga("Tempo registrato", ore) + `</table>` +
          btn(`${SITO}/#utenti`, "Apri gli iscritti in Campus")),
      });
      await sb.from("enrollments").update({ completato_notificato_at: new Date().toISOString() }).eq("user_id", user_id).eq("course_id", course_id);
      return json({ ok: true });
    }

    // 1. Email alla persona iscritta
    await tx.sendMail({
      from, to: pr.email, replyTo: SEGRETERIA,
      subject: disponibile ? `Sei iscritto al corso ${titolo} (dal ${dataIt(new Date(disponibile + "T12:00:00Z"))}) · Campus` : `Sei iscritto al corso ${titolo} · Campus`,
      html: layout(`Ciao ${esc(pr.nome || "")}, sei iscritto al corso`,
        `<p style="margin:0;${F};font-size:18px;line-height:1.4;color:#1b1b1b"><b>${esc(titolo)}</b></p>` +
        `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:16px 0 0;${F};font-size:14px;line-height:1.5">` +
        riga("Modalità", en.modalita || "E-learning") + riga("Durata", durata) + (edCod ? riga("Edizione", edCod) : "") + (disponibile ? riga("Disponibile dal", dataIt(new Date(disponibile + "T12:00:00Z"))) : "") + riga("Da completare entro", dataIt(scad) + ` (${gg} giorni)`) + `</table>` +
        (disponibile
          ? `<p style="margin:18px 0 0;padding:14px 16px;border-radius:12px;background:#f6f3ee;border:1px solid #eee8df;${F};font-size:15px;line-height:1.55;color:#1b1b1b">Il corso si apre il <b>${dataIt(new Date(disponibile + "T12:00:00Z"))}</b>: fino a quel giorno lo vedi tra i tuoi corsi ma le lezioni restano chiuse. ` +
            (avvisa ? "<b>Ti avvisiamo noi con un'email quando sarà disponibile.</b>" : "Quel giorno si sbloccherà da solo nella tua area riservata.") + `</p>` +
            (elearning ? P("Come funzionerà: guarderai i video nell'ordine previsto, risponderai alle domande di verifica e al termine sosterrai il test finale (30 domande, 3 tentativi); superato il test scarichi l'attestato.") : "")
          : (elearning ? P("Come funziona: guarda i video nell'ordine previsto (non è possibile saltare in avanti), rispondi alle domande di verifica e, se richiesto, conferma di essere presente quando compare l'avviso. Al termine si sblocca il test finale e, superato il test, scarichi l'attestato.") : "") +
            btn(`${SITO}/#corso-${encodeURIComponent(course_id)}`, elearning ? "Inizia il corso" : "Vedi il corso")) +
        `<p style="margin:22px 0 0;padding-top:16px;border-top:1px solid #eee8df;${F};font-size:13px;line-height:1.6;color:#6b6b6b">Per domande puoi rispondere a questa email o chiamare il 090 9392041.</p>`),
    });
    // 2. Avviso alla segreteria se la persona si è iscritta da sola
    if (!en.enrolled_by || en.enrolled_by === user_id) {
      await tx.sendMail({
        from, to: SEGRETERIA, replyTo: pr.email,
        subject: `Nuova iscrizione${disponibile ? " (edizione futura)" : ""}: ${nome} · ${titolo}`,
        html: layout(disponibile ? "Nuova iscrizione a un'edizione futura" : "Nuova iscrizione a un corso",
          `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:6px 0 0;${F};font-size:14px;line-height:1.5">` +
          riga("Persona", nome) + riga("Email", pr.email) + riga("Azienda", pr.azienda || "") + riga("Corso", titolo) + riga("Modalità", en.modalita || "") + (edCod ? riga("Edizione", edCod) : "") + (disponibile ? riga("Inizia il", dataIt(new Date(disponibile + "T12:00:00Z"))) + riga("Avviso email all'inizio", avvisa ? "sì" : "no") : "") + riga("Da completare entro", dataIt(scad)) + (rinnovo ? riga("Nota", "nuova iscrizione dopo corso non superato") : "") + `</table>` +
          btn(`${SITO}/#admin-${encodeURIComponent(course_id)}`, "Apri il corso in Campus")),
      });
    }
    await sb.from("enrollments").update({ notificata_at: new Date().toISOString() }).eq("user_id", user_id).eq("course_id", course_id);
    return json({ ok: true });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});

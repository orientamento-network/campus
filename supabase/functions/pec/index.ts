// Campus · funzione "pec"
// Comunicazioni all'ASP per i corsi e-learning dell'Accordo Stato-Regioni.
//  azione "cron"  (ogni sera, chiamata dal database): prepara le bozze dovute e manda il promemoria a campus@
//      - avvio:    20 giorni prima dell'inizio di ogni trimestre
//      - iscritti: riepilogo degli iscritti non ancora comunicati (se ce ne sono)
//      - fine:     il giorno dopo la fine del trimestre
//  azione "prova" (dall'amministratore): manda una PEC di esempio solo a indirizzi dello studio, senza registrare nulla
//  azione "invia" (dall'amministratore, dalla pagina Gestione PEC): invia una bozza tramite la PEC dello studio
// Segreti richiesti: PEC_USER (nome utente), PEC_PASSWORD, PEC_HOST (es. sendm.cert.legalmail.it; predefinito smtps.pec.aruba.it),
//                    PEC_FROM (indirizzo PEC mittente, se diverso dal nome utente come in Legalmail),
//                    GMAIL_USER, GMAIL_APP_PASSWORD (per il promemoria).
// "Verify JWT" va disattivato: la funzione controlla da sola chi la chiama.
import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

const SITO = "https://campus-orientamento.netlify.app";
const SEGRETERIA = "campus@orientamento-group.com";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (x: unknown) =>
  String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

// ---------- date e trimestri (ora italiana) ----------
const oggi = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" }); // AAAA-MM-GG
const pad = (n: number) => String(n).padStart(2, "0");
const trimDi = (d: string) => ({ anno: +d.slice(0, 4), q: Math.floor((+d.slice(5, 7) - 1) / 3) + 1 });
const inizioQ = (a: number, q: number) => `${a}-${pad(q * 3 - 2)}-01`;
const fineQ = (a: number, q: number) => new Date(Date.UTC(a, q * 3, 0)).toISOString().slice(0, 10);
const succ = (a: number, q: number) => (q === 4 ? { anno: a + 1, q: 1 } : { anno: a, q: q + 1 });
const prec = (a: number, q: number) => (q === 1 ? { anno: a - 1, q: 4 } : { anno: a, q: q - 1 });
const piuGiorni = (d: string, n: number) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const dataIt = (d: string) => d.split("-").reverse().join("/");

type Corso = { id: string; titolo: string; stato: string; data: Record<string, unknown> };
const isAsr = (c: Corso) => String(c.data?.ob) === "1" && String(c.data?.asr) === "1" &&
  (!Array.isArray(c.data?.mod) || (c.data.mod as string[]).includes("E-learning"));
const edId = (cid: string, a: number, q: number) => `${cid}-${a}-T${q}`;
const sigla = (c: Corso) => String((c.data?.asp as Record<string, unknown>)?.sigla || c.id).toUpperCase();

function admin() {
  let key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!key) { try { key = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? ""; } catch (_) { /* */ } }
  return createClient(Deno.env.get("SUPABASE_URL")!, key, { auth: { persistSession: false } });
}

async function assicuraEdizioni(sb: ReturnType<typeof admin>, c: Corso, d: string) {
  const t = trimDi(d), n = succ(t.anno, t.q);
  const righe = [t, n].map(({ anno, q }) => ({
    id: edId(c.id, anno, q), course_id: c.id, anno, trimestre: q,
    inizio: inizioQ(anno, q), fine: fineQ(anno, q), codice: `${sigla(c)}-${anno}-T${q}`,
  }));
  await sb.from("edizioni").upsert(righe, { onConflict: "id", ignoreDuplicates: true });
}

async function cron(sb: ReturnType<typeof admin>, avvisa = true) {
  const d = oggi();
  const { data: cs } = await sb.from("courses").select("id, titolo, stato, data").eq("stato", "pubblicato");
  const asr = ((cs ?? []) as Corso[]).filter(isAsr);
  const fatto: string[] = [];
  for (const c of asr) await assicuraEdizioni(sb, c, d);
  const ids = asr.map((c) => c.id);
  const { data: pecs } = await sb.from("pec").select("id, tipo, course_id, edizione_id, periodo, stato");
  const esiste = (tipo: string, cid: string, rif: string) =>
    (pecs ?? []).some((p) => p.tipo === tipo && p.course_id === cid && (p.edizione_id === rif || p.periodo === rif) && p.stato !== "annullata");

  // Avvio: 20 giorni prima dell'inizio, solo per edizioni non ancora iniziate
  if (ids.length) {
    const { data: eds } = await sb.from("edizioni").select("*").in("course_id", ids).is("avvio_inviata_at", null);
    for (const e of eds ?? []) {
      const lim = piuGiorni(e.inizio, -20);
      if (d >= lim && d < e.inizio && !esiste("avvio", e.course_id, e.id)) {
        await sb.from("pec").insert({ tipo: "avvio", course_id: e.course_id, edizione_id: e.id, periodo: `${e.anno}-T${e.trimestre}`, scadenza: lim });
        fatto.push(`avvio ${e.id}`);
      }
    }
  }
  // Iscritti non ancora comunicati
  let attesa: { user_id: string; course_id: string }[] = [];
  if (ids.length) {
    // Solo iscritti di edizioni il cui avvio è già stato comunicato: chi si iscrive alla prossima entra nella prima PEC dopo l'avvio
    const { data: en } = await sb.from("enrollments").select("user_id, course_id, edizione_id").in("course_id", ids).is("pec_iscritti_id", null).not("edizione_id", "is", null);
    const { data: av } = await sb.from("edizioni").select("id").in("course_id", ids).not("avvio_inviata_at", "is", null);
    const ok = new Set((av ?? []).map((e) => e.id));
    // Gli amministratori (iscrizioni di prova) non vengono mai comunicati all'ASP
    const { data: adm } = await sb.from("profiles").select("id").eq("role", "admin");
    const no = new Set((adm ?? []).map((x) => x.id));
    attesa = (en ?? []).filter((x) => ok.has(x.edizione_id) && !no.has(x.user_id)).map(({ user_id, course_id }) => ({ user_id, course_id }));
  }
  const aperta = (pecs ?? []).find((p) => p.tipo === "iscritti" && (p.stato === "bozza" || p.stato === "errore"));
  if (attesa.length) {
    if (aperta) await sb.from("pec").update({ iscritti: attesa, periodo: d, scadenza: d }).eq("id", aperta.id);
    else { await sb.from("pec").insert({ tipo: "iscritti", periodo: d, scadenza: d, iscritti: attesa }); fatto.push("iscritti"); }
  }
  // Fine trimestre: il giorno dopo la fine del trimestre precedente
  if (ids.length) {
    const t = trimDi(d), p = prec(t.anno, t.q), rif = `${p.anno}-T${p.q}`;
    const { data: en } = await sb.from("enrollments").select("course_id, quiz").in("course_id", ids);
    const da = Date.parse(inizioQ(p.anno, p.q) + "T00:00:00+01:00"), a = Date.parse(piuGiorni(fineQ(p.anno, p.q), 1) + "T00:00:00+01:00");
    for (const c of asr) {
      const { data: ed } = await sb.from("edizioni").select("avvio_inviata_at").eq("id", edId(c.id, p.anno, p.q)).maybeSingle();
      const finiti = (en ?? []).filter((x) => x.course_id === c.id && x.quiz?.ok && x.quiz?.at >= da && x.quiz?.at < a).length;
      if ((ed?.avvio_inviata_at || finiti) && !esiste("fine", c.id, rif)) {
        await sb.from("pec").insert({ tipo: "fine", course_id: c.id, edizione_id: ed ? edId(c.id, p.anno, p.q) : null, periodo: rif, scadenza: piuGiorni(fineQ(p.anno, p.q), 30) });
        fatto.push(`fine ${c.id} ${rif}`);
      }
    }
  }
  // Avviso alle persone che hanno chiesto un'email quando la loro edizione diventa disponibile
  if (avvisa && ids.length) {
    const { data: ea } = await sb.from("enrollments").select("user_id, course_id, edizione_id").in("course_id", ids).eq("avviso_inizio", true).is("avviso_inizio_at", null);
    const user = Deno.env.get("GMAIL_USER"), pass = Deno.env.get("GMAIL_APP_PASSWORD");
    if (ea?.length && user && pass) {
      const tx = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass: pass.replace(/\s/g, "") } });
      for (const x of ea) {
        const { data: e } = await sb.from("edizioni").select("inizio, fine").eq("id", x.edizione_id).maybeSingle();
        if (!e || e.inizio > d) continue;
        const { data: pr } = await sb.from("profiles").select("nome, email").eq("id", x.user_id).maybeSingle();
        const titolo = asr.find((c) => c.id === x.course_id)?.titolo || "";
        if (pr?.email) {
          try {
            await tx.sendMail({
              from: `"Campus · Orientamento" <${user}>`, to: pr.email, replyTo: SEGRETERIA,
              subject: `Il corso ${titolo} è disponibile · Campus`,
              html: `<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#3a3a3a;max-width:560px"><p>Ciao ${esc(pr.nome || "")},</p><p>da oggi puoi seguire il corso <b>${esc(titolo)}</b>: l'edizione a cui sei iscritto è iniziata. Hai tempo fino al <b>${dataIt(e.fine)}</b> per completarlo.</p><p style="margin-top:22px"><a href="${SITO}/#corso-${encodeURIComponent(x.course_id)}" style="display:inline-block;background:#c42424;color:#fff;text-decoration:none;font-weight:bold;padding:12px 24px;border-radius:999px">Inizia il corso</a></p><p style="font-size:13px;color:#6b6b6b">Per domande puoi rispondere a questa email o chiamare il 090 9392041.</p></div>`,
            });
          } catch (_) { continue; }
        }
        await sb.from("enrollments").update({ avviso_inizio_at: new Date().toISOString() }).eq("user_id", x.user_id).eq("course_id", x.course_id);
        fatto.push("avviso inizio " + x.user_id);
      }
    }
  }
  // Promemoria a campus@ con tutte le bozze in attesa
  const { data: bozze } = await sb.from("pec").select("id, tipo, course_id, periodo, scadenza, stato, iscritti").in("stato", ["bozza", "errore"]).order("scadenza");
  if (avvisa && bozze?.length) {
    const user = Deno.env.get("GMAIL_USER"), pass = Deno.env.get("GMAIL_APP_PASSWORD");
    if (user && pass) {
      const nome = (id: string | null) => asr.find((c) => c.id === id)?.titolo || (cs ?? []).find((c: Corso) => c.id === id)?.titolo || "";
      const TIPO: Record<string, string> = { avvio: "Comunicazione di avvio", iscritti: "Elenco nuovi iscritti", fine: "Comunicazione di fine trimestre" };
      const righe = bozze.map((b) => {
        const late = b.scadenza && b.scadenza < d;
        return `<tr><td style="padding:8px 10px 8px 0;border-top:1px solid #eee8df"><b>${TIPO[b.tipo]}</b>${b.stato === "errore" ? ' <span style="color:#c42424">(invio non riuscito)</span>' : ""}<br><span style="color:#6b6b6b">${esc(b.tipo === "iscritti" ? (b.iscritti as unknown[]).length + " iscritti da comunicare" : nome(b.course_id) + " · " + b.periodo)}</span></td><td style="padding:8px 0;border-top:1px solid #eee8df;white-space:nowrap;${late ? "color:#c42424;font-weight:bold" : ""}">${b.scadenza ? (late ? "Scaduta il " : "Entro il ") + dataIt(b.scadenza) : ""}</td></tr>`;
      }).join("");
      const tx = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass: pass.replace(/\s/g, "") } });
      await tx.sendMail({
        from: `"Campus · Orientamento" <${user}>`, to: SEGRETERIA,
        subject: `PEC da inviare all'ASP: ${bozze.length} in attesa · Campus`,
        html: `<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;color:#3a3a3a;max-width:560px"><p>Ci sono comunicazioni PEC pronte da controllare e inviare all'ASP di Messina:</p><table cellpadding="0" cellspacing="0" width="100%" style="font-size:14px">${righe}</table><p style="margin-top:22px"><a href="${SITO}/#pec" style="display:inline-block;background:#c42424;color:#fff;text-decoration:none;font-weight:bold;padding:12px 24px;border-radius:999px">Apri Gestione PEC</a></p><p style="font-size:12px;color:#8a8a8a">Questo promemoria arriva ogni sera finché ci sono PEC da inviare.</p></div>`,
      });
      fatto.push(`promemoria (${bozze.length})`);
    }
  }
  return fatto;
}

async function invia(sb: ReturnType<typeof admin>, b: Record<string, unknown>, uid: string) {
  const id = Number(b.id);
  const { data: p } = await sb.from("pec").select("*").eq("id", id).maybeSingle();
  if (!p) throw new Error("PEC non trovata");
  if (p.stato === "inviata") throw new Error("Questa PEC è già stata inviata");
  const user = Deno.env.get("PEC_USER"), pass = Deno.env.get("PEC_PASSWORD");
  if (!user || !pass) throw new Error("PEC non configurata: mancano PEC_USER o PEC_PASSWORD nei Secrets");
  const allegati = (Array.isArray(b.allegati) ? b.allegati : []) as { name: string; path: string }[];
  const files = [];
  for (const a of allegati) {
    const { data, error } = await sb.storage.from("pec").download(a.path);
    if (error || !data) throw new Error("Allegato non trovato: " + a.name);
    files.push({ filename: a.name, content: new Uint8Array(await data.arrayBuffer()) });
  }
  const to = String(b.destinatari || "").split(/[;,]/).map((x) => x.trim()).filter(Boolean);
  const cc = String(b.cc || "").split(/[;,]/).map((x) => x.trim()).filter(Boolean);
  if (!to.length) throw new Error("Manca il destinatario");
  const tx = nodemailer.createTransport({ host: Deno.env.get("PEC_HOST") || "smtps.pec.aruba.it", port: 465, secure: true, auth: { user, pass } });
  const info = await tx.sendMail({
    from: Deno.env.get("PEC_FROM") || user, to, cc: cc.length ? cc : undefined, subject: String(b.oggetto || ""),
    text: String(b.testo || ""), html: String(b.corpo || ""), attachments: files,
  });
  const ora = new Date().toISOString();
  const iscritti = Array.isArray(b.iscritti) ? b.iscritti as { user_id: string; course_id: string }[] : p.iscritti;
  await sb.from("pec").update({
    stato: "inviata", inviata_at: ora, inviata_da: uid, errore: null, oggetto: b.oggetto, corpo: b.corpo,
    destinatari: to.join(", "), cc: cc.join(", "), allegati, iscritti,
  }).eq("id", id);
  if (p.tipo === "avvio" && p.edizione_id) await sb.from("edizioni").update({ avvio_inviata_at: ora }).eq("id", p.edizione_id);
  if (p.tipo === "fine" && p.edizione_id) await sb.from("edizioni").update({ fine_inviata_at: ora }).eq("id", p.edizione_id);
  if (p.tipo === "iscritti") for (const x of iscritti ?? []) await sb.from("enrollments").update({ pec_iscritti_id: id }).eq("user_id", x.user_id).eq("course_id", x.course_id);
  return info.messageId;
}

// Prova: stessa PEC ma solo verso indirizzi dello studio, senza toccare bozze, edizioni o iscritti
async function prova(sb: ReturnType<typeof admin>, b: Record<string, unknown>) {
  const user = Deno.env.get("PEC_USER"), pass = Deno.env.get("PEC_PASSWORD");
  if (!user || !pass) throw new Error("PEC non configurata: mancano PEC_USER o PEC_PASSWORD nei Secrets");
  const lista = (x: unknown) => String(x || "").split(/[;,]/).map((y) => y.trim().toLowerCase()).filter(Boolean);
  const { data: s } = await sb.from("impostazioni").select("valore").eq("chiave", "pec").maybeSingle();
  const vietati = new Set([...lista(s?.valore?.to), ...lista(s?.valore?.cc), "spresal@pec.asp.messina.it", "michela.miceli@asp.messina.it"]);
  const to = [...lista(b.destinatari), ...lista(b.cc)];
  if (!to.length) throw new Error("Manca il destinatario");
  if (to.some((x) => vietati.has(x) || /@([\w-]+\.)*asp\./.test(x))) throw new Error("Le prove non possono essere inviate all'ASP: usa un indirizzo vostro");
  const files = [];
  for (const a of (Array.isArray(b.allegati) ? b.allegati : []) as { name: string; path: string }[]) {
    const { data, error } = await sb.storage.from("pec").download(a.path);
    if (error || !data) throw new Error("Allegato non trovato: " + a.name);
    files.push({ filename: a.name, content: new Uint8Array(await data.arrayBuffer()) });
  }
  const tx = nodemailer.createTransport({ host: Deno.env.get("PEC_HOST") || "smtps.pec.aruba.it", port: 465, secure: true, auth: { user, pass } });
  const info = await tx.sendMail({
    from: Deno.env.get("PEC_FROM") || user, to, subject: "[PROVA] " + String(b.oggetto || ""),
    text: String(b.testo || ""), html: String(b.corpo || ""), attachments: files,
  });
  return info.messageId;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const sb = admin();
  try {
    const b = await req.json();
    if (b.azione === "cron") {
      const { data: s } = await sb.from("impostazioni").select("valore").eq("chiave", "cron").maybeSingle();
      if (!s?.valore?.segreto || req.headers.get("x-cron") !== s.valore.segreto) return json({ error: "accesso" }, 401);
      return json({ ok: true, fatto: await cron(sb) });
    }
    // Le altre azioni sono riservate all'amministratore
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await sb.auth.getUser(token);
    const uid = u?.user?.id;
    if (!uid) return json({ error: "accesso" }, 401);
    const { data: me } = await sb.from("profiles").select("role").eq("id", uid).maybeSingle();
    if (me?.role !== "admin") return json({ error: "permesso" }, 403);
    if (b.azione === "controlla") return json({ ok: true, fatto: await cron(sb, false) });
    if (b.azione === "prova") return json({ ok: true, id: await prova(sb, b) });
    if (b.azione === "invia") {
      try { return json({ ok: true, id: await invia(sb, b, uid) }); }
      catch (e) { await sb.from("pec").update({ stato: "errore", errore: String(e) }).eq("id", Number(b.id)).neq("stato", "inviata"); throw e; }
    }
    return json({ error: "azione" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});

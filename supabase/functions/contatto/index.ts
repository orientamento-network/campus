// Campus · funzione "contatto"
// 1. Riceve il modulo "Scrivici" e verifica il controllo anti-bot (Cloudflare Turnstile)
// 2. Salva la richiesta nella tabella public.richieste
// 3. Invia due email: avviso alla sede scelta e conferma al cliente (tramite Gmail, porta 465)
// Segreti richiesti (Edge Functions → Secrets):
//   TURNSTILE_SECRET    chiave segreta di Cloudflare Turnstile
//   GMAIL_USER          campus@orientamento-group.com
//   GMAIL_APP_PASSWORD  password per le app di Google di quella casella
// "Verify JWT" va disattivato per questa funzione (la chiamano anche i visitatori non registrati).
import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

const SITO = "https://campus-orientamento.netlify.app";
const LOGO = SITO + "/logo-campus.png";
const SEDI: Record<string, { email: string; nome: string; tel: string }> = {
  milazzo: { email: "campus@orientamento-group.com", nome: "Orientamento Network · Milazzo", tel: "090 9392041" },
  varese: { email: "varese@orientamento-group.com", nome: "Orientamento Varese · Somma Lombardo", tel: "345 4667201" },
};
const sedeDi = (sede: string | null) => (sede && /somma|varese/i.test(sede) ? SEDI.varese : SEDI.milazzo);

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const s = (x: unknown, n: number) => (typeof x === "string" && x.trim() ? x.trim().slice(0, n) : null);
const esc = (x: unknown) =>
  String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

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
function tabella(r: Record<string, string | null>) {
  const righe: [string, string | null][] = [
    ["Nome", r.nome], ["Azienda", r.azienda], ["Email", r.email], ["Telefono", r.telefono], ["Corso", r.corso],
    ["Sede", r.sede], ["Modalità", r.modalita], ["Partecipanti", r.partecipanti],
  ];
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:18px 0 0;${F};font-size:14px;line-height:1.5">` +
    righe.filter(([, v]) => v).map(([k, v]) =>
      `<tr><td style="padding:7px 12px 7px 0;color:#8a8a8a;width:120px;vertical-align:top;border-top:1px solid #eee8df">${k}</td><td style="padding:7px 0;color:#1b1b1b;border-top:1px solid #eee8df">${esc(v)}</td></tr>`).join("") +
    `</table>` + (r.messaggio
      ? `<div style="margin:16px 0 0;padding:14px 16px;border-radius:14px;background:#f6f3ee;${F};font-size:14px;line-height:1.6;color:#3a3a3a;white-space:pre-wrap">${esc(r.messaggio)}</div>`
      : "");
}
const btn = (url: string, txt: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 0"><tr><td style="background:#c42424;border-radius:999px"><a href="${url}" style="display:inline-block;padding:13px 28px;${F};font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none">${txt}</a></td></tr></table>`;

async function inviaEmail(r: Record<string, string | null>) {
  const user = Deno.env.get("GMAIL_USER"), pass = Deno.env.get("GMAIL_APP_PASSWORD");
  if (!user || !pass) return "email non configurate";
  const sede = sedeDi(r.sede);
  const tx = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass: pass.replace(/\s/g, "") } });
  const from = `"Campus · Orientamento" <${user}>`;
  // A. Avviso alla sede
  await tx.sendMail({
    from, to: sede.email, replyTo: r.email ?? undefined,
    subject: `Nuova richiesta: ${r.corso ?? "Richiesta generica"} · ${r.nome}${r.azienda ? " (" + r.azienda + ")" : ""}`,
    html: layout("Nuova richiesta dal sito",
      `<p style="margin:0;${F};font-size:15px;line-height:1.6;color:#3a3a3a">È arrivata una richiesta dal modulo "Scrivici". Per rispondere al cliente basta premere <b>Rispondi</b>.</p>` +
      tabella(r) + btn(SITO + "/#richieste", "Apri in Campus")),
  });
  // B. Conferma al cliente
  if (r.email) {
    await tx.sendMail({
      from, to: r.email, replyTo: sede.email,
      subject: "Abbiamo ricevuto la tua richiesta · Campus",
      html: layout(`Grazie, ${esc((r.nome ?? "").split(" ")[0])}`,
        `<p style="margin:0;${F};font-size:15px;line-height:1.6;color:#3a3a3a">Abbiamo ricevuto la tua richiesta${r.corso && r.corso !== "Richiesta generica" ? " per <b>" + esc(r.corso) + "</b>" : ""}. Ti rispondiamo entro un giorno lavorativo.</p>` +
        `<p style="margin:16px 0 0;${F};font-size:13px;color:#8a8a8a">Ecco il riepilogo di quello che ci hai scritto:</p>` + tabella(r) +
        `<p style="margin:22px 0 0;padding-top:16px;border-top:1px solid #eee8df;${F};font-size:13px;line-height:1.6;color:#6b6b6b">Per urgenze: <b>${sede.nome}</b> · Tel. ${sede.tel} · <a href="mailto:${sede.email}" style="color:#c42424">${sede.email}</a>. Puoi anche rispondere direttamente a questa email.</p>`),
    });
  }
  return "";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  try {
    const b = await req.json();
    // 1. Verifica anti-bot
    const f = new FormData();
    f.append("secret", Deno.env.get("TURNSTILE_SECRET") ?? "");
    f.append("response", typeof b.token === "string" ? b.token : "");
    const ip = (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
    if (ip) f.append("remoteip", ip);
    const v = await (await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: f })).json();
    if (!v.success) return json({ error: "captcha" }, 400);
    // 2. Salvataggio
    const row = {
      nome: s(b.nome, 120), azienda: s(b.azienda, 160), email: s(b.email, 160)?.toLowerCase() ?? null,
      telefono: s(b.telefono, 40), corso: s(b.corso, 200), partecipanti: s(b.partecipanti, 20),
      modalita: s(b.modalita, 60), sede: s(b.sede, 80), messaggio: s(b.messaggio, 4000), pagina: s(b.pagina, 300),
    };
    let key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!key) { try { key = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? ""; } catch (_) { /* nessuna chiave */ } }
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, key);
    const { error } = await sb.from("richieste").insert(row);
    if (error) return json({ error: error.message }, 400);
    // 3. Email (un problema con le email non blocca la richiesta, che è già salvata)
    let avviso = "";
    try { avviso = await inviaEmail(row); } catch (e) { avviso = String(e); console.error("email", e); }
    return json({ ok: true, email: avviso || "inviate" });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});

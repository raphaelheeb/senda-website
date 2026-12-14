// Outbound services for an order: MailerSend (emails), Google Sheets (order
// list), MailerLite (newsletter). Each function throws on failure so the
// caller can retry it later. Secrets come from Cloudflare (env), never the repo.
import { chf } from "../src/scripts/pricing.js";

/** Amounts to be paid, with centimes: 4950 -> "CHF 4’950.00". */
export const chf2 = (n) => `${chf(n)}.00`;

const TIMEOUT = 10_000;

async function call(url, init, what) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) {
    const text = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error(`${what} ${res.status} ${text}`);
  }
  return res;
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MONTHS = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  de: ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"],
};
export const monthYear = (iso, lang = "en") => { const [y, m] = iso.split("-"); return `${(MONTHS[lang] || MONTHS.en)[Number(m) - 1]} ${y}`; };

// Customer email text, per language. Placeholders in braces.
const MAIL = {
  en: {
    subject: "Your {name} order {number}",
    greeting: "Dear {first} {last}",
    intro: "Thank you for your order. We have received it as follows.",
    number: "Order number",
    code: "Article code",
    total: "Total incl. {rate}% VAT",
    deposit: "Deposit ({percent}%): {deposit}. Within two working days we confirm your order with the invoice for the deposit.",
    balance: "Balance: {balance}, invoiced before final assembly. Your bike ships within two weeks of payment.",
    full: "Amount: {total}. Within two working days we confirm your order with the invoice.",
    delivery: "Planned delivery: beginning of {date}.",
    address: "Delivery address",
    country: "Switzerland",
    countries: { CH: "Switzerland", LI: "Liechtenstein", GB: "United Kingdom" },
    uk_subject: "Your {name} UK price request {number}",
    uk_intro: "Thank you for your request. We have noted your configuration as follows.",
    uk_number: "Request number",
    uk_totalLabel: "Delivered price in GBP",
    uk_total: "on request",
    uk_pay: "Within two working days we send you your delivered price in GBP, including UK import VAT, duty and shipping.",
    uk_terms: "Your request is free and not binding; your place in the first series is noted from today.",
    refundDeposit: "Your order is binding under our order terms. If SENDA cannot deliver, or delivers substantially later than planned, you receive your deposit back in full.",
    refundFull: "Your order is binding under our order terms. If SENDA cannot deliver, or delivers substantially later than planned, you receive your payment back in full.",
    terms: "Order terms",
    termsUrl: "https://sendabikes.com/terms/",
    close: "Questions, wishes or a fitting: just reply to this email. We answer within one working day.",
    sign: "Your SENDA Team",
    r_subject: "Your {name} reservation {number}",
    r_intro: "Thank you for your reservation. We have noted it as follows.",
    r_number: "Reservation number",
    r_pay_vent: "Your reservation is free and not binding for either side. Before ordering opens, we write to you with the final details and the payment request for the deposit of {deposit} ({percent}%). You then have {days} days to order; otherwise the reservation lapses.",
    r_pay_full: "Your reservation is free and not binding for either side. Before ordering opens, we write to you with the final details and the invoice of {total}. You then have {days} days to order; otherwise the reservation lapses.",
    r_balance: "After confirmation: balance {balance}, invoiced before final assembly.",
    r_terms: "Nothing is owed until you order by paying. The introductory price shown here is guaranteed for your reservation.",
    r_termsLabel: "Reservation and order terms",
  },
  de: {
    subject: "Deine Bestellung {name} {number}",
    greeting: "Hallo {first} {last}",
    intro: "Danke für Deine Bestellung. Wir haben sie wie folgt erhalten.",
    number: "Bestellnummer",
    code: "Artikelcode",
    total: "Total inkl. {rate}% MWST",
    deposit: "Anzahlung ({percent} %): {deposit}. Innert zwei Arbeitstagen bestätigen wir Deine Bestellung mit der Rechnung für die Anzahlung.",
    balance: "Restbetrag: {balance}, in Rechnung gestellt vor der Endmontage. Dein Bike wird innert zwei Wochen nach Zahlungseingang versandt.",
    full: "Betrag: {total}. Innert zwei Arbeitstagen bestätigen wir Deine Bestellung mit der Rechnung.",
    delivery: "Geplante Lieferung: Anfang {date}.",
    address: "Lieferadresse",
    country: "Schweiz",
    countries: { CH: "Schweiz", LI: "Liechtenstein", GB: "Grossbritannien" },
    uk_subject: "Deine Preisanfrage {name} für Grossbritannien {number}",
    uk_intro: "Danke für Deine Anfrage. Wir haben Deine Konfiguration wie folgt notiert.",
    uk_number: "Anfragenummer",
    uk_totalLabel: "Lieferpreis in GBP",
    uk_total: "auf Anfrage",
    uk_pay: "Innerhalb von zwei Arbeitstagen senden wir Dir Deinen Lieferpreis in GBP, inklusive britischer Einfuhrumsatzsteuer, Zoll und Versand.",
    uk_terms: "Deine Anfrage ist kostenlos und unverbindlich; Dein Platz in der ersten Serie ist ab heute notiert.",
    refundDeposit: "Deine Bestellung ist gemäss unseren Bestellbedingungen verbindlich. Kann SENDA nicht liefern oder liefert deutlich später als geplant, erhältst Du Deine Anzahlung vollständig zurück.",
    refundFull: "Deine Bestellung ist gemäss unseren Bestellbedingungen verbindlich. Kann SENDA nicht liefern oder liefert deutlich später als geplant, erhältst Du Deine Zahlung vollständig zurück.",
    terms: "Bestellbedingungen",
    termsUrl: "https://sendabikes.com/de/terms/",
    close: "Fragen, Wünsche oder ein Fitting: antworte einfach auf diese E-Mail. Wir antworten innert eines Arbeitstags.",
    sign: "Dein SENDA Team",
    r_subject: "Deine Reservation {name} {number}",
    r_intro: "Danke für Deine Reservation. Wir haben sie wie folgt notiert.",
    r_number: "Reservationsnummer",
    r_pay_vent: "Deine Reservation ist kostenlos und für beide Seiten unverbindlich. Bevor die Bestellung öffnet, melden wir uns mit allen Details und der Zahlungsaufforderung für die Anzahlung von {deposit} ({percent} %). Danach hast Du {days} Tage Zeit zu bestellen; sonst verfällt die Reservation.",
    r_pay_full: "Deine Reservation ist kostenlos und für beide Seiten unverbindlich. Bevor die Bestellung öffnet, melden wir uns mit allen Details und der Rechnung über {total}. Danach hast Du {days} Tage Zeit zu bestellen; sonst verfällt die Reservation.",
    r_balance: "Nach der Bestätigung: Restbetrag {balance}, in Rechnung gestellt vor der Endmontage.",
    r_terms: "Du schuldest nichts, bis Du mit Deiner Zahlung bestellst. Der hier gezeigte Einführungspreis ist für Deine Reservation garantiert.",
    r_termsLabel: "Reservations- und Bestellbedingungen",
  },
};
const fill = (str, vars) => str.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");

/** Content of the customer confirmation, as text blocks shared by the text and HTML versions. */
export function customerMailContent(order, cfg) {
  const lang = order.lang === "de" ? "de" : "en";
  const w = MAIL[lang];
  const p = order.price;
  const c = order.customer;
  const name = order.product === "vent" ? cfg.vent.name : cfg.momentum.name;
  const res = order.type === "reservation";
  const days = (cfg.reserve && cfg.reserve.window) || 14;
  const pay = res
    ? (p.payment === "deposit"
      ? [fill(w.r_pay_vent, { deposit: chf2(p.deposit), percent: p.depositPercent, days }), fill(w.r_balance, { balance: chf2(p.balance) })]
      : [fill(w.r_pay_full, { total: chf2(p.total), days })])
    : p.payment === "deposit"
      ? [fill(w.deposit, { percent: p.depositPercent, deposit: chf2(p.deposit) }), fill(w.balance, { balance: chf2(p.balance) })]
      : [fill(w.full, { total: chf2(p.total) })];
  if (c.country === "GB") {
    // UK: no Swiss amounts; the delivered GBP price follows by email.
    return {
      lang,
      labels: { ...w, number: w.uk_number, terms: res ? w.r_termsLabel : w.terms },
      subject: fill(w.uk_subject, { name, number: order.number }),
      greeting: fill(w.greeting, { first: c.firstName, last: c.lastName }),
      intro: w.uk_intro,
      number: order.number,
      summary: p.summary,
      code: p.code,
      lines: p.lines.filter(([, v]) => typeof v !== "number"),
      total: w.uk_total,
      totalLabel: w.uk_totalLabel,
      pay: [w.uk_pay],
      delivery: fill(w.delivery, { date: monthYear(p.delivery, lang) }),
      address: [`${c.firstName} ${c.lastName}`, c.street, `${c.zip} ${c.city}`, w.countries.GB],
      refund: w.uk_terms,
      terms: w.termsUrl,
      close: w.close,
      sign: w.sign,
    };
  }
  return {
    lang,
    labels: res ? { ...w, number: w.r_number, terms: w.r_termsLabel } : w,
    subject: fill(res ? w.r_subject : w.subject, { name, number: order.number }),
    greeting: fill(w.greeting, { first: c.firstName, last: c.lastName }),
    intro: res ? w.r_intro : w.intro,
    number: order.number,
    summary: p.summary,
    code: p.code,
    lines: p.lines.map(([k, v]) => [k, typeof v === "number" ? chf(v) : v]),
    total: chf2(p.total),
    totalLabel: fill(w.total, { rate: cfg.vatRate ?? 8.1 }),
    pay,
    delivery: fill(w.delivery, { date: monthYear(p.delivery, lang) }),
    address: [`${c.firstName} ${c.lastName}`, c.street, `${c.zip} ${c.city}`, (w.countries && w.countries[c.country]) || w.country],
    refund: res ? w.r_terms : p.payment === "deposit" ? w.refundDeposit : w.refundFull,
    terms: w.termsUrl,
    close: w.close,
    sign: w.sign,
  };
}

function renderText(m) {
  const w = m.labels;
  return [
    `${m.greeting},`, "", m.intro, "",
    `${w.number}: ${m.number}`, "",
    ...m.summary.map(([k, v]) => `${k}: ${v}`), "",
    ...m.lines.map(([k, v]) => `${k}: ${v}`),
    "----------------------------------------",
    `${m.totalLabel}: ${m.total}`, "",
    ...m.pay, m.delivery, "",
    `${w.address}:`, ...m.address, "",
    m.refund, `${w.terms}: ${m.terms}`, "",
    m.close, "", m.sign, "SENDA", "sendabikes.com",
  ].join("\n");
}

function renderHtml(m) {
  const w = m.labels;
  const row = ([k, v], strong, rule) => {
    const line = rule ? "border-top:1px solid #151515;" : "";
    const weight = strong ? "font-weight:600;color:#151515;" : "";
    return `<tr><td style="padding:8px 16px 6px 0;vertical-align:top;${line}${strong ? weight : "color:#666;"}">${esc(k)}</td><td style="padding:8px 0 6px;text-align:right;white-space:nowrap;${line}${weight}">${esc(v)}</td></tr>`;
  };
  const table = (rows) => `<table role="presentation" style="width:100%;border-collapse:collapse;border-top:1px solid #d2d2d2;margin:16px 0">${rows}</table>`;
  return `<!doctype html><html lang="${m.lang}"><body style="margin:0;background:#fff">
<div style="max-width:560px;margin:0 auto;padding:32px 20px;font:16px/1.55 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#444">
<p style="font:600 13px/1 monospace;letter-spacing:.12em;color:#151515">SENDA</p>
<p>${esc(m.greeting)},</p><p>${esc(m.intro)}</p>
<p style="color:#151515">${esc(w.number)} <strong>${esc(m.number)}</strong></p>
${table(m.summary.map((r) => row(r)).join(""))}
${table(m.lines.map((r, i) => row(r, i === 0)).join("") + row([m.totalLabel, m.total], true, true))}
${m.pay.map((t) => `<p>${esc(t)}</p>`).join("")}<p>${esc(m.delivery)}</p>
<p style="color:#666">${esc(w.address)}<br>${m.address.map(esc).join("<br>")}</p>
<p>${esc(m.refund)} <a href="${m.terms}" style="color:#151515">${esc(w.terms)}</a></p>
<p>${esc(m.close)}</p>
<p style="color:#151515">${esc(m.sign)}<br><span style="font:13px monospace;letter-spacing:.12em;color:#666">SENDA</span></p>
</div></body></html>`;
}

async function mailersend(env, payload) {
  await call("https://api.mailersend.com/v1/email", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.MAILERSEND_TOKEN}` },
    body: JSON.stringify({
      from: { email: env.MAIL_FROM || "info@sendabikes.com", name: "SENDA" },
      reply_to: { email: env.ORDER_INBOX || "info@sendabikes.com", name: "SENDA" },
      ...payload,
    }),
  }, "MailerSend");
}

export async function sendCustomerMail(env, order, cfg) {
  const m = customerMailContent(order, cfg);
  await mailersend(env, {
    to: [{ email: order.customer.email, name: `${order.customer.firstName} ${order.customer.lastName}` }],
    subject: m.subject, text: renderText(m), html: renderHtml(m),
  });
}

/** "178 / 84 / 68 cm, shoulders 40 cm, race, applied" or "". */
export function fitText(fit) {
  if (!fit) return "";
  return `height ${fit.height} / inseam ${fit.inseam}${fit.arm ? ` / arm ${fit.arm}` : ""} cm`
    + (fit.shoulders ? `, shoulders ${fit.shoulders} cm` : "")
    + (fit.position ? `, ${fit.position}` : "")
    + (fit.applied ? ", fit applied" : ", fit not applied");
}

export function internalMailText(order) {
  const c = order.customer;
  const p = order.price;
  return [
    `New ${c.country === "GB" ? "UK quote request" : order.type === "reservation" ? "reservation (free, not binding)" : "order"} ${order.number}, received ${order.receivedAt}`, "",
    `${c.firstName} ${c.lastName}`, c.email, c.phone, c.street, `${c.zip} ${c.city}`, `Country: ${c.country || "CH"}`,
    ...(c.country === "GB" ? ["UK QUOTE REQUEST: reply within two working days with the delivered price in GBP (incl. UK import VAT, duty, shipping). Swiss reference total below."] : []), "",
    ...p.summary.map(([k, v]) => `${k}: ${v}`), `Article code: ${p.code}`, "",
    ...p.lines.map(([k, v]) => `${k}: ${typeof v === "number" ? chf(v) : v}`), `Total incl. VAT: ${chf2(p.total)}`,
    p.payment === "deposit" ? `Deposit to invoice: ${chf2(p.deposit)} / balance ${chf2(p.balance)}` : `Invoice in full: ${chf2(p.total)}`, "",
    `Measurements: ${fitText(order.fit) || "not given"}`,
    `Newsletter: ${c.newsletter ? "yes" : "no"}`,
    `Message: ${c.message || "none"}`,
    `Heard about us: ${c.heard || "not given"} · Source: ${sourceCells(order).slice(1, 4).filter(Boolean).join(" / ") || "unknown"}`, "",
    `Language ${order.lang || "en"} · request ${order.requestId} · ${order.meta.country} · ${order.meta.ip}`,
  ].join("\n");
}

export async function sendInternalMail(env, order) {
  const c = order.customer;
  await mailersend(env, {
    to: [{ email: env.ORDER_INBOX || "info@sendabikes.com", name: "SENDA orders" }],
    reply_to: { email: c.email, name: `${c.firstName} ${c.lastName}` },
    subject: c.country === "GB"
      ? `New UK quote request ${order.number} · ${c.firstName} ${c.lastName} · reply within two working days`
      : `New ${order.type === "reservation" ? "reservation" : "order"} ${order.number} · ${c.firstName} ${c.lastName} · ${chf(order.price.total)}`,
    text: internalMailText(order),
  });
}

// ---------- Google Sheets (service account, JWT signed with WebCrypto) ----------

export const SHEET_COLUMNS = [
  "Received", "Order", "Product", "Article code", "First name", "Last name", "Email", "Phone",
  "Street", "Postcode", "Town", "Size", "Colour", "Groupset", "Crank", "Chainrings", "Cassette",
  "Rim front", "Rim rear", "Bar", "Stem", "Spacers", "Tyres", "List price", "Discount", "Shipping",
  "Total", "Deposit / invoice", "Balance", "Measurements", "Newsletter", "Message", "Status", "Country",
  // Where the customer came from (appended at the end so existing columns keep their place)
  "Heard about us", "Source", "Medium", "Campaign", "Landing page", "First visit",
];

// Source columns: the visit that led to the reservation (latest campaign link or other site,
// else the first visit), plus the first visit for context. "direct" when nothing is known.
export function sourceCells(order) {
  const a = order.attribution || {};
  const t = a.last || a.first || {};
  const f = a.first || {};
  const firstText = f.at ? [f.at, f.source || f.referrer || "direct", f.landing].filter(Boolean).join(" · ") : "";
  return [order.customer.heard || "", t.source || t.referrer || (a.first || a.last ? "direct" : ""), t.medium || (t.referrer && !t.source ? "referral" : ""), t.campaign || "", t.landing || "", firstText];
}

export function sheetRow(order) {
  const c = order.customer;
  const s = order.selection;
  const p = order.price;
  const received = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich", dateStyle: "short", timeStyle: "short" }).format(new Date(order.receivedAt));
  return [
    received, order.number, (order.product === "vent" ? "SENDA VENT" : "ORMA Momentum") + (c.country === "GB" ? " (UK quote request)" : order.type === "reservation" ? " (reservation)" : ""), p.code,
    c.firstName, c.lastName, c.email, c.phone, c.street, c.zip, c.city,
    s.size || "", s.finish || "", (s.groupset || "") + (s.power === "yes" ? " + power meter" : ""), s.crank || "", s.chainring || "", s.cassette || "",
    s.rimFront || "", s.rimRear || "", s.bar || "", s.stem || "", s.spacers || "", s.tyre || "",
    p.subtotal, p.discount, p.shipping, p.total, p.deposit, p.balance, fitText(order.fit),
    c.newsletter ? "yes" : "no", c.message, "New", c.country || "CH",
    ...sourceCells(order),
  ];
}

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlText = (s) => b64url(new TextEncoder().encode(s));

let cachedToken = null;
async function googleToken(env) {
  if (cachedToken && cachedToken.exp > Date.now() + 60_000) return cachedToken.value;
  const pem = env.GOOGLE_SA_KEY.replace(/\\n/g, "\n");
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (ch) => ch.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const iat = Math.floor(Date.now() / 1000);
  const head = b64urlText(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64urlText(JSON.stringify({
    iss: env.GOOGLE_SA_EMAIL, scope: "https://www.googleapis.com/auth/spreadsheets",
    aud: "https://oauth2.googleapis.com/token", iat, exp: iat + 3600,
  }));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${claim}`));
  const res = await call("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${b64url(sig)}` }),
  }, "Google token");
  const out = await res.json();
  cachedToken = { value: out.access_token, exp: Date.now() + (out.expires_in || 3600) * 1000 };
  return cachedToken.value;
}

export async function appendSheetRow(env, order) {
  const token = await googleToken(env);
  const range = encodeURIComponent(`${env.SHEET_TAB || "Orders"}!A1`);
  await call(`https://sheets.googleapis.com/v4/spreadsheets/${env.SHEET_ID}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ values: [sheetRow(order)] }),
  }, "Google Sheets");
}

// ---------- MailerLite ----------

export async function mailerliteSubscribe(env, email, list) {
  // Separate groups when configured (ML_GROUP_ORMA, ML_GROUP_GRAVEL); otherwise the main list.
  const group = { orma: env.ML_GROUP_ORMA, gravel: env.ML_GROUP_GRAVEL }[list] || env.ML_GROUP;
  await call("https://connect.mailerlite.com/api/subscribers", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${env.ML_TOKEN}` },
    body: JSON.stringify({ email, groups: [group] }),
  }, "MailerLite");
}

export async function subscribeNewsletter(env, order) {
  await mailerliteSubscribe(env, order.customer.email, order.product === "momentum" ? "orma" : "senda");
}

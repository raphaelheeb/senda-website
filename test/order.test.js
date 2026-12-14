// Order endpoint: runs the worker against an in-memory KV and stubbed services.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.js";
import { processOrder, retryPending, validateCustomer } from "../worker/order.js";
import { sheetRow, SHEET_COLUMNS, customerMailContent, internalMailText } from "../worker/integrations.js";
import cfg from "../src/_data/configurator.json" with { type: "json" };
import { ventDefaults } from "../src/scripts/pricing.js";

class MemoryKV {
  constructor() { this.map = new Map(); this.writes = 0; }
  async get(k, type) { const v = this.map.get(k); return v === undefined ? null : type === "json" ? JSON.parse(v) : v; }
  async put(k, v) { this.writes++; this.map.set(k, v); }
  async delete(k) { this.map.delete(k); }
  async list({ prefix }) { return { keys: [...this.map.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; }
}

let calls;
let fail;
beforeEach(() => {
  calls = [];
  fail = new Set();
  globalThis.fetch = async (url, init = {}) => {
    const host = new URL(url).host;
    calls.push({ host, url, body: init.body });
    if (fail.has(host)) return new Response("down", { status: 503 });
    if (host === "challenges.cloudflare.com") return Response.json({ success: init.body.get("response") !== "bad" });
    return new Response("{}", { status: 202 });
  };
});

const SECRETS = { MAILERSEND_TOKEN: "x", ML_TOKEN: "x", ML_GROUP: "1" };
const env = (extra = {}) => ({ ORDERS: new MemoryKV(), ASSETS: { fetch: () => new Response("page") }, ...extra });
const customer = { firstName: "Anna", lastName: "Muster", email: "anna@example.ch", phone: "+41 79 123 45 67", street: "Bahnhofstrasse 1", zip: "8001", city: "Zürich", message: "", newsletter: true };
const body = (over = {}) => ({
  requestId: crypto.randomUUID(), product: "vent", selection: ventDefaults(cfg.vent, "M"),
  customer, terms: true, turnstileToken: "ok", ...over,
});
const post = (e, data, headers = {}) => worker.fetch(new Request("https://senda.test/api/order", {
  method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(data),
}), e, null);

test("valid order is stored, priced on the server and mailed", async () => {
  const e = env(SECRETS);
  const res = await post(e, body({ selection: { ...ventDefaults(cfg.vent, "M"), price: 1 } }));
  const out = await res.json();
  assert.equal(res.status, 200);
  assert.match(out.orderNumber, /^SV-\d{6}-[2-9A-HJ-NP-Z]{4}$/);
  const stored = await e.ORDERS.get(`order:${out.orderNumber}`, "json");
  assert.ok(stored.price.total > 5000, "browser price ignored");
  assert.equal(stored.tasks.customerMail, "done");
  assert.equal(stored.tasks.internalMail, "done");
  assert.equal(stored.tasks.newsletter, "done");
  assert.equal(stored.tasks.sheet, "pending", "no Google secrets yet: waits");
  assert.equal(calls.filter((c) => c.host === "api.mailersend.com").length, 2);
});

test("same requestId twice gives the same order, not a second one", async () => {
  const e = env(SECRETS);
  const b = body();
  const a = await (await post(e, b)).json();
  const again = await (await post(e, b)).json();
  assert.equal(a.orderNumber, again.orderNumber);
  assert.equal([...e.ORDERS.map.keys()].filter((k) => k.startsWith("order:")).length, 1);
  assert.equal(calls.filter((c) => c.host === "api.mailersend.com").length, 2);
});

test("invalid input is refused before anything is stored", async () => {
  const e = env(SECRETS);
  const cases = [
    [body({ terms: false }), 400],
    [body({ customer: { ...customer, zip: "80" } }), 400],
    [body({ customer: { ...customer, email: "anna" } }), 400],
    [body({ customer: { ...customer, country: "DE" } }), 400],
    [body({ selection: { ...ventDefaults(cfg.vent, "M"), groupset: "XTR" } }), 400],
    [body({ product: "gravel" }), 400],
    [body({ requestId: "1" }), 400],
    [body({ turnstileToken: "bad" }), 400],
  ];
  for (const [b, status] of cases) assert.equal((await post(e, b)).status, status, JSON.stringify(b).slice(0, 80));
  assert.equal(e.ORDERS.map.size, 0);
});

test("foreign origin and wrong method are refused", async () => {
  const e = env(SECRETS);
  assert.equal((await post(e, body(), { origin: "https://evil.example" })).status, 403);
  const get = await worker.fetch(new Request("https://senda.test/api/order"), e, null);
  assert.equal(get.status, 405);
  const page = await worker.fetch(new Request("https://senda.test/bikes/vent/"), e, null);
  assert.equal(await page.text(), "page");
});

test("production without a Turnstile secret refuses orders", async () => {
  const e = env({ ...SECRETS, SENDA_ENV: "production" });
  assert.equal((await post(e, body())).status, 503);
});

test("a failed email stays pending and the cron sends it later", async () => {
  const e = env(SECRETS);
  fail.add("api.mailersend.com");
  const out = await (await post(e, body())).json();
  let o = await e.ORDERS.get(`order:${out.orderNumber}`, "json");
  assert.equal(o.tasks.customerMail, "pending");
  assert.ok(await e.ORDERS.get(`pending:${out.orderNumber}`));
  assert.equal(o.errors.length, 2);

  fail.clear();
  // Cron leaves orders younger than two minutes alone
  await retryPending(e);
  assert.equal((await e.ORDERS.get(`order:${out.orderNumber}`, "json")).tasks.customerMail, "pending");
  await processOrder(e, out.orderNumber, { minAgeMs: 2 * 60 * 1000, now: Date.now() + 3 * 60 * 1000 });
  o = await e.ORDERS.get(`order:${out.orderNumber}`, "json");
  assert.equal(o.tasks.customerMail, "done");
  assert.equal(o.tasks.internalMail, "done");
});

test("missing secrets: nothing is attempted, nothing is written by the cron", async () => {
  const e = env();
  const out = await (await post(e, body())).json();
  const writes = e.ORDERS.writes;
  await processOrder(e, out.orderNumber);
  assert.equal(e.ORDERS.writes, writes);
  const o = await e.ORDERS.get(`order:${out.orderNumber}`, "json");
  assert.equal(o.attempts, 0);
  assert.equal(o.tasks.customerMail, "pending");
});

test("ORMA Momentum order is paid in full", async () => {
  const e = env(SECRETS);
  const out = await (await post(e, body({ product: "momentum", selection: { rimFront: "45", rimRear: "50", freehub: "XDR" } }))).json();
  assert.match(out.orderNumber, /^OM-/);
  assert.equal(out.payment, "full");
  assert.equal(out.deposit, out.total);
});

test("measurements travel with a Vent order; junk is dropped", async () => {
  const e = env(SECRETS);
  const out = await (await post(e, body({ fit: { height: "178", inseam: 83.5, arm: 67, position: "race", applied: true } }))).json();
  const o = await e.ORDERS.get(`order:${out.orderNumber}`, "json");
  assert.deepEqual(o.fit, { height: 178, inseam: 83.5, arm: 67, shoulders: null, position: "race", applied: true });
  assert.match(internalMailText(o), /inseam 83.5/);
  const junk = await (await post(e, body({ fit: { height: "<script>", inseam: 83, arm: 67 } }))).json();
  assert.equal((await e.ORDERS.get(`order:${junk.orderNumber}`, "json")).fit, null);
});

test("sheet row matches the columns; mail text has no exclamation marks", async () => {
  const e = env(SECRETS);
  const out = await (await post(e, body())).json();
  const o = await e.ORDERS.get(`order:${out.orderNumber}`, "json");
  assert.equal(sheetRow(o).length, SHEET_COLUMNS.length);
  const m = customerMailContent(o, cfg);
  assert.ok(!JSON.stringify(m).includes("!"));
  assert.match(m.delivery, /March 2027/);
});

test("German order: German summary, email and error messages", async () => {
  const e = env(SECRETS);
  const out = await (await post(e, body({ lang: "de" }))).json();
  assert.equal(out.summary[0][0], "Rahmengrösse");
  const o = await e.ORDERS.get(`order:${out.orderNumber}`, "json");
  assert.equal(o.lang, "de");
  const m = customerMailContent(o, cfg);
  assert.match(m.subject, cfg.mode === "reserve" ? /^Deine Reservation SENDA VENT SV-/ : /^Deine Bestellung SENDA VENT SV-/);
  assert.match(m.delivery, /März 2027/);
  assert.ok(m.lines.some(([k]) => k === "Einführungsrabatt"));
  const bad = await post(e, body({ lang: "de", terms: false }));
  assert.equal((await bad.json()).message, "Bitte akzeptiere die Bestellbedingungen.");
});

test("unknown language falls back to English", async () => {
  const e = env(SECRETS);
  const out = await (await post(e, body({ lang: "fr" }))).json();
  assert.equal(out.summary[0][0], "Frame size");
});

test("confirmation email: VAT rate, total with centimes, divider and bold totals", async () => {
  const e = env(SECRETS);
  const out = await (await post(e, body({ lang: "de" }))).json();
  const o = await e.ORDERS.get(`order:${out.orderNumber}`, "json");
  const m = customerMailContent(o, cfg);
  assert.equal(m.totalLabel, "Total inkl. 8.1% MWST");
  assert.match(m.total, /^CHF \d’\d{3}\.00$/);
  assert.ok(m.pay[0].includes(".00"));
  const sent = calls.find((c) => c.host === "api.mailersend.com" && JSON.parse(c.body).to[0].email === customer.email);
  const html = JSON.parse(sent.body).html;
  assert.match(html, /border-top:1px solid #151515;[^>]*>Total inkl\. 8\.1% MWST/);
  assert.match(JSON.parse(sent.body).text, /-{20,}\nTotal inkl\. 8\.1% MWST: CHF/);
});

test("delivery countries: CH, LI and GB accepted with their postcodes, others refused", () => {
  const uk = { firstName: "M", lastName: "G", email: "m@example.com", phone: "+44 20 7946 0000", street: "1 High St", zip: "sw1a1aa", city: "London" };
  // Without a country, a UK postcode is checked as Swiss and refused.
  try { validateCustomer(uk); assert.fail("should throw"); }
  catch (e) { assert.match(e.message, /postcode for the country/); assert.deepEqual(e.fields, ["zip"]); }
  const ok = validateCustomer({ ...uk, country: "GB" });
  assert.equal(ok.country, "GB");
  assert.equal(ok.zip, "SW1A 1AA");
  assert.equal(validateCustomer({ ...uk, country: "LI", zip: "9490", city: "Vaduz" }).country, "LI");
  assert.throws(() => validateCustomer({ ...uk, country: "LI", zip: "8000" }), /postcode/);
  assert.throws(() => validateCustomer({ ...uk, country: "DE", zip: "10115" }), /Switzerland, Liechtenstein and the UK/);
});

test("UK quote request: no Swiss amounts in the email, marked and with country in the sheet", async () => {
  const before = cfg.mode;
  cfg.mode = "reserve";
  try {
    const e = env(SECRETS);
    const uk = { ...customer, country: "GB", zip: "EC1A 1BB", city: "London", phone: "+44 20 7946 0000" };
    const res = await post(e, body({ customer: uk }));
    assert.equal(res.status, 200);
    const o = [...e.ORDERS.map.entries()].find(([k]) => k.startsWith("order:"))[1];
    const order = typeof o === "string" ? JSON.parse(o) : o;
    assert.equal(order.customer.country, "GB");
    assert.ok(order.price.lines.some(([k, v]) => k === "Shipping to the UK" && v === "included in your UK price"));
    const m = customerMailContent(order, cfg);
    assert.match(m.subject, /UK price request/);
    assert.match(m.pay.join(" "), /delivered price in GBP, including UK import VAT, duty and shipping/);
    assert.equal(m.total, "on request");
    assert.ok(m.lines.every(([, v]) => !/CHF/.test(String(v))), "no Swiss amounts in the UK email");
    assert.ok(!/CHF/.test(JSON.stringify(m)), "no CHF anywhere in the UK email");
    assert.equal(m.address.at(-1), "United Kingdom");
    assert.match(sheetRow(order)[2], /UK quote request/);
    const row = sheetRow(order);
    assert.equal(row.length, SHEET_COLUMNS.length);
    assert.equal(row[SHEET_COLUMNS.indexOf("Country")], "GB");
    assert.match(internalMailText(order), /Country: GB/);
  } finally {
    cfg.mode = before;
  }
});

test("reservation mode: stored as reservation, free and non-binding wording, marked in the sheet", async () => {
  const before = cfg.mode;
  cfg.mode = "reserve";
  try {
    const e = env(SECRETS);
    const out = await (await post(e, body())).json();
    assert.equal(out.type, "reservation");
    const o = await e.ORDERS.get(`order:${out.orderNumber}`, "json");
    assert.equal(o.type, "reservation");
    const m = customerMailContent(o, cfg);
    assert.match(m.subject, /^Your SENDA VENT reservation SV-/);
    assert.match(m.pay[0], /free and not binding/);
    assert.match(m.pay[0], /14 days/);
    assert.equal(m.labels.number, "Reservation number");
    assert.match(sheetRow(o)[2], /\(reservation\)$/);
    assert.match(internalMailText(o), /^New reservation/);
    const de = customerMailContent({ ...o, lang: "de" }, cfg);
    assert.match(de.pay[0], /kostenlos und für beide Seiten unverbindlich/);
  } finally { cfg.mode = before; }
});

test("order mode: binding order wording as before", async () => {
  const before = cfg.mode;
  cfg.mode = "order";
  try {
    const e = env(SECRETS);
    const out = await (await post(e, body())).json();
    assert.equal(out.type, "order");
    const o = await e.ORDERS.get(`order:${out.orderNumber}`, "json");
    const m = customerMailContent(o, cfg);
    assert.match(m.subject, /^Your SENDA VENT order SV-/);
    assert.equal(sheetRow(o)[2], "SENDA VENT");
  } finally { cfg.mode = before; }
});

test("source of a reservation: heard-about answer and visit data reach the sheet; junk is dropped", async () => {
  const e = env(SECRETS);
  const attribution = {
    first: { source: "", medium: "", campaign: "", content: "", referrer: "google.com", landing: "/", at: "2026-12-10" },
    last: { source: "instagram", medium: "bio", campaign: "winter", content: "", referrer: "", landing: "/bikes/vent/", at: "2026-12-14" },
  };
  const b = body({ attribution });
  b.customer = { ...b.customer, heard: "strava" };
  const out = await (await post(e, b)).json();
  const o = await e.ORDERS.get(`order:${out.orderNumber}`, "json");
  assert.equal(o.customer.heard, "strava");
  const row = sheetRow(o);
  assert.equal(row.length, SHEET_COLUMNS.length);
  const col = (name) => row[SHEET_COLUMNS.indexOf(name)];
  assert.equal(col("Country"), "CH", "existing columns keep their place");
  assert.equal(col("Heard about us"), "strava");
  assert.equal(col("Source"), "instagram");
  assert.equal(col("Medium"), "bio");
  assert.equal(col("Campaign"), "winter");
  assert.equal(col("Landing page"), "/bikes/vent/");
  assert.equal(col("First visit"), "2026-12-10 · google.com · /");
  assert.match(internalMailText(o), /Heard about us: strava · Source: instagram \/ bio \/ winter/);

  const junk = body({ attribution: { first: { source: "<b>x</b>\u0007".repeat(40), at: "yesterday" }, last: "nope" } });
  junk.customer = { ...junk.customer, heard: "tv-ad" };
  const j = await e.ORDERS.get(`order:${(await (await post(e, junk)).json()).orderNumber}`, "json");
  assert.equal(j.customer.heard, "");
  assert.equal(j.attribution.last, null);
  assert.ok(j.attribution.first.source.length <= 60 && !j.attribution.first.source.includes("\u0007"));
  assert.equal(j.attribution.first.at, "");

  const none = await e.ORDERS.get(`order:${(await (await post(e, body())).json()).orderNumber}`, "json");
  assert.equal(none.attribution, null);
  assert.deepEqual(sheetRow(none).slice(-6), ["", "", "", "", "", ""]);
});

test("referral without campaign link counts as referral; first visit only means direct when nothing else is known", async () => {
  const e = env(SECRETS);
  const ref = await e.ORDERS.get(`order:${(await (await post(e, body({ attribution: { first: { referrer: "chatgpt.com", landing: "/", at: "2026-12-12" } } }))).json()).orderNumber}`, "json");
  const row = sheetRow(ref);
  assert.equal(row[SHEET_COLUMNS.indexOf("Source")], "chatgpt.com");
  assert.equal(row[SHEET_COLUMNS.indexOf("Medium")], "referral");
  const direct = await e.ORDERS.get(`order:${(await (await post(e, body({ attribution: { first: { landing: "/de/", at: "2026-12-12" } } }))).json()).orderNumber}`, "json");
  assert.equal(sheetRow(direct)[SHEET_COLUMNS.indexOf("Source")], "direct");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { preferredLang } from "../worker/index.js";

test("browser language: German only when it is preferred over English", () => {
  assert.equal(preferredLang("de-CH,de;q=0.9,en;q=0.8"), "de");
  assert.equal(preferredLang("en-GB,en;q=0.9,de;q=0.8"), "en");
  assert.equal(preferredLang("fr-CH,fr;q=0.9,de;q=0.8,en;q=0.7"), "de");
  assert.equal(preferredLang("fr-CH,fr;q=0.9"), "en");
  assert.equal(preferredLang(""), "en");
  assert.equal(preferredLang("de;q=0.5,en;q=0.6"), "en");
});

const env = { ASSETS: { fetch: async () => new Response("home", { status: 200 }) } };
const get = (path, headers = {}) => worker.fetch(new Request("https://sendabikes.com" + path, { headers }), env, {});

test("homepage: German browsers go to /de/, a chosen language wins, other pages stay", async () => {
  let r = await get("/", { "Accept-Language": "de-CH,de;q=0.9,en;q=0.8" });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("Location"), "https://sendabikes.com/de/");
  r = await get("/", { "Accept-Language": "de-CH", Cookie: "senda_lang=en" });
  assert.equal(r.status, 200);
  r = await get("/", { "Accept-Language": "en-GB", Cookie: "x=1; senda_lang=de" });
  assert.equal(r.status, 302);
  r = await get("/", { "Accept-Language": "en-GB" });
  assert.equal(r.status, 200);
  assert.match(r.headers.get("Vary"), /Accept-Language/);
  r = await get("/bikes/vent/", { "Accept-Language": "de-CH" });
  assert.equal(r.status, 200);
});

test("link previews: WhatsApp gets the square share image, everyone else the wide one", async () => {
  const page = '<head><meta property="og:image" content="https://sendabikes.com/assets/img/og/senda-share.jpg">'
    + '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"></head>';
  const html = { ASSETS: { fetch: async () => new Response(page, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }) } };
  const as = (ua, path = "/bikes/vent/") => worker.fetch(new Request("https://sendabikes.com" + path, { headers: { "User-Agent": ua, "Accept-Language": "en" } }), html, {});

  let body = await (await as("WhatsApp/2.24.1 A")).text();
  assert.match(body, /senda-share-square\.jpg/);
  assert.match(body, /og:image:width" content="800"/);
  assert.match(body, /og:image:height" content="800"/);

  body = await (await as("WhatsApp/2.24.1 A", "/")).text();
  assert.match(body, /senda-share-square\.jpg/, "homepage too");

  for (const ua of ["LinkedInBot/1.0 (compatible; Mozilla/5.0)", "facebookexternalhit/1.1", "Mozilla/5.0 (iPhone) Safari"]) {
    body = await (await as(ua)).text();
    assert.match(body, /senda-share\.jpg/, ua);
    assert.doesNotMatch(body, /square/, ua);
  }

  const img = { ASSETS: { fetch: async () => new Response("binary", { status: 200, headers: { "Content-Type": "image/jpeg" } }) } };
  const r = await worker.fetch(new Request("https://sendabikes.com/assets/x.jpg", { headers: { "User-Agent": "WhatsApp/2" } }), img, {});
  assert.equal(await r.text(), "binary", "non-HTML untouched");
});

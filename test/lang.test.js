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

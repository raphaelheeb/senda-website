import { test } from "node:test";
import assert from "node:assert/strict";
import { protectEmails, encode } from "../src/_lib/protect-email.js";

const E = "info@sendabikes.com";

test("mailto links keep their class and query, lose the address", () => {
  const out = protectEmails(`<a class="linkline" href="mailto:${E}?subject=Fitting">${E}</a>`);
  assert.equal(out, `<a class="linkline" href="/service/" data-m="${encode(E)}" data-q="?subject=Fitting">info [at] sendabikes.com</a>`);
});

test("plain text becomes a span, link text without the address stays", () => {
  assert.equal(protectEmails(`<p>Write to ${E}.</p>`), `<p>Write to <span data-m="${encode(E)}">info [at] sendabikes.com</span>.</p>`);
  assert.equal(protectEmails(`<a href="mailto:${E}">Ask for a fitting</a>`, "/de/service/"),
    `<a href="/de/service/" data-m="${encode(E)}">Ask for a fitting</a>`);
});

test("scripts keep a working value, no @ left anywhere", () => {
  const html = `<script type="application/json">{"orderEmail":"${E}"}</script><p>${E}</p>`;
  const out = protectEmails(html);
  assert.equal(out.includes("@"), false);
  assert.equal(JSON.parse(out.match(/<script[^>]*>(.*?)<\/script>/)[1]).orderEmail, E);
});

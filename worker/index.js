// SENDA website worker. Static pages come from the Eleventy build (ASSETS);
// only /api/* runs code here (see run_worker_first in wrangler.jsonc).
import { handleOrder, retryPending, OrderError } from "./order.js";
import { mailerliteSubscribe } from "./integrations.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
});

/** Requests from another site are refused: the forms only post same-origin. */
function sameOrigin(request) {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}

async function subscribe(request, env) {
  if (!env.ML_TOKEN || !env.ML_GROUP) return json({ ok: false, message: "Sign-up is briefly unavailable." }, 503);
  const body = await request.json().catch(() => ({}));
  const email = typeof body.email === "string" ? body.email.trim() : "";
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email) || email.length > 160) return json({ ok: false, message: "Please check the email address." }, 400);
  await mailerliteSubscribe(env, email, ["orma", "gravel"].includes(body.list) ? body.list : "senda");
  return json({ ok: true });
}

/**
 * Language of the homepage. Only "/" is affected: a visitor whose browser prefers German over
 * English goes to /de/ once. A choice made with the DE/EN switch (cookie senda_lang) always wins.
 * Direct links to any other page are never redirected.
 */
export function preferredLang(acceptLanguage = "") {
  let best = { lang: "en", q: -1 };
  for (const part of String(acceptLanguage).split(",")) {
    const [tag, ...params] = part.trim().toLowerCase().split(";");
    const base = tag.split("-")[0];
    if (base !== "de" && base !== "en") continue;
    const qp = params.find((p) => p.trim().startsWith("q="));
    const q = qp ? Number(qp.trim().slice(2)) || 0 : 1;
    if (q > best.q) best = { lang: base, q };
  }
  return best.lang;
}

function cookieLang(cookie = "") {
  const m = /(?:^|;\s*)senda_lang=(de|en)\b/.exec(cookie);
  return m ? m[1] : null;
}

async function homepage(request, env) {
  const chosen = cookieLang(request.headers.get("Cookie") || "");
  const lang = chosen || preferredLang(request.headers.get("Accept-Language") || "");
  if (lang === "de") {
    const to = new URL("/de/", request.url);
    to.search = new URL(request.url).search;
    return new Response(null, { status: 302, headers: { Location: to.toString(), Vary: "Accept-Language, Cookie", "Cache-Control": "private, no-store" } });
  }
  const res = await env.ASSETS.fetch(request);
  const out = new Response(res.body, res);
  out.headers.set("Vary", "Accept-Language, Cookie");
  return out;
}

// WhatsApp shows link previews as a square thumbnail and cuts the middle out of a wide image.
// Its crawler identifies itself as "WhatsApp/…", so it gets the square share image; LinkedIn,
// Facebook and everyone else keep the wide 1200 x 630 one from the page.
const SQUARE_PREVIEW_AGENTS = /WhatsApp/i;
export async function squarePreview(request, res) {
  if (!SQUARE_PREVIEW_AGENTS.test(request.headers.get("User-Agent") || "")) return res;
  if (res.status !== 200 || !/text\/html/i.test(res.headers.get("Content-Type") || "")) return res;
  const html = (await res.text())
    .replace("/assets/img/og/senda-share.jpg", "/assets/img/og/senda-share-square.jpg")
    .replace('<meta property="og:image:width" content="1200">', '<meta property="og:image:width" content="800">')
    .replace('<meta property="og:image:height" content="630">', '<meta property="og:image:height" content="800">');
  const out = new Response(html, res);
  out.headers.delete("Content-Length");
  out.headers.set("Cache-Control", "private, no-store");
  return out;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/" && (request.method === "GET" || request.method === "HEAD")) return squarePreview(request, await homepage(request, env));
    if (!url.pathname.startsWith("/api/")) return squarePreview(request, await env.ASSETS.fetch(request));

    if (request.method !== "POST") return json({ ok: false, message: "Method not allowed." }, 405);
    if (!sameOrigin(request)) return json({ ok: false, message: "Not allowed." }, 403);

    try {
      if (url.pathname === "/api/order") return json(await handleOrder(request, env, ctx));
      if (url.pathname === "/api/subscribe") return await subscribe(request, env);
      return json({ ok: false, message: "Not found." }, 404);
    } catch (e) {
      if (e instanceof OrderError) return json({ ok: false, message: e.message, fields: e.fields }, e.status);
      console.error(url.pathname, e);
      return json({ ok: false, message: "Something went wrong on our side." }, 500);
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(retryPending(env));
  },
};

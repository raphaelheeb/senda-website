// Structured data (schema.org JSON-LD) for search engines and AI assistants.
//
// Built from the same data the page shows, so it cannot drift from the visible text:
//   homepage      Organization + WebSite
//   product page  Product (with offers from configurator.json while orderable), BreadcrumbList
//   journal post  BlogPosting
//   any page with an FAQ (product `faq`, page copy `C.faq`)  FAQPage
// Rendered once in layouts/base.liquid as <script type="application/ld+json">.

const AVAILABILITY = {
  preorder: "https://schema.org/PreOrder",
  available: "https://schema.org/InStock",
};

// Lowest and highest price a customer can pay today, from the configurator.
// Introductory discounts count only while they are open (`full: false`).
function priceRange(cfg, orderKey) {
  const p = cfg && cfg[orderKey];
  if (!p) return null;
  if (Array.isArray(p.groupsets)) {
    const eb = p.earlyBird && !p.earlyBird.full ? p.earlyBird.discount || 0 : 0;
    const lows = p.groupsets.map((g) => g.price - eb);
    const highs = p.groupsets.map((g) => g.price - eb + (g.powermeter || 0));
    return { low: Math.min(...lows), high: Math.max(...highs) };
  }
  if (typeof p.price === "number") {
    const eb = p.earlyBird && !p.earlyBird.full && p.earlyBird.price ? p.earlyBird.price : p.price;
    return { low: Math.min(eb, p.price), high: p.price };
  }
  return null;
}

const abs = (site, path) => (path ? (/^https?:/.test(path) ? path : site.url + path) : undefined);
const prefix = (lang) => (lang === "de" ? "/de" : "");

function organization(site, t) {
  const sameAs = (site.social || []).map((s) => s.url).filter((u) => /^https?:/.test(u));
  return {
    "@type": "Organization",
    "@id": site.url + "/#organization",
    name: "SENDA",
    url: site.url + "/",
    logo: site.url + "/assets/logo/senda-wordmark-v22.png",
    description: t.meta.description,
    email: "info@sendabikes.com",
    address: { "@type": "PostalAddress", addressLocality: "Zürich", addressCountry: "CH" },
    brand: [
      { "@type": "Brand", name: "SENDA" },
      { "@type": "Brand", name: "ORMA" },
    ],
    ...(sameAs.length ? { sameAs } : {}),
  };
}

function product(data, url, lang) {
  const { site, t, L = {} } = data;
  const name = L.title || data.title;
  const description = L.description || data.description || L.summary || data.summary;
  const images = [data.heroImage && data.heroImage.src, data.image, data.storyImage]
    .filter(Boolean)
    .map((p) => abs(site, p));
  const node = {
    "@type": "Product",
    "@id": url + "#product",
    name,
    description,
    url,
    inLanguage: lang,
    brand: { "@type": "Brand", name: data.brand || "SENDA" },
    manufacturer: { "@id": site.url + "/#organization" },
    ...(images.length ? { image: [...new Set(images)] } : {}),
    ...(data.kind ? { category: data.kind } : {}),
  };
  const availability = AVAILABILITY[data.status];
  const range = availability && priceRange(data.configurator, data.orderKey);
  if (range) {
    const offerUrl = data.configureUrl ? site.url + prefix(lang) + data.configureUrl : url;
    node.offers = {
      "@type": "AggregateOffer",
      priceCurrency: (data.configurator && data.configurator.currency) || "CHF",
      lowPrice: range.low,
      highPrice: range.high,
      availability,
      url: offerUrl,
      seller: { "@id": site.url + "/#organization" },
    };
  }
  return node;
}

function breadcrumbs(data, url, lang) {
  const { site, t } = data;
  const home = site.url + (lang === "de" ? "/de/" : "/");
  const catPath = "/" + data.category + "/";
  const catName = (t.nav && t.nav[catPath]) || data.category;
  const items = [
    { name: "SENDA", item: home },
    { name: catName, item: site.url + prefix(lang) + catPath },
    { name: (data.L && data.L.title) || data.title, item: url },
  ];
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, ...it })),
  };
}

function faqPage(faq, url, lang) {
  const entries = (faq || []).filter((q) => Array.isArray(q) && q[0] && q[1]);
  if (!entries.length) return null;
  return {
    "@type": "FAQPage",
    "@id": url + "#faq",
    inLanguage: lang,
    mainEntity: entries.map(([q, a]) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: a },
    })),
  };
}

export function schemaFor(data) {
  const page = data.page || {};
  if (!page.url || !data.site || !data.t || page.url === "/404.html") return null;
  if (!/\/$|\.html$/.test(page.url) || /\.(xml|txt)$/.test(page.url)) return null;
  const lang = data.lang || "en";
  const site = data.site;
  const url = site.url + page.url;
  const graph = [];

  if (page.url === "/" || page.url === "/de/") {
    graph.push(organization(site, data.t));
    graph.push({
      "@type": "WebSite",
      "@id": site.url + "/#website",
      name: "SENDA",
      url: site.url + "/",
      inLanguage: ["en", "de"],
      publisher: { "@id": site.url + "/#organization" },
    });
  }

  if (data.status && data.type && data.category) {
    graph.push(product(data, url, lang));
    graph.push(breadcrumbs(data, url, lang));
  }

  if ((page.inputPath || "").includes("/content/journal/") && data.date && (data.L.title || data.title) && page.url !== "/journal/" && page.url !== "/de/journal/") {
    const L = data.L || {};
    graph.push({
      "@type": "BlogPosting",
      "@id": url + "#article",
      headline: L.title || data.title,
      description: L.excerpt || data.excerpt,
      datePublished: new Date(data.date).toISOString().slice(0, 10),
      inLanguage: lang,
      url,
      ...(data.image ? { image: abs(site, data.image) } : {}),
      author: { "@id": site.url + "/#organization" },
      publisher: { "@id": site.url + "/#organization" },
    });
  }

  const faq = (data.L && data.L.faq) || data.faq || (data.C && data.C.faq);
  const fp = faqPage(faq, url, lang);
  if (fp) graph.push(fp);

  if (!graph.length) return null;
  return { "@context": "https://schema.org", "@graph": graph };
}

// JSON for a <script> element: "<" escaped so text can never close the element.
export function ldJson(obj) {
  return obj ? JSON.stringify(obj).replace(/</g, "\\u003c") : "";
}

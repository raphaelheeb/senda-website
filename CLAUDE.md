# SENDA website (sendabikes.com)

Boutique Swiss road and gravel bike brand. ORMA is SENDA's wheel and component line.
This repo is the brand site; it becomes a Shopify shop later (theme in a separate repo).

## Branches and review
- `launch` is what is live: every push to `launch` builds and deploys sendabikes.com (Cloudflare Workers Builds, Worker `senda-website`).
- `main` is the old hand-written site from before the move (GitHub Pages is switched off). Do not merge into it; it is kept as an archive.
- Larger changes: work on a branch (`feature/<topic>` or `micha`), check its preview URL on desktop and mobile, then merge into `launch`.
  Small, checked fixes can go straight to `launch`. Run `npm test` and a production build before pushing.
- `legacy-static` is a snapshot of the hand-written site before Eleventy. Do not change it.
- Design review: `npm run review -- <preview-url>` writes PDFs to `review/<date>/` for redlining in Acrobat.
  When redlined PDFs come back, read every annotation and implement each one; list any you did not apply and why.

## Build
- Eleventy 3, output `_site/`. `npm run dev` (local server on :8080), `npm run build`.
- Liquid templates in `src/_includes/` (layouts: base, product, category, post; partials: header, footer, card, frame, badge, signup).
  Liquid is chosen on purpose: the same templates move to the Shopify theme later.
- Content in `content/`. One Markdown file per product in `content/products/<category>/`, with front matter
  (title, status, price, delivery, specs, compat, options...). Folder data files (`*.11tydata.json`) set the category defaults.
  Use `override:` in a folder data file when an array must replace, not extend, the parent value.
- Design tokens in `src/styles/tokens.css`, components in `src/styles/site.css`, behaviour in `src/scripts/site.js`.
- Images for the web go in `assets/img/web/` as `<name>-2000.jpg` and `<name>-1000.jpg`. Cards and menus use the 1000 version.
- Not yet rebuilt in templates and copied through unchanged: `legal/`. `story.html` is replaced by `/about/` (301 in `_redirects`). The old `index.html`, `story.html`, `orma/` and `de/`
  in the repo root are leftovers of the hand-written site; `de/` is no longer copied into the build.
- Languages: every page is built in English and German (`pagination` over `site.langs`, German under `/de/`).
  Interface text: `src/_data/i18n/en.json` and `de.json` (same keys, available as `t`). Page copy: `en:` and `de:` blocks in each page's
  front matter (available as `C`). Product text: English in the product file, German in its `de:` block (available as `L`, used as
  `{{ L.summary | default: summary }}`). Journal posts: English in the post, German in its `de:` block (title, excerpt, body in Markdown, optional imageAlt/imageCaption/detailImageAlt);
  the German page `/de/journal/<slug>/` is built only once `de.title` exists, until then the German overview lists the post in English. Internal links go through `| lurl: lang`. German: Swiss spelling (ss), Du capitalised.
- Numbers: Swiss apostrophe as thousands separator (CHF 5’400), on both languages.
- Hosting: Cloudflare Worker `senda-website` (`wrangler.jsonc`), custom domains sendabikes.com and www.sendabikes.com; DNS in Cloudflare, email at Hostpoint
  (never touch the MX, SPF, DKIM, DMARC, autoconfig/autodiscover or lists records). Branch builds get preview URLs (no KV or secrets, so orders fail there by design).
- Link previews: WhatsApp (User-Agent "WhatsApp") gets the square share image `assets/img/og/senda-share-square.jpg` from the Worker;
  everyone else the wide `senda-share.jpg`. For this the Worker runs first on pages (`run_worker_first` in `wrangler.jsonc`).
  Every source path in `_redirects` must also be listed there as a `!` exclusion, so the redirect keeps working.
- Homepage language: the Worker sends `/` to `/de/` when the browser prefers German; the DE/EN switch sets the cookie `senda_lang`, which wins. Other URLs never redirect.
- Previews (any build without SENDA_BUILD=production) add noindex, the product state switch and draft markers.
- Newsletter and orders run in the Worker (`worker/index.js`: `/api/subscribe` to MailerLite, `/api/order` to KV, MailerSend and Google Sheets). Keep them working; `npm test` covers both.
- Never commit secrets (`api_token.txt` is ignored).

## Brand rules
- Design reference: Micha's V22 concept (white, architectural, quiet). Proposal v3 reduces noise further: one idea per section (headline, at most one sentence, one link), no section numbers or labels above headlines, no drop-down menus, product tiles show name and one note only. Structure benchmark: ridefire.cc (structure only, not its look).
- Tone: understated, precise, never loud. Tagline "QUIETLY FAST". No hype words, no exclamation marks.
- Fonts: Inter (all statements and running text) and JetBrains Mono (labels, navigation, buttons, captions), both
  self-hosted from `assets/fonts/` (SIL OFL), so every visitor sees the same type. Never load fonts from Google.
  The SENDA wordmark is a logo graphic (`assets/logo/senda-wordmark-v22.png`).
- Colour: monochrome. Paper #fff, ink #151515, text #444, labels #666, rules #d2d2d2. No accent colour.
- Type scale (desktop/mobile): display 88/48, H1 64/40, H2 64/36, H3 32/24, text 18/17, labels 12 mono uppercase.
  Running text never below 16 px.
- Sections: headline, then at most one sentence. Space separates sections, not rules or labels.
- One solid button per screen for the commercial action; all other links are underlined mono links with ↗.
- Status: ○ announced, ◐ pre-order, ● available.
- Finishes: Slate Blue (glossy), Sandstone Silver (pearl), Dusky Rose (glossy), Basalt Black (glossy).
- Micha (co-founder) owns colours, fonts, image ratios, spacing and paragraph styles. Change tokens only on his input.

## Launch scope
- `published: false` (plus `eleventyExcludeFromCollections: true`) keeps a page in previews only.
- `{% unless env.production %}...{% endunless %}` wraps draft sections; give them `class="draft" data-draft="reason"`.
- `SENDA_BUILD=production npm run build` builds the launch scope only (set this env var for production on the host).
- Rule for publishing a page: real text, real images, no "to come" visible.
- Journal scheduling: a post whose `date` is in the future is left out of the production build until that day; previews show it
  marked "Scheduled". `.github/workflows/publish-daily.yml` rebuilds and deploys production every morning (needs the secrets
  CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID). To schedule a post, give it the date it should appear.

## Site structure (target)
- Header: Bikes · Wheelsets · Components · Clothing | Journal · About · Search · DE/EN · Cart (or "Join the list" before the shop).
- URLs: `/bikes`, `/wheelsets`, `/components`, `/clothing`, `/journal`, `/about`, `/orma` (keep `/orma/` working).
- Every product has a lifecycle status: `announced`, `preorder` or `available`. One template per product type handles all three.

## SENDA and ORMA
- ORMA is endorsed by SENDA, like Roval by Specialized or Syncros by Scott.
- Product names start with ORMA ("ORMA Momentum"); SENDA appears as "by SENDA", never in the product name.
- The header logo is always SENDA, also on ORMA pages.
- ORMA appears on the homepage below SENDA, and at the top of the Wheelsets and Components pages.
- Bike pages say which ORMA parts they are specced with; ORMA pages say "Standard on SENDA Road and Gravel".

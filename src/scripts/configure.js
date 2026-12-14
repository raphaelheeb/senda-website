// Order pages: keeps the selection, shows the live price and sends the order.
// The price shown here is for the visitor only; the server recalculates it.
import { priceOrder, ventDefaults, momentumDefaults, chf, forCountry, POSTCODE_PATTERN } from "./pricing.js";
import { fitVent } from "./fit.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const byId = (list, id) => list.find((x) => (typeof x === "string" ? x : x.id) === String(id));

// Interface text for the page's language, set by the base layout (src/_data/i18n/<lang>.json, key "js").
const T = (window.SENDA && window.SENDA.t) || {};
const tr = (key, vars = {}) => String(T[key] || key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
// Reservation mode (configurator.json "mode": "reserve"): free, non-binding; payment request follows later.
const RT = T.reserve || {};
const rtr = (key, vars = {}) => String(RT[key] || key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
// UK: no price is shown; the visitor requests a delivered price in GBP (incl. import VAT, duty, shipping).
const UK = T.uk || {};
const utr = (key, vars = {}) => String(UK[key] || key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");

const track = (name) => { if (window.sendaTrack) window.sendaTrack(name); };

function init(form) {
  const product = form.dataset.order;
  track(product === "vent" ? "configurator_vent" : "configurator_momentum");
  const lang = form.dataset.lang === "de" ? "de" : "en";
  const cfg = JSON.parse(document.getElementById("order-config").textContent);
  const countrySelect = form.querySelector("[data-country]");
  const country = () => (countrySelect && countrySelect.value) || "CH";
  const applyCountry = () => {
    const c = country();
    const zipField = form.querySelector("[name=zip]");
    if (zipField) {
      zipField.pattern = POSTCODE_PATTERN[c] || POSTCODE_PATTERN.CH;
      zipField.inputMode = c === "GB" ? "text" : "numeric";
    }
    form.querySelectorAll("[data-country-note]").forEach((el) => { el.hidden = el.dataset.countryNote !== c; });
    document.querySelectorAll("[data-vat]").forEach((el) => { el.hidden = (el.dataset.vat === "GB") !== (c === "GB"); });
    const btn = form.querySelector(".order-submit");
    if (btn && btn.dataset.labelHome) btn.textContent = c === "GB" ? btn.dataset.labelGb : btn.dataset.labelHome;
    form.classList.toggle("is-uk", c === "GB");
  };
  const imgData = document.getElementById("order-images");
  const images = imgData ? JSON.parse(imgData.textContent) : {};
  const $ = (sel) => document.querySelector(sel);
  const radios = (name) => form.querySelectorAll(`input[type=radio][name="${name}"]`);
  const fields = product === "vent"
    ? ["size", "finish", "groupset", "crank", "chainring", "cassette", "rimFront", "rimRear", "bar", "stem", "spacers", "tyre", "power"]
    : ["rimFront", "rimRear", "freehub"];
  const defaults = (size = "M") => (product === "vent" ? ventDefaults(cfg.vent, size) : momentumDefaults(cfg.momentum));

  // Values shown in each collapsed row (plain text; the colour row adds a dot).
  const v = cfg.vent;
  const show = {
    size: (s) => { const z = byId(v.sizes, s.size); return `${z.label} · ${z.cm} cm`; },
    finish: (s) => byId(v.finishes, s.finish).label,
    groupset: (s) => byId(v.groupsets, s.groupset).label.replace("Shimano ", "") + (s.power === "yes" ? " · PM" : ""),
    gearing: (s) => `${s.crank} · ${s.chainring} · ${s.cassette}`,
    wheels: (s) => `${s.rimFront} / ${s.rimRear} mm`,
    cockpit: (s) => `${s.bar} · ${s.stem} mm${s.spacers === "fewer" ? " · –" : ""}`,
    tyre: (s) => `${s.tyre} mm`,
    freehub: (s) => byId(cfg.momentum.freehubs, s.freehub).label,
  };

  // Restore a selection from the address bar (shareable links), else defaults.
  const params = new URLSearchParams(location.search);
  let sel = defaults(params.get("size") || "M");
  for (const f of fields) if (params.get(f)) sel[f] = params.get(f);
  if (!priceOrder(cfg, product, sel, undefined, lang).ok) sel = defaults();

  const apply = () => {
    for (const f of fields) radios(f).forEach((r) => { r.checked = r.value === String(sel[f]); });
  };

  const render = () => {
    const r = forCountry(priceOrder(cfg, product, sel, undefined, lang), country(), lang);
    if (!r.ok) { sel = defaults(); apply(); return render(); }
    form.querySelectorAll("[data-show]").forEach((el) => {
      const key = el.dataset.show;
      el.innerHTML = esc(show[key](sel));
      if (key === "finish") el.insertAdjacentHTML("afterbegin", `<i style="background:${byId(v.finishes, sel.finish).hex}"></i>`);
    });
    $("[data-summary-list]").innerHTML = r.summary.map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join("");
    const uk = country() === "GB";
    // UK: Swiss amounts are hidden; only lines without an amount stay (shipping).
    $("[data-summary-lines]").innerHTML = r.lines.filter(([, x]) => !(uk && typeof x === "number"))
      .map(([k, x]) => `<dt>${esc(k)}</dt><dd>${typeof x === "number" ? chf(x) : esc(x)}</dd>`).join("");
    $("[data-summary-total]").textContent = uk ? utr("total") : chf(r.total);
    $("[data-bar-total]").textContent = uk ? utr("total") : chf(r.total);
    $("[data-summary-pay]").textContent = uk ? utr("pay") : cfg.mode === "reserve"
      ? (r.payment === "deposit" ? rtr("pay_line", { percent: r.depositPercent }) : rtr("pay_full"))
      : r.payment === "deposit"
        ? tr("deposit", { percent: r.depositPercent })
        : tr("full");
    if (product === "vent") {
      const pm = Boolean(byId(v.groupsets, sel.groupset).powermeter);
      form.querySelectorAll('input[name="power"][value="yes"]').forEach((r) => { r.disabled = !pm; r.closest(".row").classList.toggle("is-off", !pm); });
      const sn = form.querySelector("[data-spacer-note]"); if (sn) sn.hidden = sel.spacers !== "fewer";
      const finish = byId(v.finishes, sel.finish);
      const img = images[finish.label];
      const note = $("[data-summary-imgnote]");
      $("[data-summary-img]").src = img || images["Slate Blue"];
      note.hidden = Boolean(img);
      note.textContent = img ? "" : tr("shown_in", { finish: finish.label });
      for (const g of v.groupsets) {
        const m = form.querySelector(`[data-groupset-price="${g.id}"]`);
        if (m) m.innerHTML = chf(g.price - r.discount);
      }
    }
    const url = new URL(location.href);
    for (const f of fields) url.searchParams.set(f, sel[f]);
    history.replaceState(null, "", url);
  };

  form.addEventListener("change", (e) => {
    const t = e.target;
    if (t.type !== "radio" || !fields.includes(t.name)) return;
    if (t.name === "size" && product === "vent") {
      // A new size brings its suggested crank and cockpit; colour and parts stay.
      const d = ventDefaults(v, t.value);
      sel = { ...sel, size: t.value, crank: d.crank, bar: d.bar, stem: d.stem };
      apply();
    } else {
      sel[t.name] = t.value;
      // 105 Di2 has no Shimano power meter crank
      if (t.name === "groupset" && !byId(v.groupsets, t.value).powermeter) { sel.power = "no"; apply(); }
    }
    render();
  });

  // Fit calculator: measurements to size, stem, spacers, bar and crank.
  let fitInput = null; // sent with the order so SENDA can check the size
  const fitBox = form.querySelector("[data-fit]");
  if (fitBox) {
    const q = (n) => fitBox.querySelector(`[name="${n}"]`);
    const result = fitBox.querySelector("[data-fit-result]");
    const error = fitBox.querySelector("[data-fit-error]");
    const notes = { race: tr("fit_race"), relaxed: tr("fit_relaxed") };
    const reasons = { height: tr("fit_height"), inseam: tr("fit_inseam"), arm: tr("fit_arm"), standover: tr("fit_standover") };
    let current = null;
    const run = () => {
      const position = fitBox.querySelector("[name=fitPosition]:checked").value;
      fitBox.querySelector("[data-fit-posnote]").textContent = notes[position] || "";
      const input = { height: q("fitHeight").value, inseam: q("fitInseam").value, arm: q("fitArm").value, shoulders: q("fitShoulders").value };
      result.hidden = true;
      error.textContent = "";
      current = null;
      fitInput = null;
      if (!input.height || !input.inseam) return; // arm length and shoulders are optional
      const r = fitVent(v, input, position);
      if (!r.ok) { error.textContent = reasons[r.reason] || ""; return; }
      current = { r, input: { ...input, position } };
      fitInput = { ...current.input, applied: false };
      const z = byId(v.sizes, r.size);
      const w = T.fit_rows || {};
      const rows = [
        [w.size, `${z.label} · ${z.cm} cm`], [w.stem, `${r.stem} mm`],
        [w.bar, `${r.bar} mm`], [w.crank, `${r.crank} mm`], [w.saddle, `${w.about} ${r.saddleHeight} mm`],
      ];
      fitBox.querySelector("[data-fit-list]").innerHTML = rows.map(([k, x]) => `<div><dt>${k}</dt><dd>${x}</dd></div>`).join("");
      const note = [];
      if (r.alternatives.length) note.push(tr("fit_close", { sizes: r.alternatives.join(` ${tr("fit_and")} `) }));
      if (r.limit) note.push(position === "relaxed" ? tr("fit_limit_relaxed") : tr("fit_limit"));
      fitBox.querySelector("[data-fit-note]").textContent = note.join(" ");
      result.hidden = false;
    };
    fitBox.addEventListener("input", run);
    fitBox.addEventListener("change", run);
    fitBox.querySelector("[data-fit-apply]").addEventListener("click", () => {
      if (!current) return;
      const { r } = current;
      sel = { ...sel, size: r.size, crank: r.crank, bar: r.bar, stem: r.stem };
      fitInput = { ...current.input, applied: true };
      apply();
      render();
      const btn = fitBox.querySelector("[data-fit-apply]");
      const label = btn.textContent;
      btn.textContent = tr("applied");
      setTimeout(() => { btn.textContent = label; }, 2000);
    });
  }
  form.fitInput = () => fitInput;

  // Two stages: build the bike, then the details.
  const bar = $("[data-order-bar]");
  const setStage = (stage) => {
    form.dataset.stage = stage;
    form.querySelector(".config__build").hidden = stage !== "build";
    form.querySelector(".config__details").hidden = stage !== "details";
    form.querySelectorAll("[data-stage-title]").forEach((el) => { el.hidden = el.dataset.stageTitle !== stage; });
    bar.hidden = stage !== "build";
    window.scrollTo({ top: Math.max(0, form.getBoundingClientRect().top + scrollY - 120) });
    if (stage === "details") { track("configuration_done"); form.querySelector("[name=firstName]").focus({ preventScroll: true }); }
  };
  document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => setStage(b.dataset.go)));
  bar.hidden = false;

  apply();
  render();
  form.addEventListener("submit", (e) => submit(e, form, product, () => sel, cfg, lang));
  // A postcode that does not fit the chosen country is marked as soon as the field is left.
  const zip = form.querySelector("[name=zip]");
  const msg = form.querySelector(".order-msg");
  const checkZip = () => {
    const wrong = zip.value.trim() !== "" && !zip.checkValidity();
    if (wrong) zip.setAttribute("aria-invalid", "true"); else zip.removeAttribute("aria-invalid");
    if (wrong) msg.textContent = tr("zip_check");
    else if (msg.textContent === tr("zip_check")) msg.textContent = "";
  };
  zip?.addEventListener("blur", checkZip);
  // Delivery country: postcode format, UK note, VAT line and the shipping line follow it.
  countrySelect?.addEventListener("change", () => { applyCountry(); render(); if (zip.value.trim()) checkZip(); });
  applyCountry();
}

// One id per filled-in form: a double click or a retry sends the same id,
// and the server returns the same order instead of creating a second one.
let requestId = crypto.randomUUID();

async function submit(e, form, product, getSel, cfg, lang) {
  e.preventDefault();
  const msg = form.querySelector(".order-msg");
  const btn = form.querySelector(".order-submit");
  const data = new FormData(form);
  const customer = {};
  for (const k of ["firstName", "lastName", "email", "phone", "street", "zip", "city", "message", "heard"]) customer[k] = String(data.get(k) || "").trim();
  customer.country = String(data.get("country") || "CH");
  customer.newsletter = data.get("newsletter") === "on";
  const terms = data.get("terms") === "on";

  const missing = [...form.querySelectorAll("#details [required]")].filter((el) => el.type !== "checkbox" && !el.checkValidity());
  form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
  if (missing.length || !terms) {
    const zip = form.querySelector("[name=zip]");
    const wrongZip = missing.includes(zip) && zip.value.trim() !== "";
    msg.textContent = wrongZip ? tr("zip_check") : missing.length ? tr("fill") : (cfg.mode === "reserve" ? rtr("accept_terms") : tr("accept_terms"));
    missing.forEach((el) => el.setAttribute("aria-invalid", "true"));
    (missing[0] || form.querySelector("[name=terms]")).focus();
    return;
  }

  btn.disabled = true;
  msg.textContent = customer.country === "GB" ? utr("sending") : cfg.mode === "reserve" ? rtr("sending") : tr("sending");
  try {
    const res = await fetch("/api/order", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ requestId, product, lang, selection: getSel(), customer, terms, fit: form.fitInput ? form.fitInput() : null, attribution: window.SENDA && window.SENDA.attribution ? window.SENDA.attribution() : null, turnstileToken: data.get("cf-turnstile-response") || "" }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) {
      (out.fields || []).forEach((f) => form.querySelector(`[name="${f}"]`)?.setAttribute("aria-invalid", "true"));
      throw new Error(out.message || (cfg.mode === "reserve" ? rtr("failed") : tr("failed")));
    }
    done(form, out, customer, cfg, lang);
  } catch (err) {
    msg.textContent = `${err.message} ${tr("retry", { email: cfg.orderEmail })}`;
    btn.disabled = false;
    if (window.turnstile) window.turnstile.reset();
  }
}

function done(form, out, customer, cfg, lang) {
  track(out.type === "reservation" ? "reservation_sent" : "order_sent");
  try { if (typeof window.clarity === "function") window.clarity("upgrade", "reservation"); } catch (e) { /* keep the recording optional */ }
  const box = document.querySelector("[data-order-done]");
  const d = T.done || {};
  const f = (str, vars) => String(str || "").replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
  const chf2 = (n) => `${chf(n).replace(" ", "\u00a0")}.00`; // keep "CHF 1’160.00" on one line
  const set = (sel, text) => { box.querySelector(sel).textContent = text; };
  const product = out.payment === "deposit" ? cfg.vent : cfg.momentum;
  const date = new Date(`${product.delivery}T12:00:00Z`).toLocaleDateString(lang === "de" ? "de-CH" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const res = out.type === "reservation";
  const uk = customer.country === "GB";
  set("[data-done-title]", f(uk ? UK.done_title : res ? RT.done_title : d.title, { first: customer.firstName }));
  set("[data-done-lead]", out.payment === "deposit" ? d.lead_vent : d.lead_momentum);
  set("[data-done-now]", d.now);
  set("[data-done-now-text]", f(uk ? UK.done_now_text : res ? RT.done_now_text : d.now_text, { email: customer.email, number: out.orderNumber }));
  set("[data-done-confirm]", uk ? UK.done_confirm : res ? RT.done_confirm : d.confirm);
  const days = (cfg.reserve && cfg.reserve.window) || 14;
  set("[data-done-confirm-text]", uk ? UK.done_confirm_text : res
    ? (out.payment === "deposit" ? f(RT.done_confirm_vent, { deposit: chf2(out.deposit), days }) : f(RT.done_confirm_momentum, { total: chf2(out.total), days }))
    : (out.payment === "deposit" ? f(d.confirm_deposit, { deposit: chf2(out.deposit) }) : f(d.confirm_full, { total: chf2(out.total) })));
  set("[data-done-until]", d.until);
  set("[data-done-until-text]", out.payment === "deposit" && !uk ? f(d.until_vent, { balance: chf2(out.balance), date }) : f(d.until_momentum, { date }));
  set("[data-done-your-order]", `${d.your_order} · ${out.orderNumber}`);
  box.querySelector("[data-done-list]").innerHTML = out.summary.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")
    + (out.lines || []).filter(([, v]) => !(uk && typeof v === "number")).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${typeof v === "number" ? chf(v) : esc(v)}</dd>`).join("")
    + `<dt class="done-total">${esc(tr("total"))}</dt><dd class="done-total">${uk ? esc(UK.total) : chf2(out.total)}</dd>`;
  box.querySelector("[data-done-contact]").innerHTML = esc(f(d.contact, { email: "\u0000" }))
    .replace("\u0000", `<a class="linkline" href="mailto:${cfg.orderEmail}">${cfg.orderEmail}</a>`);
  set("[data-done-sign]", d.sign);
  form.hidden = true;
  document.querySelector("[data-order-bar]").hidden = true;
  const head = document.querySelector(".order-page .crumbs");
  if (head) head.hidden = true;
  box.hidden = false;
  box.focus();
  window.scrollTo({ top: Math.max(0, box.getBoundingClientRect().top + scrollY - 140) });
  requestId = crypto.randomUUID();
}

const orderForm = document.querySelector("[data-order]");
if (orderForm) init(orderForm);

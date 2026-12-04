// SENDA site behaviour: mobile menu, newsletter forms, product state preview, configurator.
(function () {
  "use strict";

  // Offers end on their date (Zurich time) even if the site is not rebuilt:
  // [data-offer-until] hides after that day, [data-offer-after] shows instead.
  var today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  document.querySelectorAll("[data-offer-until]").forEach(function (el) {
    if (today > el.getAttribute("data-offer-until")) el.hidden = true;
  });
  document.querySelectorAll("[data-offer-after]").forEach(function (el) {
    if (today > el.getAttribute("data-offer-after")) el.hidden = false;
  });

  // Line drawings draw themselves in when they come into view (skipped for reduced motion).
  var drawings = document.querySelectorAll("[data-draw]");
  if (drawings.length && "IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("is-drawn"); io.unobserve(e.target); }
      });
    }, { threshold: 0.25 });
    drawings.forEach(function (d) { d.classList.add("will-draw"); io.observe(d); });
  }

  // Mobile menu
  var menuBtn = document.querySelector(".menu-btn");
  var drawer = document.getElementById("drawer");
  if (menuBtn && drawer) {
    menuBtn.addEventListener("click", function () {
      var open = drawer.getAttribute("data-open") !== "true";
      drawer.setAttribute("data-open", String(open));
      menuBtn.setAttribute("aria-expanded", String(open));
      document.body.style.overflow = open ? "hidden" : "";
    });
    drawer.addEventListener("click", function (e) {
      if (e.target.closest("a")) {
        drawer.setAttribute("data-open", "false");
        menuBtn.setAttribute("aria-expanded", "false");
        document.body.style.overflow = "";
      }
    });
  }

  // Newsletter and notify-me forms (MailerLite through /api/subscribe)
  document.querySelectorAll(".js-signup").forEach(function (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var email = form.querySelector('[name="email"]');
      var consent = form.querySelector('[name="consent"]');
      var msg = form.querySelector(".form-msg");
      var btn = form.querySelector('[type="submit"]');
      if (!email.value || email.value.indexOf("@") < 1) {
        msg.textContent = window.SENDA.t.news_email;
        email.focus();
        return;
      }
      if (consent && !consent.checked) {
        msg.textContent = window.SENDA.t.news_consent;
        consent.focus();
        return;
      }
      btn.disabled = true;
      msg.textContent = "Sending…";
      fetch(window.SENDA.subscribeUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.value.trim(), name: "", list: form.getAttribute("data-list") || "senda" })
      })
        .then(function (r) {
          if (!r.ok) throw new Error();
          msg.textContent = window.SENDA.t.news_ok;
          form.reset();
        })
        .catch(function () {
          msg.textContent = window.SENDA.t.news_fail;
        })
        .finally(function () { btn.disabled = false; });
    });
  });

  // Product state preview (proposal only): announced / pre-order / available
  var product = document.querySelector("[data-product]");
  var stateButtons = document.querySelectorAll("[data-set-state]");
  function setState(state) {
    if (!product) return;
    product.setAttribute("data-state", state);
    stateButtons.forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-set-state") === state));
    });
    document.querySelectorAll(".js-status-badge").forEach(function (badge) {
      badge.className = "badge js-status-badge badge--" + state;
      badge.textContent = { announced: "Announced", preorder: "Pre-order", available: "Available" }[state];
    });
  }
  if (product && stateButtons.length) {
    var fromUrl = new URLSearchParams(location.search).get("state");
    setState(fromUrl || product.getAttribute("data-state"));
    stateButtons.forEach(function (b) {
      b.addEventListener("click", function () {
        var s = b.getAttribute("data-set-state");
        setState(s);
        var url = new URL(location.href);
        url.searchParams.set("state", s);
        history.replaceState(null, "", url);
      });
    });
  }

  // Configurator
  var config = document.querySelector("[data-configurator]");
  if (config) {
    var chf = function (n) { return "CHF " + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "’"); };
    var update = function () {
      var get = function (name) { return config.querySelector('[name="' + name + '"]:checked'); };
      var platform = get("platform"), finish = get("finish"), kit = get("kit"), wheels = get("wheels");
      var total = 0;
      [platform, kit, wheels].forEach(function (el) { if (el) total += Number(el.getAttribute("data-price") || 0); });
      var set = function (key, text) {
        var el = config.querySelector('[data-out="' + key + '"]');
        if (el) el.textContent = text;
      };
      set("platform", platform ? platform.value : "");
      set("finish", finish ? finish.value : "");
      set("kit", kit ? kit.value : "");
      set("wheels", wheels ? wheels.value : "");
      set("total", chf(total));
      var size = config.querySelector('[name="height"]').value;
      set("size", size ? suggestSize(Number(size)) : "Book a fitting or enter your height");
      var img = config.querySelector("[data-out-img]");
      if (img && platform) img.src = platform.getAttribute("data-img");
      var swatch = config.querySelector("[data-out-swatch]");
      if (swatch && finish) swatch.style.background = finish.getAttribute("data-hex");
    };
    // Placeholder size chart until geometry is final
    var suggestSize = function (cm) {
      if (!cm || cm < 140 || cm > 210) return "Enter a height between 140 and 210 cm";
      if (cm < 163) return "XS (indicative)";
      if (cm < 172) return "S (indicative)";
      if (cm < 180) return "M (indicative)";
      if (cm < 188) return "L (indicative)";
      return "XL (indicative)";
    };
    var pre = new URLSearchParams(location.search).get("platform");
    if (pre === "gravel" || pre === "road") {
      var target = config.querySelector('[name="platform"][value="SENDA ' + (pre === "gravel" ? "Gravel" : "Road") + '"]');
      if (target) target.checked = true;
    }
    config.addEventListener("change", update);
    config.addEventListener("input", update);
    update();
  }
})();

// v4: colour selector and product sub-bar
(function () {
  "use strict";
  // Geometry: show the measures of the chosen size only
  document.querySelectorAll("[data-geo]").forEach(function (geo) {
    geo.querySelectorAll(".geo-chip").forEach(function (chip) {
      chip.addEventListener("click", function () {
        geo.querySelectorAll(".geo-chip").forEach(function (c) { c.setAttribute("aria-checked", String(c === chip)); });
        geo.querySelectorAll("dd[data-size]").forEach(function (d) { d.hidden = d.dataset.size !== chip.dataset.size; });
      });
    });
  });

  document.querySelectorAll("[data-picker]").forEach(function (picker) {
    var chips = picker.querySelectorAll(".picker__chip");
    var caption = picker.querySelector(".picker__caption");
    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        var key = chip.getAttribute("data-finish");
        chips.forEach(function (c) { c.setAttribute("aria-checked", String(c === chip)); });
        picker.querySelectorAll(".picker__view").forEach(function (v) {
          v.classList.toggle("is-active", v.getAttribute("data-finish") === key);
        });
        if (caption) caption.textContent = chip.getAttribute("data-caption");
      });
    });
  });

  var bar = document.querySelector(".subbar");
  if (bar && "IntersectionObserver" in window) {
    // Show the bar's action only once the purchase block has scrolled away: one solid button per screen.
    var buy = document.getElementById("buy");
    if (buy) {
      new IntersectionObserver(function (entries) {
        var e = entries[0];
        bar.classList.toggle("is-past", !e.isIntersecting && e.boundingClientRect.top < 0);
      }).observe(buy);
    }
    var links = Array.prototype.slice.call(bar.querySelectorAll(".subbar__links a"));
    var targets = links.map(function (a) { return document.querySelector(a.getAttribute("href")); });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        var i = targets.indexOf(e.target);
        links.forEach(function (a, j) { if (j === i) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    targets.forEach(function (t) { if (t) io.observe(t); });
  }

  // Header: tucks away while reading down, returns on the way up (desktop and mobile)
  (function () {
    var header = document.querySelector(".site-header");
    if (!header) return;
    var last = window.scrollY;
    window.addEventListener("scroll", function () {
      var y = window.scrollY;
      if (document.body.classList.contains("drawer-open")) return;
      header.classList.toggle("is-tucked", y > 160 && y > last);
      last = y;
    }, { passive: true });
  })();

  // Headline on tab A with a single shorter sentence on tab B: the sentence sits on the headline's last line
  // (last baselines aligned). Longer content on tab B (lists, tables, a sentence taller than the headline) stays top-aligned.
  (function () {
    var only = function (el, sel) {
      if (!el) return null;
      if (el.matches(sel)) return el;
      return el.children.length === 1 && el.firstElementChild.matches(sel) ? el.firstElementChild : null;
    };
    var pairs = [];
    document.querySelectorAll("main .g").forEach(function (g) {
      var h = only(g.querySelector(":scope > .tab-a"), "h1, h2");
      var p = only(g.querySelector(":scope > .tab-b"), "p.sec__text");
      if (h && p) pairs.push([g, h, p]);
    });
    if (!pairs.length) return;
    var run = function () {
      pairs.forEach(function (x) { x[0].classList.toggle("g--bottom", x[2].offsetHeight <= x[1].offsetHeight + 2); });
    };
    run();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(run);
    var t; window.addEventListener("resize", function () { clearTimeout(t); t = setTimeout(run, 120); });
  })();

  // Detail strip: arrows move between image starts and wrap at either end.
  document.querySelectorAll("[data-strip]").forEach(function (track) {
    var wrap = track.closest(".strip");
    var images = Array.from(track.querySelectorAll("img"));
    var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    var step = function (dir) {
      var end = track.scrollWidth - track.clientWidth;
      if (end <= 1 || images.length < 2) return;

      var current = track.scrollLeft;
      var wraps = dir > 0 ? current >= end - 1 : current <= 1;
      var target = dir > 0 ? 0 : end;
      if (!wraps) {
        var firstLeft = images[0].getBoundingClientRect().left;
        var positions = images.map(function (img) {
          return img.getBoundingClientRect().left - firstLeft;
        });
        target = dir > 0
          ? Math.min(end, positions.find(function (left) { return left > current + 1; }) ?? end)
          : positions.findLast(function (left) { return left < current - 1; }) ?? 0;
      }
      track.scrollTo({ left: target, behavior: wraps || reducedMotion.matches ? "instant" : "smooth" });
    };
    var prev = wrap.querySelector("[data-strip-prev]"), next = wrap.querySelector("[data-strip-next]");
    if (prev) prev.addEventListener("click", function () { step(-1); });
    if (next) next.addEventListener("click", function () { step(1); });
  });
})();

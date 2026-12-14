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
  document.querySelectorAll('a[href="#signup-email"]').forEach(function (link) {
    link.addEventListener("click", function (event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      document.getElementById("signup-email")?.focus({ preventScroll: true });
    });
  });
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
          if (window.sendaTrack) window.sendaTrack((form.getAttribute("data-list") || "senda") === "gravel" ? "notify_gravel" : "newsletter_signup");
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

  // Repeated images let the strip scroll through the seam in either direction.
  // Colours: hovering or focusing a finish shows its close-up; a click or tap keeps it.
  document.querySelectorAll("[data-finish-switch]").forEach(function (list) {
    var section = list.closest("section");
    var buttons = list.querySelectorAll("[data-finish]");
    var images = section.querySelectorAll("[data-finish-image]");
    var chosen = (list.querySelector("[data-finish].is-active") || buttons[0]).getAttribute("data-finish");
    function show(name) {
      images.forEach(function (img) {
        var on = img.getAttribute("data-finish-image") === name;
        img.classList.toggle("is-active", on);
        if (on) { img.removeAttribute("aria-hidden"); img.loading = "eager"; } else img.setAttribute("aria-hidden", "true");
      });
      buttons.forEach(function (b) { b.classList.toggle("is-active", b.getAttribute("data-finish") === name); });
    }
    buttons.forEach(function (b) {
      var name = b.getAttribute("data-finish");
      b.addEventListener("mouseenter", function () { show(name); });
      b.addEventListener("focus", function () { show(name); });
      b.addEventListener("click", function () {
        chosen = name;
        buttons.forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
        show(name);
      });
    });
    list.addEventListener("mouseleave", function () { show(chosen); });
    // Load the other close-ups once the section is near, so the switch is instant.
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        if (entries[0].isIntersecting) { images.forEach(function (img) { img.loading = "eager"; }); io.disconnect(); }
      }, { rootMargin: "400px" });
      io.observe(section);
    }
  });

  document.querySelectorAll("[data-strip]").forEach(function (track) {
    var wrap = track.closest(".strip");
    var images = Array.from(track.querySelectorAll("img"));
    if (images.length < 2) return;

    var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    var slides = images;
    var nextCycle;
    var position = function (image) {
      return image.getBoundingClientRect().left - slides[0].getBoundingClientRect().left;
    };
    var recenter = function () {
      if (!nextCycle) return;
      var start = position(images[0]);
      var end = position(nextCycle);
      var current = track.scrollLeft;
      // Move to the identical view in the middle set once scrolling settles.
      if (current < start - 1 || current >= end - 1) {
        var cycle = end - start;
        track.scrollTo({ left: current + (current < start - 1 ? cycle : -cycle), behavior: "instant" });
      }
    };
    var step = function (dir) {
      var current = track.scrollLeft;
      var positions = slides.map(position);
      var target = dir > 0
        ? positions.find(function (left) { return left > current + 1; })
        : positions.findLast(function (left) { return left < current - 1; });
      if (target === undefined) return;
      track.scrollTo({ left: target, behavior: reducedMotion.matches ? "instant" : "smooth" });
    };
    var prev = wrap.querySelector("[data-strip-prev]"), next = wrap.querySelector("[data-strip-next]");
    if (prev) prev.addEventListener("click", function () { step(-1); });
    if (next) next.addEventListener("click", function () { step(1); });

    track.addEventListener("click", function (event) {
      if (!slides.includes(event.target)) return;
      var bounds = track.getBoundingClientRect();
      var visible = slides.filter(function (image) {
        var imageBounds = image.getBoundingClientRect();
        return imageBounds.right > bounds.left && imageBounds.left < bounds.right;
      });
      var first = visible[0];
      var last = visible[visible.length - 1];
      if (event.target === first && event.target === last) {
        step(event.clientX < (bounds.left + bounds.right) / 2 ? -1 : 1);
      } else if (event.target === first) {
        step(-1);
      } else if (event.target === last) {
        step(1);
      }
    });

    var startLoop = function () {
      Promise.allSettled(images.map(function (image) {
        image.loading = "eager";
        return image.decode();
      })).then(function () {
        var copyImages = function () {
          return images.map(function (image) {
            var copy = image.cloneNode();
            copy.alt = "";
            copy.setAttribute("aria-hidden", "true");
            if (image.naturalWidth) {
              copy.style.aspectRatio = image.naturalWidth + " / " + image.naturalHeight;
            }
            return copy;
          });
        };
        var current = track.scrollLeft;
        var before = copyImages();
        var after = copyImages();
        track.prepend(...before);
        track.append(...after);
        slides = before.concat(images, after);
        nextCycle = after[0];
        track.scrollTo({ left: position(images[0]) + current, behavior: "instant" });
        track.addEventListener("scrollend", recenter);
      });
    };
    track.addEventListener("scrollend", recenter);
    if ("IntersectionObserver" in window) {
      var observer = new IntersectionObserver(function (entries) {
        if (!entries[0].isIntersecting) return;
        observer.disconnect();
        startLoop();
      }, { rootMargin: "300px" });
      observer.observe(track);
    } else {
      startLoop();
    }
  });
})();

// Language choice: the DE/EN switch remembers the choice for a year, so the homepage no longer
// follows the browser language for this visitor (see worker/index.js, homepage()).
document.addEventListener("click", (e) => {
  const a = e.target.closest && e.target.closest("a[hreflang]");
  if (!a || !/^(de|en)$/.test(a.getAttribute("hreflang"))) return;
  document.cookie = `senda_lang=${a.getAttribute("hreflang")}; path=/; max-age=31536000; SameSite=Lax; Secure`;
});

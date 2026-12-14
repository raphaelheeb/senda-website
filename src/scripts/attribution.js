// Where a visitor came from, kept in this browser only and sent along with a reservation
// (configure.js), so the order sheet shows which channel brought each reservation.
// No cookie, nothing sent anywhere else. Two records in localStorage:
//   senda_src_first  the first visit (kept 180 days)
//   senda_src_last   the latest visit that came with a campaign link or from another site
(function () {
  var FIRST = "senda_src_first";
  var LAST = "senda_src_last";
  var MAX_AGE = 180 * 24 * 60 * 60 * 1000;

  function read(key) {
    try { return JSON.parse(window.localStorage.getItem(key) || "null"); } catch (e) { return null; }
  }
  function write(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function cut(v, n) { return String(v || "").slice(0, n); }

  var params = new URLSearchParams(window.location.search);
  var ref = "";
  try {
    var r = document.referrer ? new URL(document.referrer) : null;
    if (r && r.hostname !== window.location.hostname && !/(^|\.)sendabikes\.com$/.test(r.hostname)) ref = r.hostname.replace(/^www\./, "");
  } catch (e) {}

  var touch = {
    source: cut(params.get("utm_source"), 60),
    medium: cut(params.get("utm_medium"), 60),
    campaign: cut(params.get("utm_campaign"), 80),
    content: cut(params.get("utm_content"), 80),
    referrer: cut(ref, 80),
    landing: cut(window.location.pathname, 120),
    at: new Date().toISOString().slice(0, 10),
  };
  var external = !!(touch.source || touch.referrer);

  var first = read(FIRST);
  if (!first || !first.at || Date.now() - Date.parse(first.at) > MAX_AGE) write(FIRST, touch);
  if (external) write(LAST, touch);

  window.SENDA = window.SENDA || {};
  window.SENDA.attribution = function () {
    return { first: read(FIRST), last: read(LAST) };
  };

  // Clarity events for the funnel (configurator opened -> details started -> reservation sent).
  // Only does something when Clarity runs, i.e. after cookie consent and outside ?notrack browsers.
  window.sendaTrack = function (name) {
    try { if (typeof window.clarity === "function") window.clarity("event", name); } catch (e) {}
  };
  // Tag the session with its source, so recordings and heatmaps can be filtered by channel.
  try {
    if (typeof window.clarity === "function") {
      var cur = read(LAST) || read(FIRST) || {};
      window.clarity("set", "source", cur.source || cur.referrer || "direct");
      if (cur.campaign) window.clarity("set", "campaign", cur.campaign);
    }
  } catch (e) {}

  // Every click on an email link (fitting, test ride, contact) counts as a contact.
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href^="mailto:"]') : null;
    if (a) window.sendaTrack("contact_email");
  });
})();

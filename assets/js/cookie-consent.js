(function () {
  var CONSENT_KEY = 'senda_cookie_consent';
  var EXCLUDE_KEY = 'senda_analytics_excluded';
  var CLARITY_ID = 'yfglzumxgg';
  var PRODUCTION_HOSTS = ['sendabikes.com', 'www.sendabikes.com'];

  // Only the live site is measured. Preview builds, localhost and workers.dev URLs
  // load neither Clarity nor the banner, so testing never shows up in the data.
  if (PRODUCTION_HOSTS.indexOf(window.location.hostname) === -1) { return; }

  function store(method, key, value) {
    try { return window.localStorage[method](key, value); } catch (e) { return null; }
  }

  // One-time opt-out for site owners/team: visiting any page with ?notrack=1
  // permanently excludes this browser from analytics (stored in localStorage).
  // Use ?notrack=0 to undo it on a given browser.
  var params = new URLSearchParams(window.location.search);
  if (params.has('notrack')) {
    if (params.get('notrack') === '0') {
      store('removeItem', EXCLUDE_KEY);
    } else {
      store('setItem', EXCLUDE_KEY, '1');
    }
  }
  if (store('getItem', EXCLUDE_KEY) === '1') { return; }

  function loadClarity() {
    (function (c, l, a, r, i, t, y) {
      c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
      t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i;
      y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
    })(window, document, 'clarity', 'script', CLARITY_ID);
    // Tell Clarity the visitor accepted analytics cookies (Consent API v2). Without this signal
    // Clarity runs cookieless for Swiss/EEA/UK visitors: a new ID per page view, every visitor "new".
    // Ads storage stays denied: the banner asks about analytics only.
    window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
  }

  var consent = store('getItem', CONSENT_KEY);
  if (consent === 'accepted') { loadClarity(); return; }
  if (consent === 'declined') { return; }

  var isGerman = (document.documentElement.lang || '').toLowerCase().indexOf('de') === 0;
  var text = isGerman ? {
    msg: 'Wir verwenden Cookies, um zu verstehen, wie die Website genutzt wird.',
    link: 'Mehr erfahren',
    accept: 'Akzeptieren',
    decline: 'Ablehnen'
  } : {
    msg: 'We use cookies to understand how the site is used.',
    link: 'Learn more',
    accept: 'Accept',
    decline: 'Decline'
  };

  function inject() {
    var style = document.createElement('style');
    // Brand look: white panel, ink text, Inter for the sentence, JetBrains Mono for the buttons, square corners.
    // Falls back to system fonts on pages without the SENDA stylesheet.
    style.textContent =
      '#senda-cookie-banner{position:fixed;left:0;right:0;bottom:0;z-index:9999;background:#fff;color:#151515;' +
      'border-top:1px solid #d2d2d2;font-family:var(--sans,"Inter",system-ui,sans-serif);' +
      'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px 32px;' +
      'padding:20px max(var(--margin,24px),calc((100vw - var(--max,1600px))/2))}' +
      '#senda-cookie-banner p{margin:0;font-size:15px;line-height:1.5;color:#444;max-width:44em}' +
      '#senda-cookie-banner a{color:#151515;text-decoration:underline;text-underline-offset:3px}' +
      '#senda-cookie-banner .senda-cc-actions{display:flex;align-items:center;gap:24px;flex-shrink:0}' +
      '#senda-cookie-banner button{font-family:var(--mono,"JetBrains Mono",ui-monospace,monospace);font-size:12px;font-weight:400;' +
      'letter-spacing:.06em;text-transform:uppercase;cursor:pointer;border-radius:0;transition:opacity .2s}' +
      '#senda-cookie-banner .senda-cc-accept{background:#151515;color:#fff;border:1px solid #151515;padding:12px 22px}' +
      '#senda-cookie-banner .senda-cc-accept:hover{opacity:.85}' +
      '#senda-cookie-banner .senda-cc-decline{background:none;color:#151515;border:0;border-bottom:1px solid #151515;padding:2px 0}' +
      '#senda-cookie-banner .senda-cc-decline:hover{opacity:.6}' +
      '@media(max-width:640px){#senda-cookie-banner{padding:16px 20px;gap:14px}#senda-cookie-banner p{font-size:14px}}';
    document.head.appendChild(style);

    var banner = document.createElement('div');
    banner.id = 'senda-cookie-banner';
    banner.setAttribute('role', 'dialog');
    banner.setAttribute('aria-label', isGerman ? 'Cookie-Hinweis' : 'Cookie notice');
    banner.innerHTML =
      '<p>' + text.msg + ' <a href="/legal/privacy.html">' + text.link + '</a></p>' +
      '<div class="senda-cc-actions">' +
      '<button type="button" class="senda-cc-decline">' + text.decline + '</button>' +
      '<button type="button" class="senda-cc-accept">' + text.accept + '</button>' +
      '</div>';
    document.body.appendChild(banner);

    banner.querySelector('.senda-cc-accept').addEventListener('click', function () {
      store('setItem', CONSENT_KEY, 'accepted');
      loadClarity();
      banner.remove();
    });
    banner.querySelector('.senda-cc-decline').addEventListener('click', function () {
      store('setItem', CONSENT_KEY, 'declined');
      banner.remove();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inject);
  } else {
    inject();
  }
})();

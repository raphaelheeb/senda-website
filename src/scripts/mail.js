// Restores email addresses that the build keeps out of the HTML (see src/_lib/protect-email.js).
// data-m: the address reversed, "|" for "@". On links, data-q: the mailto query (e.g. ?subject=Fitting).
(function () {
  function restore() {
    var nodes = document.querySelectorAll("[data-m]");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var email = el.getAttribute("data-m").split("").reverse().join("").replace("|", "@");
      var shown = email.replace("@", " [at] ");
      if (el.tagName === "A") {
        el.setAttribute("href", "mailto:" + email + (el.getAttribute("data-q") || ""));
        // Only the text that shows the address is swapped; other link text stays as it is.
        for (var c = el.firstChild; c; c = c.nextSibling) {
          if (c.nodeType === 3 && c.nodeValue.indexOf(shown) !== -1) c.nodeValue = c.nodeValue.split(shown).join(email);
        }
      } else {
        el.textContent = email;
      }
      el.removeAttribute("data-m");
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", restore);
  else restore();
})();

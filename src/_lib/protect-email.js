// Keeps email addresses out of the built HTML, so harvesting bots do not find them.
// Visitors see no difference: /scripts/mail.js puts each address back together in the browser.
//
//   <a href="mailto:x@y.ch?subject=Hi">x@y.ch</a>
//     -> <a href="/service/" data-m="hc.y|x" data-q="?subject=Hi">x [at] y.ch</a>   (link restored by mail.js)
//   plain text x@y.ch
//     -> <span data-m="hc.y|x">x [at] y.ch</span>                   (text restored by mail.js)
//   inside <script> (JSON, JS strings)
//     -> the "@" written as the escape @                     (same value once parsed)
//
// data-m holds the address reversed, with "|" in place of "@". Without JavaScript the
// readable fallback "x [at] y.ch" stays.

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

export const encode = (email) => email.replace("@", "|").split("").reverse().join("");
export const fallback = (email) => email.replace("@", " [at] ");
const span = (email) => `<span data-m="${encode(email)}">${fallback(email)}</span>`;

export function protectEmails(html, contactUrl = "/service/") {
  if (!html.includes("@")) return html;

  // Split into <script>/<style> blocks, tags, and text, and treat each on its own.
  const parts = html.split(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<!--[\s\S]*?-->|<[^>]+>)/i);
  let out = "";
  let inMailto = false;
  for (const part of parts) {
    if (!part) continue;
    if (/^<script\b/i.test(part)) {
      out += part.replace(EMAIL, (m) => m.replace("@", "\\u0040"));
    } else if (/^<(style\b|!--)/i.test(part)) {
      out += part;
    } else if (part.startsWith("<")) {
      const mailto = part.match(/^<a\b([^>]*?)\shref="mailto:([^"?]+)(\?[^"]*)?"([^>]*)>$/i);
      if (mailto) {
        const [, before, email, query = "", after] = mailto;
        // Without JavaScript the link leads to the contact details on the service page.
        out += `<a${before} href="${contactUrl}" data-m="${encode(email)}"${query ? ` data-q="${query}"` : ""}${after}>`;
        inMailto = true;
      } else {
        if (/^<\/a>/i.test(part)) inMailto = false;
        out += part;
      }
    } else {
      // Text: inside a protected link the address is only shown, so the fallback text is enough;
      // elsewhere it becomes a span that mail.js restores.
      out += part.replace(EMAIL, (m) => (inMailto ? fallback(m) : span(m)));
    }
  }
  return out;
}

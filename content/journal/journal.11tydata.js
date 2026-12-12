// Journal posts in English and German.
// A post gets its German page (/de/journal/<slug>/) as soon as its front matter has a `de:` block
// with at least a title. Until then the German overview lists it in English, linked to the English post.
//
//   de:
//     title: …
//     excerpt: …
//     imageAlt: …        (optional, also imageCaption and detailImageAlt)
//     body: |
//       Paragraphs in Markdown, separated by an empty line.
export default {
  layout: "layouts/post.liquid",
  pagination: {
    data: "site.langs",
    size: 1,
    alias: "lang",
    addAllPagesToCollections: true,
    // Build the German page only once the post has German text.
    before: (langs, data) => (data.de && data.de.title ? langs : langs.filter((l) => l !== "de")),
  },
  permalink: "{% if lang == 'de' %}/de{% endif %}/journal/{{ page.fileSlug }}/",
  eleventyComputed: {
    // Dated in the future: only in previews until that day (see launch-scope in eleventy.config.js)
    scheduled: (data) => Boolean(data.date) && new Date(data.date) > new Date(),
  },
};

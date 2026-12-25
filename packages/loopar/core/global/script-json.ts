/**
 * JSON to write inside a <script> element. `<` goes as its JSON escape, so no
 * value (a comment, a page's text…) can close the element: `</script>` in the
 * data would end it early and let what follows run as HTML. JSON.parse and
 * the JS engine read it back as `<`.
 */
export function scriptJson(value: unknown): string {
  return (JSON.stringify(value) ?? "null").replace(/</g, "\\u003c");
}

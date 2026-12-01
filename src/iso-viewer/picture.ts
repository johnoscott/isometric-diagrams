// (0.41.0) A host's own SVG picture, made ready for a page whose CSP takes no inline style (the <isometric-diagram> element,
// `el.picture`): its style elements become one stylesheet the page adopts, its style attributes go on as CSSOM. Nothing
// here knows what the picture is of.

/** the text of the picture's style elements, as CSS (a style element's text may be escaped, or in CDATA) */
const cssOf = (t: string) => t.replace(/^\s*<!\[CDATA\[/, '').replace(/\]\]>\s*$/, '').replace(/<\\\//g, '</')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

/** The picture without style elements or style attributes, and its CSS: its own `css` and its style elements' text, in
 *  that order. `style(root)` puts its style attributes back, as CSSOM, on the picture once it is in the page. */
export function splitStyles(svg: string, css = ''): { svg: string; css: string; style(root: Element): void } {
  const sheets: string[] = css ? [css] : [];
  const out = svg.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/g, (_, t: string) => { sheets.push(cssOf(t)); return ''; }).replace(/<style\b[^>]*\/>/g, '')
    .replace(/(<[^>]*?\s)style="/g, '$1data-iso-style="');
  return {
    svg: out,
    css: sheets.join('\n'),
    style(root) { for (const e of Array.from(root.querySelectorAll<SVGElement | HTMLElement>('[data-iso-style]'))) e.style.cssText = e.getAttribute('data-iso-style')!; },
  };
}

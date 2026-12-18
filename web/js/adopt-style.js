// The application's style sheets built at run time (#6926), constructed and adopted by their document rather than put in
// a <style> element: the pages' Content-Security-Policy applies style sheets of their origin and their own inline ones
// by hash, so that a <style> injected into a page is not applied, and governs no constructed sheet. The emulator's
// style, a drawing's comparison's colours, the print views' pages (written into a window that inherits the page's
// policy) and CodeMirror's (style-mod-adopted.js) go this way.

import { trustedHtml } from '../../core/trusted-types.js';

/** A style sheet of `css` adopted by `doc` (after its others; its text kept as written, `text`: a print view's page
 *  read back whole) -> a function that removes it. */
export function adoptStyle(css, doc = document) {
  const sheet = new doc.defaultView.CSSStyleSheet();
  sheet.replaceSync(css);
  sheet.text = css;
  doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
  return () => { doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((s) => s !== sheet); };
}

/** The page `html` written into the window `win` (a print view's window or frame, which has the page's policy): its
 *  <style> elements' text taken out first and adopted, in their order, once it is written; taken out until none is
 *  left, so that one whose removal joins another's halves (`<sty<style></style>le>`) goes too (#7294). */
export function writePage(win, html) {
  const css = [];
  win.document.open(); win.document.write(trustedHtml(withoutStyles(html, css))); win.document.close();
  for (const text of css) adoptStyle(text, win.document);
}

/** The page `html` with its <style> elements taken out, their text pushed onto `css`. */
function withoutStyles(html, css) {
  let rest = html, was;
  do { was = rest; rest = rest.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (m, text) => { css.push(text); return ''; }); } while (rest !== was);
  return rest;
}

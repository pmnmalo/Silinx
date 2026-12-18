// Safe output (#2830): what a project names (a module, a port, a label, a comment, a file) reaches the page only as text.
// A project imported from outside carries anyone's text in every one of those fields, so:
// - every HTML sink of web/js (innerHTML / outerHTML assigned, insertAdjacentHTML, document.write, h()'s html:) is
//   given a constant string, or is one of the sinks reviewed below, whose project text goes through an escaping helper
//   (web/js/dom.js esc, highlightHdl, svgText…): a new sink built from a non-constant string fails here until it is
//   reviewed and listed (the counts only shrink); every spelling of a sink (#2986: ['innerHTML'], { html }, srcdoc,
//   parseFromString, setHTMLUnsafe…), in web/js and in the pages' inline scripts (web/*.html); the SVG and HTML
//   templates of core/ and server/ (graphicSvg…) escape their values too, or are reviewed;
// - the pages' Content Security Policy runs no inline script but the page's own (by hash), so an injection that
//   slipped through still could not run; the local server's pages have no 'unsafe-eval' (#4741: the compiled
//   simulator runs in its worker), the static editions keep it for their workers (started from Blobs, under the page's
//   policy); the dynamic code, whose generated code holds no name of the design (variables v<n>, numbers), is listed below.
// - a style sheet built from project text (#6934) escapes it with CSS.escape, and is reviewed below as the HTML sinks are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentSecurityPolicy } from '../server/csp.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// the sinks built from a non-constant string, reviewed (#2830): file -> how many. Their project text is escaped: esc()
// (web/js/dom.js), highlightHdl (web/js/highlight.js), sch-svg.js / schgraphics.js's escapers; the rest are numbers,
// counters, constant icons or values from a fixed list.
const REVIEWED = {
  'web/js/dom.js': 1,                 // h()'s html: option itself (each call site is scanned on its own)
  'web/js/editor.js': 1,              // a tooltip: names through esc
  'web/js/print-doc.js': 3,           // printPageHtml: the title and meta through esc, the body highlightHdl / esc / the live DOM
  'web/js/adopt-style.js': 1,         // writePage: document.write of the print views' page (printPageHtml, print.js printHtml) into their window
  'web/js/processes.js': 1,           // a constant status icon
  'web/js/tasks.js': 1,               // a constant icon
  'web/js/toolbar-menu.js': 1,        // a constant icon
};

const files = () => {
  const out = [];
  const walk = (rel) => {
    for (const d of fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true })) {
      const r = `${rel}/${d.name}`;
      if (d.isDirectory()) { if (d.name !== 'vendor') walk(r); } else if (d.name.endsWith('.js')) out.push(r);
    }
  };
  walk('web/js');
  return out;
};

// the HTML sinks of a source: the offset where each one's value starts. Every spelling: a property assigned (.innerHTML,
// ['innerHTML'], an iframe's srcdoc), set in an object (h()'s html: and its { html } shorthand, Object.assign's
// innerHTML:), a call that parses HTML (insertAdjacentHTML, document.write, setHTMLUnsafe, createContextualFragment,
// DOMParser's parseFromString, Document.parseHTMLUnsafe)
const SINKS = new RegExp([
  String.raw`\.(?:innerHTML|outerHTML|srcdoc)\s*\+?=(?!=)\s*`,
  String.raw`\[\s*(['"${'`'}])(?:innerHTML|outerHTML|srcdoc)\1\s*\]\s*\+?=(?!=)\s*`,
  String.raw`\binsertAdjacentHTML\(\s*[^,]+,\s*`,
  String.raw`\bdocument\.write(?:ln)?\(\s*`,
  String.raw`\.(?:setHTMLUnsafe|createContextualFragment|parseFromString)\(\s*`,
  String.raw`\bDocument\.parseHTMLUnsafe\(\s*`,
  String.raw`[{,]\s*(?:html|(['"]?)(?:innerHTML|outerHTML|srcdoc)\2)\s*:\s*`,
  // (h()'s { html } shorthand: the variable named html is the value)
  String.raw`(?<=\bh\(\s*(?:'[^'\n]*'|"[^"\n]*"|[\w.]+)\s*,\s*\{(?:[^{};]*?,)?\s*)(?=html\s*[,}])`,
].join('|'), 'g');
// a sink's name as a string anywhere else (el[prop] = v with prop 'innerHTML', Reflect.set…): a sink whatever its value
const SINK_NAME = /(?<![.\w])(['"`])(?:innerHTML|outerHTML|srcdoc)\1(?!\s*\]\s*\+?=(?!=)|\s*:)/g;

// the application's constant icons (web/js/icons.js and the editors' ICON tables): markup of its own, no project text
const ICON_EXPR = /^(?:icons|ICON|ICONS|DESIGN_ICON)(?:\.\w+|\[[\w.'"]+\])?(?:\s*\|\|\s*(?:icons\.\w+|''))?\s*[;,)}\n]/;

/** Whether the expression at `src[i]` is a constant string: '…', "…", or `…` with no ${…}, alone; or a constant icon. */
export function constantAt(src, i) {
  if (ICON_EXPR.test(src.slice(i, i + 80))) return true;
  const q = src[i];
  if (q !== "'" && q !== '"' && q !== '`') return false;
  let j = i + 1;
  for (; j < src.length && src[j] !== q; j++) {
    if (src[j] === '\\') j++;
    else if (q === '`' && src[j] === '$' && src[j + 1] === '{') return false;
    else if (q !== '`' && src[j] === '\n') return false;
  }
  // (the literal alone: not the start of a concatenation or a call)
  return /^\s*([;,)}\n]|$)/.test(src.slice(j + 1, j + 3));
}

/** The sinks of a source given a non-constant value: [{ line, text }]. */
export function nonConstantSinks(src) {
  const at = [];
  for (const m of src.matchAll(SINKS)) if (!constantAt(src, m.index + m[0].length)) at.push(m.index);
  for (const m of src.matchAll(SINK_NAME)) at.push(m.index);
  return at.sort((a, b) => a - b).map(i => {
    const line = src.slice(0, i).split('\n').length;
    return { line, text: src.split('\n')[line - 1].trim().slice(0, 120) };
  });
}

/** The inline scripts of an HTML page (not an import map, not a script of its own file): [{ src, line }], line the
 *  page's line the script starts on. */
export function inlineScripts(html) {
  const out = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=|\btype\s*=\s*["']?importmap/i.test(m[1])) continue;
    out.push({ src: m[2], line: html.slice(0, m.index + m[0].indexOf('>') + 1).split('\n').length });
  }
  return out;
}

test('the scanner: a constant string passes, anything built from a value is a sink to review', () => {
  const sinks = s => nonConstantSinks(s).length;
  assert.equal(sinks("el.innerHTML = '';"), 0);
  assert.equal(sinks('el.innerHTML = `<svg class="a"><rect/></svg>`;'), 0);
  assert.equal(sinks("h('div', { html: '<b>x</b>' })"), 0);
  assert.equal(sinks('el.innerHTML = name;'), 1);
  assert.equal(sinks('el.innerHTML = `<b>${name}</b>`;'), 1);
  assert.equal(sinks("el.innerHTML = '<b>' + name + '</b>';"), 1);
  assert.equal(sinks('el.innerHTML += row;'), 1);
  assert.equal(sinks('el.outerHTML = x;'), 1);
  assert.equal(sinks("el.insertAdjacentHTML('beforeend', `<i>${x}</i>`);"), 1);
  assert.equal(sinks("el.insertAdjacentHTML('beforeend', '<i></i>');"), 0);
  assert.equal(sinks('document.write(page);'), 1);
  assert.equal(sinks("h('div', { class: 'a', html: label })"), 1);
  assert.equal(sinks("h('button', { html: icons.remove, title: 'Remove' })"), 0, 'a constant icon');
  assert.equal(sinks("b.innerHTML = ICON[key];"), 0, 'a constant icon');
  assert.equal(sinks("b.innerHTML = icons[name] + label;"), 1);
  assert.equal(sinks('if (a.innerHTML === b) x();'), 0, 'a comparison is no sink');
  assert.equal(sinks('const s = host.outerHTML;'), 0, 'reading is no sink');

  // (#2986: the spellings the scan missed before, each a sink now)
  assert.equal(sinks("h('div', { class: 'a', html })"), 1, "h()'s { html } shorthand");
  assert.equal(sinks("h('div', { html, title: 't' })"), 1, "h()'s { html } shorthand");
  assert.equal(sinks('const { title, html } = view;'), 0, 'a destructuring is no sink');
  assert.equal(sinks("el['innerHTML'] = x;"), 1, 'a computed property');
  assert.equal(sinks("el['innerHTML'] = '';"), 0);
  assert.equal(sinks("const prop = 'innerHTML'; el[prop] = x;"), 1, "a property named in a string: el[prop] =");
  assert.equal(sinks("Object.assign(el, { innerHTML: x });"), 1, 'Object.assign');
  assert.equal(sinks("Object.assign(el, { innerHTML: '' });"), 0);
  assert.equal(sinks('frame.srcdoc = page;'), 1, "an iframe's srcdoc");
  assert.equal(sinks("new DOMParser().parseFromString(svg, 'image/svg+xml');"), 1, 'DOMParser');
  assert.equal(sinks('el.setHTMLUnsafe(x);'), 1, 'setHTMLUnsafe');
  assert.equal(sinks('Document.parseHTMLUnsafe(x);'), 1, 'Document.parseHTMLUnsafe');
  assert.equal(sinks('range.createContextualFragment(x);'), 1, 'createContextualFragment');
});

test("the pages' inline scripts: each one found with its line, not an import map nor a script of its own file", () => {
  const page = '<html>\n<script type="importmap">{"a": 1}</script>\n<script src="/x.js"></script>\n<script type="module">\n  el.innerHTML = name;\n</script>\n';
  const s = inlineScripts(page);
  assert.equal(s.length, 1);
  assert.equal(s[0].line, 4);
  assert.deepEqual(nonConstantSinks(s[0].src).map(x => s[0].line + x.line - 1), [5]);
});

test('every HTML sink of web/js is a constant string or a reviewed one (the reviewed counts only shrink)', () => {
  const got = {}, where = {};
  for (const f of files().filter(f => !TRUSTED_FILES.includes(f))) {
    const s = nonConstantSinks(fs.readFileSync(path.join(ROOT, f), 'utf8'));
    if (s.length) { got[f] = s.length; where[f] = s.map(x => `${f}:${x.line}: ${x.text}`); }
  }
  const unreviewed = Object.keys(got).filter(f => got[f] > (REVIEWED[f] || 0)).flatMap(f => where[f]);
  assert.deepEqual(unreviewed, [], 'HTML built from a non-constant string: use textContent / h() children, or escape every project text (esc) and list the file in REVIEWED');
  // (a reviewed sink gone: its count lowered, so that none comes back unreviewed)
  assert.deepEqual(Object.fromEntries(Object.keys(REVIEWED).filter(f => (got[f] || 0) < REVIEWED[f]).map(f => [f, got[f] || 0])), {});
});

// Trusted Types (#7168): the files whose HTML sinks go through the pages' policy (web/js/trusted-html.js), area by area
// until the whole of web/js does. In them every sink's value is a trustedHtml(…) call, never a string (an element emptied
// by replaceChildren(), as innerHTML = '' throws under Trusted Types), or h()'s html:, which dom.js passes through it;
// and every trustedHtml(…) argument and html: value is safe by its form (safeHtmlArg: a constant, a constant icon, an
// escaping helper's call, a template of these) or one of REVIEWED_HTML's, each with its reason.
const TRUSTED_FILES = [
  // the schematic and its symbols (#7168 phase 2a)
  'web/js/editor-icons.js', 'web/js/icons.js', 'web/js/palette.js', 'web/js/sch-curve.js', 'web/js/sch-dom.js',
  'web/js/sch-editor.js', 'web/js/sch-live-instance.js', 'web/js/sch-live.js', 'web/js/sch-palette.js', 'web/js/sch-panels.js',
  'web/js/sch-props.js', 'web/js/sch-render.js', 'web/js/sch-toolbar.js', 'web/js/sch-tools.js', 'web/js/schematic-hover.js',
  'web/js/schematic-render.js', 'web/js/schematic-view.js', 'web/js/side-fold.js', 'web/js/symbol-editor.js',
  'web/js/symbol-info.js',
  // the other drawings' editors and views (#7168 phase 2b)
  'web/js/asm-editor.js', 'web/js/asm-inspector.js', 'web/js/asm-pointer.js', 'web/js/asm-render.js',
  'web/js/circuit-editor.js', 'web/js/emulator-pcb.js', 'web/js/fpgaview-details.js', 'web/js/fpgaview.js',
  'web/js/fsm-editor.js', 'web/js/part-editor.js', 'web/js/petri-editor.js', 'web/js/pinplanner-board.js',
  'web/js/pinplanner.js', 'web/js/regmap-editor.js', 'web/js/truthtable.js', 'web/js/tt-link.js',
  'web/js/tt-results.js', 'web/js/tt-rows.js',
  // ISim, the wizards and the dialogs (#7168 phase 2c)
  'web/js/isim.js', 'web/js/isim-console.js', 'web/js/isim-debug.js', 'web/js/isim-menu.js', 'web/js/isim-objects.js',
  'web/js/isim-toolbar.js', 'web/js/isim-tree.js', 'web/js/c-source.js', 'web/js/chart-wizards.js',
  'web/js/device-picker.js', 'web/js/modwizard.js', 'web/js/new-source.js', 'web/js/tbwizard.js',
  'web/js/tbwizard-model.js', 'web/js/tbwizard-vectors.js', 'web/js/toolchain-dialog.js', 'web/js/wizards.js',
];

// the arguments of trustedHtml(…) (and h()'s html: values) of TRUSTED_FILES not safe by their form: file -> { the
// argument (argKey: its spaces collapsed; a long one, its first 80 characters and a hash of it all): why its project
// text is escaped }. An argument changed is reviewed again; one gone is taken out (the list only shrinks).
const REVIEWED_HTML = {
  'web/js/editor-icons.js': {
    '`${ICON[icon]}<span>${label}</span>`': "a constant icon and the editor's own label (a string of its code)",
  },
  'web/js/sch-curve.js': {
    'handleSvg(w, i, p)': "a curve's handle: its index and coordinates, numbers",
  },
  'web/js/sch-dom.js': {
    '`<svg class="se-svg" xmlns="${SVGNS}"> <defs> <pattern id="se-grid-${uidE}" widt… #1ca5c69d': 'the canvas: constants (the SVG namespace, the grid), a counter in its ids',
  },
  'web/js/sch-live-instance.js': {
    '`<div class="se-ptitle" data-no-i18n>${esc(selSym().name)} : ${esc(selSym().type… #9206c240': "the symbol's name and module through esc; its rows' pin names and values through esc",
  },
  'web/js/sch-live.js': {
    'controlsSvg()': 'the ports\' controls: port names and values through esc, coordinates numbers',
  },
  'web/js/sch-palette.js': {
    '`<g transform="translate(${r1(ox)},${r1(oy)}) scale(${r1(sc * 100) / 100})">${bo… #08970d90': "a symbol's preview: numbers, its body's geometry (sch-svg.js bodySvg)",
  },
  'web/js/sch-panels.js': {
    'foldChevron(folded ? away(p.toward) : p.toward)': 'a constant chevron',
  },
  'web/js/sch-render.js': {
    '`<rect class="sheet" x="0" y="0" width="${W}" height="${H}"/>` + `<rect class="g… #2757ef14': "the sheet: its size numbers, a counter in its ids; its name, language and description through esc",
    "parts.join('')": 'the drawing: names, nets, descriptions through esc (sch-svg.js, core/schgraphics.js graphicSvg); geometry numbers (normalizeDoc)',
    's': 'the selection and the tools\' overlay: names through esc, coordinates numbers',
  },
  'web/js/sch-toolbar.js': {
    "ICON['g' + t]": "a graphics tool's constant icon (GRAPHIC_TOOLS, a fixed list)",
  },
  'web/js/schematic-hover.js': {
    'html': 'tipHtml: names through esc; widths numbers',
  },
  'web/js/schematic-render.js': {
    'content()': 'the view: labels through esc; kinds and gates constants (core/schematic.js); coordinates numbers',
  },
  'web/js/schematic-view.js': {
    '` <svg class="sch-svg" xmlns="${SVGNS}"><g class="sch-vp"></g></svg> <div class=… #64fa8c44': 'the frame: the SVG namespace and constant icons',
    'html': 'the breadcrumb: paths, labels and the title through esc',
  },
  'web/js/side-fold.js': {
    'foldChevron(folded ? away : toward)': 'a constant chevron',
  },
  'web/js/symbol-editor.js': {
    'symbolSvg(s, def)': "sch-svg.js's symbolSvg: pin and module names through its esc; geometry numbers (#3755)",
  },
  'web/js/symbol-info.js': {
    'svg': "the symbol's drawing (opts.draw: sch-svg.js's symbolSvg), escaped as it is",
    'opts.highlight ? opts.highlight(d.hdl[hdlLang], hdlLang) : esc(d.hdl[hdlLang])': 'HDL through highlightHdl or esc',
  },
  'web/js/asm-editor.js': {
    '` <defs> <pattern id="${uid}-grid" width="${GRID}" height="${GRID}" patternUnits… #2142c8cc': "the canvas's definitions: constants (the grid), a counter in their ids",
  },
  'web/js/asm-pointer.js': {
    '`<path class="asm-edge-temp" d="${pathD(pts)}" marker-end="url(#${uid}-arr-sel)"… #77260582': "an edge being drawn: its points numbers, a counter in its marker's id",
  },
  'web/js/asm-render.js': {
    'blocksSvg(M)': "the ASM blocks' outlines: numbers",
    'edgesSvg(M, sel, sim)': 'the edges: ids and case values through esc, points numbers, classes from fixed lists',
    'nodesSvg(M, sel, sim, diagBy, enc, coverage)': 'the boxes: names, actions, conditions and state codes through esc; types from a fixed list; numbers',
  },
  'web/js/emulator-pcb.js': {
    'scopeIds(body, `b${++drawn}`)': "a board's drawing (its callers' art, the text through svgText), its ids made its own: a counter",
  },
  'web/js/fsm-editor.js': {
    '` <defs> <pattern id="${uid}-grid" width="${GRID}" height="${GRID}" patternUnits… #866a0806': "the canvas's definitions: constants (the grid), a counter in their ids",
  },
  'web/js/isim-objects.js': {
    '`<td class="c-chk"><input type="checkbox" ${inWave.has(sig) ? \'checked\' : \'\'} ti… #ec531b18': "a signal's row: its name and type through esc; its icon a constant one, chosen by its direction",
  },
  'web/js/isim-toolbar.js': {
    "Object.keys(UNITS).map(u => `<option>${esc(u)}</option>`).join('')": 'the time units (a fixed list) through esc',
  },
  'web/js/isim-tree.js': {
    "`<span class=\"twisty\">${hasKids ? (inst._isimOpen === false ? '▸' : '▾') : ''}</… #6101c7a1": "an instance's row: its name and module through esc, constant icons; badgesHtml: the module's language badges, from a fixed list",
    '`<span class="twisty">▸</span><span class="ico">${ICON.top}</span><span class="l… #bf644f05': "a top module's row: its name through esc, a constant icon; badgesHtml: its language badges, from a fixed list",
  },
};

// (a regular expression, not a division, after these: as REGEX_AFTER below)
const REGEX_BEFORE = /(?:^|[(,=:[!&|?{};+\-*%<>~^]|\b(?:return|typeof|case|in|of|void|delete|throw|new|else|yield|await))\s*$/;
/** Where the expression starting at `src[i]` ends: the first of `stops` at its own depth (outside brackets, strings,
 *  templates, comments and regular expressions). */
export function exprEnd(src, i, stops = ')') {
  let depth = 0;
  while (i < src.length) {
    const c = src[i];
    if (!depth && stops.includes(c)) return i;
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2); i = i < 0 ? src.length : i + 2; continue; }
    if (c === "'" || c === '"') { i++; while (i < src.length && src[i] !== c && src[i] !== '\n') i += src[i] === '\\' ? 2 : 1; i++; continue; }
    if (c === '`') {
      for (i++; i < src.length && src[i] !== '`';) {
        if (src[i] === '\\') i += 2;
        else if (src[i] === '$' && src[i + 1] === '{') i = exprEnd(src, i + 2, '}') + 1;
        else i++;
      }
      i++; continue;
    }
    if (c === '/' && REGEX_BEFORE.test(src.slice(Math.max(0, i - 12), i))) {
      let cls = false;
      for (i++; i < src.length && src[i] !== '\n' && (cls || src[i] !== '/'); i++) {
        if (src[i] === '\\') i++; else if (src[i] === '[') cls = true; else if (src[i] === ']') cls = false;
      }
      i++; continue;
    }
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    i++;
  }
  return i;
}

/** Where an expression's own operator `op` is ('+', '||', '?', ':'): its offsets outside brackets, strings, templates
 *  and regular expressions; not ++ / += / a unary +, not ?. / ??. */
function opsAt(a, op) {
  const at = [];
  for (let i = 0; ; ) {
    const j = exprEnd(a, i, op[0]);
    if (j >= a.length) return at;
    const next = a[j + 1] ?? '', prev = a.slice(0, j).trimEnd().slice(-1);
    const ok = op === '+' ? !'+='.includes(next) && a[j - 1] !== '+' && prev && !/[-+*/%=<>!&|?:(,[{]/.test(prev)
      : op === '?' ? !(next === '.' && !/\d/.test(a[j + 2] ?? '')) && next !== '?' && a[j - 1] !== '?'
      : op === '||' ? next === '|' : true;
    if (ok) at.push(j);
    i = j + (op === '||' ? 2 : 1);
  }
}
/** The operands of an expression's `op` at its own level ([a] when it has none). */
function operands(a, op) {
  const at = opsAt(a, op);
  if (!at.length) return [a];
  return [0, ...at.map(j => j + op.length)].map((s, k) => a.slice(s, k < at.length ? at[k] : a.length));
}
/** A conditional expression's [condition, its value if true, if false], or null. */
function ternary(a) {
  const q = opsAt(a, '?')[0];
  if (q === undefined) return null;
  let depth = 0;
  for (let i = q + 1; ; ) {
    const j = exprEnd(a, i, '?:');
    if (j >= a.length) return null;
    if (a[j] === '?' && opsAt(a.slice(j), '?')[0] === 0) depth++;
    else if (a[j] === ':' && !depth--) return [a.slice(0, q), a.slice(q + 1, j), a.slice(j + 1)];
    i = j + 1;
  }
}

const ESCAPING = /^(?:esc|xesc|escXml|escAttr|svgText|highlightHdl)\(/;
const ICON_ONLY = /^(?:icons|ICON|ICONS|DESIGN_ICON)(?:\.\w+|\[(?:\w+|'\w+'|"\w+")\])$/;
/** Whether an HTML argument is safe by its form: a constant string, a constant icon, an escaping helper's call, or a
 *  template whose every value is one of these. */
export function safeHtmlArg(arg) {
  const a = arg.trim();
  if (a[0] === '(' && exprEnd(a, 1) === a.length - 1) return safeHtmlArg(a.slice(1, -1));
  // (a choice between safe values, its condition never in the HTML; a concatenation or an || of safe values: #7168 2c)
  const t = ternary(a);
  if (t) return safeHtmlArg(t[1]) && safeHtmlArg(t[2]);
  for (const op of ['||', '+']) { const p = operands(a, op); if (p.length > 1) return p.every(safeHtmlArg); }
  if (ICON_ONLY.test(a)) return true;
  if (ESCAPING.test(a)) return exprEnd(a, a.indexOf('(') + 1) === a.length - 1;
  if (/^['"]/.test(a)) return exprEnd(a, 0, '+?:|&') === a.length && constantAt(a, 0);
  if (a[0] !== '`' || exprEnd(a, 0, '+?:|&,.[(') !== a.length) return false;
  const values = [];
  for (let i = 1; i < a.length - 1;) {
    if (a[i] === '\\') i += 2;
    else if (a[i] === '$' && a[i + 1] === '{') { const j = exprEnd(a, i + 2, '}'); values.push(a.slice(i + 2, j)); i = j + 1; }
    else i++;
  }
  return values.every(safeHtmlArg);
}

/** The HTML of a source that reaches its sinks: { line, arg, raw } for each trustedHtml(…) argument and h()'s html:
 *  value; raw: a sink given something else than trustedHtml(…) (or h()'s html:), with its line. */
export function trustedSinks(src) {
  const lineOf = i => src.slice(0, i).split('\n').length;
  const args = [], raw = [];
  for (const m of src.matchAll(/(?<!function\s+)\btrustedHtml\(/g)) {
    const s = m.index + m[0].length;
    args.push({ line: lineOf(m.index), arg: src.slice(s, exprEnd(src, s)) });
  }
  for (const m of src.matchAll(SINKS)) {
    const s = m.index + m[0].length;
    if (/^[{,]\s*html\s*:/.test(m[0])) args.push({ line: lineOf(m.index), arg: src.slice(s, exprEnd(src, s, ',}')) });
    else if (m[0] === '') args.push({ line: lineOf(m.index), arg: 'html' });
    else if (!src.startsWith('trustedHtml(', s)) raw.push(lineOf(m.index));
  }
  for (const m of src.matchAll(SINK_NAME)) raw.push(lineOf(m.index));
  return { args, raw: raw.sort((a, b) => a - b) };
}
/** A reviewed argument's key: the argument, its spaces collapsed; a longer one than 80 characters, its first 80 and a
 *  hash of the whole of it, so that a change anywhere in it is reviewed again. */
export function argKey(arg) {
  const a = arg.replace(/\s+/g, ' ').trim();
  return a.length <= 80 ? a : `${a.slice(0, 80)}… #${crypto.createHash('sha256').update(a).digest('hex').slice(0, 8)}`;
}

test('the Trusted Types scanner: a sink takes trustedHtml(…), whose argument is safe by its form or a reviewed one', () => {
  const safe = safeHtmlArg;
  assert.ok(safe("'<b>x</b>'"));
  assert.ok(safe('`<svg class="a"><rect/></svg>`'));
  assert.ok(safe('ICON.more') && safe('ICON[icon]') && safe("icons['file']"));
  assert.ok(safe('esc(name)') && safe('highlightHdl(src, lang)'));
  assert.ok(safe('`${ICON.check}<span>Check</span>`'));
  assert.ok(safe('`<td>${esc(p.name)}</td><td title="${esc(`a${b}`)}"></td>`'), 'an escaped value whatever it holds');
  assert.ok(!safe('name'));
  assert.ok(!safe('`<b>${name}</b>`'));
  assert.ok(!safe('`<b>${esc(a)}</b>${b}`'));
  assert.ok(!safe("'<b>' + name"));
  assert.ok(!safe('esc(a) + b'), 'more than the helper alone');
  assert.ok(!safe('`<b>`.replace(x, y)'), 'a template given to something else');
  assert.ok(!safe("ICON['g' + t]"));
  assert.ok(!safe("x ? '<b>' : name"));
  assert.ok(!safe('`${`${name}`}`'), 'a nested template is checked too');
  // (a choice, a concatenation, an || of safe values: #7168 2c)
  assert.ok(safe("v.found ? icons.ok : icons.err"));
  assert.ok(safe("`<i>${a ? (b === false ? '▸' : '▾') : ''}</i><b>${esc(n)}</b>`"));
  assert.ok(safe("`<b>x</b>` + `<i>${ICON.y}</i>`"));
  assert.ok(safe("icons[name] || icons.file"));
  assert.ok(safe("a?.b ? '<b>' : c ?? d ? '<i>' : ''"), 'optional chaining and ?? are no choice of their own');
  assert.ok(!safe("x ? name : '<b>'") && !safe("x ? a ? '' : name : ''"), 'a branch not safe');
  assert.ok(!safe("`<b>x</b>` + name") && !safe("name || ''"));
  // (a safe value mixed with an unsafe one, in a concatenation or a template: not safe)
  assert.ok(!safe('ICON.x + userText') && !safe('userText + esc(a)') && !safe("esc(a) + '<b>' + userText"));
  assert.ok(!safe('`${ICON.x}${userText}`') && !safe("`${c ? '<b>' : userText}`"));
  assert.ok(!safe("(c ? '' : '<b>') + userText") && !safe("ICON.x || userText"));
  assert.ok(!safe("+name"), 'a unary + is no concatenation');
  assert.ok(!safe("f(a ? '' : '')"), "a call's argument is no choice of the HTML's");
  // (a reviewed argument's key: a long one changed after its first 80 characters is another key)
  assert.equal(argKey('a(x,\n    y)'), 'a(x, y)');
  const long = `\`<g>${'<b></b>'.repeat(12)}\${a}</g>\``;
  assert.match(argKey(long), /^.{80}… #[0-9a-f]{8}$/);
  assert.notEqual(argKey(long), argKey(long.replace('${a}', '${b}')));

  const { args, raw } = trustedSinks([
    "el.innerHTML = trustedHtml(`<b>${esc(a)}</b>`);",
    "el.replaceChildren();",
    "el.innerHTML = '';",
    "el.innerHTML = x;",
    "root.insertAdjacentHTML('beforeend', trustedHtml(handle(w, i).split(/[)]/)[0]));",
    "h('button', { title: 't', html: ICON.more, onclick });",
    "h('div', { class: 'a', html });",
    "const p = 'outerHTML';",
    "export function trustedHtml(html) {}",
  ].join('\n'));
  assert.deepEqual(args, [
    { line: 1, arg: '`<b>${esc(a)}</b>`' },
    { line: 5, arg: 'handle(w, i).split(/[)]/)[0]' },
    { line: 6, arg: 'ICON.more' },
    { line: 7, arg: 'html' },
  ]);
  assert.deepEqual(raw, [3, 4, 8], "a string, even an empty one, a value not through the policy, a sink by its name");
});

test("Trusted Types: every HTML sink of the converted areas goes through trustedHtml(…), safe by its form or reviewed (#7168)", () => {
  const raw = [], unreviewed = [], used = new Set();
  for (const f of TRUSTED_FILES) {
    const s = trustedSinks(fs.readFileSync(path.join(ROOT, f), 'utf8'));
    raw.push(...s.raw.map(l => `${f}:${l}`));
    for (const { line, arg } of s.args) {
      if (safeHtmlArg(arg)) continue;
      const k = argKey(arg);
      if (REVIEWED_HTML[f]?.[k]) used.add(`${f}\0${k}`);
      else unreviewed.push(`${f}:${line}: ${JSON.stringify(k)}`);
    }
  }
  assert.deepEqual(raw, [], 'a sink given a string: trustedHtml(…) it, or empty the element with replaceChildren()');
  assert.deepEqual(unreviewed, [], 'HTML built from a value: escape every project text (esc…) or list the argument in REVIEWED_HTML with its reason');
  const stale = Object.entries(REVIEWED_HTML).flatMap(([f, r]) => Object.keys(r).filter(k => !used.has(`${f}\0${k}`)).map(k => `${f}: ${k}`));
  assert.deepEqual(stale, [], 'a reviewed argument no longer there: take it out of REVIEWED_HTML');
  assert.deepEqual(Object.keys(REVIEWED_HTML).filter(f => !TRUSTED_FILES.includes(f)), []);
  assert.deepEqual(TRUSTED_FILES.filter(f => !files().includes(f)), [], 'a converted file gone');
});

// the pages' inline scripts (web/*.html), reviewed as REVIEWED above (#2986)
const REVIEWED_PAGES = {
  'web/schematic-demo.html': 2,       // the hierarchy's names and the source's lines through esc; line numbers
};

test("every HTML sink of the pages' inline scripts (web/*.html) is a constant string or a reviewed one", () => {
  const got = {}, where = {};
  for (const f of fs.readdirSync(path.join(ROOT, 'web')).filter(f => f.endsWith('.html')).map(f => `web/${f}`)) {
    const s = inlineScripts(fs.readFileSync(path.join(ROOT, f), 'utf8'))
      .flatMap(({ src, line }) => nonConstantSinks(src).map(x => `${f}:${line + x.line - 1}: ${x.text}`));
    if (s.length) { got[f] = s.length; where[f] = s; }
  }
  const unreviewed = Object.keys(got).filter(f => got[f] > (REVIEWED_PAGES[f] || 0)).flatMap(f => where[f]);
  assert.deepEqual(unreviewed, [], 'HTML built from a non-constant string: use textContent, or escape every project text (esc) and list the page in REVIEWED_PAGES');
  assert.deepEqual(Object.fromEntries(Object.keys(REVIEWED_PAGES).filter(f => (got[f] || 0) < REVIEWED_PAGES[f]).map(f => [f, got[f] || 0])), {});
});

// The style sheets web/js writes (#6934): a project's text in a selector or a value could end its string and add rules of
// its own to the whole page, so a style sheet built from a non-constant string is reviewed as the HTML sinks are: file ->
// how many. Their project text goes through CSS.escape; the rest are numbers or the application's own constants.
const REVIEWED_STYLES = {
  'web/js/adopt-style.js': 2,         // adoptStyle's sheet itself (each call site is scanned on its own, #6926); a printed page's
                                      // <style> elements (writePage), the print views' HTML reviewed above
  'web/js/style-mod-adopted.js': 1,   // CodeMirror's style modules' rules (style-mod's, from the editor's own themes, #6926)
  'web/js/drawing-diff-view.js': 1,   // Compare's marks: the objects' keys through CSS.escape, the attributes from a fixed list
  'web/js/print-view.js': 1,          // the @page rule: a paper size and an orientation from fixed lists, a margin number
};

// the style sheets of a source: the offset where each one's text starts. A style element's text (h('style', …)'s child,
// or the textContent of one made by createElement('style')), a constructed sheet's replace / replaceSync, insertRule,
// adopt-style.js's adoptStyle (#6926)
function styleSinks(src) {
  const at = [];
  const re = [String.raw`\bh\(\s*(['"])style\1\s*,\s*\{[^{}]*\}\s*,\s*`, String.raw`\.(?:replaceSync|insertRule)\(\s*`, String.raw`(?<!function\s+)\badoptStyle\(\s*`];
  for (const m of src.matchAll(/\b(\w+)\s*=\s*[\w.]*createElement\(\s*['"]style['"]\s*\)/g)) re.push(String.raw`\b${m[1]}\.(?:textContent|innerText)\s*\+?=(?!=)\s*`);
  for (const m of src.matchAll(new RegExp(re.join('|'), 'g'))) if (!constantAt(src, m.index + m[0].length)) at.push(m.index);
  return at.sort((a, b) => a - b).map(i => {
    const line = src.slice(0, i).split('\n').length;
    return { line, text: src.split('\n')[line - 1].trim().slice(0, 120) };
  });
}

test('the style scanner: a constant style sheet passes, one built from a value is a sink to review', () => {
  const sinks = s => styleSinks(s).length;
  assert.equal(sinks("h('style', {}, '.a { color: red; }')"), 0);
  assert.equal(sinks('h(\'style\', {}, `\n.a { color: red; }\n`)'), 0);
  assert.equal(sinks('h(\'style\', {}, `[data-id="${id}"] { color: red; }`)'), 1);
  assert.equal(sinks("h('style', { media: 'print' }, rules(d))"), 1);
  assert.equal(sinks("h('div', {}, rules(d))"), 0, 'not a style element');
  assert.equal(sinks("const st = document.createElement('style');\nst.textContent = rule;"), 1);
  assert.equal(sinks("const st = d.createElement('style');\nst.textContent = '';"), 0);
  assert.equal(sinks("const p = document.createElement('p');\np.textContent = name;"), 0, 'not a style element');
  assert.equal(sinks('sheet.replaceSync(css);'), 1);
  assert.equal(sinks('adoptStyle(rules(d));'), 1, "adopt-style.js's helper (#6926)");
  assert.equal(sinks('adoptStyle(`\n.a { color: red; }\n`);'), 0);
  assert.equal(sinks('sheet.insertRule(`.a [x="${k}"] {}`);'), 1);
});

test('every style sheet of web/js built from a non-constant string is a reviewed one (the reviewed counts only shrink)', () => {
  const got = {}, where = {};
  for (const f of files()) {
    const s = styleSinks(fs.readFileSync(path.join(ROOT, f), 'utf8'));
    if (s.length) { got[f] = s.length; where[f] = s.map(x => `${f}:${x.line}: ${x.text}`); }
  }
  const unreviewed = Object.keys(got).filter(f => got[f] > (REVIEWED_STYLES[f] || 0)).flatMap(f => where[f]);
  assert.deepEqual(unreviewed, [], 'a style sheet built from a non-constant string: CSS.escape every project text and list the file in REVIEWED_STYLES');
  assert.deepEqual(Object.fromEntries(Object.keys(REVIEWED_STYLES).filter(f => (got[f] || 0) < REVIEWED_STYLES[f]).map(f => [f, got[f] || 0])), {});
});

// The markup core/ and server/ build (#2986): an SVG or HTML template (`<g …>${…}</g>`) whose values are not all
// through an escaping helper. core/'s reach the page through the sinks above (graphicSvg into sch-render.js's), so
// each one is reviewed: file -> how many such templates.
const MARKUP = {
  'core/schgraphics.js': 4,           // graphicSvg (into sch-render.js's sink): the id and text through its esc; the kind from a
                                      // fixed list, the coordinates numbers (normalizeGraphic), the parts it joins
  'core/isesch-graphics.js': 5,       // an ISE .sch file's graphics (a file, not the page): coordinates, numbers
  'core/isesch-export.js': 4,         // the ISE .sch file's shapes (a file, not the page): coordinates, numbers
  'core/petri.js': 4,                 // a PNML file (not the page): positions and counts, numbers; names through xesc
  'core/qr.js': 1,                   // qrSvg (#3637): the size and the modules' places, numbers it computes; the link's text
                                      // never in it (its bits only)
  'core/asm-gen.js': 1,               // an HDL comment naming <input>_meta, not markup
  'server/csp.js': 1,                 // the Content Security Policy's <meta>, its content escaped (& and ")
  'server/open-page.js': 2,           // the launcher's redirect page (#3409): the URL escaped as an attribute (& " <) and as
                                      // a script string (JSON.stringify, < escaped); the URL is the server's own, with its code
  'core/skin-svg.js': 2,              // a skin's drawing rebuilt (#6347): each name from its allow-list, each value matched
                                      // its grammar (no quote, < or &), shown as an image (data:), never in the page's markup
  'core/skins.js': 16,                // Silinx's own skins' drawings (#6347): constant numbers and colours, then rebuilt by
                                      // cleanSvg as a user's skin is
};
const MARKUP_TAG = /<\/?(?:svg|g|text|tspan|path|rect|line|circle|polyline|polygon|ellipse|div|span|b|i|a|p|br|li|ul|ol|table|tr|td|th|button|img|style|script|meta|iframe|pre|code|em|strong|sub|sup|label|input|select|option|small|h[1-6]|foreignObject|use|defs|title)[\s>/]/;
const ESCAPED = /^\s*(?:esc|xesc|escXml|escAttr|svgText|highlightHdl)\(/;
// (a regular expression, not a division, after these)
const REGEX_AFTER = /(?:^|[(,=:[!&|?{};+\-*%<>~^]|\b(?:return|typeof|case|in|of|void|delete|throw|new|else|yield|await))\s*$/;

/** The template literals of a source: [{ line, text, values }], text its constant parts (each ${…} a \0), values the
 *  ${…} expressions' source; comments, strings and regular expressions skipped. */
export function templates(src) {
  const out = [];
  const code = (i, brace) => {
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2); i = i < 0 ? src.length : i + 2; continue; }
      if (c === "'" || c === '"') { i++; while (i < src.length && src[i] !== c && src[i] !== '\n') i += src[i] === '\\' ? 2 : 1; i++; continue; }
      if (c === '`') { i = template(i); continue; }
      if (c === '/' && REGEX_AFTER.test(src.slice(Math.max(0, i - 12), i))) {
        let cls = false;
        for (i++; i < src.length && src[i] !== '\n' && (cls || src[i] !== '/'); i++) {
          if (src[i] === '\\') i++; else if (src[i] === '[') cls = true; else if (src[i] === ']') cls = false;
        }
        i++; continue;
      }
      if (c === '{') depth++;
      else if (c === '}') { if (brace && !depth) return i; depth--; }
      i++;
    }
    return i;
  };
  const template = (start) => {
    let j = start + 1, text = '';
    const values = [];
    while (j < src.length && src[j] !== '`') {
      if (src[j] === '\\') { text += src.slice(j, j + 2); j += 2; }
      else if (src[j] === '$' && src[j + 1] === '{') { const k = code(j + 2, true); values.push(src.slice(j + 2, k)); text += '\0'; j = k + 1; }
      else text += src[j++];
    }
    out.push({ line: src.slice(0, start).split('\n').length, text, values });
    return j + 1;
  };
  code(0, false);
  return out;
}

/** The markup templates of a source with a value not through an escaping helper: [line]. */
export function unescapedMarkup(src) {
  return templates(src).filter(t => MARKUP_TAG.test(t.text) && t.values.some(v => !ESCAPED.test(v))).map(t => t.line).sort((a, b) => a - b);
}

test('the markup scanner: a template of markup with a value not escaped, comments, strings and regular expressions skipped', () => {
  assert.deepEqual(unescapedMarkup('const a = `<g class="x">${name}</g>`;'), [1]);
  assert.deepEqual(unescapedMarkup('const a = `<g class="x">${esc(name)}</g>`;'), [], 'escaped');
  assert.deepEqual(unescapedMarkup('const a = `<g class="x"></g>`;'), [], 'constant');
  assert.deepEqual(unescapedMarkup('const a = `std::vector<${t}> v`;'), [], 'not markup');
  assert.deepEqual(unescapedMarkup('// `<b>${x}</b>`\nconst r = /`/, s = \'`\';\nconst a = `<text>${`${n}`}</text>`;'), [3],
    'a comment, a regular expression and a string skipped; a nested template is its own');
  assert.deepEqual(unescapedMarkup('const a = `<text x="${p.x}">${esc(p.label)}</text>`;'), [1], 'a number is reviewed too');
});

test('every markup template of core/ and server/ with a value not escaped is a reviewed one (the counts only shrink)', () => {
  const got = {}, where = {};
  const walk = (rel) => {
    for (const d of fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true })) {
      const r = `${rel}/${d.name}`;
      if (d.isDirectory()) { if (d.name !== 'vendor') walk(r); continue; }
      if (!d.name.endsWith('.js')) continue;
      const l = unescapedMarkup(fs.readFileSync(path.join(ROOT, r), 'utf8'));
      if (l.length) { got[r] = l.length; where[r] = l.map(n => `${r}:${n}`); }
    }
  };
  walk('core'); walk('server');
  const unreviewed = Object.keys(got).filter(f => got[f] > (MARKUP[f] || 0)).flatMap(f => where[f]);
  assert.deepEqual(unreviewed, [], 'SVG or HTML built from a value: escape every project text (esc) and list the file in MARKUP with its reason');
  assert.deepEqual(Object.fromEntries(Object.keys(MARKUP).filter(f => (got[f] || 0) < MARKUP[f]).map(f => [f, got[f] || 0])), {});
});

test("core/schgraphics.js's graphicSvg: a graphic's id and text reach the SVG as text", async () => {
  const { graphicSvg, normalizeGraphic } = await import('../core/schgraphics.js');
  const bad = `"><script>alert(1)</script><g x="`;
  const svg = graphicSvg(normalizeGraphic({ id: bad, kind: 'text', x: 10, y: 20, text: `a</text><script>x</script>\n<b>` }));
  assert.ok(!/<script|<b>/.test(svg), svg);
  assert.match(svg, /data-id="&quot;&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;&lt;g x=&quot;"/);
  assert.match(svg, /&lt;\/text&gt;&lt;script&gt;x&lt;\/script&gt;/);
  // (what it does not escape: the kind, from a fixed list, and the coordinates, numbers; normalizeGraphic keeps them so)
  assert.equal(normalizeGraphic({ id: 'g', kind: '"><script>', x: 1, y: 2, text: 't' }), null);
  assert.equal(normalizeGraphic({ id: 'g', kind: 'line', x1: '"><b>', y1: 0, x2: 10, y2: 10 }).x1, 0);
});

test('the escaping helper escapes every markup character', async () => {
  const { esc } = await import('../web/js/dom.js');
  assert.equal(esc(`<img src=x onerror="alert('1')">&`), '&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;');
  assert.equal(esc(null), '');
});

test('the Content Security Policy runs no injected script: no unsafe-inline script, no remote script but those given', () => {
  for (const meta of [false, true]) {
    const d = Object.fromEntries(contentSecurityPolicy({ hashes: ["'sha256-x'"], meta }).split('; ').map(x => { const [k, ...v] = x.split(' '); return [k, v]; }));
    assert.ok(!d['script-src'].includes("'unsafe-inline'"));
    assert.ok(!d['script-src'].some(s => /^(https?:|\*|data:|blob:)/.test(s)), d['script-src'].join(' '));
    assert.deepEqual(d['object-src'], ["'none'"]);
    assert.deepEqual(d['base-uri'], ["'none'"]);
    assert.deepEqual(d['default-src'], ["'self'"]);
  }
});

// the application's dynamic code, each reviewed (#2830), run in workers (#4741: none on the local server's pages)
const DYNAMIC = {
  'core/compiled-sim.js': 2,              // new Function of the simulator's generated code: v<n>, m<k>, f<k> and numbers, no design name
  'web/js/nextpnr-ice40-browser.js': 1,   // AsyncFunction of the toolchain's own module, fetched from the application's URLs
};
test("the application's dynamic code (new Function, eval) is the reviewed one: 'unsafe-eval' runs no project text", () => {
  const got = {};
  for (const dir of ['core', 'web/js', 'server']) {
    const walk = (rel) => {
      for (const d of fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true })) {
        const r = `${rel}/${d.name}`;
        if (d.isDirectory()) { if (d.name !== 'vendor') walk(r); continue; }
        if (!d.name.endsWith('.js')) continue;
        const src = fs.readFileSync(path.join(ROOT, r), 'utf8');
        // (eval( as a method's definition, `eval(e) {`, is not JavaScript's eval)
        const n = (src.match(/\bnew (?:Async)?Function\(|\bAsyncFunction\(|(?<![.\w])eval\((?![^)\n]*\)\s*\{)|\bset(?:Timeout|Interval)\(\s*['"`]/g) || []).length;
        if (n) got[r] = n;
      }
    };
    walk(dir);
  }
  assert.deepEqual(got, DYNAMIC);
});

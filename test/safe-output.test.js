// Safe output (#2830): what a project names (a module, a port, a label, a comment, a file) reaches the page only as text.
// A project imported from outside carries anyone's text in every one of those fields, so:
// - every HTML sink of web/js and of the pages' inline scripts (web/*.html) goes through the pages' Trusted Types
//   policy (core/trusted-types.js, #7168): its value a trustedHtml(…) call (or h()'s html:, which dom.js passes
//   through it), never a string, and that call's argument safe by its form (a constant, a module constant or its entry:
//   an icon, an escaping helper's call: web/js/dom.js esc, highlightHdl, svgText…, a template, a choice, a
//   concatenation of these) or one of the reviewed arguments below, each with its reason; every spelling of a sink (#2986: ['innerHTML'], { html },
//   srcdoc, parseFromString, setHTMLUnsafe…); the SVG and HTML templates of core/ and server/ (graphicSvg…) escape their
//   values too, or are reviewed;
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

test("the inline scripts' scanner: each one found with its line, not an import map nor a script of its own file", () => {
  const page = '<html>\n<script type="importmap">{"a": 1}</script>\n<script src="/x.js"></script>\n<script type="module">\n  el.innerHTML = name;\n</script>\n';
  const s = inlineScripts(page);
  assert.equal(s.length, 1);
  assert.equal(s[0].line, 4);
  assert.deepEqual(trustedSinks(s[0].src).raw.map(l => s[0].line + l - 1), [5]);
});

// the arguments of trustedHtml(…) (and h()'s html: values) of web/js and the pages not safe by their form: file -> { the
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
    'overlaySvg()': "the tools' overlay: geometry numbers; a symbol placed through sch-svg.js symbolSvg's esc, a graphic's by graphicGhost",
  },
  'web/js/schematic-hover.js': {
    'tipHtml(key, target)': 'a tooltip: names through esc; widths numbers',
  },
  'web/js/schematic-render.js': {
    'content()': 'the view: labels through esc; kinds and gates constants (core/schematic.js); coordinates numbers',
  },
  'web/js/schematic-view.js': {
    'crumbsHtml(bc, meta.title)': 'the breadcrumb: paths, labels and the title through esc',
  },
  'web/js/side-fold.js': {
    'foldChevron(folded ? away : toward)': 'a constant chevron',
  },
  'web/js/symbol-editor.js': {
    'symbolSvg(s, def)': "sch-svg.js's symbolSvg: pin and module names through its esc; geometry numbers (#3755)",
  },
  'web/js/symbol-info.js': {
    "opts.draw ? opts.draw(d.sym, d.def) : ''": "the symbol's drawing (opts.draw: sch-svg.js's symbolSvg), escaped as it is",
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
    "`<span class=\"twisty\">${hasKids ? (inst._isimOpen === false ? '▸' : '▾') : ''}</… #60987dcc": "an instance's row: its name (a test bench's label, its module tested after it, #9131) and module through esc, constant icons; badgesHtml: the module's language badges, from a fixed list",
    '`<span class="twisty">▸</span><span class="ico">${ICON.top}</span><span class="l… #2eeb7e0c': "a test bench's row: its label (its module tested after it, #9131) through esc, a constant icon; badgesHtml: its language badges, from a fixed list",
  },
  'web/js/adopt-style.js': {
    'withoutStyles(html, css)': "writePage: the print views' page (print-doc.js printPageHtml, print.js printHtml) without its <style> elements",
  },
  'web/js/print-doc.js': {
    'printPageHtml({ title: v.title || d.title, meta, body: v.body, css: v.css, app: … #0f1cc0f3': "a view's printed page: the title and meta through esc, the view's body (its own print view's)",
    'printPageHtml({ title, meta, body: textBody(d.editor.getValue(), langOf(d.path |… #3fc7dd7b': "a text's printed page: the title and meta through esc, the text through highlightHdl / esc",
    'printPageHtml({ title: d.title, meta, body: domSnapshot(d.el, { drop: CHROME }),… #726b3a78': "a document's printed page: the title and meta through esc, the body the live DOM's snapshot",
  },
  'web/schematic-demo.html': {
    "design.top ? li(design.top) : ''": "the hierarchy: the instances' paths, names and modules through esc",
    's.text.split(\'\\n\').map((l, i) => i + 1 === line ? `<span class="hl"><span class=… #c59cc282': "the source's lines through esc; line numbers",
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

const ESCAPERS = new Set(['esc', 'xesc', 'escXml', 'escAttr', 'svgText', 'highlightHdl']);
const ESCAPING = new RegExp(`^(?:${[...ESCAPERS].join('|')})\\(`);
// The module constants (#7168 2d): a module-level `const` (an icon table, a string, a function that wraps one) whose value
// reads nothing but strings, its own parameters and other module constants, of its module or imported from one, and
// that nothing changes but to another constant (icons.js's icons.truthtable = icons.algebra). An entry of such a table,
// by any key, is a constant: an unknown or inherited one (constructor, __proto__) is undefined or a function's text,
// never HTML from data.
const KEYWORDS = new Set(['true', 'false', 'null', 'undefined', 'typeof', 'void', 'new', 'in', 'of', 'instanceof']);
/** An expression's code with its strings' and templates' text blanked out (a template's ${…} kept), comments dropped. */
function codeOf(x) {
  let out = '';
  for (let i = 0; i < x.length;) {
    const c = x[i];
    if (c === '/' && x[i + 1] === '/') { while (i < x.length && x[i] !== '\n') i++; continue; }
    if (c === '/' && x[i + 1] === '*') { const j = x.indexOf('*/', i + 2); i = j < 0 ? x.length : j + 2; continue; }
    if (c === "'" || c === '"') { i++; while (i < x.length && x[i] !== c) i += x[i] === '\\' ? 2 : 1; i++; out += ' "" '; continue; }
    if (c === '`') {
      for (i++; i < x.length && x[i] !== '`';) {
        if (x[i] === '\\') i += 2;
        else if (x[i] === '$' && x[i + 1] === '{') { const j = exprEnd(x, i + 2, '}'); out += ` (${codeOf(x.slice(i + 2, j))}) `; i = j + 1; }
        else i++;
      }
      i++; out += ' "" '; continue;
    }
    out += c; i++;
  }
  return out;
}
/** The names an expression reads: its identifiers but property names (.x, an object's x:) and keywords; an arrow
 *  function's own parameters aside. */
export function namesRead(x) {
  const code = codeOf(x), own = new Set();
  const arrow = /^\s*(?:\(([^()]*)\)|([\w$]+))\s*=>/.exec(code);
  if (arrow) for (const p of (arrow[1] ?? arrow[2]).split(',')) { const m = /^\s*([\w$]+)/.exec(p); if (m) own.add(m[1]); }
  const out = new Set();
  for (const m of code.matchAll(/(?<![.\w$])[A-Za-z_$][\w$]*/g)) {
    const before = code.slice(0, m.index), after = code.slice(m.index + m[0].length);
    if (/[{,]\s*$/.test(before) && /^\s*:/.test(after)) continue;
    if (!KEYWORDS.has(m[0]) && !own.has(m[0])) out.add(m[0]);
  }
  return out;
}
/** A source's module-level consts [{ name, value }] and imports from web/js modules [{ name, as, from }]. */
function declarations(src) {
  const decls = [], imports = [];
  for (const m of src.matchAll(/^(?:export )?const ([\w$]+) = /gm)) {
    const at = m.index + m[0].length;
    // (its other declarators: const A = …, B = …)
    const [value, ...more] = operands(src.slice(at, exprEnd(src, at, ';\n')), ',');
    decls.push({ name: m[1], value });
    for (const d of more) { const n = /^\s*([\w$]+)\s*=([\s\S]*)$/.exec(d); if (n) decls.push({ name: n[1], value: n[2] }); }
  }
  for (const m of src.matchAll(/^import \{([^}]*)\} from '\.\/([\w-]+\.js)'/gm)) {
    for (const part of m[1].split(',')) {
      const n = /^\s*([\w$]+)(?:\s+as\s+([\w$]+))?\s*$/.exec(part);
      if (n) imports.push({ name: n[1], as: n[2] ?? n[1], from: `web/js/${m[2]}` });
    }
  }
  return { decls, imports };
}
/** The names of `consts` a source changes but to a constant: an entry assigned another value (NAME.x = v, NAME[k] = v),
 *  added to (+=), Object.assign'd or deleted. */
function changedNames(src, consts) {
  const out = new Set();
  for (const m of src.matchAll(/(?<![.\w$])([\w$]+)(?:\.[\w$]+|\[[^\]\n]*\])\s*(=(?!=)|[-+*/%|&^]=)\s*/g)) {
    if (!consts.has(m[1])) continue;
    const at = m.index + m[0].length;
    if (m[2] !== '=' || ![...namesRead(src.slice(at, exprEnd(src, at, ';\n')))].every(n => consts.has(n))) out.add(m[1]);
  }
  for (const m of src.matchAll(/\bObject\.assign\(\s*([\w$]+)|\bdelete\s+([\w$]+)/g)) if (consts.has(m[1] ?? m[2])) out.add(m[1] ?? m[2]);
  return out;
}
/** The module constants of each source ({ file: src }): file -> Set of the names, its own and those it imports. */
export function moduleConstants(sources) {
  const parsed = Object.fromEntries(Object.entries(sources).map(([f, src]) => [f, declarations(src)]));
  const banned = new Set();   // (`${file}\0${name}`: changed but to a constant, there or where it is imported)
  for (;;) {
    const out = Object.fromEntries(Object.keys(sources).map(f => [f, new Set()]));
    for (let more = true; more;) {
      more = false;
      for (const [f, { decls, imports }] of Object.entries(parsed)) {
        const add = n => { if (!out[f].has(n) && !banned.has(`${f}\0${n}`)) { out[f].add(n); more = true; } };
        for (const i of imports) if (out[i.from]?.has(i.name)) add(i.as);
        for (const d of decls) if ([...namesRead(d.value)].every(n => out[f].has(n) || ESCAPERS.has(n))) add(d.name);
      }
    }
    const before = banned.size;
    for (const [f, { imports }] of Object.entries(parsed)) {
      for (const n of changedNames(sources[f], out[f])) {
        banned.add(`${f}\0${n}`);
        for (const i of imports) if (i.as === n) banned.add(`${i.from}\0${i.name}`);
      }
    }
    if (banned.size === before) return out;
  }
}
/** Whether `a` is a module constant, or an entry of one (NAME.x, NAME[any key]). */
function constantEntry(a, consts) {
  const m = /^([\w$]+)/.exec(a);
  if (!m || !consts.has(m[1])) return false;
  let i = m[1].length;
  while (i < a.length) {
    if (a[i] === '.' && /^\.[\w$]+/.test(a.slice(i))) i += /^\.[\w$]+/.exec(a.slice(i))[0].length;
    else if (a[i] === '[') i = exprEnd(a, i + 1, ']') + 1;
    else return false;
  }
  return i === a.length;
}
/** Whether an HTML argument is safe by its form: a constant string, a module constant or its entry (`consts`: an
 *  icon table's), an escaping helper's call, a template whose every value is one of these, a choice between them, a
 *  concatenation or an || of them. */
export function safeHtmlArg(arg, consts = new Set()) {
  const a = arg.trim();
  const safe = x => safeHtmlArg(x, consts);
  if (constantEntry(a, consts)) return true;
  if (a[0] === '(' && exprEnd(a, 1) === a.length - 1) return safe(a.slice(1, -1));
  // (a choice between safe values, its condition never in the HTML; a concatenation or an || of safe values: #7168 2c)
  const t = ternary(a);
  if (t) return safe(t[1]) && safe(t[2]);
  for (const op of ['||', '+']) { const p = operands(a, op); if (p.length > 1) return p.every(safe); }
  if (ESCAPING.test(a)) return exprEnd(a, a.indexOf('(') + 1) === a.length - 1;
  if (/^['"]/.test(a)) return exprEnd(a, 0, '+?:|&') === a.length && constantAt(a, 0);
  if (a[0] !== '`' || exprEnd(a, 0, '+?:|&,.[(') !== a.length) return false;
  const values = [];
  for (let i = 1; i < a.length - 1;) {
    if (a[i] === '\\') i += 2;
    else if (a[i] === '$' && a[i + 1] === '{') { const j = exprEnd(a, i + 2, '}'); values.push(a.slice(i + 2, j)); i = j + 1; }
    else i++;
  }
  return values.every(safe);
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
  const tables = new Set(['ICON', 'icons']);   // (module constants: icon tables)
  const safe = a => safeHtmlArg(a, tables);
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
  assert.ok(safe("ICON['g' + t]"), "a constant table's entry, by any key");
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

test('the Trusted Types scanner: every spelling of a sink given a string is one not through the policy (#2986)', () => {
  const raw = src => trustedSinks(src).raw.length;
  for (const sink of ['el.innerHTML = X;', 'el.innerHTML += X;', 'el.outerHTML = X;', "el.insertAdjacentHTML('beforeend', X);",
    'document.write(X);', "el['innerHTML'] = X;", 'Object.assign(el, { innerHTML: X });', 'frame.srcdoc = X;',
    "new DOMParser().parseFromString(X, 'image/svg+xml');", 'el.setHTMLUnsafe(X);', 'Document.parseHTMLUnsafe(X);',
    'range.createContextualFragment(X);']) {
    assert.equal(raw(sink.replace('X', "''")), 1, sink);
    assert.equal(raw(sink.replace('X', 'name')), 1, sink);
    assert.equal(raw(sink.replace('X', 'trustedHtml(name)')), 0, sink);
  }
  assert.equal(raw("const prop = 'innerHTML'; el[prop] = x;"), 1, "a property named in a string: el[prop] =");
  assert.equal(raw('if (a.innerHTML === b) x();'), 0, 'a comparison is no sink');
  assert.equal(raw('const s = host.outerHTML;'), 0, 'reading is no sink');
  assert.equal(raw('const { title, html } = view;') + trustedSinks('const { title, html } = view;').args.length, 0, 'a destructuring is no sink');
  assert.deepEqual(trustedSinks("h('div', { html, title: 't' })").args, [{ line: 1, arg: 'html' }], "h()'s { html } shorthand");
  // (a module's own constant string, by its name: safe as the string is)
  // (a module constant, by its name: a constant string, a table of them, a function wrapping one; or an entry of one, by
  // any key; imported from another module's too; never one that is changed but to a constant, #7168 2d)
  const c = moduleConstants({
    'web/js/a.js': [
      "const S = (body, vb = '0 0 16 16') => `<svg viewBox=\"${vb}\">${body}</svg>`;",
      "const FOLDER = '<path/>';",
      "export const icons = { file: S(FOLDER + '<path/>'), 'a-b': '<i/>' };",
      'icons.old = icons.file;',
      "export const DOTS = '<svg/>';",
      'const T = `<b>${x}</b>`;',
      "let L = '<i/>';",
      "const DATA = { a: '<b/>', b: name };",
      "const MADE = makeIcons();",
      "const CHANGED = { a: '<b/>' };",
      'CHANGED[k] = userText;',
      "const ASSIGNED = { a: '<b/>' };",
      'Object.assign(ASSIGNED, more);',
    ].join('\n'),
    'web/js/b.js': "import { icons as I, DOTS } from './a.js';\nimport { ICON } from './c.js';\nexport const DESIGN = I.file;",
    'web/js/c.js': "export const ICON = { a: '<b/>' };",
    'web/js/d.js': "import { ICON } from './c.js';\nICON.x = window.name;",
  });
  assert.deepEqual([...c['web/js/a.js']].sort(), ['DOTS', 'FOLDER', 'S', 'icons']);
  assert.deepEqual([...c['web/js/b.js']].sort(), ['DESIGN', 'DOTS', 'I']);
  assert.deepEqual([...c['web/js/c.js']], [], 'a table another module changes to data');
  const ca = c['web/js/a.js'], cb = c['web/js/b.js'];
  assert.ok(safeHtmlArg('DOTS', ca) && safeHtmlArg('`${DOTS}<b>x</b>`', ca) && safeHtmlArg('icons.file', ca));
  assert.ok(safeHtmlArg('icons[key]', ca) && safeHtmlArg("icons[a.b[c]] || ''", ca) && safeHtmlArg('icons.file', ca));
  assert.ok(safeHtmlArg('I[name]', cb) && safeHtmlArg('DESIGN', cb));
  assert.ok(!safeHtmlArg('T', ca) && !safeHtmlArg('L', ca) && !safeHtmlArg('DOTS', new Set()), 'not a module constant');
  assert.ok(!safeHtmlArg('DATA[k]', ca) && !safeHtmlArg('MADE[k]', ca), 'a table with data in it, or made by a call');
  assert.ok(!safeHtmlArg('CHANGED[k]', ca) && !safeHtmlArg('ASSIGNED.a', ca), 'a table changed to data');
  assert.ok(!safeHtmlArg('S(name)', ca) && !safeHtmlArg('icons[k](x)', ca) && !safeHtmlArg('icons.file.replace(a, b)', ca), 'a call of one');
});

// web/js's sources and the pages' inline scripts (web/*.html): [{ f, src, line }], line the source's first line in its file
const sources = () => [
  ...files().map(f => ({ f, src: fs.readFileSync(path.join(ROOT, f), 'utf8'), line: 1 })),
  ...fs.readdirSync(path.join(ROOT, 'web')).filter(f => f.endsWith('.html')).map(f => `web/${f}`)
    .flatMap(f => inlineScripts(fs.readFileSync(path.join(ROOT, f), 'utf8')).map(({ src, line }) => ({ f, src, line }))),
];

test("Trusted Types: every HTML sink of web/js and the pages' scripts goes through trustedHtml(…), safe by its form or reviewed (#7168)", () => {
  const raw = [], unreviewed = [], used = new Set();
  const all = sources(), consts = moduleConstants(Object.fromEntries(files().map(f => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')])));
  for (const { f, src, line: first } of all) {
    const s = trustedSinks(src);
    raw.push(...s.raw.map(l => `${f}:${first + l - 1}`));
    for (const { line, arg } of s.args) {
      if (safeHtmlArg(arg, consts[f] ?? moduleConstants({ [f]: src })[f]) || (f === 'web/js/dom.js' && arg === 'v')) continue;   // (h()'s html: itself, each call site checked on its own)
      const k = argKey(arg);
      if (REVIEWED_HTML[f]?.[k]) used.add(`${f}\0${k}`);
      else unreviewed.push(`${f}:${first + line - 1}: ${JSON.stringify(k)}`);
    }
  }
  assert.deepEqual(raw, [], 'a sink given a string: trustedHtml(…) it, or empty the element with replaceChildren()');
  assert.deepEqual(unreviewed, [], 'HTML built from a value: escape every project text (esc…) or list the argument in REVIEWED_HTML with its reason');
  const stale = Object.entries(REVIEWED_HTML).flatMap(([f, r]) => Object.keys(r).filter(k => !used.has(`${f}\0${k}`)).map(k => `${f}: ${k}`));
  assert.deepEqual(stale, [], 'a reviewed argument no longer there: take it out of REVIEWED_HTML');
  // (no reviewed argument a bare variable: the call of the function that builds it, or its code)
  assert.deepEqual(Object.entries(REVIEWED_HTML).flatMap(([f, r]) => Object.keys(r).filter(k => /^[\w$]+$/.test(k)).map(k => `${f}: ${k}`)), []);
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

// the application's dynamic code, each reviewed (#2830), run in workers (#4741: none on the local server's pages): one
// indirect eval, core/trusted-types.js scriptFunction's (#7168), whose callers test/trusted-types.test.js lists with what
// each runs (the simulator's generated code: v<n>, m<k>, f<k> and numbers, no design name; the toolchain's own modules)
const DYNAMIC = {
  'core/trusted-types.js': 1,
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
        const n = (src.match(/\bnew (?:Async)?Function\(|\bAsyncFunction\(|(?<![.\w])eval\((?![^)\n]*\)\s*\{)|\(0,\s*eval\)|\bset(?:Timeout|Interval)\(\s*['"`]/g) || []).length;
        if (n) got[r] = n;
      }
    };
    walk(dir);
  }
  assert.deepEqual(got, DYNAMIC);
});

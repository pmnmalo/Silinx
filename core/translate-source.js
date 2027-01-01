// Silinx - an HDL source's translation to the other language (#2693, core/translate.js) but its two writers, given by who
// calls it: the page's start-up needs one of them only, a circuit's chips written in VHDL (core/circuit-hdl-core.js), and
// the names below (web/js/translation.js), the other loaded when a translation is opened (#5093, #9688). Isomorphic ES
// module: no DOM and no Node APIs.
import { langOfPath } from './compile.js';
import { parse as parseVhdl } from './vhdl/parser.js';
import { parse as parseVerilog } from './verilog/parser.js';
import { Untranslatable } from './translate-util.js';

const NAME = { vhdl: 'VHDL', verilog: 'Verilog' };
const parseAs = (lang, text, path) => (lang === 'vhdl' ? parseVhdl(text, path) : parseVerilog(text, path));

/** The language a module's HDL file is translated to in the Design pane: the project's Preferred Language when the
 *  file is in the other one, else null (no translation). */
export function translationLang(path, preferred) {
  const from = langOfPath(path);
  const to = preferred === 'verilog' ? 'verilog' : 'vhdl';
  return from && from !== to ? to : null;
}

/** The translated file's name: its own, of the other language's extension. */
export const translatedPath = (path, to) => String(path).replace(/\.(vhdl?|s?v)$/i, to === 'vhdl' ? '.vhd' : '.v');

// the lint's suppressions of a source (core/lint.js: "-- silinx: ignore latch" on a line, or on its own above one):
// Map(line → its text after "silinx:"), so that the translation keeps them with the statement they were by (#4414)
const IGNORE = /(?:--|\/\/)\s*silinx\s*:\s*(ignore\b[^\n]*)/i;
function lintPragmas(text) {
  const out = new Map();
  text.split('\n').forEach((l, i) => { const m = IGNORE.exec(l); if (m) out.set(i + 1, m[1].trim()); });
  return out;
}

/** translateSource (core/translate.js) with the writers given: { verilog: moduleToVerilog, vhdl: moduleToVhdl }, the one
 *  of the language it is translated to; namesOf: core/translate-names.js's, for a source with instances of what is not its own. */
export function translateWith(writers, text, options = {}) {
  // (to Verilog, an integer that may be negative beside one that never is, #12233: where every width is a number; else the source as without it)
  if (options.to === 'verilog') {
    const { unsure, ...r } = translated(writers, text, options, true);
    if (r.ok && !unsure) return r;
  }
  const { unsure, ...r } = translated(writers, text, options, false);
  return r;
}
function translated(writers, text, { path = 'input', to, sources = [] }, signs) {
  const from = langOfPath(path);
  const name = String(path).split('/').pop();
  const fail = errors => ({ ok: false, lang: to, errors, text: comment(to, [`${name} cannot be translated to ${NAME[to]}:`, ...errors.map(e => `  ${e.line ? `line ${e.line}: ` : ''}${e.message}`)]) });
  if (!from || !NAME[to] || from === to) return fail([{ line: null, message: `it is not a source in ${from === 'vhdl' ? 'Verilog' : 'VHDL'}` }]);
  let r;
  try { r = parseAs(from, text, path); } catch (e) { return fail([{ line: null, message: e.message }]); }
  const perr = (r.errors || []).filter(e => e.severity !== 'warning');
  if (perr.length) return fail(perr.map(e => ({ line: e.line, message: `${e.message} (the source has errors: check its syntax)` })));
  const files = new Map();   // (a unit -> its file)
  const others = sources.filter(s => s.path !== path && langOfPath(s.path) === from).flatMap(s => {
    try { const list = parseAs(from, s.text, s.path).units || []; for (const u of list) files.set(u, s.path); return list; } catch { return []; }
  });
  const units = r.units || [];
  for (const u of units) files.set(u, path);
  const errors = [], parts = [];
  let timescale = false, unsure = false;
  const renamed = [];
  if (!units.some(u => u.kind === 'module')) errors.push({ line: units[0]?.loc?.line ?? null, message: `a file with no ${from === 'vhdl' ? 'entity' : 'module'}` });
  // (what the types of a VHDL file's expressions are worked out from, #9759: its design's VHDL sources)
  const design = { files, sources: [{ path, text, standard: sources.find(s => s.path === path)?.standard }, ...sources.filter(s => s.path !== path && langOfPath(s.path) === from)] };
  // (an entity's last architecture, the one its module has, #10264: its own file's, then another's, in the sources' order)
  const order = u => { const k = sources.findIndex(s => s.path === files.get(u)); return k < 0 ? sources.length : k; };
  const all = [...units, ...others].sort((a, b) => order(a) - order(b));
  const lastArch = n => all.findLast(u => u.kind === 'architecture' && u.entity === n)?.name ?? all.find(u => u.kind === 'module' && u.name === n)?.arch ?? null;
  const fileOf = n => { const u = all.find(x => x.kind === 'module' && x.name === n), at = u && files.get(u); return at === undefined || at === null ? null : at === path ? text : sources.find(s => s.path === at).text; };
  const named = new Map();   // (once for each unit, not for each of its instances: it reads the sources)
  const names = n => {
    if (!named.has(n)) named.set(n, writers.namesOf?.(n, { file: fileOf(n), sources: [{ path, text }, ...sources.filter(s => s.path !== path)] }) ?? null);
    return named.get(n);
  };
  for (const u of units) {
    if (u.kind !== 'module') {
      if (from === 'vhdl' && u.kind === 'package') continue;   // (its declarations copied into the units that use it)
      errors.push({ line: u.loc?.line ?? null, message: `a ${u.kind} (only ${from === 'vhdl' ? 'entities and their architectures' : 'modules'} are translated)` });
      continue;
    }
    try {
      const o = from === 'vhdl'
        ? writers.verilog(u, { spell: spellings(text), packages: [...units, ...others].filter(x => x.kind === 'package'), design, lastArch, moduleNamed: n => all.find(u => u.kind === 'module' && u.name === n), pragmas: lintPragmas(text), namesOf: names, signs })
        : writers.vhdl(u, { modules: [...units, ...others].filter(x => x.kind === 'module') });
      parts.push(o.text);
      timescale ||= o.timescale;
      unsure ||= !!o.unsure;
      renamed.push(...o.renamed.filter(([a, b]) => !renamed.some(([c, d]) => a === c && b === d)));
    } catch (e) {
      if (!(e instanceof Untranslatable)) throw e;
      errors.push({ line: e.line, message: `${e.message} cannot be translated to ${NAME[to]}` });
    }
  }
  if (errors.length) return fail(errors);
  const head = [`${name}, translated from ${NAME[from]} by Silinx: read-only, the comments not carried over.`,
    ...(renamed.length ? [`Renamed (reserved words in ${NAME[to]}): ${renamed.map(([a, b]) => `${a} -> ${b}`).join(', ')}.`] : [])];
  const text2 = [comment(to, head), ...(timescale && to === 'verilog' ? ['`timescale 1ns / 1ps'] : []), '', parts.join('\n\n'), ''].join('\n');
  return { ok: true, lang: to, errors: [], text: text2, unsure };
}

const comment = (lang, lines) => lines.map(l => `${lang === 'vhdl' ? '--' : '//'} ${l}`.trimEnd()).join('\n');

// VHDL's names as the source writes them (the IR has them in lower case): the first spelling of each, outside comments
// and strings
export function spellings(text) {
  const map = new Map();
  for (const m of text.replace(/--.*$/gm, '').replace(/\b[bBoOxX]?"[^"\n]*"/g, '""').matchAll(/[A-Za-z][A-Za-z0-9_]*/g)) {
    const l = m[0].toLowerCase();
    if (!map.has(l)) map.set(l, m[0]);
  }
  return n => map.get(n) || n;
}

// A module's port renamed in the HDL sources that use the module (#7644: a drawing's input or output renamed, the
// instances following it): VHDL's named associations in its instances' port maps (u1 : entity work.m port map (old =>
// x), u2 : m port map (old(0) => y)) and its component declarations' ports (component m port (old : in std_logic)),
// in any letter case; Verilog's named connections (m u1 (.old(x))). Positional associations need nothing; an instance
// connected by .* (SystemVerilog's) cannot follow: said (`wildcards`). Comments and strings are left alone. Isomorphic.
import { escRegExp } from './escape.js';

// the text with its comments and strings blanked (the same length: the positions found in it are the text's)
function code(text, lang) {
  const re = lang === 'vhdl' ? /--[^\n]*|"(?:[^"\n]|"")*"/g : /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"/g;
  return text.replace(re, (m) => m.replace(/[^\n]/g, ' '));
}
// the index just after the parenthesis closing the one that opens at `open` in `c`, or -1
function closing(c, open) {
  let depth = 0;
  for (let i = open; i < c.length; i++) {
    if (c[i] === '(') depth++;
    else if (c[i] === ')' && --depth === 0) return i + 1;
  }
  return -1;
}

/** `text` (an HDL source in `lang`, vhdl or verilog) with the port `from` of the module `module` renamed `to` in the
 *  instances of the module and its component declarations: { text, count, wildcards } (count: the associations renamed;
 *  wildcards: the instances connected by .*, which cannot follow). */
export function renamePortInSource(text, lang, module, from, to) {
  const src = String(text ?? '');
  const c = code(src, lang);
  const spans = [];                           // [start, end, kind]: the parentheses to rename in
  const flags = lang === 'vhdl' ? 'gi' : 'g';
  if (lang === 'vhdl') {
    // an instance (label : [entity lib.]m | label : component m) then its port map; a component declaration's port
    const inst = new RegExp(`(:\\s*(?:entity\\s+\\w+\\s*\\.\\s*|component\\s+)?)${escRegExp(module)}\\b(\\s*\\(\\s*\\w+\\s*\\))?`, 'gi');
    for (let m; (m = inst.exec(c));) {
      const pm = /\bport\s+map\s*\(/i, rest = c.slice(m.index + m[0].length);
      const stop = rest.search(/;/);
      const at = rest.search(pm);
      if (at < 0 || (stop >= 0 && stop < at)) continue;
      const open = m.index + m[0].length + at + rest.slice(at).indexOf('(');
      const end = closing(c, open);
      if (end > 0) spans.push([open, end, 'map']);
    }
    const comp = new RegExp(`\\bcomponent\\s+${escRegExp(module)}\\b`, 'gi');
    for (let m; (m = comp.exec(c));) {
      const rest = c.slice(m.index + m[0].length), endComp = rest.search(/\bend\s+component\b/i);
      const at = rest.search(/\bport\s*\(/i);
      if (at < 0 || (endComp >= 0 && endComp < at)) continue;
      const open = m.index + m[0].length + at + rest.slice(at).indexOf('(');
      const end = closing(c, open);
      if (end > 0) spans.push([open, end, 'decl']);
    }
  } else {
    // m [#(…)] u1 [range] (…)
    const inst = new RegExp(`\\b${escRegExp(module)}\\s*(#\\s*\\()?`, 'g');
    for (let m; (m = inst.exec(c));) {
      let i = m.index + m[0].length;
      if (m[1]) { const e = closing(c, i - 1); if (e < 0) continue; i = e; }
      const head = /^\s*([A-Za-z_]\w*)\s*(\[[^\]]*\])?\s*\(/.exec(c.slice(i));
      if (!head || /^(module|input|output|inout|wire|reg)$/.test(head[1])) continue;
      const open = i + head[0].length - 1;
      const end = closing(c, open);
      if (end > 0) spans.push([open, end, 'conn']);
    }
  }
  if (!spans.length) return { text: src, count: 0, wildcards: 0 };
  const wildcards = spans.filter(([a, b, kind]) => kind === 'conn' && /\.\s*\*/.test(c.slice(a, b))).length;
  const word = lang === 'vhdl' ? `(?<![\\w.])${escRegExp(from)}(?![\\w])` : `\\.\\s*${escRegExp(from)}(?![\\w])`;
  const RULE = {
    map: new RegExp(`${word}(?=\\s*(?:\\([^()]*\\)\\s*)?=>)`, flags),
    decl: new RegExp(`${word}(?=\\s*[,:])`, flags),
    conn: new RegExp(`${word}(?=\\s*\\()`, flags),
  };
  let out = src, count = 0;
  for (const [a, b, kind] of spans.sort((x, y) => y[0] - x[0])) {
    const part = c.slice(a, b), hits = [];
    for (let m; (m = RULE[kind].exec(part));) hits.push(m.index + m[0].length - from.length);
    RULE[kind].lastIndex = 0;
    for (const p of hits.reverse()) { out = out.slice(0, a + p) + to + out.slice(a + p + from.length); count++; }
  }
  return { text: out, count, wildcards };
}

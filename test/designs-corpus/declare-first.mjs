// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
//
// A Verilog source's module-level declarations moved before their first use, for XST (#6720): XST
// refuses a name used before it is declared (ERROR:HDLCompilers:28 "'x' has not been declared"),
// which Yosys and Silinx accept (FemtoRV32 Quark declares `instr` after the decoder that reads it).
// The ISE comparison's projects (run.mjs --sizes) carry the moved text, built by both flows.
//
// Moved: a declaration (reg, wire, integer, localparam, parameter) at a module's top level whose name
// is used earlier in the module, and the declarations its own text names (a localparam of its range),
// in their order, right after the module's header; a wire's initial value stays where it was, as an
// `assign`. A declaration inside `ifdef / `else is moved inside the same conditions. The rest of the
// text (comments, lines) is unchanged; a source with no use before a declaration is returned as it is.

const DECL = new Set(['reg', 'wire', 'integer', 'localparam', 'parameter']);
// what opens and closes a nesting whose declarations are not the module's
const OPEN = new Set(['begin', 'function', 'task', 'generate', 'case', 'casex', 'casez', 'fork']);
const CLOSE = new Set(['end', 'endfunction', 'endtask', 'endgenerate', 'endcase', 'join']);

/** The text with its comments and strings blanked (same length, newlines kept): offsets stay the text's. */
export function maskComments(text) {
  let out = '', i = 0;
  const blank = s => s.replace(/[^\n]/g, ' ');
  while (i < text.length) {
    if (text.startsWith('//', i)) { const e = text.indexOf('\n', i); const j = e < 0 ? text.length : e; out += blank(text.slice(i, j)); i = j; }
    else if (text.startsWith('/*', i)) { const e = text.indexOf('*/', i + 2); const j = e < 0 ? text.length : e + 2; out += blank(text.slice(i, j)); i = j; }
    else if (text[i] === '"') { let j = i + 1; while (j < text.length && text[j] !== '"' && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1; j = Math.min(j + 1, text.length); out += blank(text.slice(i, j)); i = j; }
    else out += text[i++];
  }
  return out;
}

// a declaration's declarators: [{ name, init: [start, end] | null }] (top-level commas; offsets of the masked text)
function declarators(m, from, to) {
  const out = [];
  let depth = 0, start = from;
  const one = (a, b) => {
    const s = m.slice(a, b), eq = s.search(/(?<![=!<>])=(?!=)/);
    const name = (eq < 0 ? s : s.slice(0, eq)).match(/([A-Za-z_]\w*)\s*(\[[^\]]*\]\s*)*$/);
    if (name) out.push({ name: name[1], init: eq < 0 ? null : [a + eq + 1, b] });
  };
  for (let i = from; i < to; i++) {
    const c = m[i];
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (c === ',' && depth === 0) { one(start, i); start = i + 1; }
  }
  one(start, to);
  return out;
}

/** One module's top-level declarations: [{ kw, start, end (after its ;), head: [start, end], decls, cond: [directive lines] }]. */
function moduleDecls(m, bodyStart, bodyEnd) {
  const found = [], cond = [];   // cond: per open `ifdef, its directive lines so far
  const re = /`(ifdef|ifndef|elsif|else|endif)\b[^\n]*|\b[A-Za-z_]\w*\b/g;
  let depth = 0;
  re.lastIndex = bodyStart;
  for (let t; (t = re.exec(m)) && t.index < bodyEnd;) {
    const w = t[0];
    if (t[1]) {
      if (t[1] === 'ifdef' || t[1] === 'ifndef') cond.push([w.trim()]);
      else if (t[1] === 'endif') cond.pop();
      else cond.at(-1)?.push(w.trim());
      continue;
    }
    if (OPEN.has(w)) { depth++; continue; }
    if (CLOSE.has(w)) { depth--; continue; }
    if (depth || !DECL.has(w)) continue;
    const end = m.indexOf(';', t.index);
    if (end < 0 || end > bodyEnd) break;
    // the head: the keyword, signed, the range, up to the first declarator
    const head = m.slice(t.index, end).match(/^\w+(\s+(signed|unsigned|integer|reg|wire))*\s*(\[[^\]]*\]\s*)?/)[0];
    // an attribute just before it, (* onehot *), goes with it
    const before = m.slice(m.lastIndexOf('(*', t.index), t.index).match(/^\(\*[^;()]*\*\)\s*$/);
    found.push({ kw: w, start: before ? t.index - before[0].length : t.index, at: t.index, end: end + 1,
      head: [t.index, t.index + head.length], decls: declarators(m, t.index + head.length, end), cond: cond.map(c => [...c]) });
    re.lastIndex = end + 1;
  }
  return found;
}

/** The source with each module's declarations used before them moved first (the text itself when none is). */
export function declareFirst(text) {
  const m = maskComments(text);
  const edits = [];   // [start, end, replacement], then applied from the end
  const modRe = /\b(module|macromodule)\b/g;
  for (let mod; (mod = modRe.exec(m));) {
    const endMod = m.indexOf('endmodule', mod.index);
    if (endMod < 0) break;
    // the header's end: the first ; out of parentheses
    let depth = 0, hdr = -1;
    for (let i = mod.index; i < endMod; i++) {
      if (m[i] === '(') depth++;
      else if (m[i] === ')') depth--;
      else if (m[i] === ';' && depth === 0) { hdr = i + 1; break; }
    }
    if (hdr < 0) break;
    const all = moduleDecls(m, hdr, endMod);
    const used = (name, from, to, txt = m) => new RegExp(`(?<![\\w$\`])${name}(?![\\w$])`).test(txt.slice(from, to));
    // a use before: not a port's own declaration (input x; then reg x;), nor a name an earlier declaration declares
    // (the other branch's of an `ifdef)
    const uses = m.slice(0, endMod).replace(/\b(input|output|inout)\b[^;]*;/g, s => s.replace(/[^\n]/g, ' '));
    const blank = (txt, [a, b]) => txt.slice(0, a) + txt.slice(a, b).replace(/[^\n]/g, ' ') + txt.slice(b);
    const before = d => d.decls.some(x => used(x.name, hdr, d.at,
      all.filter(e => e.at < d.at && e.decls.some(y => y.name === x.name)).reduce((txt, e) => blank(txt, [e.at, e.end]), uses)));
    const moved = new Set(all.filter(before));
    // and the declarations they name (a range's localparam), declared before them
    for (let grown = true; grown;) {
      grown = false;
      for (const d of all) {
        if (moved.has(d)) continue;
        // (of a wire with initial values, its head only: they stay where they were)
        const named = h => [h.at, h.kw === 'wire' && h.decls.some(x => x.init) ? h.head[1] : h.end];
        if ([...moved].some(h => h.start > d.start && d.decls.some(x => used(x.name, ...named(h))))) { moved.add(d); grown = true; }
      }
    }
    if (!moved.size) { modRe.lastIndex = endMod; continue; }
    const lines = [];
    for (const d of all.filter(x => moved.has(x))) {
      const inits = d.kw === 'wire' && d.decls.some(x => x.init);
      const decl = inits
        ? `${text.slice(d.start, d.head[1])}${d.decls.map(x => x.name).join(', ')};`
        : text.slice(d.start, d.end);
      const wrap = d.cond.length ? `${d.cond.flat().join('\n')}\n${decl}\n${d.cond.map(() => '`endif').join('\n')}` : decl;
      lines.push(wrap);
      // left in its place: a wire's initial values as an assign, or nothing (a blank of its length's lines)
      const keep = inits ? `assign ${d.decls.filter(x => x.init).map(x => `${x.name} = ${text.slice(...x.init).trim()}`).join(', ')};` : '';
      edits.push([d.start, d.end, keep + text.slice(d.start, d.end).replace(/[^\n]/g, '').slice(keep.split('\n').length - 1)]);
    }
    edits.push([hdr, hdr, `\n // declared first for XST (the comparison with ISE)\n${lines.join('\n')}\n`]);
    modRe.lastIndex = endMod;
  }
  if (!edits.length) return text;
  let out = text;
  for (const [s, e, r] of edits.sort((a, b) => b[0] - a[0] || b[1] - a[1])) out = out.slice(0, s) + r + out.slice(e);
  return out;
}

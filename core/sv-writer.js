// Silinx - a drawing's HDL in SystemVerilog (#8034, phase 4, the maintainer's D3): the Verilog every drawing's generator
// writes (schematic, ASM chart, state diagram, truth table, Petri net, circuit, register map) rewritten in SystemVerilog's
// idiom, the same design: `reg` a `logic`; a `wire` with one driver at most a `logic` (an input's always), one connected to
// an inout or to a module this file does not define kept a `wire`; a clocked process writing only with `<=` the signals no
// other process writes an `always_ff`; a combinational one (`@*`) writing with `=` the signals no other process writes, each
// on every path (no latch), an `always_comb`. Every other process stays an `always` (a circuit's models: their timing, their
// tasks). The text read by silinx-hdl's own parser and lexer (the tokens' offsets: the edits made in place, the rest as it
// is: comments, layout). Isomorphic ES module.
import { tokenize } from '../packages/silinx-hdl/src/verilog/lexer.js';
import { parse } from '../packages/silinx-hdl/src/verilog/parser.js';

// the base names an expression (an assignment's target, a port's connection) writes
function names(e, out = new Set()) {
  if (!e || typeof e !== 'object') return out;
  if (Array.isArray(e)) { e.forEach(x => names(x, out)); return out; }
  if (e.op === 'ref') { out.add(e.name); return out; }
  for (const [k, v] of Object.entries(e)) if (k !== 'loc' && typeof v === 'object') names(v, out);
  return out;
}
// the base name an expression indexes (its target's): x of x, x[3], x[3:0]
const baseOf = e => (e?.op === 'ref' ? e.name : null);

// a statement's facts: the names it writes, its kinds of assignment, whether it calls a task, has a loop, waits
function facts(s, f = { writes: new Set(), blocking: false, nonblocking: false, call: false, other: false }) {
  if (!s || typeof s !== 'object') return f;
  if (Array.isArray(s)) { s.forEach(x => facts(x, f)); return f; }
  switch (s.kind) {
    case 'assign': targets(s.target, f.writes); if (s.delay) f.other = true; if (s.nonblocking) f.nonblocking = true; else f.blocking = true; break;
    case 'block': facts(s.stmts, f); if (s.decls?.length) f.other = true; break;
    case 'if': facts(s.then, f); facts(s.else, f); break;
    case 'case': for (const it of s.items || []) facts(it.body, f); facts(s.default, f); break;
    case 'call': f.call = true; break;
    case 'null': break;
    default: f.other = true;   // (a loop, a wait, an event: the process stays an always)
  }
  return f;
}
// an assignment target's written names: a signal, its bits or slices, a concatenation's (not the indexes it reads)
function targets(t, out) {
  if (!t) return out;
  if (t.op === 'ref') out.add(t.name);
  else if (t.op === 'concat') for (const x of t.parts || t.items || t.args || []) targets(x, out);
  else if (t.base || t.target || t.a) targets(t.base || t.target || t.a, out);
  return out;
}

// the names a statement writes whole on every path (a combinational process's: none left to a latch)
function always(s) {
  if (!s) return new Set();
  if (Array.isArray(s)) { const o = new Set(); for (const x of s) for (const n of always(x)) o.add(n); return o; }
  switch (s.kind) {
    case 'assign': return new Set([baseOf(s.target)].filter(Boolean));
    case 'block': return always(s.stmts);
    case 'if': { if (!s.else) return new Set(); const b = always(s.else); return new Set([...always(s.then)].filter(n => b.has(n))); }
    case 'case': {
      if (!s.default) return new Set();
      let o = always(s.default);
      for (const it of s.items || []) { const a = always(it.body); o = new Set([...o].filter(n => a.has(n))); }
      return o;
    }
    default: return new Set();
  }
}

// a module's drivers: per name, how many processes, continuous assignments and output connections write it; the names a
// connection to an inout or to a module this file does not define touches (kept wires)
function drivers(unit, modules) {
  const count = new Map(), kept = new Set();
  const add = n => count.set(n, (count.get(n) || 0) + 1);
  for (const d of unit.decls || []) {
    if (d.kind === 'signal' && d.net === 'wire' && d.init) add(d.name);
    if (d.kind === 'task') for (const n of facts(d.body).writes) add(n);
  }
  for (const it of unit.items || []) {
    if (it.kind === 'assign') for (const n of targets(it.target, new Set())) add(n);
    else if (it.kind === 'process') for (const n of facts(it.body).writes) add(n);
    else if (it.kind === 'instance') {
      const m = modules.get(it.module);
      it.conns.forEach((c, k) => {
        const port = m && (c.port ? m.ports.find(p => p.name === c.port) : m.ports[k]);
        const ns = names(c.expr);
        if (!port || port.dir === 'inout') ns.forEach(n => kept.add(n));
        else if (port.dir === 'out') ns.forEach(add);
      });
    } else names(it, kept);   // (another item: its names kept as they are)
  }
  return { count, kept };
}

/** The SystemVerilog of a drawing's generated Verilog `text` (its module or modules), or `text` itself when the parser
 *  finds errors in it (none expected: the generators' own Verilog). */
export function verilogToSystemVerilog(text) {
  const src = String(text ?? '');
  // (every branch of its `ifdef`s: a circuit's simulation models and their synthesis stand-ins, each read as a text of
  // its own, the same offsets, the other branches blanked)
  const macros = [...new Set([...src.matchAll(/^[ \t]*`(?:ifdef|ifndef|elsif)[ \t]+(\w+)/gm)].map(m => m[1]))];
  const edits = new Map();
  for (let set = 0; set < 1 << macros.length; set++) {
    const variant = branch(src, new Set(macros.filter((_, k) => set & (1 << k))));
    const e = variantEdits(variant);
    if (!e) return src;
    for (const x of e) edits.set(x.from, x);
  }
  let out = src;
  for (const e of [...edits.values()].sort((a, b) => b.from - a.from)) out = out.slice(0, e.from) + e.t + out.slice(e.to);
  return out;
}

// the text with the macros `on` defined: the lines of the branches not taken, and the directives, blanked (their newlines
// kept, every offset the same)
function branch(src, on) {
  const stack = [];
  const live = () => stack.every(f => f.taking);
  return src.split('\n').map(line => {
    const d = /^[ \t]*`(ifdef|ifndef|elsif|else|endif|define|undef)\b[ \t]*(\w*)/.exec(line);
    const blank = ' '.repeat(line.length);
    if (!d) return live() ? line : blank;
    const [, k, name] = d;
    if (k === 'ifdef' || k === 'ifndef') { const t = on.has(name) === (k === 'ifdef'); stack.push({ taking: t, taken: t }); }
    else if (k === 'elsif') { const f = stack.at(-1); if (f) { f.taking = !f.taken && on.has(name); f.taken ||= f.taking; } }
    else if (k === 'else') { const f = stack.at(-1); if (f) { f.taking = !f.taken; f.taken = true; } }
    else if (k === 'endif') stack.pop();
    return blank;
  }).join('\n');
}

// one variant's edits ({ from, to, t }), or null when the parser finds errors in it
function variantEdits(src) {
  const parsed = parse(src, 'drawing.v');
  if (parsed.errors.length) return null;
  const toks = tokenize(src, 'drawing.v', []).tokens;
  const edits = [];
  const put = (from, to, t) => edits.push({ from, to, t });
  const units = parsed.units.filter(u => u.kind === 'module');
  const modules = new Map(units.map(u => [u.name, u]));
  const index = new Map();
  toks.forEach((t, k) => index.set(`${t.line}:${t.col}`, k));
  for (const t of toks) if (t.t === 'kw' && t.v === 'reg') put(t.at, t.at + 3, 'logic');
  units.forEach((unit, u) => {
    const { count, kept } = drivers(unit, modules);
    const single = n => (count.get(n) || 0) <= 1 && !kept.has(n);
    // the processes
    for (const p of unit.items.filter(i => i.kind === 'process' && !i.initial)) {
      const k = index.get(`${p.loc.line}:${p.loc.col}`);
      if (k === undefined || toks[k].v !== 'always') continue;
      const f = facts(p.body);
      if (f.call || f.other || ![...f.writes].every(single)) continue;
      if (Array.isArray(p.sens) && p.sens.length && p.sens.every(s => s.edge === 'pos' || s.edge === 'neg')) {
        if (!f.blocking) put(toks[k].at, toks[k].at + 6, 'always_ff');
      } else if (p.sens === 'all' && !f.nonblocking) {
        const all = always(p.body);
        if (![...f.writes].every(n => all.has(n))) continue;
        // (`always @*`, `always @(*)`: through its event control)
        if (toks[k + 1]?.v !== '@') continue;
        const e = toks[k + 2]?.v === '*' ? k + 2 : toks[k + 2]?.v === '(' && toks[k + 3]?.v === '*' && toks[k + 4]?.v === ')' ? k + 4 : -1;
        if (e > 0) put(toks[k].at, toks[e].at + 1, 'always_comb');
      }
    }
    // the nets: an input's wire, a wire with one driver at most
    const declared = new Set([...unit.ports.map(p => p.name), ...(unit.decls || []).filter(d => d.kind === 'signal').map(d => d.name)]);
    const from = unit.loc.line, to = units[u + 1]?.loc.line ?? Infinity;
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      if (t.t !== 'kw' || t.v !== 'wire' || t.line < from || t.line >= to) continue;
      const prev = toks[k - 1]?.v;
      if (prev === 'inout') continue;
      const port = prev === 'input' || prev === 'output';
      const ns = declNames(toks, k, port);
      if (!ns.length || !ns.every(n => declared.has(n))) continue;
      if (prev === 'input' || ns.every(single)) put(t.at, t.at + 4, 'logic');
    }
  });
  return edits;
}

// the names a `wire` keyword declares: up to its `;` (a port's: up to the next direction or the list's end), at depth 0,
// each the identifier after the keyword (its range, `signed`) or after a comma
function declNames(toks, k, port) {
  const out = [];
  let depth = 0, want = true;
  for (let j = k + 1; j < toks.length; j++) {
    const v = toks[j].v;
    if (v === '(' || v === '[' || v === '{') { depth++; continue; }
    if (v === ')' || v === ']' || v === '}') { if (--depth < 0) break; continue; }
    if (depth) continue;
    if (v === ';') break;
    if (port && ['input', 'output', 'inout'].includes(v)) break;
    if (v === ',') { want = true; continue; }
    if (v === '=') return [];   // (`wire x = e`: a continuous assignment, kept a wire: `logic x = e` would be an initial value)
    if (want && toks[j].t === 'id') { out.push(v); want = false; }
  }
  return out;
}

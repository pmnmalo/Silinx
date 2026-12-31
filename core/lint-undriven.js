// Silinx design checks - the parts of a signal or of an output port that nothing assigns, the rest assigned (#11592): a
// vector's bits, an array's element, a record's field. What a statement writes or reads and is not known is taken as the
// whole signal when written, and the signal is then left alone when read: the rule says less than XST rather than more.
import { calledBodies, collectRW, walk } from './bound-walk.js';
import { eachStmt, givenOf, indexValues, partsRead, rootSig, scalars, short, targetIndexExprs, unusedRanges } from './lint.js';

const INNER = new Set(['blk', 'if', 'case', 'for', 'forrange', 'while', 'repeat', 'forever', 'event', 'delay', 'fork']);
const SKIP = new Set(['sig', 't', 'fn', 'val', 'loc', 'triggers', 'inst']);
const INDEXES = ['index', 'left', 'right', 'start'];
// (a changing index, not a loop's: what it selects of an array is a memory's business)
const changing = n => { let c = false; walk(n, x => { if (x.k === 'sig' || (x.k === 'loc' && !x.loop)) c = true; }, SKIP); return c; };
const steady = n => !n?.base || (!INDEXES.some(k => n[k]?.k && changing(n[k])) && steady(n.base));

/** What the statements of process `p` write (or read): signal -> [[from, to)…] in its scalars, or null (not known). */
function partsOf(p, write) {
  const out = new Map();
  let values = null;
  let body = p.body;   // (the process's, then those of what it calls: each its own loops, #11913)
  const valuesOf = n => (values ??= indexValues(body))(n);
  const all = sig => out.set(sig, null);
  const put = (n, sig) => {
    if (out.get(sig) === null) return;
    const vector = sig.t?.kind === 'logic' && !sig.t.fields;
    let l = write && !vector && !steady(n) ? null : partsRead(n, valuesOf);
    // (read at a changing index whose values are not known: any of it)
    if (!l && !write && !steady(n)) l = [[0, scalars(sig.t)]];
    if (!l) { all(sig); return; }
    const m = out.get(sig) ?? out.set(sig, new Map()).get(sig);
    for (const [a, b] of l) m.set(a, Math.max(b, m.get(a) ?? 0));
  };
  const read = e => walk(e, x => {
    if ((x.k === 'edge' || x.k === 'event') && x.sig) { all(x.sig); return true; }
    if (x.k === 'call' && x.fn) for (const s of collectRW({ k: 'call', fn: x.fn, args: [] }).reads) all(s);
    const sig = rootSig(x);
    if (!sig) return true;
    put(x, sig);
    for (let b = x; b.base; b = b.base) for (const k of INDEXES) if (b[k]?.k) read(b[k]);
    return false;
  }, SKIP);
  const target = L => { if (L.k === 'cat') L.parts.forEach(target); else if (rootSig(L)) put(L, rootSig(L)); };
  const visit = (s) => {
    if (s.k === 'asg') { if (write) target(s.target); else { read(s.value); targetIndexExprs(s.target).forEach(read); } return; }
    if (!write) givenOf(s).forEach(read);
    // (a procedure's or a task's: whole when written, not known when read)
    if (!INNER.has(s.k)) for (const sig of collectRW(s)[write ? 'writes' : 'reads']) if (write || !out.has(sig)) all(sig);
  };
  eachStmt(body, visit);
  if (!write) for (body of calledBodies(p.body)) { values = null; eachStmt(body, visit); }
  return out;
}

const isBits = t => t?.kind === 'logic' && !t.fields;
/** Bits [from, from + n) of a value, the left one first; null when one is not 0 or 1. */
function bitsText(v, from, n) {
  if (typeof v?.v !== 'bigint') return null;
  const mask = (1n << BigInt(n)) - 1n;
  return (BigInt(v.x || 0) >> BigInt(from)) & mask ? null : ((v.v >> BigInt(from)) & mask).toString(2).padStart(n, '0');
}
/** The positions of a type's w bits (or elements) of which `is` is true, joined in ranges, the left one first: [{ from, n, name }]. */
function rangesOf(t, is) {
  const keep = new Set(), runs = [];
  for (let k = t.w - 1; k >= 0; k--) {
    if (!is(k)) keep.add(k); else if (runs.length && !keep.has(k + 1)) { const r = runs.at(-1); r.from--; r.n++; } else runs.push({ from: k, n: 1 });
  }
  const names = unusedRanges(t, keep);
  return runs.map((r, j) => ({ ...r, name: names[j] }));
}

/** designChecks' rule: `writers` / `readers`: signal -> processes. */
export function undrivenParts({ add, dInsts, texts, subtree, writers, readers }) {
  const cache = [new Map(), new Map()];
  const of = (p, write) => cache[+write].get(p) ?? cache[+write].set(p, partsOf(p, write)).get(p);
  // the scalars of sig that the processes write or read: a sorted list of [from, to), null: not known
  const covered = (sig, ps, write) => {
    const whole = [[0, scalars(sig.t)]], list = [];
    for (const p of ps) {
      // (a primitive takes and gives its ports whole, whatever its model does; what it is connected to is as written)
      // (a Verilog initial block gives a value at the start, which is no driver: what it leaves out is not said)
      if (p.kind === 'native' || (write && p.lang === 'verilog' && p.mode === 'initial') || !p.body || (p.kind !== 'glue' && String(p.inst?.mod?.file || '').startsWith('<silinx>'))) return whole;
      const m = of(p, write).get(sig);
      if (!m) return write ? whole : null;
      list.push(...m);
    }
    const out = [];
    for (const [a, b] of list.sort((x, y) => x[0] - y[0])) { const last = out.at(-1); if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]); }
    return out;
  };
  const has = (list, a, b) => list.some(([x, y]) => x <= a && b <= y), touches = (list, a, b) => list.some(([x, y]) => x < b && a < y);
  // an output port and the nets it is connected to are one signal: the innermost unit's
  const depth = i => { let d = 0; for (let x = i; x.parent; x = x.parent) d++; return d; };
  const ports = new Map();
  for (const i of dInsts) for (const port of i.ports) {
    if (port.dir === 'out' && (!ports.has(port.sig) || depth(ports.get(port.sig).i) < depth(i))) ports.set(port.sig, { i, port });
  }
  /**
   * The undriven parts of sig that are read (`used`: all of it is): [{ name, value }], value null: an array's elements side by
   * side, of which XST names no value. zero: nothing gave it an initial value.
   */
  const undriven = (sig, name, ws, rs, used, zero) => {
    const t = sig.t, total = scalars(t), out = [];
    if (!(total > 1)) return out;
    const w = covered(sig, ws, true);
    if (has(w, 0, total)) return out;
    const r = used ? [[0, total]] : covered(sig, rs, false);
    if (!r) return out;
    const open = (a, b) => !touches(w, a, b) && has(r, a, b);
    // a vector: the signal's own, an element's or a field's, `at` its place in the signal
    const bits = (vt, n, at, init) => {
      for (const x of rangesOf({ ...vt, w: Math.max(vt.w, 1) }, k => open(at + k, at + k + 1))) {
        const value = zero ? '0'.repeat(x.n) : bitsText(init, x.from, x.n);
        if (value) out.push({ name: x.n === vt.w && vt !== t ? n : `${n}<${x.name}>`, value });
      }
    };
    if (isBits(t)) bits(t, name, 0, sig.init);
    else if (t.fields) {
      let at = 0;
      t.fields.forEach((f, k) => { if (isBits(f.t)) bits(f.t, `${name}.${f.name}`, at, sig.init?.[k]); at += scalars(f.t); });
    } else if (t.kind === 'array' && isBits(t.elem)) {
      const n = scalars(t.elem), left = t.desc ? t.lo + t.len - 1 : t.lo, right = t.desc ? t.lo : t.lo + t.len - 1;
      const place = k => (t.desc ? k : t.len - 1 - k) * n;   // (the element k from the right)
      const whole = k => open(place(k), place(k) + n);
      const elems = { w: t.len, desc: !!t.desc, left, right };
      for (const x of rangesOf(elems, whole)) if (x.n > 1) out.push({ name: `${name}<${x.name}>`, value: null });
      for (const x of rangesOf(elems, k => !(whole(k) && (whole(k - 1) || whole(k + 1))) && !has(w, place(k), place(k) + n))) {
        for (let k = x.from + x.n - 1; k >= x.from; k--) bits(t.elem, `${name}<${t.desc ? right + k : right - k}>`, place(k), sig.init?.[place(k) / n]);
      }
    }
    return out;
  };
  for (const i of dInsts) {
    const file = i.mod.file || i.file;
    const empty = !(i.mod.items || []).length || /\bTODO\b/.test(texts.get(i.file) || '');
    for (const port of i.ports) {
      const at = ports.get(port.sig), st = subtree(i);
      if (port.dir !== 'out' || at.i !== i || empty) continue;
      const ast = (i.mod.ports || []).find(x => x.name === port.name), ws = (writers.get(port.sig) || []).filter(p => st.has(p.inst));
      // (an output's value: its port's own default; a signal's initial value under it is not the port's)
      if (!ws.length || (port.sig.hasInit && !ast?.default)) continue;
      for (const u of undriven(port.sig, port.name, ws, [], true, !ast?.default)) {
        if (i.parent && u.value === null) continue;   // (an inner unit's array: not asked of XST)
        add('unassigned-output', 'warning', file, ast?.loc?.line ?? i.mod.loc?.line, `Output <${u.name}> is never assigned.${i.parent ? ` Tied to value ${u.value}.` : ''}`, i.parent ? 'Silinx:1305' : 'Silinx:1306');
      }
    }
    for (const s of i.signals) {
      if (s.kind !== 'signal' || !s.loc || ports.has(s) || !writers.get(s)?.length || !readers.get(s)?.length) continue;
      for (const u of undriven(s, short(s), writers.get(s), readers.get(s), false, !s.hasInit)) {
        add('unassigned-signal', 'warning', s.file || i.file, s.loc.line, `Signal <${u.name}> is used but never assigned. ${u.value ? `This sourceless signal will be automatically connected to value ${u.value}.` : 'Tied to default value.'}`, u.value ? 'Silinx:653' : 'Silinx:1781');
      }
    }
  }
}

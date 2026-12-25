// Silinx design checks - a net driven twice (#309, #10415), as XST has it (ERROR:Xst:528 Multi-source): two processes or
// assignments that drive one signal, a record's field or an array's element at once are an error, a real tri-state bus apart
// (each driver has its Z). Two that are the same thing written twice in one unit, and those of a net that nothing reads,
// XST builds: a warning, as it is nearly always a mistake, and the build takes one of them.
import * as V from './values.js';
import { eachStmt, readBits, short } from './lint.js';   // (used inside functions only: the two modules import each other)
import { walk } from './bound-walk.js';

const isC = n => n?.k === 'c' && n.val && typeof n.val === 'object' && 'w' in n.val;
const SKIP = new Set(['sig', 't', 'fn', 'val', 'loc', 'triggers', 'inst']);

/** What a target writes: [{ sig, path: [an element's or a field's index], bits: Set | null (all), any: an index that is not
 *  constant, on an array: a memory's, t: the type of what the path names }]. */
function writesOf(L, out = []) {
  if (!L) return out;
  if (L.k === 'cat') { for (const p of L.parts) writesOf(p, out); return out; }
  const path = [];
  let bits = null, any = false, n = L, t = L.t;
  if (n.base && n.k !== 'elem') {
    const b = n.base.t;
    if (n.k === 'bit' && isC(n.index)) { const i = V.toNum(n.index.val); bits = new Set([b.desc ? i - b.right : b.right - i]); }
    else if (n.k === 'slice' && typeof n.lo === 'number') bits = new Set(Array.from({ length: n.t.w }, (_, k) => n.lo + k));
    if (b?.kind === 'array') { any = true; bits = null; }
    t = b;
    n = n.base;
    while (n.base && n.k !== 'elem') { bits = null; t = n.base.t; n = n.base; }   // (a slice of a slice: all of it)
  }
  for (; n.base; n = n.base) {
    if (n.k === 'elem' && isC(n.index)) path.unshift(V.toNum(n.index.val));
    else if (n.base.t?.kind === 'array') any = true;
    else { bits = null; t = n.base.t; }
  }
  if (n.k === 'sig') out.push({ sig: n.sig, path, bits, any, t });
  return out;
}
const overlap = (x, y) => {
  if (x.any || y.any) return false;
  const n = Math.min(x.path.length, y.path.length);
  for (let k = 0; k < n; k++) if (x.path[k] !== y.path[k]) return false;
  return x.path.length !== y.path.length || !x.bits || !y.bits || [...x.bits].some(b => y.bits.has(b));
};

// an expression or a statement as a text, the same of two that are written alike: its signals and functions by number
// (null: nested too deep to be written, taken as no other's)
function keyer() {
  const ids = new Map(), id = o => { if (!ids.has(o)) ids.set(o, ids.size); return ids.get(o); };
  const drop = new Set(['loc', 'inst', 'name', 'delayUnit']);
  const text = n => JSON.stringify(n, (k, v) => (drop.has(k) ? undefined : k === 'sig' || k === 'fn' ? id(v) : k === 't' ? `${v?.kind} ${v?.w} ${!!v?.s}` : typeof v === 'bigint' ? `${v}n` : v));
  return n => { try { return text(n); } catch { return null; } };
}
/** The source of bit `b` of value n: a signal's bit, a constant's; null: another thing. */
function sourceOf(n, b) {
  if (isC(n)) return `${(n.val.v >> BigInt(b)) & 1n}${((n.val.x ?? 0n) >> BigInt(b)) & 1n}`;
  if (n.k === 'sig' && n.t?.kind === 'logic') return [n.sig, b];
  if (n.k === 'slice' && n.base.k === 'sig') return [n.base.sig, n.lo + b];
  if (n.k === 'bit' && n.base.k === 'sig' && isC(n.index)) { const t = n.base.t, i = V.toNum(n.index.val); return b ? null : [n.base.sig, t.desc ? i - t.right : t.right - i]; }
  return null;
}
const sameSource = (x, y) => !!x && !!y && (Array.isArray(x) ? Array.isArray(y) && x[0] === y[0] && x[1] === y[1] : x === y);

const hasZ = (n, z) => {
  let found = false;
  walk(n, x => {
    if (found) return false;
    if (isC(x) && (x.val.x & x.val.v) !== 0n) found = true;
    else if (x.k === 'sig' && z.has(x.sig)) found = true;
    else if (x.k === 'call' && x.fn?.body) eachStmt(x.fn.body, s => { if (s.value && hasZ(s.value, z)) found = true; });
    return !found;
  }, SKIP);
  return found;
};
/** The value itself, where a Z goes through: a copy's source, a choice's two sides; not an operator's operands. */
function passed(root) {
  const out = [], stack = [root];   // (a stack of its own: a chain of thousands of choices nests as deep, #3375)
  while (stack.length) {
    const n = stack.pop();
    if (n?.k === 'cond') stack.push(n.a, n.b);
    else if (n?.k === 'cat') for (const p of n.parts) stack.push(p);
    else if (n?.k === 'conv') stack.push(n.a);
    else if (n) out.push(n);
  }
  return out;
}
const carriesZ = (v, z) => passed(v).some(x => x.k !== 'bin' && x.k !== 'un' && hasZ(x, z));

const nameOf = (sig, path) => {
  let name = short(sig), t = sig.t;
  for (const i of path) { name += t?.fields ? `.${t.fields[i]?.name}` : sig.inst?.lang === 'vhdl' ? `(${i})` : `[${i}]`; t = t?.fields ? t.fields[i]?.t : t?.elem; }
  return name;
};

/**
 * The signals driven twice of an elaborated design, `procs` its processes that drive (not the test bench's), told to `add`:
 * { add, procs, clocked(p), fileOf(p), insts, readers: Map, simulation: the top is a test bench, lint: the warnings too,
 *   spare: a Set that gets the processes the build leaves out (the second of two that are the same) }
 */
export function driverChecks({ add, procs, clocked, fileOf, insts, readers, simulation, lint, spare }) {
  const drivers = new Map(), assigned = [];   // sig -> [{ proc, writes, line, z }]
  for (const p of procs) {
    const per = new Map();
    eachStmt(p.body, (s) => {
      if (s.k !== 'asg') return;
      for (const w of writesOf(s.target)) {
        // (a VHDL shared variable that is an array: a memory of two ports)
        if (w.sig.t?.kind === 'array' && p.inst.lang === 'vhdl' && !s.vh) continue;
        if (!per.has(w.sig)) per.set(w.sig, { proc: p, sig: w.sig, writes: [], values: [], line: s.loc?.line ?? p.loc?.line });
        per.get(w.sig).writes.push({ ...w, line: s.loc?.line ?? p.loc?.line });
        per.get(w.sig).values.push(s.value);
      }
    });
    for (const [sig, d] of per) { assigned.push(d); if (drivers.has(sig)) drivers.get(sig).push(d); else drivers.set(sig, [d]); }
  }
  // the signals that may be at Z, a copy of one too
  const z = new Set();
  for (let more = true; more;) {
    more = false;
    for (const d of assigned) if (!d.z && d.values.some(v => carriesZ(v, z))) { d.z = true; if (!z.has(d.sig)) { z.add(d.sig); more = true; } }
  }
  const inouts = new Set(insts.flatMap(i => (i.ports || []).filter(pt => pt.dir === 'inout').map(pt => pt.sig)));
  const ports = new Set(insts.flatMap(i => (i.ports || []).map(pt => pt.sig)));
  const key = keyer();
  // the same thing written twice in one unit: an assignment's value, or a clocked process
  const whole = (a, b) => {
    const as = key(a.proc.body);
    if (a.proc.kind !== b.proc.kind || as == null || as !== key(b.proc.body)) return false;
    if (a.proc.kind === 'process') return clocked(a.proc) && clocked(b.proc) && key(a.proc.triggers) === key(b.proc.triggers);
    return a.proc.body.k === 'asg' && !readBits(a.proc.body.value).has(a.sig);   // (one that keeps its value: a latch)
  };
  const same = (a, b) => {
    if (a.proc.inst !== b.proc.inst) return false;
    if (whole(a, b)) return true;
    const [x, y] = [a.proc.body, b.proc.body];
    if (a.proc.kind !== 'assign' || b.proc.kind !== 'assign' || x.k !== 'asg' || y.k !== 'asg' || a.writes.length !== 1 || b.writes.length !== 1) return false;
    const [p, q] = [a.writes[0], b.writes[0]];
    if (p.sig.t?.kind !== 'logic' || x.target.k === 'cat' || y.target.k === 'cat') return false;
    const all = w => w.bits ?? new Set(Array.from({ length: w.sig.t.w }, (_, k) => k)), P = all(p), Q = all(q), lp = Math.min(...P), lq = Math.min(...Q);
    return [...P].filter(k => Q.has(k)).every(k => sameSource(sourceOf(x.value, k - lp), sourceOf(y.value, k - lq)));
  };
  for (const [sig, ds] of drivers) {
    if (ds.length < 2 || sig.wired) continue;
    let clash = null, twin = null;
    for (let i = 0; i < ds.length && !clash; i++) for (let j = i + 1; j < ds.length && !clash; j++) {
      const [a, b] = [ds[i], ds[j]];
      if (a.z && b.z) continue;
      const at = a.writes.flatMap(x => b.writes.filter(y => overlap(x, y)).map(y => [x, y]))[0];
      if (!at) continue;
      if (same(a, b)) { twin ??= [a, b]; if (whole(a, b)) spare?.add(b.proc); continue; }
      // (resolved as the language says in a simulation; the device has no such net)
      if (simulation && (a.z || b.z || inouts.has(sig))) continue;
      clash = [a, b, at];
    }
    if (!clash && !twin) continue;
    const [a, b, at] = clash ?? twin, unit = sig.inst?.module || b.proc.inst.module;
    const la = at?.[0].line ?? a.line, lb = at?.[1].line ?? b.line;
    const lines = fileOf(a.proc) === fileOf(b.proc) ? `lines ${la} and ${lb}` : `${fileOf(a.proc)} line ${la} and ${fileOf(b.proc)} line ${lb}`;
    const name = nameOf(sig, at ? (at[0].path.length > at[1].path.length ? at[0] : at[1]).path : []);
    const unread = clash && !ports.has(sig) && !readers.get(sig)?.length && ds.every(d => d.proc.kind === 'assign' && d.proc.inst === sig.inst);
    if (clash && !unread) {
      add('multi-driver', 'error', fileOf(b.proc), lb, `Multi-source in Unit <${unit}> on signal <${name}>; this signal is connected to multiple drivers (${lines}).`, 'Xst:528');
      continue;
    }
    if (unread) for (const d of ds.slice(1)) spare?.add(d.proc);
    if (lint) add('multi-driver', 'warning', fileOf(b.proc), lb, `Signal <${name}> of Unit <${unit}> is driven twice (${lines}), ${unread ? 'and nothing reads it' : 'by the same thing: one of the two is enough'}.`);
  }
}

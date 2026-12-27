// Silinx design checks - a net driven twice (#309, #10415), as XST has it (ERROR:Xst:528 Multi-source): two processes or
// assignments that drive one signal, a record's field or an array's element at once are an error, a real tri-state bus apart
// (each driver has its Z). Two that are the same thing written twice in one unit, and those of a net that nothing reads,
// XST builds: a warning, as it is nearly always a mistake, and the build takes one of them.
import * as V from './values.js';
import { fold } from './elaborate.js';
import { eachStmt, readBits, short } from './lint.js';   // (used inside functions only: the two modules import each other)
import { ownVariables, walk } from './bound-walk.js';
import { MAX_TURNS, rangesOf, shareBit, targetsOf } from './lint-loops.js';

const isC = n => n?.k === 'c' && n.val && typeof n.val === 'object' && 'w' in n.val;
const SKIP = new Set(['sig', 't', 'fn', 'val', 'loc', 'triggers', 'inst']);

/** The number of a constant expression (a `+:`'s base worked out from parameters and genvars too), or null. */
const numberOf = (n) => { const c = fold(n); return isC(c) && !(c.val.x ?? 0n) ? V.toNum(c.val) : null; };
/** The position of index i in a vector of type t (interp.js's bitpos, a module that start-up does not load). */
const bitpos = (t, i) => (t.desc ? i - t.right : t.right - i);
/** The position of a select n in its base: a number, or null when it is not constant. */
function placeOf(n) {
  if (n.k === 'slice') return n.lo;
  const [a, b] = (n.k === 'bit' ? [n.index] : n.k === 'pslice' ? [n.start] : [n.left, n.right]).map(numberOf), { t } = n.base;
  if (a == null || b === null) return null;
  const end = n.k === 'bit' ? a : n.k === 'pslice' ? (n.dir === '+' ? a + n.t.w - 1 : a - n.t.w + 1) : b;
  return Math.min(bitpos(t, a), bitpos(t, end));
}
/** Whether a bit's index may be any of `w`: a signal wide enough, or a slice of one, by itself; not a loop's variable (`written`: what the process writes). */
function anyOf(index, w, written) {
  let n = index;
  while (n.k === 'conv' || (n.k === 'call' && n.args?.length === 1)) n = n.k === 'conv' ? n.a : n.args[0];
  const of = n.k === 'slice' ? n.base : n;
  if (of.k !== 'sig' || written.has(of.sig)) return false;
  return n.t.kind === 'int' ? !(n.t.rhi - n.t.rlo + 1 < w) : 2 ** n.t.w >= w;   // (an integer's range; none: all of it)
}

/** What a target writes: [{ sig, path: [an element's or a field's index], lo, w: its bits in what the path names, some: only
 *  some of them, which is not known (a loop's index), moving: at an index of the circuit, any: an index that is not constant, on an
 *  array: a memory's }]. A select out of its base's range writes nothing. */
function writesOf(L, written, out = []) {
  if (!L) return out;
  if (L.k === 'cat') { for (const p of L.parts) writesOf(p, written, out); return out; }
  const down = [];   // from the signal to the part written
  let n = L;
  for (; n.base; n = n.base) down.unshift(n);
  if (n.k !== 'sig') return out;
  const W = { sig: n.sig, path: [], lo: 0, w: n.t?.w ?? n.sig.t?.w ?? 1, some: false, moving: false, any: false };
  for (const s of down) {
    if (s.k === 'elem') {
      const i = numberOf(s.index);
      if (i == null) W.any = true; else W.path.push(i);
      Object.assign(W, { lo: 0, w: s.t?.w ?? 1 });
    } else if (s.base.t?.kind === 'array') W.any = true;
    else if (W.some) continue;   // (a part of one that is not known)
    else if (!['bit', 'slice', 'dslice', 'pslice'].includes(s.k)) W.some = true;
    else {
      const at = placeOf(s);
      if (at == null) { if (s.k === 'bit' && anyOf(s.index, W.w, written)) W.moving = true; else W.some = true; continue; }
      const lo = Math.max(at, 0), hi = Math.min(at + (s.t?.w ?? 1), W.w);
      if (hi <= lo) return out;
      W.lo += lo; W.w = hi - lo;
    }
  }
  out.push(W);
  return out;
}
/** What a process writes: [{ s: its assignment, line, called }], those of the tasks and the functions that it calls, and that they call,
 *  too (#11324): at the line of its call; a task's own variables and arguments are no signals. args: the calls' arguments. */
function assignments(p) {
  const out = [], args = [], seen = new Set();
  const into = (body, at) => {
    const calls = [];
    let line = at ?? p.loc?.line;
    walk(body, x => {
      if (at == null && x.loc?.line) ({ line } = x.loc);
      if (x.k === 'asg') out.push({ s: x, line, called: at != null });
      if (!x.fn) return true;
      for (const target of x.outTargets ?? []) if (target) out.push({ s: { k: 'asg', target, value: null, vh: true }, line, called: true });
      if (x.args) args.push(...x.args.filter(Boolean));
      if (x.fn.body && !seen.has(x.fn)) { seen.add(x.fn); calls.push([x.fn.body, line]); }
      return true;
    });
    return calls;
  };
  const todo = into(p.body, null);
  while (todo.length) todo.push(...into(...todo.shift()));
  return { all: out, args };
}
/** Whether two writes surely share a bit. */
const overlap = (x, y) => {
  if (x.any || y.any) return false;
  const n = Math.min(x.path.length, y.path.length);
  for (let k = 0; k < n; k++) if (x.path[k] !== y.path[k]) return false;
  if (x.path.length !== y.path.length) return true;
  const covers = (a, b) => a.lo <= b.lo && a.lo + a.w >= b.lo + b.w;
  if (x.some || y.some) return !(x.some && y.some) && (x.some ? covers(y, x) : covers(x, y));
  return x.lo < y.lo + y.w && y.lo < x.lo + x.w;
};

const pairOf = (xs, ys) => { for (const x of xs) for (const y of ys) if (overlap(x, y)) return [x, y]; return null; };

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

// (seen: the functions whose body is looked at already, one that calls itself or many times called: once, #10892)
const hasZ = (n, z, seen = new Set()) => {
  let found = false;
  walk(n, x => {
    if (found) return false;
    if (isC(x) && (x.val.x & x.val.v) !== 0n) found = true;
    else if ((x.k === 'sig' || x.k === 'resx') && z.has(x.sig)) found = true;
    else if (x.k === 'call' && x.fn?.body && !seen.has(x.fn)) { seen.add(x.fn); eachStmt(x.fn.body, s => { if (s.value && hasZ(s.value, z, seen)) found = true; }); }
    return !found;
  }, SKIP);
  return found;
};
/** Whether an instance is of a model of Silinx's own (a vendor's primitive: an IOBUF). */
const isModel = (i) => String(i?.mod?.file || i?.file || '').startsWith('<silinx>/');
/** An inout port on a part of a signal is two copies, one each way (elab-instance.js glueBothWays): the port's bits that the one going out
 *  to the signal carries ({ out }, as a write of them), or { in: true } of the one that brings in what drives the signal outside, no
 *  driver of its own (#10844); or null. */
function copyOf(p) {
  const out = p.part?.way === 'out' && writesOf(p.part.port, new Set())[0];
  return out ? { out } : p.part ? { in: true } : null;
}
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
/** A value that is Z and nothing else: its driver never drives. */
const alwaysZ = (v) => passed(v).every(x => isC(x) && (x.val.x & x.val.v) === (1n << BigInt(x.val.w ?? x.t.w)) - 1n);
const carriesZ = (v, z) => passed(v).some(x => x.k !== 'bin' && x.k !== 'un' && hasZ(x, z));

const nameOf = (sig, path) => {
  let name = short(sig), t = sig.t;
  for (const i of path) { name += t?.fields ? `.${t.fields[i]?.name}` : sig.inst?.lang === 'vhdl' ? `(${i})` : `[${i}]`; t = t?.fields ? t.fields[i]?.t : t?.elem; }
  return name;
};

// the pulls, which any driver of the net overrides
const PULL = /^(PULLUP|PULLDOWN|KEEPER)$/i;
/** The instance that the design's own source places, of a process's: itself, or the primitive above it in whose model it is (#10696). */
function placedPrimitive(inst) {
  let at = null;
  for (let i = inst; isModel(i); i = i.parent) at = i;
  return at;
}

/**
 * The signals driven twice of an elaborated design, `procs` its processes that drive (not the test bench's), told to `add`:
 * { add, procs, all: all its processes, clocked(p), fileOf(p), insts, readers: Map, simulation: the top is a test bench, lint: the warnings too,
 *   spare: a Set that gets the processes the build leaves out (the second of two that are the same) }
 */
export function driverChecks({ add, procs, all: every, clocked, fileOf, insts, readers, simulation, lint, spare }) {
  const drivers = new Map(), assigned = [];   // sig -> [{ proc, writes, line, z }]
  for (const p of procs) {
    const per = new Map(), copy = copyOf(p), written = new Set();   // (what it writes itself: a loop's variable among them)
    const { all, args } = assignments(p);
    for (const { s } of all) if (s.target.k === 'sig') written.add(s.target.sig);
    for (const { s, line, called } of all) {
      for (const w of writesOf(s.target, written)) {
        // (a VHDL shared variable that is an array: a memory of two ports)
        if (w.sig.t?.kind === 'array' && p.inst.lang === 'vhdl' && !s.vh) continue;
        if (!per.has(w.sig)) per.set(w.sig, { proc: p, sig: w.sig, writes: [], values: [], line, port: copy?.out });
        const d = per.get(w.sig);
        d.writes.push({ ...w, line });
        if (s.value) d.values.push(s.value);
        if (called) d.called = true;
      }
    }
    for (const d of per.values()) if (d.called) d.values.push(...args);   // (a Z that a call gives its task)
    // (a primitive simulated by a function of its own, an OBUF, a LUT, a flip-flop: its outputs, whole)
    if (p.kind === 'native') for (const pt of p.inst.ports) if (pt.dir === 'out' && pt.sig) per.set(pt.sig, { proc: p, sig: pt.sig, writes: [{ sig: pt.sig, path: [], lo: 0, w: pt.sig.t?.w ?? 1 }], values: [], line: p.loc?.line });
    for (const [sig, d] of per) { assigned.push(d); if (copy?.in) continue; if (drivers.has(sig)) drivers.get(sig).push(d); else drivers.set(sig, [d]); }
  }
  // (the drivers of the port's bits that a copy carries, those of its other bits apart, #10881)
  const inside = (port) => (drivers.get(port.sig) ?? []).filter(d => d.writes.some(w => w.any || w.some || overlap(w, port)));
  // (an inout's copy out drives when something inside drives the port: a module may only read it)
  const live = new Map();
  const drives = (d) => {
    if (!d.port) return true;
    if (!live.has(d)) { live.set(d, false); live.set(d, inside(d.port).some(drives)); }
    return live.get(d);
  };
  // the signals that may be at Z, a copy of one too
  const z = new Set();
  for (let more = true; more;) {
    more = false;
    for (const d of assigned) if (!d.z && d.values.some(v => carriesZ(v, z))) { d.z = true; if (!z.has(d.sig)) { z.add(d.sig); more = true; } }
  }
  // (an inout's copy out may be at Z by what drives the port inside, never by the Z that its copy in brings from the other drivers, #10863)
  const own = new Map();
  const mayBeZ = (d) => {
    if (!d.port) return !!d.z;
    if (!own.has(d)) { own.set(d, true); own.set(d, inside(d.port).filter(drives).every(mayBeZ)); }
    return own.get(d);
  };
  for (const d of assigned) if (d.port) d.z = mayBeZ(d);
  // the primitive a driver is the output of: its process is in the primitive's model, or copies the port of one
  const found = new Map();
  const primitiveOf = (d) => {
    if (found.has(d)) return found.get(d);
    found.set(d, null);   // (a ring of copies)
    const p = placedPrimitive(d.proc.inst), from = d.port ? inside(d.port) : d.proc.kind === 'glue' && d.values.length === 1 && d.values[0].k === 'sig' ? drivers.get(d.values[0].sig) ?? [] : [];
    found.set(d, p ?? from.map(primitiveOf).find(Boolean) ?? null);
    return found.get(d);
  };
  // where a driver is written: a primitive's, its instance's line, never its model's
  const writtenAt = (d, line) => { const p = placedPrimitive(d.proc.inst); return p ? { file: p.instFile, line: p.loc?.line } : { file: fileOf(d.proc), line }; };
  const inouts = new Set(insts.flatMap(i => (i.ports || []).filter(pt => pt.dir === 'inout').map(pt => pt.sig)));
  const ports = new Set(insts.flatMap(i => (i.ports || []).map(pt => pt.sig)));
  // (Verilog's variables that its blocks share by name alone, a loop's `integer i`: each block has its own, as XST has it, #11183)
  const apart = ownVariables(every, ports);
  const key = keyer();
  // (a loop's bits and words, known at each of its turns, #11336. At another index that is not constant, a task's argument too, the Silinx
  // toolchain's registers are the whole vector's, which keeps its other bits: in its build (spare) two blocks that do are two drivers of each
  // bit, and so are two of a bit that a turn left early, by a next or an exit, does not assign. Of a block with no clock nothing is said: it
  // is built right, or stopped as a latch;
  // elsewhere, as when a loop's turns are not known, nothing is said)
  const turns = new Map(), known = new Map(), budget = { left: spare ? MAX_TURNS.build : MAX_TURNS.check };
  const loopsOf = (p) => {   // (a signal -> the known writes of p to it)
    if (!turns.has(p)) {
      const built = !!spare && clocked(p), at = targetsOf(p, { built, budget }) ?? [], written = new Set(at.map(x => x.target.sig)), per = new Map();
      for (const { target, line } of at) for (const w of writesOf(target, written)) {
        if (w.any || (w.some && !built)) continue;
        if (!per.has(w.sig)) per.set(w.sig, []);
        per.get(w.sig).push({ ...w, line, some: false });
      }
      turns.set(p, per);
    }
    return turns.get(p);
  };
  const bitsOf = (d) => {
    if (!known.has(d)) {
      const writes = d.writes.some(w => w.some || w.any) ? loopsOf(d.proc).get(d.sig) ?? [] : d.writes;
      known.set(d, { writes, ranges: rangesOf(writes) });
    }
    return known.get(d);
  };
  // (their first two in common, looked for only when there are; nothing to work out: pairOf has compared them)
  const loopPair = (a, b) => {
    if (![a, b].some(d => d.writes.some(w => w.some || w.any))) return null;
    const [x, y] = [bitsOf(a), bitsOf(b)];
    if (!shareBit(x.ranges, y.ranges)) return null;
    const first = x.writes.find(w => shareBit(rangesOf([w]), y.ranges));
    return [first, y.writes.find(w => overlap(first, w))];
  };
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
    if ([p, q].some(w => w.some || w.moving)) return false;
    for (let k = Math.max(p.lo, q.lo); k < Math.min(p.lo + p.w, q.lo + q.w); k++) if (!sameSource(sourceOf(x.value, k - p.lo), sourceOf(y.value, k - q.lo))) return false;
    return true;
  };
  for (const [sig, all] of drivers) {
    const ds = all.length < 2 ? all : all.filter(drives);
    if (ds.length < 2 || sig.wired || apart.has(sig)) continue;
    let clash = null, twin = null;
    for (let i = 0; i < ds.length && !clash; i++) for (let j = i + 1; j < ds.length && !clash; j++) {
      const [a, b] = [ds[i], ds[j]];
      const [pa, pb] = [primitiveOf(a), primitiveOf(b)];
      if (pa && pa === pb || [pa, pb].some(p => p && PULL.test(p.module)) || a.proc.pull || b.proc.pull) continue;
      // (a bus: each driver its Z, in the language; a primitive's enable is the pad's own, which has no other: #10696, #10838)
      if (a.z && b.z && (simulation || !pa && !pb || [a, b].some(d => d.values.length && d.values.every(alwaysZ)))) continue;
      const at = pairOf(a.writes, b.writes) ?? loopPair(a, b);
      if (!at) continue;
      if (same(a, b)) { twin ??= [a, b]; if (whole(a, b)) spare?.add(b.proc); continue; }
      // (resolved as the language says in a simulation; the device has no such net)
      if (simulation && (a.z || b.z || inouts.has(sig))) continue;
      clash = [a, b, at];
    }
    if (!clash && !twin) continue;
    const [a, b, at] = clash ?? twin, unit = sig.inst?.module || b.proc.inst.module;
    const { file: fa, line: la } = writtenAt(a, at?.[0].line ?? a.line), { file: fb, line: lb } = writtenAt(b, at?.[1].line ?? b.line);
    const lines = fa === fb ? `lines ${la} and ${lb}` : `${fa} line ${la} and ${fb} line ${lb}`;
    const name = nameOf(sig, at ? (at[0].path.length > at[1].path.length ? at[0] : at[1]).path : []);
    const unread = clash && !ports.has(sig) && !readers.get(sig)?.length && ds.every(d => d.proc.kind === 'assign' && d.proc.inst === sig.inst);
    if (clash && !unread) {
      add('multi-driver', 'error', fb, lb, `Multi-source in Unit <${unit}> on signal <${name}>; this signal is connected to multiple drivers (${lines}).`, 'Xst:528');
      continue;
    }
    if (unread) for (const d of ds.slice(1)) spare?.add(d.proc);
    if (lint) add('multi-driver', 'warning', fb, lb, `Signal <${name}> of Unit <${unit}> is driven twice (${lines}), ${unread ? 'and nothing reads it' : 'by the same thing: one of the two is enough'}.`);
  }
}

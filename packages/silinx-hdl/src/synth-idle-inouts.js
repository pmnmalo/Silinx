// The inout ports that a design only reads (#11647): `ps2c <= 'Z'`, `assign d = 1'bz`, one bit of a bus so, or no assignment at all. Yosys takes the
// constant Z for the bit's value, and what reads the pin became a constant or nothing. Here, in the elaborated design, around resolveTristates
// (synth-tristate.js): the drivers that are always off go; a port of which no bit is driven is an input; of a bus driven in part, the drivers' values go to a signal of its own, and
// only the bits that something drives are connected to the pins, the others left with no driver. Isomorphic.
import { fold } from './elaborate.js';
import * as V from './values.js';
import { PARTS, inRoot, isModel, isVector, mapStmt, ones, placeOf, rootOf } from './synth-tristate.js';

const targets = T => (T.k === 'cat' ? T.parts.flatMap(targets) : [T]);
const retarget = (T, from, to) => (T.k === 'cat' ? { ...T, parts: T.parts.map(x => retarget(x, from, to)) } : PARTS.has(T.k) ? { ...T, base: retarget(T.base, from, to) } : (T.k === 'sig' || T.k === 'resx') && T.sig === from ? { k: 'sig', sig: to, t: T.t, name: to.name } : T);

/** The bits, of w, that a value gives anything but a constant Z; net(sig): those of a net that the value is a copy of, null for a signal's own value. */
function given(value, w, net) {
  // (a net as a copy of it reads it, `resx`: fold gives the value it starts at)
  const v = rootOf(value)?.k === 'resx' ? value : fold(value), own = v?.t?.w ?? v?.val?.w ?? 0, fit = m => (own >= w ? m & ones(w) : m ? ones(w) : 0n);
  switch (v?.k) {
    case 'c': return v.val && typeof v.val === 'object' && 'w' in v.val ? fit(ones(v.val.w) & ~((v.val.x ?? 0n) & v.val.v)) : ones(w);
    case 'cond': { let m = 0n, x = v; for (; x?.k === 'cond'; x = x.b) m |= given(x.a, w, net); return m | given(x, w, net); }
    case 'cat': return fit(v.parts.reduce((m, x) => (m << BigInt(x.t.w)) | given(x, x.t.w, net), 0n));
    case 'conv': return !v.rtoi && v.a?.t?.kind === 'logic' && !given(v.a, v.a.t.w, net) ? 0n : ones(w);
    case 'repl': return given(v.a, v.a?.t?.w ?? 1, net) ? ones(w) : 0n;
    case 'sig': case 'resx': { const m = net(v.sig); return m == null ? ones(w) : fit(m); }
    case 'bit': case 'slice': case 'dslice': case 'pslice': {
      const at = rootOf(v)?.k === 'resx' && isVector(v.base.t) ? placeOf(v) : null;
      return at == null || at < 0 ? ones(w) : fit((given(v.base, v.base.t.w, net) >> BigInt(at)) & ones(v.t.w));
    }
    default: return ones(w);
  }
}

/** What drives the bits of a design's nets: { of: a function of a signal, the bits that something but a constant Z drives; bits: those of every signal
 *  that it looked into, the pins' and their copies in the modules below; gives: a process's to one of them }. */
function drivenBits(design) {
  const writers = new Map(), bits = new Map();
  // (a port on a part of a signal is two copies of one net, #10874: the one that goes in is no driver)
  for (const p of design.procs) if (p.mode !== 'initial' && p.part?.way !== 'in') for (const s of p.writes ?? []) { if (!writers.has(s)) writers.set(s, []); writers.get(s).push(p); }
  const closed = new Set();   // the ports of a primitive's and of a black box: what is inside is not seen
  (function walk(i) { for (const c of i.children ?? []) { if (c.blackbox || isModel(c)) for (const p of c.ports ?? []) if (p.sig) closed.add(p.sig); walk(c); } })(design.top);
  let more;
  const drivenOf = s => {
    if (closed.has(s) || !isVector(s.t)) return isVector(s.t) ? ones(s.t.w) : null;
    if (!bits.has(s)) { bits.set(s, 0n); more = true; }
    return bits.get(s);
  };
  // the bits of s that a process gives anything but a constant Z
  const gives = (p, s) => {
    const net = p.part?.way === 'out' ? drivenOf : () => null;
    if (!p.body) return ones(s.t.w);
    let m = 0n;
    mapStmt(p.body, a => {
      let lo = targets(a.target).reduce((n, T) => n + T.t.w, 0);
      const all = given(a.value, lo, net);
      for (const T of targets(a.target)) { lo -= T.t.w; if (rootOf(T)?.sig === s) m |= inRoot(T, (all >> BigInt(lo)) & ones(T.t.w)); }
      return a;
    }, x => { if (!['null', 'ret', 'wait', 'assert', 'report'].includes(x.k)) m = ones(s.t.w); });
    return m;
  };
  const pass = s => {
    const m = (writers.get(s) ?? []).reduce((x, p) => x | gives(p, s), bits.get(s));
    if (m === bits.get(s)) return;
    bits.set(s, m);
    more = true;
  };
  const of = s => { drivenOf(s); do { more = false; for (const x of [...bits.keys()]) pass(x); } while (more); return drivenOf(s); };
  return { of, bits, gives };
}

const BIT = { kind: 'logic', w: 1, s: false };
const sliceOf = (s, i) => ({ k: 'slice', base: { k: 'sig', sig: s, t: s.t, name: s.name }, lo: i, t: BIT });
/** A concurrent assignment to one bit of s. */
const assignBit = (s, i, value, reads) => ({ name: s.name, kind: 'assign', mode: 'comb', body: { k: 'asg', target: sliceOf(s, i), value, nb: false, delay: null }, triggers: [], lang: 'verilog',
  loc: s.loc, file: s.file, inst: s.inst, id: `${s.path}__bit${i}`, timeUnit: 1000, reads: new Set(reads), writes: new Set([s]) });

/** The bits of s that a process writes. */
function writtenBits(p, s) {
  let m = 0n;
  mapStmt(p.body, a => { for (const T of targets(a.target)) if (rootOf(T)?.sig === s) m |= inRoot(T, ones(T.t.w)); return a; }, () => { m = ones(s.t.w); });
  return m;
}
const inoutsOf = design => design.top.ports.filter(p => p.dir === 'inout' && isVector(p.sig.t));

/**
 * Before resolveTristates: { design, idle }, the design without the drivers of its inout ports (and of their copies in the modules below) that give nothing
 * but a constant Z, which are no second driver nor a choice to follow; idle: a function of a port's signal, its bits that nothing drives.
 */
export function dropIdleDrivers(given) {
  const pads = inoutsOf(given);
  if (!pads.length) return { design: given, idle: () => 0n };
  const driven = drivenBits(given), idle = new Map(pads.map(p => [p.sig, ones(p.sig.t.w) & ~driven.of(p.sig)]));
  // (a module's own inout with other bits that are driven keeps its Z's, and has one on each bit given nothing: off, among the drivers of its bus)
  const off = s => idle.has(s) || !driven.bits.get(s), nothing = p => p.mode !== 'initial' && !p.part && p.writes?.size > 0 && [...p.writes].every(s => driven.bits.has(s) && off(s) && !driven.gives(p, s));
  const procs = given.procs.filter(p => !nothing(p)), kept = procs.length, idleBelow = p => p.part?.way === 'out' && driven.bits.get(rootOf(p.body.value)?.sig) === 0n;
  const written = s => given.procs.reduce((m, p) => (p.mode !== 'initial' && p.part?.way !== 'in' && !idleBelow(p) && p.writes?.has(s) ? m | writtenBits(p, s) : m), 0n);
  for (const s of driven.bits.keys()) if (!off(s)) for (let m = ones(s.t.w) & ~written(s), i = 0; m; m >>= 1n, i++) if (m & 1n) procs.push(assignBit(s, i, { k: 'c', val: V.mk(1, 1n, 1n), t: BIT }, []));
  return { design: kept < given.procs.length || procs.length > kept ? { ...given, procs } : given, idle: s => idle.get(s) ?? 0n };
}

/**
 * After it, the design as synthesis reads it: { design, idle }, idle the pins of its buses that nothing drives, beside others that are driven, [{ port, bit }]
 * (bit: its place, 0 the least significant), which the families whose synthesis drops a pin with no driver give a buffer that is always off.
 */
export function idleInouts(given) {
  const pads = inoutsOf(given);
  if (!pads.length) return { design: given, idle: [] };
  const driven = drivenBits(given), found = pads.map(p => ({ p, m: driven.of(p.sig) })).filter(({ p, m }) => m !== ones(p.sig.t.w));
  if (!found.length) return { design: given, idle: [] };
  const signals = [...given.signals], idle = [], drivers = new Map();
  let id = Math.max(0, ...signals.map(s => s.id ?? 0)), { top } = given;
  // the drivers' values of a net with such bits, a pin's or its copy's in a module below (a port on a part of a bus): a signal of its own
  const inouts = new Set(pads.map(p => p.sig)), goesOut = p => p.part?.way === 'out', writesOf = p => (p.part?.way === 'in' ? [] : [...p.writes ?? []]);
  for (const [s, m] of driven.bits) {
    if (m === ones(s.t.w) || (inouts.has(s) && !given.procs.some(p => writesOf(p).includes(s) && writtenBits(p, s) & ~m))) continue;
    drivers.set(s, { ...s, id: ++id, name: `${s.name}__drv`, path: `${s.path}__drv`, init: V.mk(s.t.w, 0n, ones(s.t.w)) });
    signals.push(drivers.get(s));
  }
  const empty = p => goesOut(p) && [...p.writes].every(s => driven.bits.has(s) && !driven.gives(p, s));   // (a copy of a net that its module only reads)
  const procs = given.procs.filter(p => !empty(p)).map(p => {
    // (what a copy reads is the pin)
    if (p.part?.way === 'in') return [...p.writes].some(s => drivers.has(s)) ? { ...p, part: undefined } : p;
    const own = writesOf(p).filter(s => drivers.has(s)), from = goesOut(p) ? rootOf(p.body.value)?.sig : null;
    if (!own.length && !drivers.has(from)) return p;
    return { ...p, part: undefined, writes: new Set([...p.writes].map(s => drivers.get(s) ?? s)), body: mapStmt(p.body, a => ({ ...a,
      target: own.reduce((T, s) => retarget(T, s, drivers.get(s)), a.target), ...(drivers.has(from) && { value: retarget(a.value, from, drivers.get(from)) }) })) };
  });
  for (const { p, m } of found) {
    const s = p.sig, d = drivers.get(s);
    if (!m) { top = { ...top, ports: top.ports.map(x => (x.sig === s ? { ...x, dir: 'in' } : x)) }; continue; }
    for (let i = 0; i < s.t.w; i++) {
      if (!((m >> BigInt(i)) & 1n)) idle.push({ port: p.name, bit: i });
      else if (d) procs.push(assignBit(s, i, sliceOf(d, i), [d]));
    }
  }
  return { design: { ...given, top, signals, procs }, idle };
}

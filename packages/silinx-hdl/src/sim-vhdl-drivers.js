// Silinx simulator - three things of a VHDL signal's drivers. A process drives, from the start and with the signal's initial value,
// every element of a signal that an assignment of its may reach (IEEE 1076-2008 14.7.2, #11148): firstDrivers. And a port connected to
// a part of a signal, a process of its own here, is that part itself: the values that all those connections pass on in one
// delta are one change of each signal, made before any other process runs (#11145, #11175): settlePorts. And the bits of a port that
// nothing drives inside its entity add nothing to what they are connected to (#11179): openPorts.
import { walk } from './bound-walk.js';
import { resolveTarget } from './interp-assign.js';
import { pathOf } from './sim-drivers.js';
import { elementsExcept, overlap } from './sim-elements.js';
import { resolve } from './simulator.js';
import * as V from './values.js';

const fixed = L => (L.k === 'cat' ? L.parts.every(fixed) : [L.index, L.start, L.left, L.right].every(i => i == null || typeof i !== 'object' || i.k === 'c') && (!L.base || fixed(L.base)));

/** The bits of the signal sig that the target L may write: its own when its place is a constant, else all of them. */
export function targetBits(L, sig) {
  const all = V.mask(sig.t.w);
  if (!fixed(L)) return all;
  const out = [];
  resolveTarget(L, {}, out);
  return out.reduce((m, wr) => (wr.sig !== sig || wr.invalid ? m : wr.whole ? all : m | (V.mask(wr.lo + wr.w) & ~V.mask(Math.max(wr.lo, 0)) & all)), 0n);
}

// What the target L may write of the record or array sig: [{ path, m }], down to where its place is a constant (the longest static
// prefix of its name), m its bits there, null for all that is under the path
function targetElements(L, sig) {
  if (L.k === 'cat') return L.parts.flatMap(p => targetElements(p, sig));
  if (!rootsOf(L).includes(sig)) return [];
  let at = L;
  for (let x = L; x.base; x = x.base) if (!fixed({ ...x, base: null })) at = x.base;
  const out = [];
  resolveTarget(at, {}, out);
  return out.filter(wr => !wr.invalid).map(wr => ({ path: pathOf(wr), m: wr.part ? V.mask(wr.lo + wr.w) & ~V.mask(Math.max(wr.lo, 0)) : null }));
}

/** The signals that the target L is of. */
export const rootsOf = L => (L.k === 'cat' ? L.parts.flatMap(rootsOf) : L.base ? rootsOf(L.base) : L.k === 'sig' ? [L.sig] : []);

// a process's calls: visit(body or null, the signal parameters' actuals that are not an `in`'s) for its body and each subprogram's
function eachBody(p, visit) {
  const seen = new Set(), bodies = [p.body];
  visit(p.body, []);
  while (bodies.length) walk(bodies.pop(), x => {
    if ((x.k !== 'task' && x.k !== 'call') || !x.fn || seen.has(x.fn)) return;
    seen.add(x.fn);
    visit(x.fn.body, (x.fn.params ?? []).filter(a => a.alias && a.dir !== 'in' && a.lv).map(a => a.lv));
    if (x.fn.body) bodies.push(x.fn.body);
  });
}
const isDriver = p => p.lang === 'vhdl' && p.kind !== 'glue' && !!p.body;

// What the VHDL process p's driver of sig starts from, sig one that a port is connected to whole: the default of the port through which
// p drives it, else the signal's own initial value (IEEE 1076-1993 12.6.1)
function startOf(p, sig) {
  for (let inst = p.inst; inst && inst !== sig.inst; inst = inst.parent) if (sig.starts.at.has(inst)) return sig.starts.at.get(inst);
  return sig.starts.own;
}

/** The signals that the VHDL process p drives by giving them to a procedure, whatever it does with them; [] for another process. */
export function givenSignals(p) {
  if (!isDriver(p)) return [];
  if (!p.given) { p.given = new Set(); eachBody(p, (_, given) => { for (const L of given) for (const sig of rootsOf(L)) p.given.add(sig); }); }
  return p.given;
}

// each target of an assignment that the process p makes, or a procedure it calls, and each signal it gives to a procedure
function eachTarget(p, add) {
  eachBody(p, (body, given) => {
    given.forEach(add);
    walk(body, x => { if (x.k === 'asg') add(x.target); else if (x.k === 'task') x.outTargets.forEach(add); });
  });
}

/** The records and arrays that several processes of a VHDL design drive, drivers: Map(signal -> its drivers' keys): `parts` (the
 *  drivers of each element, sim-elements.js) for those of which two reach one element, or that an inout port's part is. */
export function elementDrivers(procs, drivers, key) {
  const reach = new Map(), asks = sig => Array.isArray(sig.init) && !V.isSvType(sig.t) && (sig.bidir || drivers.get(sig)?.size > 1);
  for (const p of procs) {
    const sigs = [...new Set([...(p.writes ?? []), ...givenSignals(p)])].filter(asks);
    if (!sigs.length) continue;
    const vhdl = p.lang === 'vhdl' || p.inst?.lang === 'vhdl';
    for (const sig of sigs) { if (!reach.has(sig)) reach.set(sig, { vhdl: true, all: [] }); if (!vhdl) reach.get(sig).vhdl = false; }
    const add = L => { if (L) for (const sig of new Set(rootsOf(L))) if (reach.has(sig)) for (const r of targetElements(L, sig)) reach.get(sig).all.push({ key: key(p), ...r, first: isDriver(p), start: sig.starts && startOf(p, sig) }); };
    if (p.body) eachTarget(p, add); else for (const sig of sigs) reach.get(sig).all.push({ key: key(p), path: [], m: null, first: false });
  }
  for (const [sig, { vhdl, all }] of reach) if (vhdl && (sig.bidir || overlap(all))) sig.parts = { first: all.filter(r => r.first), at: new Map() };
}

/** Each VHDL process's driver of the signals that have several (their `res`), at the signal's initial value, on the bits that an
 *  assignment in it, or in a procedure it calls, may reach, or that it gives to a procedure; key(p): the driver's key. Returned:
 *  a function that gives them the signals' values as the run starts (registers put at 0, as an FPGA powers up), a forced one's not. */
export function firstDrivers({ procs, signals }, key) {
  const made = [];
  for (const p of procs) {
    if (!isDriver(p) || ![...(p.writes ?? []), ...givenSignals(p)].some(s => s.res)) continue;
    const bits = new Map(), add = L => { if (L) for (const sig of new Set(rootsOf(L))) if (sig.res) bits.set(sig, (bits.get(sig) ?? 0n) | targetBits(L, sig)); };
    eachTarget(p, add);
    for (const [sig, m] of bits) if (m) { const d = { val: sig.starts ? startOf(p, sig) : sig.val, m }; sig.res.set(key(p), d); made.push([sig, d]); }
  }
  const whole = new Map();   // (a port's whole signals, whose drivers start each from its own value: theirs resolved)
  for (const [sig] of made) if (sig.starts) begin(sig, resolve(sig));
  for (const sig of signals) if (sig.starts && sig.parts) begin(sig, elementsExcept(sig, []));
  function begin(sig, val) { sig.val = val; whole.set(sig, val); if (sig.wave) sig.wave.v[0] = val; }
  return () => { for (const [sig, d] of made) if (!sig.forced && whole.get(sig) !== sig.val) d.val = sig.val; };
}

const typeAt = (t, path) => path.reduce((u, k) => (u?.fields ? u.fields[k]?.t : u?.elem), t);
// a side of a connection with the signal, or its element, itself where an inout's reads it without a driver (a 'resx' node)
const unseen = n => (n.k === 'resx' ? (n.path ?? []).reduce((base, k) => ({ k: 'elem', base, index: { k: 'c', val: V.fromInt(k + (base.t.lo ?? 0)) }, t: typeAt(base.t, [k]) }), { k: 'sig', sig: n.sig, t: n.sig.t })
  : n.base ? { ...n, base: unseen(n.base) } : n);

// The bits that a side of a connection is, from the last: [{ sig, path, lo, w }], an array's an element each; null when its place is no constant
function placesOf(side) {
  const n = unseen(side), out = [];
  if (!rootsOf(n).length || !fixed(n)) return null;
  resolveTarget(n, {}, out);
  if (out.some(wr => wr.invalid || !wr.sig || wr.chr != null)) return null;
  const leaves = (sig, path, lo, w) => {
    const t = typeAt(sig.t, path);
    return t?.kind === 'array' ? Array.from({ length: t.len }, (_, k) => leaves(sig, [...path, k], 0, typeAt(t, [k])?.w)).flat() : [{ sig, path, lo, w: w || 1 }];
  };
  return out.flatMap(wr => leaves(wr.sig, pathOf(wr), wr.lo, wr.w)).reverse();
}

// The bits that the connection p joins: [{ to, from, w }], to and from each { sig, path, lo }; null when they are not known
function joined(p) {
  const out = [];
  for (const { target, value } of p.body.k === 'blk' ? p.body.stmts : [p.body]) {
    const a = placesOf(target), b = placesOf(value);
    if (!a || !b) return null;
    for (let i = 0, j = 0, x = 0, y = 0; i < a.length && j < b.length;) {
      const w = Math.min(a[i].w - x, b[j].w - y);
      out.push({ to: { ...a[i], lo: a[i].lo + x }, from: { ...b[j], lo: b[j].lo + y }, w });
      if ((x += w) === a[i].w) { i++; x = 0; }
      if ((y += w) === b[j].w) { j++; y = 0; }
    }
  }
  return out;
}

// sets of bits of signals: add(sig, path, m), m null for all that is under the path; of(sig, path): those of the element there
function bitSet() {
  const all = new Map();
  return {
    add(sig, path, m) {
      if (!all.has(sig)) all.set(sig, new Map());
      const at = all.get(sig), id = path.join();
      at.set(id, m === null ? -1n : (at.get(id) ?? 0n) | m);
    },
    of(sig, path) {
      const at = all.get(sig);
      let m = at?.get('') ?? 0n;
      if (at) for (let k = 1; k <= path.length; k++) m |= at.get(path.slice(0, k).join()) ?? 0n;
      return m;
    },
  };
}

/** The design elaborated, each signal connected whole to a VHDL port with its initial value (`init`, the simulation's, a register's in
 *  the synthesis) where the VHDL processes that drive it start, on the bits they drive (#11179); its own stays in starts.own. */
export function portStarts(design) {
  const asked = design.signals.some(s => s.starts);
  if (asked) for (const p of design.procs) {
    if (!isDriver(p) || ![...(p.writes ?? []), ...givenSignals(p)].some(s => s.starts)) continue;
    eachTarget(p, L => {
      if (L) for (const sig of new Set(rootsOf(L))) if (sig.starts) for (const { path, m } of targetElements(L, sig)) {
        sig.init = sig.val = given(sig.init, startOf(p, sig), at => (path.every((k, i) => k === at[i]) ? m ?? -1n : 0n));
      }
    });
  }
  return design;
}

/** The bits of a VHDL design's ports that nothing drives inside their entity (a component still to be written, an inout only read):
 *  they add nothing to the signal they are connected to, whole, by a part or bit by bit (#11179), so the connection's driver leaves
 *  them out (p.open). Where nothing else drives them either, the signal has the port's default, X with none. */
export function openPorts({ procs, signals }) {
  const ofVhdl = p => p.kind === 'glue' && p.inst?.lang === 'vhdl' && [...p.triggers].every(t => t.sig.inst?.lang === 'vhdl');
  const outs = [], ins = [], read = signals.filter(s => s.starts), asked = new Set(read), driven = bitSet();
  for (const p of procs) {
    p.open = null;
    const isIn = p.part?.way === 'in';
    if (!ofVhdl(p) || (!isIn && !p.name.endsWith('=>'))) continue;
    const bits = joined(p);
    if (!bits) continue;
    (isIn ? ins : outs).push({ p, bits });
    for (const { to, from } of bits) asked.add(to.sig).add(from.sig);
  }
  if (!outs.length && !read.length) return;
  const known = new Set([...outs, ...ins].map(c => c.p));
  for (const p of procs) {
    if (known.has(p)) continue;
    const sigs = new Set([...(p.writes ?? []), ...givenSignals(p)].filter(s => asked.has(s)));
    if (!sigs.size) continue;
    // (a primitive that runs natively has no assignment to be read: it drives its outputs)
    if (p.mode === 'native' || !p.body) { for (const sig of sigs) driven.add(sig, [], null); continue; }
    eachTarget(p, L => { if (L) for (const sig of new Set(rootsOf(L))) if (sigs.has(sig)) for (const { path, m } of targetElements(L, sig)) driven.add(sig, path, m); });
  }
  // (through the levels: a port's bits driven inside it drive its actual's, and the actual's an inout's)
  const bitsAt = ({ sig, path, lo }, w) => (driven.of(sig, path) >> BigInt(lo)) & V.mask(w);
  for (let more = true; more;) {
    more = false;
    for (const { bits } of [...outs, ...ins]) for (const { to, from, w } of bits) {
      const m = bitsAt(from, w) & ~bitsAt(to, w);
      if (m) { driven.add(to.sig, to.path, m << BigInt(to.lo)); more = true; }
    }
  }
  for (const sig of read) { sig.val = given(sig.val, sig.starts.open, path => ~driven.of(sig, path)); if (sig.wave) sig.wave.v[0] = sig.val; }
  for (const { p, bits } of outs) for (const { to, from, w } of bits) {
    const none = V.mask(w) & ~bitsAt(from, w), other = none & bitsAt(to, w), alone = none & ~other;
    if (other) (p.open ??= bitSet()).add(to.sig, to.path, other << BigInt(to.lo));
    // (an inout's: a driver of its own with its default, as its connection leaves out what comes from outside)
    if (alone && from.sig.bidir) ownDriver(from, alone << BigInt(from.lo));
  }
}
function ownDriver({ sig, path }, m) {
  if (sig.parts) { sig.parts.first.push({ key: 'open', path, m }); return; }
  if (!sig.res) return;
  const has = sig.res.get('open');
  if (has) has.m |= m; else sig.res.set('open', { val: sig.val, m });
}
// the value val with by's on the bits of(path) of what is at the path
function given(val, by, of, path = []) {
  if (Array.isArray(val)) return val.map((v, k) => given(v, by[k], of, [...path, k]));
  const m = of(path);
  if (!m || m === -1n || val?.x === undefined || val.w === undefined) return m ? by : val;
  const mix = (a = 0n, b = 0n) => (a & ~m & V.mask(val.w)) | (b & m & V.mask(val.w));
  const r = V.weak(V.mk(val.w, mix(val.v, by.v), mix(val.x, by.x), val.s), mix(val.h, by.h), mix(val.d, by.d)), u = mix(val.u, by.u);
  return u ? { ...r, u } : r;
}

// how many connections one after another reach each signal, the glues by their targets: 0 for a signal that none does
function levels(glues) {
  const into = new Map(), level = new Map();
  for (const g of glues) for (const to of g.p.writes) { if (!into.has(to)) into.set(to, []); into.get(to).push(g); }
  const of = sig => {
    if (level.has(sig)) return level.get(sig);
    level.set(sig, 0);   // (a loop: cut here)
    const n = Math.max(0, ...(into.get(sig) ?? []).flatMap(g => g.from.map(x => 1 + of(x))));
    level.set(sig, n);
    return n;
  };
  return of;
}

/** The order in which a VHDL design's connections to parts of signals pass their values on, those out of the instances first, from
 *  the deepest, then those into them, from the top: { at: Map(process's id -> its turn), to: Map(id -> its target's), out: Map(a
 *  signal that one goes out to -> its turn) }; null when the design has none. */
export function portOrder(procs) {
  const glues = procs.filter(p => p.kind === 'glue' && p.inst?.lang === 'vhdl').map(p => ({ p, from: p.triggers.map(t => t.sig), isOut: p.name.endsWith('=>') }));
  if (!glues.length) return null;
  const at = new Map(), to = new Map(), out = new Map();
  let base = 0;
  for (const isOut of [true, false]) {
    const own = glues.filter(g => g.isOut === isOut), level = levels(own);
    let top = base;
    for (const { p, from } of own) {
      at.set(p.id, base + Math.max(0, ...from.map(level)));
      to.set(p.id, base + Math.max(0, ...[...p.writes].map(level)));
      if (isOut) for (const sig of p.writes) if (sig.res || sig.parts) out.set(sig, level(sig));
      top = Math.max(top, to.get(p.id));
    }
    base = top + 1;
  }
  return { at, to, out };
}

/** The writes q of one delta to the signal sig, of several drivers, kept until the connections that come before have passed theirs
 *  on: false when they are not to be (a signal no connection goes to, a Verilog process's blocking one). */
export function holdWrites(sim, sig, q) {
  const { to, out } = sim.ports, turn = Math.max(...q.map(({ drv }) => to.get(drv?.id) ?? (drv?.lang === 'vhdl' ? out.get(sig) ?? -1 : -1)));
  if (turn < 0) return false;
  const has = sim.held.get(sig);
  if (has) { has.q.push(...q); has.turn = Math.max(has.turn, turn); } else sim.held.set(sig, { turn, q: [...q] });
  return true;
}

/** The next turn of the connections: the signals whose writes are all there changed, once each, or the woken connections run.
 *  Whether there was one. */
export function settlePorts(sim) {
  const at = ({ rt }) => sim.ports.at.get(rt.p.id) ?? Infinity;
  let first = Infinity, change = Infinity;
  for (const a of sim.active) first = Math.min(first, at(a));
  for (const { turn } of sim.held.values()) change = Math.min(change, turn);
  if (change <= first) {
    if (change === Infinity) return false;
    for (const [sig, { turn, q }] of [...sim.held]) if (turn === change) { sim.held.delete(sig); sim.driveNow(sig, q); }
    return true;
  }
  const now = [], rest = [];
  for (const a of sim.active) (at(a) === first ? now : rest).push(a);
  sim.active = rest;
  for (const { rt, val } of now) { sim.resume(rt, val); if (sim.finished) break; }
  return true;
}

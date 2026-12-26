// Silinx simulator - two things of a VHDL signal's drivers. A process drives, from the start and with the signal's initial value,
// every element of a signal that an assignment of its may reach (IEEE 1076-2008 14.7.2, #11148): firstDrivers. And a port connected to
// a part of a signal, a process of its own here, is that part itself: the values that all those connections pass on in one
// delta are one change of each signal, made before any other process runs (#11145, #11175): settlePorts.
import { walk } from './bound-walk.js';
import { resolveTarget } from './interp-assign.js';
import { pathOf } from './sim-drivers.js';
import { overlap } from './sim-elements.js';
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

const rootsOf = L => (L.k === 'cat' ? L.parts.flatMap(rootsOf) : L.base ? rootsOf(L.base) : L.k === 'sig' ? [L.sig] : []);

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
    const add = L => { if (L) for (const sig of new Set(rootsOf(L))) if (reach.has(sig)) for (const r of targetElements(L, sig)) reach.get(sig).all.push({ key: key(p), ...r, first: isDriver(p) }); };
    if (p.body) eachTarget(p, add); else for (const sig of sigs) reach.get(sig).all.push({ key: key(p), path: [], m: null, first: false });
  }
  for (const [sig, { vhdl, all }] of reach) if (vhdl && (sig.bidir || overlap(all))) sig.parts = { first: all.filter(r => r.first), at: new Map() };
}

/** Each VHDL process's driver of the signals that have several (their `res`), at the signal's initial value, on the bits that an
 *  assignment in it, or in a procedure it calls, may reach, or that it gives to a procedure; key(p): the driver's key. Returned:
 *  a function that gives them the signals' values as the run starts (registers put at 0, as an FPGA powers up), a forced one's not. */
export function firstDrivers(procs, key) {
  const made = [];
  for (const p of procs) {
    if (!isDriver(p) || ![...(p.writes ?? []), ...givenSignals(p)].some(s => s.res)) continue;
    const bits = new Map(), add = L => { if (L) for (const sig of new Set(rootsOf(L))) if (sig.res) bits.set(sig, (bits.get(sig) ?? 0n) | targetBits(L, sig)); };
    eachTarget(p, add);
    for (const [sig, m] of bits) if (m) { const d = { val: sig.val, m }; sig.res.set(key(p), d); made.push([sig, d]); }
  }
  return () => { for (const [sig, d] of made) if (!sig.forced) d.val = sig.val; };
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

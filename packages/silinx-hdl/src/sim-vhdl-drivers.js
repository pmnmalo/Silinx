// Silinx simulator - a VHDL process's first drivers. A process drives, from the start and with the signal's initial value, every
// element of a signal that an assignment of its may reach (IEEE 1076-2008 14.7.2, #11148).
import { walk } from './bound-walk.js';
import { resolveTarget } from './interp-assign.js';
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

/** Each VHDL process's driver of the signals that have several (their `res`), at the signal's initial value, on the bits that an
 *  assignment in it, or in a procedure it calls, may reach, or that it gives to a procedure; key(p): the driver's key. Returned:
 *  a function that gives them the signals' values as the run starts (registers put at 0, as an FPGA powers up), a forced one's not. */
export function firstDrivers(procs, key) {
  const made = [];
  for (const p of procs) {
    if (!isDriver(p) || ![...(p.writes ?? []), ...givenSignals(p)].some(s => s.res)) continue;
    const bits = new Map(), add = L => { if (L) for (const sig of new Set(rootsOf(L))) if (sig.res) bits.set(sig, (bits.get(sig) ?? 0n) | targetBits(L, sig)); };
    eachBody(p, (body, given) => {
      given.forEach(add);
      walk(body, x => { if (x.k === 'asg') add(x.target); else if (x.k === 'task') x.outTargets.forEach(add); });
    });
    for (const [sig, m] of bits) if (m) { const d = { val: sig.val, m }; sig.res.set(key(p), d); made.push([sig, d]); }
  }
  return () => { for (const [sig, d] of made) if (!sig.forced) d.val = sig.val; };
}

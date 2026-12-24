// silinx-pic24/pic16-cc - the objects placed in the data memory (#10325): each whole in one bank, a function's where those of the
// functions that may be active with it (its callers and what it calls, at any depth) are not. The program's own variables
// are shared with none. A function has one frame, so none may call itself, however far around.

import { CompileError } from './report.js';
import { SCRATCH } from './gen.js';

/** The hardware stack's levels: the calls that may be one inside another. */
const LEVELS = 8;

/** The functions that main reaches, callers first; an error for a recursion and for calls deeper than the stack.
 *  lowered: function → its code (lower.js). */
export function callOrder(main, lowered) {
  const state = new Map(), order = [], deepest = new Map();
  const visit = (f, path) => {
    if (state.get(f) === 'open') throw new CompileError(lowered.get(path.at(-1)).calls.get(f), `${[...path.slice(path.indexOf(f)), f].map((x) => x.name).join(' calls ')}: recursion is not supported`);
    if (state.get(f)) return;
    state.set(f, 'open');
    let deep = [];
    for (const g of lowered.get(f).calls.keys()) {
      visit(g, [...path, f]);
      if (deepest.get(g).length + 1 > deep.length) deep = [g, ...deepest.get(g)];
    }
    deepest.set(f, deep);
    state.set(f, 'done');
    order.unshift(f);
  };
  visit(main, []);
  const chain = deepest.get(main);
  if (chain.length > LEVELS) throw new CompileError(lowered.get(main).calls.get(chain[0]), `${[main, ...chain].map((f) => f.name).join(' calls ')}: ${chain.length} calls one inside another, and the chip's stack holds ${LEVELS}`);
  return order;
}

/** The address of each object, in its `addr`; apart: no function shares its memory with another. The bytes used. */
export function place(device, order, lowered, { apart = false } = {}) {
  const objects = [], seen = new Set();
  const see = (x) => { if (x?.obj && !seen.has(x.obj)) { seen.add(x.obj); objects.push(x.obj); } };
  for (const f of order) for (const op of lowered.get(f).code) { see(op.d); see(op.a); see(op.b); }
  const runs = freeRuns(device), taken = new Map(order.map((f) => [f, new Set()])), all = new Set(), together = reach(order, lowered);
  // (the functions' first, the callers' before what they call: the shared bytes are theirs)
  for (const o of [...order.flatMap((f) => objects.filter((x) => x.fn === f)), ...objects.filter((x) => !x.fn)]) {
    const busy = (a) => (!o.fn || apart ? all.has(a) : together.get(o.fn).some((f) => taken.get(f).has(a)));
    const addr = fits(runs, o.size, busy);
    if (addr === null) throw new CompileError(o.sym?.at ?? o.fn?.at, `the data memory is full: ${o.name} has no room in the ${device.name}'s ${runs.reduce((n, r) => n + r[1] - r[0] + 1, 0)} bytes`);
    o.addr = addr;
    for (let i = 0; i < o.size; i++) { all.add(addr + i); if (o.fn) taken.get(o.fn).add(addr + i); }
  }
  return { ram: all.size, globals: objects.filter((o) => !o.fn) };
}
function fits(runs, size, busy) {
  for (const [lo, hi] of runs) for (let a = lo, n = 0; a <= hi; a++) { n = busy(a) ? 0 : n + 1; if (n === size) return a - size + 1; }
  return null;
}

// the general purpose registers in runs, each in a bank; first what every bank sees, but the compiler's own
function freeRuns({ map, sfrs }) {
  const own = new Set(sfrs), runs = [];
  for (let a = 0; a < 0x200; a++) {
    if (map[a] !== a || own.has(a) || SCRATCH.includes(a)) continue;
    const last = runs.at(-1);
    if (last && last[1] === a - 1 && a !== 0x70 && a % 0x80) last[1] = a; else runs.push([a, a]);
  }
  return runs.sort((x, y) => (y[0] >> 4 === 7) - (x[0] >> 4 === 7) || x[0] - y[0]);
}

// a function's callers and callees at any depth, itself too
function reach(order, lowered) {
  const below = new Map();
  for (const f of [...order].reverse()) below.set(f, new Set([f, ...[...lowered.get(f).calls.keys()].flatMap((g) => [...below.get(g)])]));
  return new Map(order.map((f) => [f, order.filter((g) => below.get(f).has(g) || below.get(g).has(f))]));
}

// silinx-pic24/pic16-cc - the objects placed in the data memory (#10325): each whole in one bank, a function's where those of the
// functions that may be active with it (its callers and what it calls, at any depth) are not. The program's own variables
// are shared with none. A function has one frame, so none may call itself, however far around.

import { CompileError } from './report.js';
import { scratchOf } from './gen.js';
import { inProgram, reached } from './objects.js';

/** The hardware stack's levels: the calls that may be one inside another. */
const LEVELS = 8;

/** The functions that main reaches, callers first, then the interrupt's (isr, or none: its own, and what it calls); an error for a
 *  recursion and for calls deeper than the stack. lowered: function → its code (lower.js). { order, its (those of the
 *  interrupt) }. */
export function callOrder(main, isr, lowered) {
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
  if (isr) visit(isr, []);
  const its = new Set(order);
  visit(main, []);
  const chain = deepest.get(main);
  if (chain.length > LEVELS) throw new CompileError(lowered.get(main).calls.get(chain[0]), `${[main, ...chain].map((f) => f.name).join(' calls ')}: ${chain.length} calls one inside another, and the chip's stack holds ${LEVELS}`);
  if (isr) {
    const more = deepest.get(isr), all = chain.length + 1 + more.length, said = (list) => list.map((f) => f.name).join(' calls ');
    if (all > LEVELS) throw new CompileError(isr.named, `${said([main, ...chain])}, and the interrupt may come there: ${said([isr, ...more])}: ${all} levels of the chip's stack, which holds ${LEVELS}`);
  }
  return { order, its };
}

/** An object with more bytes than this is placed before the others. */
const BIG = 8;

/** The address of each object of the data memory, in its `addr`; its: the interrupt's functions; kept: the bytes it takes (interrupt.js); apart: no function shares its memory with another; codes: the functions' instructions (gen.js). { ram (the bytes used),
 *  globals (the program's), tables (those of the program memory, placed by asm.js) }. */
export function place(device, order, lowered, { its, kept, apart = false, codes = [] }) {
  const every = reached(order.map((f) => lowered.get(f).code)).map((x) => x.obj), objects = every.filter((o) => !inProgram(o));
  const runs = freeRuns(device, kept), most = Math.max(...runs.map(([lo, hi]) => hi - lo + 1)), shared = new Set(), taken = new Map(order.map((f) => [f, new Set()])), all = new Set(), together = reach(order, lowered, its);
  // (the big ones first, from the last banks, where they find their bytes together; then the functions', the callers' before
  // what they call: the shared bytes are theirs; then the program's)
  const big = objects.filter((o) => o.size > BIG).sort((x, y) => y.size - x.size), small = objects.filter((o) => o.size <= BIG);
  const beside = besideOthers(device, codes), first = small.filter((o) => beside.has(o)).sort((x, y) => beside.get(y) / y.size - beside.get(x) / x.size), then = small.filter((o) => !beside.has(o));
  for (const o of [...big, ...first, ...order.flatMap((f) => then.filter((x) => x.fn === f)), ...then.filter((x) => !x.fn)]) {
    // (the compiler's own functions have no line of the program's, but a call's)
    const own = o.fn && (o.fn.runtime || o.fn.header || o.sym?.at?.file.startsWith('<')), at = own ? o.fn.called ?? null : o.sym?.at ?? o.fn?.at, { name } = own ? o.fn : o;
    if (o.size > most) throw new CompileError(at, `${name} has ${o.size} bytes, and the ${device.name} has ${most} together at most`);
    const busy = (a) => (!o.fn || apart ? all.has(a) : shared.has(a) || together.get(o.fn).some((f) => taken.get(f).has(a)));
    const addr = fits(o.size > BIG ? [...runs].reverse() : runs, o.size, busy);
    if (addr === null) throw new CompileError(at, `the data memory is full: ${name} has no room in the ${device.name}'s ${runs.reduce((n, r) => n + r[1] - r[0] + 1, 0)} bytes`);
    o.addr = addr;
    for (let i = 0; i < o.size; i++) { all.add(addr + i); if (o.fn) taken.get(o.fn).add(addr + i); else shared.add(addr + i); }
  }
  return { ram: all.size + kept.length, globals: objects.filter((o) => !o.fn), tables: every.filter(inProgram) };
}
// how often each object is used next to a register that is not in bank 0: the bytes that every bank sees are for these first
function besideOthers({ map }, codes) {
  const times = new Map(), far = (f) => f?.sfr >= 0x80 && f.sfr < 0x200 && map[f.sfr & 0x7f] !== map[f.sfr];
  for (const code of codes) {
    const list = code.filter((i) => i.f && i.f.sfr !== 0);
    list.forEach(({ f }, i) => { if (f.obj && (far(list[i - 1]?.f) || far(list[i + 1]?.f))) times.set(f.obj, (times.get(f.obj) ?? 0) + 1); });
  }
  return times;
}
function fits(runs, size, busy) {
  for (const [lo, hi] of runs) for (let a = lo, n = 0; a <= hi; a++) { n = busy(a) ? 0 : n + 1; if (n === size) return a - size + 1; }
  return null;
}

// the general purpose registers in runs, each in a bank; first what every bank sees, but the compiler's own
function freeRuns(device, kept) {
  const { map, sfrs, shared: [first, end] } = device, own = new Set([...sfrs, ...kept, ...scratchOf(device)]), every = ([lo]) => lo >= first && lo <= end, runs = [];
  for (let a = 0; a < 0x200; a++) {
    if (map[a] !== a || own.has(a)) continue;
    const last = runs.at(-1);
    if (last && last[1] === a - 1 && a !== first && a % 0x80) last[1] = a; else runs.push([a, a]);
  }
  return runs.sort((x, y) => every(y) - every(x) || x[0] - y[0]);
}

// a function's callers and callees at any depth, itself too; the interrupt's with all the program's
function reach(order, lowered, its) {
  const below = new Map();
  for (const f of [...order].reverse()) below.set(f, new Set([f, ...[...lowered.get(f).calls.keys()].flatMap((g) => [...below.get(g)])]));
  return new Map(order.map((f) => [f, order.filter((g) => its.has(f) !== its.has(g) || below.get(f).has(g) || below.get(g).has(f))]));
}

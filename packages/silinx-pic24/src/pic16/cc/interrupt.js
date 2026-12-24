// silinx-pic24/pic16-cc - the interrupt's function (#10325): void __interrupt() f(void), at the chip's vector, address 4, itself.
// It may come between any two instructions of the program, so nothing of the program's is its own:
//
//   its memory: its variables, and those of the functions it calls, are apart from all the program's (memory.js). A function
//     that both call is there twice, a copy for the interrupt with a memory of its own (separate);
//   the registers: W, STATUS and PCLATH, and FSR and the compiler's own bytes where the interrupt's code changes them, are kept
//     at its start and given back at its end (keeping), in bytes that every bank sees;
//   the stack: a level for the interrupt, then its calls, on top of the program's deepest (memory.js).

import { REG } from '../device.js';
import { scratchOf } from './gen.js';
import { READ } from './runtime.js';

/** Where what the interrupt keeps goes, after the compiler's own bytes: W, STATUS, PCLATH, FSR, then those bytes. */
const keptOf = ({ shared: [first] }) => Array.from({ length: 8 }, (_, i) => first + 4 + i);

/** The functions that f reaches, itself too. */
export function reached(f, lowered) {
  const all = new Set(), visit = (g) => { if (all.has(g)) return; all.add(g); for (const x of lowered.get(g).calls.keys()) visit(x); };
  visit(f);
  return all;
}

/** The functions that the program and the interrupt both call made two: lowered (function → its code) has the interrupt's
 *  copies, and its functions call them. What reads a const (READ) has no memory but what is kept: one is enough. */
export function separate(main, isr, lowered) {
  const program = reached(main, lowered), its = [...reached(isr, lowered)].filter((f) => f !== READ);
  const twins = new Map(its.filter((f) => program.has(f)).map((f) => [f, { ...f, name: `${f.name} (the interrupt's)` }])), objects = new Map();
  if (!twins.size) return;
  const fn = (f) => twins.get(f) ?? f;
  const object = (o) => {
    if (!twins.has(o.fn)) return o;
    if (!objects.has(o)) objects.set(o, { ...o, fn: twins.get(o.fn) });
    return objects.get(o);
  };
  const operand = (x) => (x?.obj ? { ...x, obj: object(x.obj) } : x?.addr ? { ...x, addr: object(x.addr) } : x);
  for (const f of its) {
    const { code, calls, ...rest } = lowered.get(f);
    lowered.set(fn(f), { ...rest, name: fn(f).name, fn: fn(f), calls: new Map([...calls].map(([g, at]) => [fn(g), at])),
      code: code.map((op) => {
        const made = { ...op };
        for (const k of ['d', 'a', 'b', 'p', 'index', 'base']) if (op[k]) made[k] = operand(op[k]);
        if (op.fn) made.fn = fn(op.fn);
        return made;
      }) });
  }
}

/** The interrupt's function's instructions with what it keeps around them; all: the code of every function it reaches (gen.js).
 *  { code, kept (the bytes it takes) }. */
export function keeping(isr, code, all, device) {
  const at = isr.at, uses = (a) => all.some((list) => list.some((i) => i.f?.sfr === a));
  const [w, status, pclath, fsr, ...own] = keptOf(device).map((a) => ({ sfr: a })), S = { sfr: REG.STATUS }, P = { sfr: REG.PCLATH }, F = { sfr: REG.FSR };
  const others = [...(uses(REG.FSR) ? [[F, fsr]] : []), ...scratchOf(device).flatMap((a, i) => (uses(a) ? [[{ sfr: a }, own[i]]] : []))];
  const ins = (op, o = {}) => ({ op, at, ...o }), copy = (from, to) => [ins('MOVF', { f: from, d: 'W' }), ins('MOVWF', { f: to })];
  // (a SWAPF changes no flag. PCLATH is the program's page: 0 is the interrupt's)
  const start = [ins('MOVWF', { f: w }), ins('SWAPF', { f: S, d: 'W' }), ins('MOVWF', { f: status }), ...copy(P, pclath), ins('CLRF', { f: P }), ...others.flatMap(([from, to]) => copy(from, to))];
  const end = [...others.flatMap(([from, to]) => copy(to, from)), ...copy(pclath, P), ins('SWAPF', { f: status, d: 'W' }), ins('MOVWF', { f: S }), ins('SWAPF', { f: w, d: 'F' }), ins('SWAPF', { f: w, d: 'W' }), ins('RETFIE')];
  const last = code.at(-1)?.op === 'RETURN' ? code.slice(0, -1) : code;
  return { code: [...start, ...last.map((i) => (i.op === 'RETURN' ? { op: 'GOTO', l: 'leave', at: i.at } : i)), { label: 'leave' }, ...end], kept: [w, status, pclath, ...others.map(([, to]) => to)].map((x) => x.sfr) };
}

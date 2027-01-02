// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The level of a reset that the check of the reset (core/chip-reset.js) did not have to find, since no register needs its
// initial value (#12265): `q <= d` takes its value from an input, reset or not. A Tiny Tapeout project still puts such an input on the
// reset pin, and at the wrong level the chip never leaves its reset; its name does not say the level (an active-low `reset`).
// So the design is simulated with the input held at each level, from several power-ups, the other inputs at the same changing values for
// both levels. After each clock cycle a level has settled the registers whose value no longer depends on the power-up, and fixed those
// whose value does not depend on the other inputs either (`q <= 0`). A cycle speaks for the level that has settled and fixed all that the
// other has, and more. A register that one level leaves as it is says nothing for the other: it has no reset (a pipeline's, a flag set once
// the design runs), or the input is an enable. The level is the reset's when it fixes a register that the other never does in the 40
// cycles, no cycle speaks for the other, and the other fixes none of its own (a design that clears a memory in its reset and rests out of it). Registers only settled are no proof: a design that runs settles them too (`q <= d`, at
// once, while a reset that goes through a glitch filter still waits). Nor are those both levels fix, one sooner: a design that runs may fix some
// at once (a flag), or by coming to rest (a timer). Else it is not known. It is what the design suggests, not a proof. Isomorphic (no DOM, no Node APIs).
//
//   resetLevels(design, { budget }) = [{ name, high }] of the one-bit inputs named as a reset, those whose level is found
//   levelFinder(design, { budget }) = (sig, bit) => true (high), false (low) or null (not shown): of an input's bit, asked once; the check
//     of the reset says with it, once it has decided, whether the design suggests the level it took (#12271)
import { aimed, aimsOf } from './chip-aim.js';
import { copyOf, numbers, powerUp, registersOf, same } from './chip-reset.js';
import { Simulator } from './simulator.js';
import * as V from './values.js';

const CYCLES = 40;              // the clock cycles each level is held, as the check's
const DRAWN = 6;                // the power-ups drawn, each with its complement: a register of two bits starts at each of its values
const SETTLE = 3, SEQUENCES = 16;  // the inputs' values, all the power-ups with the first ones, two with each of the others (its own)
const TRIES = 24;               // those tried at most: an index out of its bounds stops one, and another is drawn
const AIMS = 8;                 // the power-ups with each register at a value the design compares it with (`c == 15`), at most
const INPUTS = 8, BUDGET_MS = 5000;
const NAMED = /rst|reset|clr|clear/i;
const ones = w => (1n << BigInt(w)) - 1n;

export function levelFinder(design, { budget = BUDGET_MS } = {}) {
  const { state, procs, inputs, clocks } = registersOf(design), free = inputs.filter(s => !clocks.includes(s) && s.t.kind === 'logic');
  let until = null;   // (the time counted from the first question: the check asks after runs of its own)
  if (!clocks.length || !state.length) return () => null;
  const aims = aimsOf(design, state), most = Math.min(AIMS, Math.max(0, ...aims.map(a => a.length)));
  const drawn = Array.from({ length: TRIES }, (_, k) => ({ seed: ((k >> 1) + 1) * 7919, flip: !!(k & 1) }));
  const starts = [...drawn.slice(0, 2 * DRAWN), ...Array.from({ length: most }, (_, aim) => ({ seed: 7919, flip: false, aim })), ...drawn.slice(2 * DRAWN)], all = 2 * DRAWN + most;

  /** The registers' values before and after each clock cycle from a power-up, the input's bit `b` held at `level`, the other inputs at the values of
   *  the sequence `n`; null: the run stopped. */
  const run = (b, level, n, { seed, flip, aim = null }) => {
    const sim = new Simulator(design, { maxWaveEvents: 0 }), next = numbers(seed + 15485863 * n), values = numbers(104729 * (n + 1)), seen = [];
    const see = () => seen.push(state.map(r => copyOf(r.sig ? r.sig.val : sim.frameOf(r.p)?.[r.i])));
    const set = (s, v) => sim.setSignal(s, V.withSign(V.mk(s.t.w, v), s.t.s));
    const draw = s => { let v = 0n; for (let i = 0; i < s.t.w; i += 32) v = (v << 32n) | BigInt(values()); return v & ones(s.t.w); };
    const others = () => { for (const s of free) { const v = draw(s); set(s, s === b.sig ? (v & ~b.mask) | (at ? b.mask : 0n) : v); } };
    let t = 0, at = !level;   // (the other level first: an asynchronous reset acts on its edge)
    const step = f => { t += 1000; sim.at(t, f); sim.run(t); };
    for (const s of inputs) set(s, s === b.sig && at ? b.mask : 0n);
    sim.run(0);
    step(() => {
      for (const [i, r] of state.entries()) {
        const f = r.sig ? null : sim.frameOf(r.p), drawn = powerUp(r.t, r.sig ? r.sig.val : f?.[r.i], next, flip);
        const v = aim != null && aims[i].length && drawn?.v !== undefined ? V.mk(drawn.w, aimed(r, drawn.v, aims[i][aim % aims[i].length]), 0n, drawn.s) : drawn;
        if (r.sig) sim.deposit(r.sig, v, procs); else if (f) f[r.i] = v;
      }
      at = level;
      others();
    });
    for (let i = 0; i < CYCLES && !sim.finished; i++) {
      see();
      step(() => clocks.forEach(c => set(c, 1n)));
      step(() => { clocks.forEach(c => set(c, 0n)); others(); });
    }
    see();
    return sim.finished ? null : seen;
  };
  /** What the bit `b` at `level` has done after each cycle: [{ settled, fixed, kept (left as they were) }], the registers' places in `state`; null: not known. */
  const held = (b, level) => {
    const runs = [];   // (of each sequence, those that went to their end)
    for (let n = 0; n < SEQUENCES; n++) {
      const of = [];
      for (const s of starts) { if (of.length >= (n < SETTLE ? all : 2)) break; if (Date.now() > until) return null; const r = run(b, level, n, s); if (r) of.push(r); }
      if (of.length > 1) runs.push(of);
    }
    if (runs.length < SEQUENCES / 2) return null;
    return Array.from({ length: CYCLES }, (_, i) => i + 1).map(c => {
      const settled = new Set([...state.keys()].filter(i => runs.every(of => of.every(r => same(r[c][i], of[0][c][i])))));
      return { settled, kept: new Set([...state.keys()].filter(i => runs.every(of => of.every(r => same(r[c][i], r[c - 1][i]))))), fixed: new Set([...settled].filter(i => runs.every(of => same(of[0][c][i], runs[0][0][c][i])))) };
    });
  };
  /** Whether level `a` has settled and fixed all that `b` has. */
  const has = (a, b) => [...b.settled].every(i => a.settled.has(i) || a.kept.has(i)) && [...b.fixed].every(i => a.fixed.has(i) || a.kept.has(i));
  /** The level of the bit `b`: true, high; false, low; null: the design does not show it. */
  const levelOf = b => {
    const high = held(b, true), low = high && held(b, false), spoke = { high: false, low: false }, fixed = { high: false, low: false };
    if (!low) return null;
    const ever = l => new Set(l.flatMap(x => [...x.fixed])), everHigh = ever(high), everLow = ever(low);
    for (let c = 0; c < CYCLES; c++) {
      const h = has(high[c], low[c]);
      if (h === has(low[c], high[c])) continue;
      const [of, a, o, never] = h ? ['high', high[c], low[c], everLow] : ['low', low[c], high[c], everHigh];
      spoke[of] = true;
      fixed[of] ||= [...a.fixed].some(i => !never.has(i) && !o.kept.has(i));
    }
    // (the other level holds one of its own too, in whatever cycle: a design that works in its reset, clearing a memory, and rests out of it)
    const own = (l, o, never) => l.some((x, c) => [...x.fixed].some(i => !never.has(i) && !o[c].kept.has(i)));
    return fixed.high && !spoke.low && !own(low, high, everHigh) ? true : fixed.low && !spoke.high && !own(high, low, everLow) ? false : null;
  };

  const found = new Map();
  return (sig, bit = 0) => {
    until ??= Date.now() + budget;
    const key = `${inputs.indexOf(sig)}.${bit}`;
    if (!found.has(key)) found.set(key, free.includes(sig) ? levelOf({ sig, mask: 1n << BigInt(bit) }) : null);
    return found.get(key);
  };
}

export function resetLevels(design, options) {
  const named = design.top.ports.filter(p => p.dir === 'in' && p.sig.t.w === 1 && NAMED.test(p.sig.name)).slice(0, INPUTS);
  if (!named.length) return [];
  const levelOf = levelFinder(design, options), levels = named.flatMap(({ sig }) => { const high = levelOf(sig); return high == null ? [] : [{ name: sig.name, high }]; });
  new Simulator(design, { maxWaveEvents: 0 });   // (the design's signals at their initial values again)
  return levels;
}

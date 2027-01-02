// Silinx - what a chip's design has after its reset (#11127, core/chip-checks.js). An FPGA loads every register's initial
// value with its configuration; a chip powers up with any value in them. So the design is simulated from several power-ups,
// each register at a random value, its reset held for some clock cycles: a register whose value then still depends on
// the power-up, and which the simulation as it is (from the initial values) knows, is one the chip starts without. No
// X: a comparison with an unknown value would take a branch the chip may not take. That is also how the simulation as it is hides
// a register it does not know (no initial value) from an output: a comparison, a case's others, a ROM's word. So with
// no register to say, the outputs are compared too (#11229), from power-ups aimed at the values the design compares those
// registers with as well (#11230, core/chip-aim.js). Isomorphic (no DOM, no Node APIs).
//
//   resetCheck(design, { reset, budget, levelOf }) = { reset, resets, dead, causes, outputs, failed }
//     budget: the ms it may take (BUDGET_MS); reset: { port, high } asked ('rst', 'btn(0)', high left out: either); none: the input that sets the most registers
//     levelOf: (sig, bit) => the level an input shows as a reset, or null (core/chip-reset-level.js levelFinder, #12271)
//     -> reset: { name, sig, bit, high } used, or null (none sets a register, or none is needed); dead: [{ name, sig?, line, file, mem }] the registers left unknown;
//        outputs: [{ name, file, line, of: [name] }] with none dead, the outputs the simulation knows and a chip does not, of: the unknown registers they depend on;
//        causes: [{ name, file, line, of: [name] }] the registers that make the others' reset by counting from their own initial
//        value; resets: [{ name, high, sure, of: [name] }] the inputs held, `reset` first, each with the registers it sets that those
//        before it leave (a design with more than one: held together; null for one alone); failed: why the simulation did not run (nothing said of the registers then), or null
import { Simulator } from './simulator.js';
import { clocksOf } from './schematic.js';
import { aimed, aimsOf, back } from './chip-aim.js';
import { reach } from './chip-reach.js';
import * as V from './values.js';

export const CYCLES = 40;          // the clock cycles the reset is held (a reset's synchronizer, a shift register emptied)
const PAIRS = 3;            // the power-ups tried, each with its complement (a one-bit register differs in the two)
const TRIES = 12;           // the pairs drawn at most (a VHDL range or an index out of its bounds stops one)
const RESETS = 4;           // the reset inputs taken together at most
const BUDGET_MS = 20000, LATE = 'it takes too long';
const isModel = p => String(p.file || p.inst?.mod?.file || '').startsWith('<silinx>/');
const ones = w => (1n << BigInt(w)) - 1n;

// ------------------------------------------------------------------ values
/** A generator of 32-bit numbers, the same at every run. */
export function numbers(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (t ^ (t >>> 14)) >>> 0; };
}
/** A power-up's value in place of `v`, of type t: random, or (flip) its complement; of an enumeration or a range, one of its values. */
export function powerUp(t, v, next, flip) {
  if (Array.isArray(v)) return v.map((x, i) => powerUp(t?.fields ? t.fields[i]?.t : t?.elem, x, next, flip));
  if (!v || typeof v !== 'object' || v.v === undefined || !(v.w > 0)) return v;   // (a real, a string: no register)
  let x = 0n;
  for (let i = 0; i < v.w; i += 32) x = (x << 32n) | BigInt(next());
  const lo = t?.kind === 'int' ? BigInt(t.rlo ?? -(2 ** 31)) : 0n;
  const hi = t?.kind === 'int' ? BigInt(t.rhi ?? 2 ** 31 - 1) : t?.kind === 'enum' && t.names?.length ? BigInt(t.names.length - 1) : ones(v.w);
  x = (x & ones(v.w)) % (hi - lo + 1n);
  return V.mk(v.w, (flip ? hi - x : lo + x) & ones(v.w), 0n, v.s);
}
export const copyOf = v => (Array.isArray(v) ? v.map(copyOf) : v);
// (a known bit of `ref` is another in v)
const differs = (ref, v) => (Array.isArray(ref) ? ref.some((x, i) => differs(x, v[i])) : ref?.v === undefined ? !same(ref, v) : (((ref.v ^ v.v) | v.x) & ~ref.x) !== 0n);
export const same = (a, b) => (Array.isArray(a) ? a.every((x, i) => same(x, b[i])) : a === b || (a?.v !== undefined ? a.v === b?.v && a.x === b.x : a?.str !== undefined ? a.str === b?.str : false));
const unknown = v => (Array.isArray(v) ? v.some(unknown) : v?.v !== undefined && v.x !== 0n);

// ------------------------------------------------------------------ the design's registers
// a process's variables read before they are assigned in it: those that keep a value from one clock edge to the next, its
// registers (the others are its wires, whose value left from a branch means nothing)
function keptVariables(p) {
  const kept = new Set();
  const reads = (n, set) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { for (const x of n) reads(x, set); return; }
    if (n.k === 'loc') { if (n.up == null && !set.has(n.i)) kept.add(n.i); return; }
    for (const [k, x] of Object.entries(n)) if (x && typeof x === 'object' && !['sig', 't', 'fn', 'val', 'loc', 'src'].includes(k)) reads(x, set);
  };
  const target = (L, set) => {
    if (L?.k === 'loc') { set.add(L.i); return; }
    if (L?.k === 'cat') { L.parts.forEach(x => target(x, set)); return; }
    reads(L, set);   // (a part of a variable: the rest of it is kept)
  };
  const both = (a, b) => new Set([...a].filter(x => b.has(x)));
  const go = (s, set) => {   // -> what is assigned after it
    if (!s) return set;
    if (Array.isArray(s)) return s.reduce((r, x) => go(x, r), set);
    switch (s.k) {
      case 'blk': return go(s.stmts, set);
      case 'if': reads(s.c, set); return both(go(s.then, new Set(set)), go(s.else, new Set(set)));
      case 'case': {
        reads(s.sel, set); reads(s.items.map(i => i.choices), set);
        const ways = [...s.items.map(i => i.body), s.def].map(b => go(b, new Set(set)));
        return ways.reduce(both);
      }
      case 'asg': { reads(s.value, set); const r = new Set(set); target(s.target, r); return r; }
      case 'forrange': { reads([s.from, s.to], set); const r = new Set(set); if (Number.isInteger(s.var)) r.add(s.var); go(s.body, new Set(r)); return set; }
      case 'for': { const r = go(s.init, new Set(set)); reads(s.cond, r); go(s.step, go(s.body, new Set(r))); return r; }
      default: reads(Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'loc')), set); return set;
    }
  };
  go(p.body, new Set());
  return kept;
}

/** The clocked processes of a design (its models of primitives apart), its registers and the inputs its clocks come from. */
export function registersOf(design) {
  const regs = new Map(), clocks = new Set(), procs = [], makers = new Map();
  for (const p of design.procs) {
    if (p.mode === 'initial' || p.mode === 'loop') continue;
    const own = clocksOf(p).clocks;
    if (!own.size) { for (const s of p.writes || []) makers.set(s, [...(makers.get(s) || []), p]); continue; }
    if (isModel(p)) { for (const s of p.writes || []) makers.set(s, [...(makers.get(s) || []), p]); continue; }
    procs.push(p);
    for (const c of own) clocks.add(c);
    for (const s of p.writes || []) if (!regs.has(s)) regs.set(s, p);
  }
  const inputs = design.top.ports.filter(p => p.dir === 'in').map(p => p.sig), from = new Set();
  for (const stack = [...clocks]; stack.length;) {   // (a clock through a buffer, a port's connection)
    const s = stack.pop();
    if (from.has(s)) continue;
    from.add(s);
    if (!regs.has(s)) for (const p of makers.get(s) || []) stack.push(...(p.reads || []));
  }
  const state = [...regs].map(([sig, p]) => ({ sig, p, t: sig.t }));
  for (const p of procs) for (const i of keptVariables(p)) state.push({ p, i, t: p.varTypes?.[i] });
  const clockInputs = inputs.filter(s => clocks.has(s));
  return { state, procs, inputs, clocks: clockInputs.length ? clockInputs : inputs.filter(s => from.has(s) && s.t.w === 1) };
}

/** The inputs a design's clocks come from: their signals (a chip's project is made for one, core/chip-export.js). */
export const clockInputsOf = design => registersOf(design).clocks;

// ------------------------------------------------------------------ the runs
const known = v => (Array.isArray(v) ? v.some(known) : v?.v !== undefined && v.w > 0 && v.x !== ones(v.w));

export function resetCheck(design, { reset = null, budget = BUDGET_MS, levelOf = () => null } = {}) {
  const { state, procs, inputs, clocks } = registersOf(design), outs = design.top.ports.filter(p => p.dir !== 'in');
  const until = Date.now() + budget;
  let failure = null;
  /** The registers' values once the reset was held; seed null: from the initial values. null: the run stopped. watch: the
   *  outputs' instead, at each clock edge of as many cycles more, the reset still held (the registers it sets are set by then),
   *  then of as many again, the reset released: an output the reset holds at one value shows what it depends on only then.
   *  aim: (register's place, the value drawn) => its value instead; at: (values) called halfway through the last cycles watched. */
  const run = ({ seed = null, flip = false, given, held, keep = null, watch = false, aim = null, at = null }) => {
    const sim = new Simulator(design, { maxWaveEvents: 0 });
    const set = (s, v) => sim.setSignal(s, V.withSign(V.mk(s.t.w, v), s.t.s));
    const level = on => { for (const r of held) set(r.sig, r.high === on ? r.sig.val.v | (1n << BigInt(r.bit)) : r.sig.val.v & ~(1n << BigInt(r.bit)) & ones(r.sig.t.w)); };
    for (const s of inputs) set(s, clocks.includes(s) ? 0n : given.get(s) ?? 0n);
    level(false);
    let t = 0;
    const step = f => { t += 1000; sim.at(t, f); sim.run(t); };
    sim.run(0);
    step(() => {
      if (seed != null) {
        const next = numbers(seed);
        for (const [i, r] of state.entries()) {
          const f = r.sig ? null : sim.frameOf(r.p), drawn = powerUp(r.t, r.sig ? r.sig.val : f?.[r.i], next, flip), v = aim ? aim(i, drawn) : drawn;
          if (keep?.has(r)) continue;   // (drawn all the same: the others' values are those of the run without it)
          if (r.sig) sim.deposit(r.sig, v, procs); else if (f) f[r.i] = v;
        }
      }
      level(true);
    });
    const seen = [], see = () => { if (!sim.finished) seen.push(outs.map(o => copyOf(o.sig.val))); };
    const values = () => state.map(r => copyOf(r.sig ? r.sig.val : sim.frameOf(r.p)?.[r.i]));
    const cycle = after => { for (const v of [1n, 0n]) { step(() => clocks.forEach(c => set(c, v))); after?.(); } };
    for (let i = 0; i < CYCLES && !sim.finished; i++) cycle();
    const watched = last => { see(); for (let i = 0; i < CYCLES && !sim.finished; i++) { if (last && at && i === CYCLES / 2) at(values()); cycle(see); } };
    if (watch) watched(!held.length);
    if (watch && held.length) { step(() => level(false)); watched(true); }   // (#11230)
    if (sim.finished) { failure ||= sim.log.findLast(l => l.kind === 'error')?.text || 'the simulation ended'; return null; }
    if (watch) return seen;
    return values();
  };
  const bits = inputs.filter(s => !clocks.includes(s) && s.t.kind === 'logic').flatMap(sig => Array.from({ length: sig.t.w }, (_, bit) => ({ sig, bit, name: bitName(sig, bit, design.top.lang) })));
  // the inputs' values tried: all 0, all 1, then those of each bit of an input's number, and their complements
  const levels = f => { const m = new Map(); bits.forEach((b, i) => { if (f(i)) m.set(b.sig, (m.get(b.sig) ?? 0n) | (1n << BigInt(b.bit))); }); return m; };
  const patterns = [levels(() => false), levels(() => true)];
  for (let k = 1; k < bits.length; k *= 2) patterns.push(levels(i => i & k), levels(i => !(i & k)));
  /** `f` of the run from each of `pairs` power-ups and their complements -> how many ran to their end (0 past the budget). */
  const eachPowerUp = (pairs, how, f) => {
    let good = 0;
    for (let k = 1; k <= TRIES && good < 2 * pairs; k++) {
      if (Date.now() > until) { failure = LATE; return 0; }
      for (const flip of [false, true]) { const r = run({ ...how, seed: k * 7919, flip }); if (r) { good++; f(r); } }
    }
    return good;
  };
  /** The registers the resets `held` leave unknown (their places in `state`), or null: no run went to its end; values: those of
   *  the inputs at 0 and at 1; wide: any two inputs tried at different values too (one input's level hides what another's
   *  leaves unknown); unset: those the simulation from the initial values does not know either, of another value in each power-up. */
  const deadWith = (held, { keep = null, pairs = PAIRS, wide = false } = {}) => {
    const dead = new Set(), unset = new Set(), values = [];
    for (const given of wide ? patterns : patterns.slice(0, 2)) {
      if (Date.now() > until) { failure = LATE; return null; }
      const ref = run({ given, held });
      if (!ref) return null;
      values.push(ref);
      let first = null;
      const good = eachPowerUp(pairs, { given, held, keep }, r => {
        first ||= r;
        ref.forEach((v, i) => { if (!unknown(v)) { if (!same(v, r[i])) dead.add(i); } else if (!same(first[i], r[i])) unset.add(i); });
      });
      if (good < 2) return null;
    }
    return { dead, unset, values };
  };
  /** The outputs (their places in `outs`) with a value the simulation knows and that another power-up changes, `held` held, then released; null as
   *  deadWith's. unset: the registers the simulation does not know, aimed at the values the design compares them with. */
  const hiddenWith = (held, unset) => {
    const aims = aimsOf(design, state), most = Math.max(0, ...[...unset].map(i => aims[i].length));
    const hidden = new Set();
    for (const [n, given] of patterns.entries()) {
      if (Date.now() > until) { failure = LATE; return null; }
      const ref = run({ given, held, watch: true });
      if (!ref) return null;
      const compare = r => ref.forEach((vs, at) => vs.forEach((v, i) => { if (differs(v, r[at][i])) hidden.add(i); }));
      if (eachPowerUp(n < 2 ? PAIRS : 1, { given, held, watch: true }, compare) < 2) return null;
      for (let k = 0; n < 2 && k < most; k++) {
        if (Date.now() > until) { failure = LATE; return null; }
        // (each register at its k-th value, which one that holds it still has; then from as far before it as it went on, a counter)
        const start = new Map(), was = failure;
        let end = null;
        const to = (i, x) => (unset.has(i) && aims[i].length ? aimed(state[i], x, aims[i][k % aims[i].length]) : x);
        const from = f => (i, v) => (v?.v === undefined || !unset.has(i) || !aims[i].length ? v : V.mk(v.w, f(i, v.v), 0n, v.s));
        const one = aim => { const r = run({ given, held, watch: true, seed: 7919, aim: from(aim), at: v => { end ||= v; } }); if (r) compare(r); };
        one((i, x) => { start.set(i, to(i, x)); return start.get(i); });
        if (end && [...start].some(([i, x]) => end[i].x === 0n && end[i].v !== x)) one((i, x) => (end[i].x === 0n ? back(state[i], start.get(i), end[i].v) : x));
        failure = was;   // (one that stops the simulation shows nothing)
      }
    }
    return hidden;
  };
  /** What is left to set, the resets `held` held: the registers a chip starts without, or, with none, those the simulation
   *  does not know if an output hides one (`outputs`: those outputs); null as deadWith's. */
  const leftWith = held => {
    const r = deadWith(held, { wide: true });
    if (!r) return null;
    const outputs = r.dead.size || !r.unset.size ? new Set() : hiddenWith(held, r.unset);
    return outputs && { ...r, outputs, left: outputs.size ? r.unset : r.dead };
  };
  // (a reset tried for registers the simulation does not know: those it leaves so, or known and lost)
  const leaves = (held, hidden) => { const r = deadWith(held, { pairs: 1 }); return r && hidden ? { ...r, dead: new Set([...r.dead, ...r.unset]) } : r; };

  const failed = () => ({ reset: null, resets: [], dead: [], causes: [], outputs: [], failed: failure || 'its registers could not be read' });
  let rst = null, r = null;
  if (reset) {
    const asked = bits.filter(b => plain(b.name) === plain(reset.port));
    if (!asked.length) throw new Error(`reset: the design has no one-bit input '${reset.port}'`);
    const ways = (reset.high == null ? [true, false] : [reset.high]).map(high => ({ ...asked[0], high }));
    const tried = ways.map(w => ({ w, r: ways.length > 1 ? deadWith([w], { pairs: 1 }) : null }));
    rst = tried.sort((a, b) => (a.r?.dead.size ?? Infinity) - (b.r?.dead.size ?? Infinity) || 0)[0].w;
  } else {
    const none = deadWith([], { pairs: 1, wide: true });
    if (!none) return failed();
    if (none.dead.size) rst = findReset(bits, none.dead, w => deadWith([w], { pairs: 1 }), levelOf);
    else {
      r = leftWith([]);
      if (!r) return failed();
      if (r.outputs.size) rst = findReset(bits, r.left, w => leaves([w], true), levelOf);
      if (rst) r = null;
    }
  }
  // (its level also the one it shows in its first cycles, or asked for)
  const sure = b => !!reset || levelOf(b.sig, b.bit) === b.high;
  const held = rst ? [rst] : [], resets = [];
  r ||= leftWith(held);
  if (!r) return failed();
  // (a design with more than one reset, none asked for: those that set what the first leaves, held with it)
  while (rst && !reset && r.left.size && held.length < RESETS) {
    const next = findReset(bits.filter(b => !held.some(h => h.sig === b.sig && h.bit === b.bit)), r.left, w => leaves([...held, w], r.outputs.size > 0), levelOf);
    const both = next && leftWith([...held, next]);
    const of = both ? [...r.left].filter(i => !both.dead.has(i) && !(r.outputs.size && both.unset.has(i))) : [];
    if (!of.length) break;
    held.push(next);
    resets.push({ name: next.name, high: next.high, sure: sure(next), of: of.map(i => said(state[i]).name) });
    r = both;
  }
  const causes = r.dead.size ? countersOf(r.dead) : [];
  const caused = new Set(causes.flatMap(c => c.of));
  if (resets.length) {
    const none = deadWith([], { wide: true, pairs: 1 }), one = deadWith([rst], { wide: true }) ?? none, was = none?.dead.size ? none.dead : none?.unset ?? [];
    resets.unshift({ name: rst.name, high: rst.high, sure: sure(rst), of: [...was].filter(i => !one.dead.has(i) && !(none.dead.size ? false : one.unset.has(i))).map(i => said(state[i]).name) });
  } else if (rst) resets.push({ name: rst.name, high: rst.high, sure: sure(rst), of: null });
  if (failure === LATE) return failed();   // (a second reset, or what each sets, not looked for to the end: nothing said of the registers)
  new Simulator(design, { maxWaveEvents: 0 });   // (the design's signals at their initial values again)
  return { reset: rst, resets, dead: [...r.dead].filter(i => !caused.has(i)).map(i => said(state[i])), causes: causes.map(c => ({ ...said(state[c.i]), of: c.of.map(i => said(state[i]).name) })), outputs: [...r.outputs].map(i => hiding(outs[i], r.unset)), failed: null };

  // an output that hides registers: its place, and those of `unset` it depends on
  function hiding(port, unset) {
    const from = new Set(), by = new Set();
    for (const stack = [port.sig]; stack.length;) {
      const s = stack.pop();
      if (from.has(s)) continue;
      from.add(s);
      for (const p of design.procs) if (!by.has(p) && p.writes?.has(s)) { by.add(p); stack.push(...(p.reads || [])); }
    }
    return { name: port.name, file: port.sig.file ?? design.top.file, line: port.sig.loc?.line, of: [...unset].map(i => state[i]).filter(s => (s.sig ? from.has(s.sig) : by.has(s.p))).map(s => said(s).name) };
  }

  // the registers that make a reset by counting: whatever the power-up and the inputs they stop at one value, not their
  // initial one, and, kept at their initial value alone (with the memories, whose lost contents a program's registers
  // follow), others are reset: all those found unknown that the counter reaches, whatever a few power-ups show of each (#11226)
  function countersOf(dead) {
    const mems = new Set(state.filter(s => Array.isArray(s.sig?.init) && s.t?.kind === 'array'));
    const out = [], [at0, at1] = r.values;
    let from = null;
    state.forEach((s, i) => {
      if (dead.has(i) || !s.sig || mems.has(s) || !known(s.sig.init) || !s.p.reads?.has(s.sig) || !same(at0[i], at1[i]) || same(at0[i], s.sig.init)) return;
      const b = deadWith(held, { keep: new Set([...mems, s]) })?.dead;
      const set = b ? [...dead].filter(x => !b.has(x) && !mems.has(state[x])) : [], to = set.length ? (from ||= reach(design))(s.sig) : null;
      const of = set.filter(x => to.has(state[x]));
      if (of.length) out.push({ i, of });
    });
    return out;
  }
}

/** The input that is the design's reset: the one that leaves the fewest registers unknown, those it sets at values that
 *  are not the other inputs'. Its level is what it shows in its first cycles (#12271), where that is known: out of reset a design
 *  gives registers their values too (one with no reset, a pipeline's), and may leave fewer unknown than in reset. */
function findReset(bits, none, dead, levelOf) {
  let best = null;
  const names = b => (/rst|reset|clr|clear/i.test(b.name) ? 0 : 1);
  for (const b of [...bits].sort((x, y) => names(x) - names(y)).slice(0, 64)) {
    let ways = [];
    for (const high of /_?n$/i.test(b.sig.name) ? [false, true] : [true, false]) {
      const r = dead({ ...b, high });
      if (!r) continue;
      const set = [...none].filter(i => !r.dead.has(i));
      // (one that sets few of them, and is not named as one, is only an input a register looks at: a serial line)
      if (!set.length || (names(b) && set.length * 5 < none.size) || set.some(i => !same(r.values[0][i], r.values[1][i]))) continue;
      ways.push({ size: r.dead.size, set, rst: { ...b, high } });
    }
    const level = ways.length ? levelOf(b.sig, b.bit) : null;
    // (the level shown sets none of them: no reset here, rather than the other level, #12271)
    if (level != null) ways = ways.filter(w => w.rst.high === level);
    // (an input whose two levels set the same registers, each at its own value, is data: `q <= d`)
    else if (names(b) && ways.length === 2 && ways[0].set.join() === ways[1].set.join()) continue;
    for (const w of ways) if (!best || w.size < best.size) best = w;
    if (best && !best.size) return best.rst;
  }
  return best?.rst ?? null;
}

const plain = n => String(n).replace(/\s/g, '').replace(/[()]/g, c => (c === '(' ? '[' : ']')).toLowerCase();
/** A signal's bit as its language writes it: rst, btn(0), btn[0]. */
export function bitName(sig, bit, lang) {
  if (sig.t.scalar || (sig.t.w === 1 && lang !== 'vhdl' && sig.t.left === undefined)) return sig.name;
  const at = sig.t.desc === false ? sig.t.right - bit : sig.t.right + bit;
  return lang === 'verilog' ? `${sig.name}[${at}]` : `${sig.name}(${at})`;
}
/** A signal's name from the top's: u_display.count. */
export const nameOf = sig => String(sig.path ?? sig.name).split('.').slice(1).join('.') || sig.name;
/** A register as the messages say it, with the place of its declaration. */
function said(r) {
  if (!r.sig) {
    const inst = String(r.p.inst?.path ?? '').split('.').slice(1).join('.');
    return { name: `${inst ? `${inst}.` : ''}${r.p.varNames?.[r.i] ?? 'variable'}`, file: r.p.file, line: r.p.loc?.line, mem: r.t?.kind === 'array' && !r.t.fields ? r.t : null };
  }
  return { name: nameOf(r.sig), sig: r.sig, file: r.sig.file ?? r.p.file, line: r.sig.loc?.line ?? r.p.loc?.line, mem: r.t?.kind === 'array' && !r.t.fields ? r.t : null };
}

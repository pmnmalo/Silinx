// Silinx HLS (#6625): a state's operations scheduled exactly, as an integer linear program (core/c-ilp-lp.js), to measure
// core/c-schedule.js's schedule against the optimum. The problem is the one core/c-schedule.js solves (its stagesOf): each
// operation in a cycle, after its operands; the operations of a cycle chained while their path fits the period less its
// uncertainty (`budget`), one longer than it alone with nothing before it; with `mults`, no more multiplications a cycle
// (core/c-bind.js's bindable ones); with `held` (#2273), a multiplication's operands held in registers written the cycle
// before it, so a cycle after its operands' and never the first. The chaining is the pairs of operations whose longest path between them does not fit:
// the later one a cycle after the earlier one (the SDC's formulation, Cong and Zhang 2006), those implied by another pair
// left out. Three optima: the latency (cycles); at the heuristic's latency, the registers' bits (a value read in a later
// cycle, or a root computed before the last, held in a register of its width) and the multiplications a cycle.
// Only to measure: no part of the flow uses it. Isomorphic ES module: no DOM and no Node APIs.
//
//   chainInstance(observed) -> { budget, mults, held, nodes: [{ id, d, args, mul, w }] in an order where operands come first,
//     roots, stage: Map id -> the heuristic's cycle }, from core/c-schedule.js's observe({ kind: 'chain' })
//   chainPairs(inst) -> [[i, j]]; chainBounds(inst, horizon) -> { asap, alap }
//   chainCost(inst, stage) -> { latency, bits, mults } of a schedule; chainCheck(inst, stage) -> why it breaks the
//     problem, or null
//   exactChain(inst, solver) -> { latency, bits, mults, status } (bits and mults at the heuristic's latency)
import { bindable } from './c-bind.js';
import { nodeDelay } from './c-timing.js';
import { Program, solveProgram } from './c-ilp-lp.js';

const EPS = 1e-9;

/** The problem of a state core/c-schedule.js observed, and its schedule. */
export function chainInstance({ g, roots, budget, family, mults, plan, held = false }) {
  const nodes = g.needed(roots).map((n) => ({ id: n.id, d: nodeDelay(g, n, family), args: [...new Set(n.args)], mul: bindable(g, n), w: n.w }));
  const stage = new Map(nodes.map((n) => [n.id, plan?.stage.get(n.id) ?? 0]));
  return { budget, mults, held, nodes, roots: [...new Set(roots)], stage };
}

const opsOf = (inst) => inst.nodes.filter((n) => n.args.length);

/** The pairs of operations that cannot share a cycle: [earlier, later], their longest path over the budget, both of
 *  some delay, none implied by another (an operation between them already a cycle after the earlier). */
export function chainPairs({ nodes, budget }) {
  const pairs = [], byId = new Map(nodes.map((n, k) => [n.id, k]));
  for (let k = 0; k < nodes.length; k++) {
    const i = nodes[k];
    if (!(i.d > 0)) continue;
    const D = new Map([[i.id, i.d]]), implied = new Map([[i.id, false]]);
    for (let q = k + 1; q < nodes.length; q++) {
      const v = nodes[q];
      let best = -1, imp = false;
      for (const a of v.args) {
        if (!D.has(a)) continue;
        const da = D.get(a), na = nodes[byId.get(a)];
        best = Math.max(best, da);
        if (implied.get(a) || (a !== i.id && na.d > 0 && da > budget + EPS)) imp = true;
      }
      if (best < 0) continue;
      D.set(v.id, best + v.d);
      implied.set(v.id, imp);
      if (v.d > 0 && best + v.d > budget + EPS && !imp) pairs.push([i.id, v.id]);
    }
  }
  return pairs;
}

/** Each operation's earliest cycle and, in a schedule of `horizon` cycles, its latest. */
export function chainBounds(inst, horizon = Infinity, pairs = chainPairs(inst)) {
  const ops = opsOf(inst), isOp = new Set(ops.map((n) => n.id));
  const after = new Map(ops.map((n) => [n.id, []]));
  for (const [i, j] of pairs) after.get(j).push(i);
  const asap = new Map();
  const gap = (n) => (inst.held && n.mul ? 1 : 0);
  for (const n of ops) asap.set(n.id, Math.max(gap(n), ...n.args.filter((a) => isOp.has(a)).map((a) => asap.get(a) + gap(n)), ...after.get(n.id).map((i) => asap.get(i) + 1)));
  const alap = new Map(ops.map((n) => [n.id, horizon - 1]));
  const before = new Map(ops.map((n) => [n.id, []]));
  for (const [i, j] of pairs) before.get(i).push(j);
  for (let k = ops.length - 1; k >= 0; k--) {
    const n = ops[k];
    for (const j of before.get(n.id)) alap.set(n.id, Math.min(alap.get(n.id), alap.get(j) - 1));
    for (const a of n.args) if (isOp.has(a)) alap.set(a, Math.min(alap.get(a), alap.get(n.id) - gap(n)));
  }
  return { asap, alap };
}

/** A schedule's latency (cycles), registers' bits and most multiplications in a cycle. */
export function chainCost(inst, stage) {
  const ops = opsOf(inst), isOp = new Set(ops.map((n) => n.id));
  const latency = Math.max(1, ...ops.map((n) => stage.get(n.id) + 1));
  const late = new Map();
  for (const n of ops) for (const a of n.args) if (isOp.has(a)) late.set(a, Math.max(late.get(a) ?? -1, stage.get(n.id)));
  for (const r of inst.roots) if (isOp.has(r)) late.set(r, latency - 1);
  let bits = 0;
  for (const n of ops) if ((late.get(n.id) ?? -1) > stage.get(n.id)) bits += n.w;
  const per = new Map();
  for (const n of ops) if (n.mul) per.set(stage.get(n.id), (per.get(stage.get(n.id)) || 0) + 1);
  return { latency, bits, mults: Math.max(0, ...per.values()) };
}

/** Why a schedule breaks the problem (an operand later, a path over the budget, too many multiplications), or null. */
export function chainCheck(inst, stage) {
  const ops = opsOf(inst), isOp = new Set(ops.map((n) => n.id));
  const gap = (n) => (inst.held && n.mul ? 1 : 0);
  for (const n of ops) {
    if (stage.get(n.id) < gap(n)) return `${n.id} in the first cycle, its operands held`;
    for (const a of n.args) if (isOp.has(a) && stage.get(a) + gap(n) > stage.get(n.id)) return `${n.id} before its operand ${a}${gap(n) ? ' is held' : ''}`;
  }
  for (const [i, j] of chainPairs(inst)) if (stage.get(j) <= stage.get(i)) return `${i} and ${j} chained over the budget`;
  const { mults } = chainCost(inst, stage);
  if (inst.mults != null && mults > inst.mults) return `${mults} multiplications in a cycle`;
  return null;
}

// (the program: s<id> each operation's cycle, x<id>_<c> a multiplication's in cycle c, y<id> its value held, L the latency)
function program(inst, horizon, pairs, { latency = null, maxMults = inst.mults, count = false } = {}) {
  const P = new Program(), ops = opsOf(inst), isOp = new Set(ops.map((n) => n.id));
  const { asap, alap } = chainBounds(inst, horizon, pairs);
  if (ops.some((n) => alap.get(n.id) < asap.get(n.id))) return null;
  const s = (id) => `s${id}`;
  for (const n of ops) P.int(s(n.id), asap.get(n.id), alap.get(n.id));
  const L = P.int('L', Math.max(1, ...ops.map((n) => asap.get(n.id) + 1)), horizon);
  if (latency != null) P.row([[1, L]], '=', latency);
  for (const n of ops) {
    const gap = inst.held && n.mul ? 1 : 0;
    for (const a of n.args) if (isOp.has(a)) P.row([[1, s(n.id)], [-1, s(a)]], '>=', gap);
    P.row([[1, L], [-1, s(n.id)]], '>=', 1);
  }
  for (const [i, j] of pairs) P.row([[1, s(j)], [-1, s(i)]], '>=', 1);
  const muls = ops.filter((n) => n.mul);
  const M = muls.length && (maxMults != null || count) ? P.int('M', 0, maxMults ?? muls.length) : null;
  if (M) {
    const per = new Map();
    for (const n of muls) {
      const xs = [];
      for (let c = asap.get(n.id); c <= alap.get(n.id); c++) { xs.push([c, P.bin(`x${n.id}_${c}`)]); per.set(c, [...(per.get(c) || []), `x${n.id}_${c}`]); }
      P.row(xs.map(([, x]) => [1, x]), '=', 1);
      P.row([[1, s(n.id)], ...xs.map(([c, x]) => [-c, x])], '=', 0);
    }
    for (const xs of per.values()) P.row([...xs.map((x) => [1, x]), [-1, M]], '<=', 0);
    // (a cut, redundant but tightening: with a limit, the multiplications take that many cycles at least, from the
    // earliest one's to the latest one's, then the cycles the latest needs after it)
    if (maxMults != null) {
      const first = Math.min(...muls.map((n) => asap.get(n.id))), tail = Math.min(...muls.map((n) => horizon - 1 - alap.get(n.id)));
      P.row([[1, L]], '>=', first + Math.ceil(muls.length / maxMults) + tail);
    }
  }
  return { P, L, M, ops, isOp, s };
}

// (the registers' bits: y<id> 1 when a reader of the value, or the end for a root, is in a later cycle)
function holdBits(m, inst, horizon) {
  const { P, L, ops, isOp, s } = m, terms = [];
  const readers = new Map();
  for (const n of ops) for (const a of n.args) if (isOp.has(a)) readers.set(a, [...(readers.get(a) || []), n.id]);
  const roots = new Set(inst.roots.filter((r) => isOp.has(r)));
  for (const n of ops) {
    if (!readers.has(n.id) && !roots.has(n.id)) continue;
    const y = P.bin(`y${n.id}`);
    terms.push([n.w, y]);
    for (const u of readers.get(n.id) || []) P.row([[1, s(u)], [-1, s(n.id)], [-horizon, y]], '<=', 0);
    if (roots.has(n.id)) P.row([[1, L], [-1, s(n.id)], [-horizon, y]], '<=', 1);
  }
  return terms;
}

/** The optima of a state: its least latency; at the heuristic's latency, its fewest registers' bits and, when it has
 *  multiplications, its fewest a cycle. status: 'optimal', or the solver's when one is not. */
export async function exactChain(inst, solver) {
  const pairs = chainPairs(inst), heur = chainCost(inst, inst.stage), ops = opsOf(inst);
  if (!ops.length) return { latency: 1, bits: 0, mults: 0, status: 'optimal' };
  const H = Math.max(heur.latency, ...[...chainBounds(inst, Infinity, pairs).asap.values()].map((c) => c + 1));
  const run = async (opts, goal) => {
    const m = program(inst, H, pairs, opts);
    if (!m) return { status: 'infeasible' };
    m.P.minimize(goal(m));
    return solveProgram(m.P, solver);
  };
  const lat = await run({}, (m) => [[1, m.L]]);
  if (lat.status !== 'optimal') return { latency: null, bits: null, mults: null, status: lat.status };
  const bits = await run({ latency: heur.latency }, (m) => holdBits(m, inst, H));
  const mul = ops.some((n) => n.mul) ? await run({ latency: heur.latency, maxMults: null, count: true }, (m) => [[1, m.M]]) : { status: 'optimal', objective: 0 };
  const status = [bits, mul].find((r) => r.status !== 'optimal')?.status ?? 'optimal';
  return { latency: lat.objective, bits: bits.objective, mults: mul.objective, status };
}

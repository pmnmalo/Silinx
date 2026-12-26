// Silinx HLS (#6625): a pipeline's iteration scheduled exactly, modulo its II, as an integer linear program
// (core/c-ilp-lp.js), to measure core/c-pipe-sched.js's moduloSchedule against the optimum: the least II, then the
// fewest stages. The problem is the one moduloSchedule solves, its rules as constraints rather than its order of choices:
//   - an operation in a stage after its operands', chained while it fits the budget (core/c-ilp-chain.js's pairs);
//   - a memory's (or a stream's) access after its address and data, on its port one access a cycle modulo the II, its
//     value (q) the next stage (a stream's in its own); on a memory, in the C's order a read before a later write (unless a
//     DEPENDENCE says that one false) and a write before a later read, and on one port a write and another access in
//     the C's order;
//   - a variable read (where its first reader is) no earlier than the stage that writes it less the II, written after it
//     is read and where its next value is (a variable copied: where the copy reads it); an array the loop indexes at its
//     counter (`free`) bound by no other iteration; the function's arguments read in the first stage; a pointer output and
//     its valid written together;
//   - another iteration's read of a memory no earlier than this one's write, unless both are at the same index or a
//     DEPENDENCE says it false;
//   - the exit known before the next iteration starts, or else every write of the iteration after it (the iterations
//     started then squashed).
// The depth: the stages to the last operation, access or write. Only to measure: no part of the flow uses it.
// Isomorphic ES module: no DOM and no Node APIs.
//
//   moduloInstance(observed) -> the problem of a pipeline core/c-pipe-sched.js observed ({ kind: 'modulo' }), its plan
//   exactModulo(inst, solver) -> { ii, depth, status, fits: whether the heuristic's plan is a solution of the program }
import { nodeDelay } from './c-timing.js';
import { chainPairs } from './c-ilp-chain.js';
import { Program, solveProgram } from './c-ilp-lp.js';

const memOf = (key) => key.replace(/#1$/, '');

/** The problem of a pipeline and its heuristic's plan. */
export function moduloInstance({ g, ops, updates, exit, pinned = [], own = new Set(), free = new Set(), sameIndex = () => false, together = [], dep = () => false, budget, family, asked = 1, ii, plan }) {
  const roots = [...ops.flatMap((o) => o.roots), ...updates.map((u) => u[1]), ...(exit != null ? [exit] : [])];
  const qs = new Set(ops.flatMap((o) => [o.q, ...(o.alias || [])].filter((q) => q != null)));
  const nodes = g.needed(roots).map((n) => ({ id: n.id, d: qs.has(n.id) ? 0 : nodeDelay(g, n, family), args: qs.has(n.id) ? [] : [...new Set(n.args)], w: n.w,
    kind: qs.has(n.id) ? 'q' : n.args.length ? 'op' : n.op === 'reg' ? 'reg' : 'const' }));
  const accesses = ops.map((o) => ({ port: o.mem, mem: memOf(o.mem), write: !!o.write, stream: !!o.stream, roots: [...new Set(o.roots)], q: [o.q, ...(o.alias || [])].filter((q) => q != null) }));
  const mems = [...new Set(accesses.map((a) => a.mem))];
  const flags = Object.fromEntries(mems.map((m) => [m, { intraWar: !!dep(m, 'intra', 'war'), intraRaw: !!dep(m, 'intra', 'raw'), inter: Object.fromEntries(['raw', 'war', 'waw'].map((way) => [way, !!dep(m, 'inter', way)])) }]));
  // (the iterations between two accesses of a memory, one a write, that may meet: 1, or as sameIndex says; none, never)
  const meet = [];
  ops.forEach((x, i) => ops.forEach((y, j) => {
    const way = !x.write ? 'war' : y.write ? 'waw' : 'raw';
    if (i !== j && x.stream && x.mem === y.mem) { meet.push([i, j, 1, 1]); return; }   // (a stream's: the C's order, #2455)
    if (i === j || (!x.write && !y.write) || memOf(x.mem) !== memOf(y.mem) || flags[memOf(x.mem)].inter[way]) return;
    const far = sameIndex(x, y);
    if (far !== true) meet.push([i, j, way === 'war' ? 0 : 1, far || 1]);
  }));
  const perPort = new Map();
  for (const a of accesses) perPort.set(a.port, (perPort.get(a.port) || 0) + 1);
  return {
    budget, nodes, accesses, flags, meet, exit, together, pinned: [...new Set(pinned)],
    regs: updates.map(([r, v]) => ({ id: r, next: v, own: own.has(r), free: free.has(r) })),
    minII: Math.max(asked, ...perPort.values()),
    heuristic: { ii, depth: plan.depth, stage: plan.stage, opStage: plan.opStage, written: plan.written },
  };
}

// (the program at an II: s<id> an operation's or a value's stage, t<k> an access's, z<k>_<c> its slot, m<k> its turn, R<id> /
// W<id> where a variable is read / written, e and q the exit's stage and its squash, D the depth)
function program(inst, ii, H, pairs, fixed = null) {
  const P = new Program(), { nodes, accesses, flags } = inst;
  const kind = new Map(nodes.map((n) => [n.id, n.kind]));
  const timed = (id) => kind.get(id) === 'op' || kind.get(id) === 'q';
  const s = (id) => `s${id}`, t = (k) => `t${k}`, R = (id) => `R${id}`, W = (id) => `W${id}`;
  const D = P.int('D', 1, H + 1);
  for (const n of nodes) if (timed(n.id)) { P.int(s(n.id), 0, H); P.row([[1, D], [-1, s(n.id)]], '>=', 1); }
  accesses.forEach((a, k) => { P.int(t(k), 0, H); P.row([[1, D], [-1, t(k)]], '>=', 1); });
  for (const n of nodes) if (n.kind === 'op') for (const a of n.args) if (timed(a)) P.row([[1, s(n.id)], [-1, s(a)]], '>=', 0);
  for (const [i, j] of pairs) P.row([[1, s(j)], [-1, s(i)]], '>=', 1);
  accesses.forEach((a, k) => {
    for (const r of a.roots) if (timed(r)) P.row([[1, t(k)], [-1, s(r)]], '>=', 0);
    for (const q of a.q) P.row([[1, s(q)], [-1, t(k)]], '=', a.stream ? 0 : 1);
  });
  // (a port's accesses in different slots modulo the II)
  const byPort = new Map();
  accesses.forEach((a, k) => byPort.set(a.port, [...(byPort.get(a.port) || []), k]));
  for (const ks of byPort.values()) {
    if (ks.length < 2) continue;
    const slot = Array.from({ length: ii }, () => []);
    for (const k of ks) {
      const zs = Array.from({ length: ii }, (_, c) => P.bin(`z${k}_${c}`));
      zs.forEach((z, c) => slot[c].push(z));
      P.row(zs.map((z) => [1, z]), '=', 1);
      P.row([[1, t(k)], [-ii, P.int(`m${k}`, 0, H)], ...zs.map((z, c) => [-c, z])], '=', 0);
    }
    for (const zs of slot) P.row(zs.map((z) => [1, z]), '<=', 1);
  }
  // (one memory's accesses in the C's order; another iteration's access after this one's)
  for (let k = 0; k < accesses.length; k++) for (let l = k + 1; l < accesses.length; l++) {
    const a = accesses[k], b = accesses[l];
    if (a.mem !== b.mem) continue;
    if (a.port === b.port && (a.write || b.write)) P.row([[1, t(l)], [-1, t(k)]], '>=', 1);
    else if (!a.write && b.write && !flags[a.mem].intraWar) P.row([[1, t(l)], [-1, t(k)]], '>=', 0);
    else if (a.write && !b.write && !flags[a.mem].intraRaw) P.row([[1, t(l)], [-1, t(k)]], '>=', 1);
  }
  for (const [x, y, gap, far] of inst.meet) P.row([[1, t(x)], [-1, t(y)]], '<=', ii * far - gap);
  // (the variables: where each is read and written)
  const regIds = new Set(inst.regs.map((r) => r.id));
  const readers = new Map([...regIds].map((r) => [r, []]));
  for (const n of nodes) if (n.kind === 'op') for (const a of n.args) readers.get(a)?.push(s(n.id));
  accesses.forEach((a, k) => { for (const r of a.roots) readers.get(r)?.push(t(k)); });
  for (const r of inst.regs) readers.get(r.next)?.push(W(r.id));
  const exitVar = inst.exit != null ? P.int('e', 0, H) : null;
  if (exitVar) readers.get(inst.exit)?.push(exitVar);
  for (const r of inst.regs) {
    P.int(W(r.id), 0, H);
    P.row([[1, D], [-1, W(r.id)]], '>=', 1);
    if (timed(r.next)) P.row([[1, W(r.id)], [-1, s(r.next)]], '>=', 0);
  }
  for (const r of inst.regs) {
    const rs = readers.get(r.id);
    if (!rs.length) continue;
    P.int(R(r.id), 0, H);
    for (const x of rs) P.row([[1, x], [-1, R(r.id)]], '>=', 0);
    if (inst.pinned.includes(r.id)) P.row([[1, R(r.id)]], '=', 0);
    P.row([[1, W(r.id)], [-1, R(r.id)]], '>=', 0);
    if (!r.free) P.row([[1, W(r.id)], [-1, R(r.id)]], '<=', ii - 1);
  }
  for (const [a, b] of inst.together) if (regIds.has(a) && regIds.has(b)) P.row([[1, W(a)], [-1, W(b)]], '=', 0);
  if (exitVar) {
    if (timed(inst.exit)) P.row([[1, exitVar], [-1, s(inst.exit)]], '>=', 0);
    const q = P.bin('q');
    P.row([[1, exitVar], [-H, q]], '<=', ii - 1);
    const commits = [...inst.regs.filter((r) => !r.own).map((r) => W(r.id)), ...accesses.map((a, k) => (a.write || a.stream ? t(k) : null)).filter(Boolean)];
    for (const c of commits) P.row([[1, c], [-1, exitVar], [-H, q]], '>=', -H);
  }
  if (fixed) {
    for (const n of nodes) if (n.kind === 'op' && fixed.stage.has(n.id)) P.row([[1, s(n.id)]], '=', Math.max(0, fixed.stage.get(n.id)));
    fixed.opStage.forEach((c, k) => P.row([[1, t(k)]], '=', c));
    for (const r of inst.regs) if (fixed.written.has(r.id)) P.row([[1, W(r.id)]], '=', fixed.written.get(r.id));
  }
  P.minimize([[1, D]]);
  return P;
}

/** The least II of a pipeline and its fewest stages at it; fits: whether the heuristic's own plan is a solution of the
 *  program (the model as strict as the heuristic, no stricter), null when the solver could not tell. status: 'optimal', 'mismatch' (no II up to the
 *  heuristic's works), or the solver's. */
export async function exactModulo(inst, solver) {
  const pairs = chainPairs(inst);
  const h = inst.heuristic, H = 2 * (h.depth + h.ii) + 4;
  const f = (await solveProgram(program(inst, h.ii, H, pairs, h), solver)).status;
  const fits = f === 'optimal' ? true : f === 'infeasible' ? false : null;
  for (let ii = inst.minII; ii <= h.ii; ii++) {
    const r = await solveProgram(program(inst, ii, H, pairs), solver);
    if (r.status === 'infeasible') continue;
    return { ii: r.status === 'optimal' ? ii : null, depth: r.objective, status: r.status, fits };
  }
  return { ii: null, depth: null, status: 'mismatch', fits };
}

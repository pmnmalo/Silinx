// Silinx HLS (#1962): a loop or a function pipelined as Vitis HLS pipelines it: its iterations overlap, a new one every II
// cycles. Its body is run symbolically once (core/c-fsmd.js's blocks, their values chained), its operations then
// scheduled in stages, modulo the II: a memory's access in a stage where its port is free (one a cycle), the operations
// chained while they fit the clock, the values a later stage reads in pipeline registers, a stage's work enabled by its
// valid bit. The II is the one asked or the lowest that works: the ports, a variable's next value read by the next iteration
// (a dependence), a memory read after a write of another iteration, the exit known before the next iteration starts.
// A variable read before the previous iteration has written it is tried again written where its next value is made, its
// readers no earlier (a shift register's, from a memory, #2503).
// The whole is one state of the machine: it holds while the pipeline runs and leaves when it has drained; a function's is
// the machine's only state, a call starting whenever ap_start finds the first stage free (ap_ready), ap_done a call's end.
// Inner loops of constant count are unrolled in it, those with a memory's access as statements. An exit known late
// squashes the iterations started after it. The stages are cut by the clock, the II raised when a recurrence does not fit
// it (#2182). A loop's stream read or written once an iteration has its access in its stage, every stage held while it
// waits (#2182); another stream's access is not made here (core/c-pipeline.js's pipeMem). Isomorphic ES module: no DOM and no Node APIs.
//
//   pipelineSchedMethods: SeqFlow's (core/c-fsmd.js)
//     pipeFullWhy(s)                     why this loop or function body cannot be made so, or null
//     pipeFull(s, cur, mk, lp, info)     the loop's state after `cur`, its exit returned
//     pipeFunction(body, ii, loc)        the function's state; pipeState(b): a pipeline's state, run
//     markDependences(body)              DEPENDENCE's (#1961) on the loops they are in, and on those in those
//   moduloSchedule(body, ii)             the stages
import { balanceSums } from './c-balance.js';
import { bottomUp } from './c-graph.js';
import { BOOL } from './c-types.js';
import { nodeDelay, over, portDelays } from './c-timing.js';
import { dependenceOf, loopPragma } from './c-pragma.js';
import { iterationsApart } from './c-iter-apart.js';
import { leastII } from './c-least.js';
import { neverSame, sharedPorts } from './c-ports.js';

const walk = (x, f) => {
  if (!x || typeof x !== 'object') return;
  if (Array.isArray(x)) { x.forEach((y) => walk(y, f)); return; }
  if (f(x) === false) return;
  for (const [k, v] of Object.entries(x)) if (k !== 'loc' && k !== 'type') walk(v, f);
};
// (a loop's key: its place in the source, as core/c-fsmd.js's)
const loopKey = (s) => `${s.loc.file ?? ''}:${s.loc.line}:${s.loc.col}`;
const isLoop = (s) => s && (s.kind === 'for' || s.kind === 'while' || s.kind === 'do');
const extraOf = ({ id, op, args, w, s, ...extra }) => extra;
// (an access's memory, from its key: `a`, or `a#1` on its second port, each port an access a cycle of its own, #1901)
const memOf = (key) => key.replace(/#1$/, '');
const isStream = (key) => key.startsWith('fifo:');
// (why a memory's accesses raise an II: n of them on the port accessed the most, `all` on its two)
const saidPorts = (name, n, all, one = false, stream = false) => stream ? `the stream '${name}' is accessed ${n} times an iteration, once a cycle` : one ? `the memory '${name}' is accessed ${n} times an iteration on one of its two ports` : all > n ? `the memory '${name}' has two ports, accessed ${all} times an iteration` : `the memory '${name}' has one port, accessed ${n} times an iteration`;
// (the most the clock raises an II by, past which the iteration's path stays one long path, said in the report)
const MAX_RAISE = 64;

/**
 * The stages of a body, modulo ii; { fail: why } when the ii does not work.
 *   g: the graph; ops: its memories' accesses in the C's order, { mem, roots: [node], write, q: the node of its value };
 *   updates: [[register's node, value]] (a variable's next value); exit: the node saying the loop ends, or null;
 *   sameIndex(x, y): two accesses that cannot meet across iterations (true), or not in fewer than that many (a number,
 *   core/c-iter-apart.js); together: [[register's node, register's node]]
 *   written in one stage (a pointer output and its _ap_vld); budget, family: the clock's; dep(mem, 'inter' | 'intra', 'raw' | 'war' | 'waw'):
 *   whether a #pragma HLS DEPENDENCE says that dependence of the memory false (#1961); free: registers whose next value
 *   no other iteration reads (an array's at the loop's counter, #2182); chosen: the multiplexers and gates of a port with several
 *   accesses counted after what each gives it (#11011).
 * -> { stage: Map node -> stage, opStage: [stage], read: Map register's node -> its stage, written: Map -> its stage, depth }
 */
export function moduloSchedule(problem, ii) {
  // (a stream's accesses in the C's order in every iteration: its last before the next iteration's first, or that first as
  // late as it takes, #2455)
  const from = new Map(), sides = streamEnds(problem.ops);
  for (let k = 0; k < TURNS; k++) {
    const plan = stagesAt(problem, ii, from);
    // (an access put later for its port's multiplexer: the next iteration's that must come after it later too, #11011)
    if (problem.chosen && plan.fail?.after && k < TURNS - 1) { const [op, s] = plan.fail.after; from.set(op, s); continue; }
    if (plan.fail) return plan;
    const late = sides.filter(([a, b]) => plan.opStage[b] - plan.opStage[a] >= ii);
    if (!late.length) return plan;
    if (k === TURNS - 1) return { fail: { kind: 'stream', mem: problem.ops[late[0][0]].mem } };
    for (const [a, b] of late) from.set(a, plan.opStage[b] - ii + 1);
  }
}
// (the tries at a stream's first access later)
const TURNS = 8;
/** The first and the last access of each stream accessed several times an iteration: [[index, index]]. */
function streamEnds(ops) {
  const ends = new Map();
  ops.forEach((op, k) => { if (op.stream) ends.set(op.mem, [ends.get(op.mem)?.[0] ?? k, k]); });
  return [...ends.values()].filter(([a, b]) => a !== b);
}
function stagesAt({ g, ops, updates, exit, pinned = [], own = new Set(), free = new Set(), sameIndex = () => false, together = [], budget = Infinity, family = 'artix7', dep = () => false, floor = null, chosen = false }, ii, from) {
  const stage = new Map(), at = new Map();
  const ensure = (roots) => {
    for (const n of g.needed(roots)) {
      if (stage.has(n.id)) continue;
      if (!n.args.length) { stage.set(n.id, floor?.get(n.id) ?? -1); at.set(n.id, 0); continue; }   // (a constant, a register: where it is read; floor: not before)
      let s = -1, t = 0;
      for (const a of n.args) {
        const sa = stage.get(a), ta = at.get(a);
        if (sa > s || (sa === s && ta > t)) { s = sa; t = ta; }
      }
      if (s < 0) { s = 0; t = 0; }
      const d = nodeDelay(g, n, family);
      if (d > 0 && t > 0 && over(t + d, budget)) { s++; t = 0; }
      stage.set(n.id, s);
      at.set(n.id, t + d);
    }
  };
  const after = chosen ? portDelays(ops, family) : null;
  const ports = new Map(), last = new Map(), lastRead = new Map(), lastWrite = new Map(), opStage = [], apart = neverSame(g);
  for (const [k, op] of ops.entries()) {
    ensure(op.roots);
    // (a value with no time left in its stage for its port's multiplexer: from a register, a stage later)
    const extra = (j) => (!after || op.stream ? 0 : after[k][['addr', 'en', 'en', 'd'][j]]);
    let s = op.roots.reduce((m, r, j) => Math.max(m, stage.get(r) + (at.get(r) > 0 && extra(j) > 0 && over(at.get(r) + extra(j), budget) ? 1 : 0)), from.get(k) ?? 0);
    if (last.has(op.mem)) s = Math.max(s, last.get(op.mem) + 1);
    // (the other port's, in the C's order: a read after a write sees it, a write is not before a read, #1901)
    const m = memOf(op.mem);
    if (op.write && lastRead.has(m) && !dep(m, 'intra', 'war')) s = Math.max(s, lastRead.get(m));
    if (!op.write && lastWrite.has(m) && !dep(m, 'intra', 'raw')) s = Math.max(s, lastWrite.get(m) + 1);
    // (two writes, one a port: the second after the first, but at two elements proved two, #2247)
    if (op.write && lastWrite.has(m) && !dep(m, 'intra', 'waw')) for (let j = 0; j < k; j++) if (ops[j].write && ops[j].mem !== op.mem && memOf(ops[j].mem) === m && !apart(ops[j].a.addr, op.a.addr)) s = Math.max(s, opStage[j] + 1);
    const used = ports.get(op.mem) || new Set();
    while (used.has(s % ii)) s++;
    used.add(s % ii);
    ports.set(op.mem, used);
    last.set(op.mem, s);
    (op.write ? lastWrite : lastRead).set(m, s);
    opStage.push(s);
    // (a memory's value the cycle after its read; a stream's, its dout, in the read's own stage)
    for (const q of [op.q, ...(op.alias || [])]) if (q != null) { stage.set(q, op.stream ? s : s + 1); at.set(q, 0); }
  }
  ensure([...updates.map((u) => u[1]), ...(exit != null ? [exit] : [])]);
  // (no clock: an operation as late as what uses it, a variable read where its new value is near: s = s * x + a[i])
  if (budget === Infinity) {
    const users = new Map(), cap = new Map();
    const all = g.needed([...ops.flatMap((op) => op.roots), ...updates.map((u) => u[1]), ...(exit != null ? [exit] : [])]);
    for (const n of all) for (const a of n.args) users.set(a, [...(users.get(a) || []), n.id]);
    ops.forEach((op, k) => { for (const r of op.roots) cap.set(r, Math.min(cap.get(r) ?? Infinity, opStage[k])); });
    for (const v of [...updates.map((u) => u[1]), ...(exit != null ? [exit] : [])]) cap.set(v, stage.get(v));
    for (const n of [...all].reverse()) {
      if (!n.args.length) continue;
      const late = (users.get(n.id) || []).reduce((m, u) => Math.min(m, stage.get(u)), cap.get(n.id) ?? Infinity);
      if (late !== Infinity && late > stage.get(n.id)) stage.set(n.id, late);
    }
  }
  // (a register is read where its first reader is, the value then handed on: a variable the next iteration reads by then)
  const read = new Map();
  const reader = (r, s) => { if (g.get(r).op === 'reg' && (!read.has(r) || read.get(r) > s)) read.set(r, s); };
  const roots = [...ops.flatMap((op) => op.roots), ...updates.map((u) => u[1]), ...(exit != null ? [exit] : [])];
  for (const n of g.needed(roots)) if (n.args.length) for (const a of n.args) reader(a, stage.get(n.id));
  ops.forEach((op, k) => { for (const r of op.roots) reader(r, opStage[k]); });
  if (!floor) for (const [, v] of updates) reader(v, 0);
  if (exit != null) reader(exit, 0);
  for (const r of pinned) read.set(r, 0);
  const written = new Map();
  if (!floor) for (const [r, v] of updates) written.set(r, Math.max(stage.get(v), read.get(r) ?? 0, 0));
  else {
    // (floor, a retry: a variable written where its next value is made and read there, its readers no earlier than the
    // floor says; a next value another variable's, a shift register's, where that one is written: its sources first; one
    // of a cycle of them, a swap, read first, #2503)
    const qs = new Set(ops.flatMap((op) => [op.q, ...(op.alias || [])]));   // (a read's value: a register's node too)
    const isCopy = ([, v]) => g.get(v).op === 'reg' && !qs.has(v);
    for (const [r, v] of updates) if (!isCopy([r, v])) { const w = Math.max(stage.get(v), 0); written.set(r, w); reader(r, w); }
    const copies = updates.filter(isCopy), targets = new Set(copies.map(([r]) => r));
    for (let left = copies; left.length;) {
      const ready = left.filter(([, v]) => !targets.has(v) || written.has(v));
      for (const [r, v] of ready.length ? ready : left) {
        const w = ready.length ? (written.get(v) ?? 0) : 0;
        reader(v, w);
        written.set(r, w);
        reader(r, w);
      }
      left = left.filter((u) => !(ready.length ? ready : left).includes(u));
    }
  }
  for (const [a, b] of together) if (written.has(a) && written.has(b)) { const w = Math.max(written.get(a), written.get(b)); written.set(a, w); written.set(b, w); }
  // (free: an array's registers each iteration reads and writes at its own element, a[i], #2182: no other iteration's)
  const late = [...written].filter(([r, w]) => read.has(r) && w - read.get(r) >= ii && !free.has(r));
  if (late.length) return { fail: { kind: 'var', reg: late[0][0], late } };
  // (the exit known after the next iteration has started: those started then squashed, when none has written anything
  // by then but the loop's own variables, as Vitis HLS speculates)
  const e = exit != null ? Math.max(stage.get(exit), 0) : 0;
  if (e >= ii) {
    // (a stream's read takes its element: as a write, never speculative)
    const commits = [...[...written].filter(([r]) => !own.has(r)).map(([, w]) => w), ...opStage.filter((_, k) => ops[k].write || ops[k].stream)];
    if (commits.some((w) => w < e)) return { fail: { kind: 'exit' } };
  }
  // (two accesses of a memory, one a write: this iteration's before a later one's, in the C's order, a write seen the cycle
  // after it; a stream's: moduloSchedule; the later one the next, or with the same index in both as far as it needs to be the same again)
  for (let x = 0; x < ops.length; x++) {
    for (let y = 0; y < ops.length; y++) {
      const m = memOf(ops[x].mem);
      if (x === y || ops[x].stream || (!ops[x].write && !ops[y].write) || memOf(ops[y].mem) !== m) continue;
      const way = !ops[x].write ? 'war' : ops[y].write ? 'waw' : 'raw';
      if (opStage[x] + (way === 'war' ? 0 : 1) <= opStage[y] + ii || dep(m, 'inter', way)) continue;
      const far = sameIndex(ops[x], ops[y]);
      if (far !== true && opStage[x] + (way === 'war' ? 0 : 1) > opStage[y] + ii * (far || 1)) return { fail: { kind: 'mem', mem: m, way, after: [y, opStage[x] + (way === 'war' ? 0 : 1) - ii * (far || 1)] } };
    }
  }
  let depth = 1;
  for (const s of [...opStage, ...written.values()]) depth = Math.max(depth, s + 1);
  for (const n of g.needed(roots)) depth = Math.max(depth, stage.get(n.id) + 1);
  return { stage, opStage, read, written, depth, exitStage: e, squash: e >= ii };
}

// (the variable a for loop's step adds a constant other than 0 to: i++, --i, i += 2)
const counterOf = (st) => {
  if (!st) return null;
  if ((st.kind === 'postfix' || (st.kind === 'unary' && (st.op === '++' || st.op === '--'))) && st.e.kind === 'id') return st.e.name;
  if (st.kind === 'assign' && (st.op === '+=' || st.op === '-=') && st.l.kind === 'id' && st.r.kind === 'num' && BigInt(st.r.value) !== 0n) return st.l.name;
  return null;
};
/** The arrays a for loop's body reads and writes only at its counter (a[i]), the counter stepped by a constant and written
 *  nowhere else in it: an element no two iterations in flight share (#2182). */
function counterIndexed(s) {
  const v = s.kind === 'for' ? counterOf(s.step) : null;
  if (!v) return [];
  const ok = new Map();
  let bad = false;
  walk(s.body, (n) => {
    const t = n.kind === 'assign' ? n.l : n.kind === 'postfix' || (n.kind === 'unary' && (n.op === '++' || n.op === '--' || n.op === '&')) ? n.e : null;
    if (t?.kind === 'id' && t.name === v) bad = true;
    if (n.kind === 'decl' && n.vars.some((x) => x.name === v)) bad = true;
    if (n.kind !== 'index') return true;
    if (n.e.kind === 'id') ok.set(n.e.name, (ok.get(n.e.name) ?? true) && n.i.kind === 'id' && n.i.name === v);
    else { let e = n.e; while (e.kind === 'index') e = e.e; if (e.kind === 'id') ok.set(e.name, false); }
    return true;
  });
  return bad ? [] : [...ok].filter(([, y]) => y).map(([x]) => x);
}

// (the conditions a condition is all of: a and b, each; not (a or b), neither; `!` before the id of one that must be false)
function conditions(g, c) {
  const all = new Set(), left = [[c, false]];
  while (left.length) {
    const [id, no] = left.pop(), n = g.get(id);
    if (n.op === 'not') left.push([n.args[0], !no]);
    else if (n.op === (no ? 'or' : 'and')) left.push(...n.args.map((a) => [a, no]));
    else if (!(g.isConst(id) && !g.k(id) === no)) all.add(`${no ? '!' : ''}${id}`);
  }
  return [...all];
}
// (whether a condition needs a value read by an access or by one after it, #10187)
function readSince(g, ops, op, c) {
  const qs = new Set(ops.slice(ops.indexOf(op)).flatMap((o) => [o.q, ...(o.alias || [])]).filter((q) => q != null));
  return g.needed([c]).some((n) => qs.has(n.id));
}
/** What of a plan uses a value before it is there, or null (#10187): an operation in a stage before its operand's, an
 *  access before its address, enables or data, a memory's value not the stage after its read (a stream's, its own). */
export function tooEarly({ g, ops, updates, exit }, plan) {
  const at = (v) => plan.stage.get(v) ?? -1, name = (v) => g.get(v).op;
  const qs = new Set(ops.flatMap((op) => [op.q, ...(op.alias || [])]).filter((q) => q != null));
  for (const n of g.needed([...ops.flatMap((op) => op.roots), ...updates.map((u) => u[1]), ...(exit != null ? [exit] : [])])) {
    if (!qs.has(n.id)) for (const a of n.args) if (at(a) > at(n.id)) return `${n.op} in stage ${at(n.id)}, its operand (${name(a)}) in ${at(a)}`;
  }
  for (const [k, op] of ops.entries()) {
    const s = plan.opStage[k];
    for (const r of op.roots) if (at(r) > s) return `an access of ${memOf(op.mem)} in stage ${s}, its ${name(r)} in ${at(r)}`;
    for (const q of [op.q, ...(op.alias || [])]) if (q != null && at(q) < s + (op.stream ? 0 : 1)) return `the value of ${memOf(op.mem)} in stage ${at(q)}, its access in ${s}`;
  }
  return null;
}
// (core/c-least.js's proof as the report says it, #10171)
const leastSaid = ({ ii, depth, by }, called, value) => ({ ii, depth, ...(by.clock ? { clock: true } : {}),
  why: by.kind === 'one' ? null
    : by.kind === 'port' ? `the ${isStream(by.mem) ? 'stream' : 'memory'} '${called(by.mem)}' is accessed ${by.n} times an iteration, ${by.ports > 1 ? 'twice' : 'once'} a cycle at most`
      : by.kind === 'var' ? `the next iteration needs this one's value of ${value(by.reg)}`
        : by.kind === 'mem' ? `another iteration may need what this one does in the memory '${called(by.mem)}'`
          : by.kind === 'exit' ? 'the next iteration needs to know that the loop goes on' : 'the next iteration needs values of this one' });

export const pipelineSchedMethods = {
  /** Each DEPENDENCE of a body said (on what is no memory, a warning: nothing to free) and set on the loops it is in and on
   *  those in them, `deps`; the function's own returned. */
  markDependences(body) {
    const own = (items) => (items || []).filter((x) => x?.kind === 'pragma' && x.pragma.name === 'DEPENDENCE').flatMap((x) => {
      const d = dependenceOf(x.pragma), v = d?.variable, slot = v == null ? null : this.slots.get(v);
      if (v != null && slot?.kind !== 'mem') this.warn(x.loc, `#pragma HLS DEPENDENCE variable=${v}: ${slot ? 'not a memory: its dependence is kept (the next iteration needs its value)' : 'no such array here'}: ignored`);
      return d && (v == null || slot?.kind === 'mem') ? [d] : [];
    });
    const fnDeps = own(body.items);
    const go = (x, deps) => walk(x, (n) => {
      if (n.kind === 'block' && n !== x) { go(n, [...deps, ...own(n.items)]); return false; }
      if (!isLoop(n)) return true;
      n.deps = [...deps, ...own(n.body?.kind === 'block' ? n.body.items : [])];
      go(n.body, n.deps);
      go([n.init, n.cond, n.step], deps);
      return false;
    });
    go(body, fnDeps);
    return fnDeps;
  },
  /** Why a loop's or a function's body cannot be made as a pipeline here, or null. many: a stream may be accessed several
   *  times an iteration, or hold structs (#2455). proved: the accesses of a memory's words are those core/c-bank-proof.js
   *  proved, no other. */
  pipeFullWhy(x, many = false, proved = false) {
    let why = null;
    // (its inner loops over a memory's words not unrolled: more multipliers than the device's, or LUTs, core/c-schedule.js)
    const rolled = proved || this.wordsInner(x) && (this.banksApart === false || (this.banksApart === 'pragma' && !loopPragma(x, 'PIPELINE')));
    const streams = new Set();
    const see = (n) => {
      if (why) return false;
      if (n.kind === 'index' && n.word) { walk(n.i, see); return false; }   // (a wide word's element, proved: core/c-bank-proof.js, #2454)
      const op = this.fifoOp(n), f = op != null ? this.slots.get(n.callee.e.name) : null;
      if (n.kind === 'goto') why = "a 'goto' is in it";
      else if (n.kind === 'return' && !this.fnPiping) why = "a 'return' is in it";
      // (a loop's stream read or written once an iteration: an access in its stage, the stages held while it waits, #2182)
      else if (op != null && (this.fnPiping || (op !== 'read' && op !== 'write') || f?.ptr || f?.hs || (!many && (f?.group || streams.has(f))))) why = 'it reads or writes a stream';
      else if (op != null) streams.add(f);
      else if (n.kind === 'id' && this.slots.get(n.name)?.group && (this.fnPiping || this.slots.get(n.name).kind !== 'mem' || rolled)) why = 'it accesses a memory of structs';
      else if (n.kind === 'id' && this.slots.get(n.name)?.banks) why = 'it accesses a partitioned array';
      return !why;
    };
    walk(x, see);
    return why;
  },
  /** A body with its inner loops of constant count that access a memory as statements (each a loop of the report),
   *  and those that do not unrolled (core/c-fsmd.js's unrollInner); null when one cannot be. */
  flatBody(x) {
    if (!x || typeof x !== 'object') return x;
    if (Array.isArray(x)) return x.map((y) => this.flatBody(y));
    // (a loop's name: the report's; no goto to it, pipeFullWhy)
    if (x.kind === 'label') return this.flatBody(isLoop(x.stmt) ? { ...x.stmt, label: x.name } : x.stmt);
    if (isLoop(x) && this.hasMem(x)) {
      const n = this.tripOf(x);
      if (x.kind !== 'for') this.error(x.loc, 'internal: a loop that cannot be unrolled in a pipeline');
      this.loopInfo(x).unroll = 'whole';
      const items = (x.init ? [x.init] : []);
      for (let k = 0; k < n; k++) items.push(this.flatBody(x.body), ...(x.step ? [{ kind: 'expr', e: x.step, loc: x.loc }] : []));
      return { kind: 'block', items, loc: x.loc };
    }
    if (isLoop(x)) return this.unrollInner(x);
    const y = { ...x };
    for (const [k, v] of Object.entries(x)) if (k !== 'loc' && k !== 'type') y[k] = this.flatBody(v);
    return y;
  },
  /** The stages' statements of a body, in the C's order, from the blocks core/c-fsmd.js makes of it. */
  pipeBlocks(body, L, mk) {
    const tail = mk(L);
    this.inPipe = true;
    const entry = this.cfg([body], tail, L);
    this.inPipe = false;
    const sts = [];
    for (let b = entry; b !== tail; b = b.term.goto) if (b.stmts.length) sts.push(b);
    return sts;
  },
  /** A loop as a pipeline: one state after `cur`, its exit returned. */
  pipeFull(s, cur, mk, lp, info) {
    if (s.kind === 'for' && s.init) { if (this.hasMem(s.init)) cur = this.wordsBefore(null, this.lowerMem(s.init, cur, mk, lp), mk, lp); else cur.stmts.push(s.init); }
    const exit = mk(lp);
    const L = { exit, cont: exit };
    const P = mk(L);
    const locals = new Set();
    walk(s.body, (n) => { if (n.kind === 'decl') for (const v of n.vars) if (!v.static) locals.add(v.name); });
    const body = this.flatBody(s.body);
    // (a step writing only the loop's own variables, of its init: made whatever a break, nothing after the loop reading them)
    const own = new Set(s.kind === 'for' && s.init?.kind === 'decl' ? s.init.vars.map((v) => v.name) : []);
    let free = s.kind === 'for' && !!s.step;
    walk(s.kind === 'for' ? s.step : null, (n) => { const t = n.kind === 'assign' ? n.l : n.kind === 'postfix' || n.kind === 'unary' ? n.e : null; if (t && !(t.kind === 'id' && own.has(t.name))) free = false; if (n.kind === 'call') free = false; });
    P.pipe = { src: s, sts: this.pipeBlocks(body, L, mk), step: s.kind === 'for' ? s.step : null, stepFree: free, own: free ? own : null, cond: s.cond, loc: s.loc, ii: info.pipeline, info, locals, deps: s.deps };
    P.stmts.push({ kind: 'empty', loc: s.loc });
    P.term = { goto: exit };
    cur.term = s.kind === 'do' || !s.cond ? { goto: P } : { cond: s.cond, t: P, f: exit, enter: true };
    info.blocks = [P];
    return exit;
  },
  /** A function as a pipeline: its machine's one state. */
  pipeFunction(body, ii, loc) {
    const mk = (lp) => { const b = { id: this.blocks.length + 1, stmts: [], term: null, loop: lp }; this.blocks.push(b); return b; };
    const P = mk(null);
    const locals = new Set();
    walk(body, (n) => { if (n.kind === 'decl') for (const v of n.vars) if (!v.static) locals.add(v.name); });
    const info = { line: loc.line, pipeline: ii };
    P.pipe = { src: { kind: 'function', body }, sts: this.pipeBlocks(this.flatBody(body), null, mk), step: null, cond: null, loc, ii, info, locals, fn: true, deps: this.fnDeps };
    P.stmts.push({ kind: 'empty', loc });
    P.term = { done: true };
    this.fnPipe = info;
    return P;
  },
  /** A pipeline's body run symbolically, then scheduled at the lowest II that works from the one asked: its state. */
  pipeState(b) {
    const p = b.pipe, g = this.g;
    const lr = p.fn ? null : { brk: this.F, cont: this.F };
    this.frame = { fn: this.fn, returned: this.F, ret: this.retReg ? this.regNode(this.retReg) : null, rt: this.retType, loops: lr ? [lr] : [] };
    this.scopes = [this.slots];
    this.piping = { qs: new Map() };
    this.stall = this.F;
    const ops = [];
    for (const blk of p.sts) {
      this.access = new Map();
      this.piping.fifo = [];
      for (const s of blk.stmts) this.stmt(s, this.T);
      // (the value of a read: of the read before this block's, whose latch this block holds)
      for (const [mem, q] of this.piping.qs) {
        const op = [...ops].reverse().find((o) => o.mem === mem && !o.write && (o.q === null || o.more?.length));
        if (!op) continue;
        if (op.q === null) op.q = q; else { (op.alias ||= []).push(q); op.more.pop(); }
      }
      this.piping.qs = new Map();
      // (a stream's access: its value there in its stage, #2182)
      for (const [name, a] of this.piping.fifo) {
        const f = this.slots.get(name), read = a.d === undefined;
        ops.push({ mem: `fifo:${name}`, fifo: name, a, write: !read, roots: read ? [a.g] : [a.g, a.d], q: read ? a.q : null, stream: true });
      }
      for (const [mem, a] of this.access) {
        // (a read of the element read before, no write of the memory between: that read, its value the same)
        const same = a.d === null && [...ops].reverse().find((o) => (o.write && memOf(o.mem) === memOf(mem)) || (o.mem === mem && o.a.addr === a.addr));
        // (not when it is made under a condition of a value read since, a break's (#10187): the read would then wait for a
        // value that comes after it. Where the first read's condition is part of that one, it is enough; else a read of its own)
        const since = same && !same.write && readSince(g, ops, same, a.ce);
        if (same && !same.write && (!since || conditions(g, same.a.ce).every((c) => conditions(g, a.ce).includes(c)))) { if (!since) same.a = { ...same.a, ce: this.or(same.a.ce, a.ce) }; same.roots = [same.a.addr, same.a.ce]; same.more = [...(same.more || []), true]; continue; }
        ops.push({ mem, a, write: a.d !== null, roots: [a.addr, a.ce, ...(a.d !== null ? [a.we, a.d] : [])], q: null });
      }
    }
    this.piping = null;
    let exitNode = null;
    if (!p.fn) {
      lr.cont = this.F;   // (a continue ends the body, not the step)
      const brk = lr.brk;
      if (p.stepFree) lr.brk = this.F;
      if (p.step) this.stmt({ kind: 'expr', e: p.step, loc: p.loc }, this.T);
      lr.brk = brk;
      exitNode = lr.brk;
      // (its condition's effects, k-- or a call's: not in the iteration a break ended, #10666)
      const done = p.cond ? this.not(this.bool(this.expr(p.cond, this.guard(this.T)))) : this.F;
      if (p.cond) exitNode = this.or(exitNode, done);
      p.endless = done === this.F;   // (while (1): nothing but a break ends it)
    }
    // the next values: of the variables, but those of the body's own and of the memories' reads, gone with their iteration
    const updates = [], vals = new Map(), together = [], element = new Map();
    const next = (r, v) => { if (v !== this.regNode(r)) { updates.push([this.regNode(r), v]); vals.set(this.regNode(r), r); } };
    for (const [name, slot] of this.slots) {
      if (slot.kind === 'var') { if (p.locals.has(name)) continue; if (/^ap_(mem|w)_/.test(name)) continue; next(slot.reg, slot.val); }
      // (an array's registers: a warning names the array, not its element's register, #6999)
      if (slot.kind === 'array') slot.regs.forEach((r, k) => { next(r, slot.elems[k]); element.set(this.regNode(r), name); });
      if (slot.kind === 'out') {
        const o = slot.out;
        next(o.reg, o.val);
        if (o.vld !== this.F) { const r = this.reg(`${o.name}_vld_reg`, BOOL); next(r, o.vld); together.push([this.regNode(r), this.regNode(o.reg)]); }
      }
    }
    if (this.retReg) next(this.retReg, this.frame.ret);
    // (a function's arguments: read as it starts)
    const latched = p.fn ? [...this.regs.values()].filter((r) => r.latch != null) : [];
    // (one index in two accesses: the iterations apart that may reach the same element through it, #9794)
    const varying = new Set(ops.flatMap((op) => [op.q, ...(op.alias || [])]).filter((q) => q != null));
    for (const [name, slot] of this.slots) if (slot.kind === 'var' && (p.locals.has(name) || /^ap_(mem|fifo|sel|w)_/.test(name))) varying.add(this.regNode(slot.reg));
    const apart = iterationsApart({ g, updates, varying, trip: p.src?.kind === 'for' ? this.tripOf(p.src) : null });
    const sameIndex = (x, y) => { const n = x.a.addr === y.a.addr ? apart(x.a.addr) : apart.between(x.a.addr, y.a.addr); return n === Infinity || (n > 1 ? n : false); };
    const own = new Set([...vals].filter(([, r]) => p.own?.has(r.name)).map(([n]) => n));
    const asked = Math.max(1, Number(p.ii) || 1);
    // (a memory's port: an access a cycle, so at least its accesses an iteration)
    let perMem;
    const count = () => { perMem = new Map(); for (const op of ops) perMem.set(op.mem, (perMem.get(op.mem) || 0) + 1); };
    count();
    const called = (mem) => { const x = this.slots.get(mem.replace(/^fifo:/, '')); if (x?.kind === 'fifo') return x.port ?? x.name; return x?.fields ? x.port : mem; };   // (wide words': the array's name)
    const dep = (mem, way, dir) => (p.deps || []).some((d) => (d.variable == null || d.variable === called(mem) || d.variable === this.slots.get(mem)?.part?.of) && d.inter === (way === 'inter') && d[dir]);
    // (a sum of many terms a tree, as Vitis HLS's EXPRESSION_BALANCE, #2613)
    if (this.balance !== false) balanceSums(g, [...ops.flatMap((op) => op.roots), ...updates.map((u) => u[1]), ...(exitNode != null ? [exitNode] : [])], 4, new Map(updates.map(([r, v]) => [v, r])));
    // (an array of registers the body reads and writes only at the loop's counter, each element's next value a choice of
    // the element written or itself: no iteration reads another's, each writes its element alone, #2182)
    const free = new Set();
    for (const name of p.src ? counterIndexed(p.src) : []) {
      const slot = this.slots.get(name);
      if (slot?.kind !== 'array') continue;
      const regs = slot.regs.map((r) => this.regNode(r));
      const ups = updates.filter(([r]) => regs.includes(r));
      if (ups.every(([r, v]) => g.get(v).op === 'mux' && g.get(v).args[2] === r)) regs.forEach((r) => free.add(r));
    }
    const once = (n, budget, floor, freed = free) => moduloSchedule({ g, ops, updates, exit: exitNode, pinned: latched.map((r) => this.regNode(r)), own, free: freed, sameIndex, together, budget, family: this.pipeTiming?.family, dep, floor, chosen: !!p.src && !!this.chosen?.has(loopKey(p.src)) }, n);
    // (a variable read before the previous iteration has written it: again, each written where its next value is made,
    // its readers no earlier, until none is, #2503; by the clock only when the II needed it)
    const sched = (n, budget, retry = true, freed = free) => {
      const first = once(n, budget, undefined, freed);
      if (first.fail?.kind !== 'var' || !retry) return first;
      const floor = new Map(), regs = new Set(first.fail.late.map(([r]) => r));
      for (let k = 0, plan = first; k < 64 && plan.fail?.kind === 'var'; k++) {
        for (const [r, w] of plan.fail.late) floor.set(r, Math.max(floor.get(r) ?? 0, w - n + 1));
        plan = once(n, budget, floor, freed);
        if (!plan.fail) return { ...plan, retried: true };
        if (plan.fail.kind === 'var') for (const [r] of plan.fail.late) regs.add(r);
      }
      return { ...first, fail: { ...first.fail, regs } };
    };
    // (the variable a raised II is blamed on: of those read too early at the II below, the first whose recurrence alone,
    // the others' left out, still keeps that II from being made (a biquad's feedback y1, not its shift register's x1,
    // which the retries fix, #6999); the first read too early when none alone does, an array's chain of elements)
    const blame = (fail, n, budget) => {
      if (fail?.kind !== 'var' || !fail.regs) return fail;
      for (const r of fail.regs) if (sched(n, budget, true, new Set([...free, ...[...fail.regs].filter((x) => x !== r)])).fail) return { ...fail, reg: r };
      return fail;
    };
    const search = () => {
      let ii = Math.max(asked, ...perMem.values()), plan = null, why = null;
      for (; ; ii++) {
        plan = sched(ii, Infinity);
        if (!plan.fail) break;
        why ||= plan.fail;
      }
      if (why) why = blame(why, ii - 1, Infinity);
      // (the stages by the clock; when they do not keep that II, a recurrence longer than the clock (s += x through a float
      // addition), the II raised until they do, as Vitis HLS raises it, #2182)
      let timed = this.pipeTiming ? sched(ii, this.pipeTiming.budget, !!plan.retried) : plan, slowWhy = null, last = timed.fail;
      for (let k = ii; timed.fail && k <= ii + MAX_RAISE; k++) {
        const t = sched(k, this.pipeTiming.budget, true);
        if (!t.fail) { if (k > ii) slowWhy = blame(last, k - 1, this.pipeTiming.budget); ii = k; timed = t; }
        else last = t.fail;
      }
      // (not pipelined: an iteration starts when the one before has ended, #2247)
      for (let most = ii + MAX_RAISE; p.info.apart && !timed.fail && timed.depth > ii && ii < most;) { const t = sched(ii + 1, this.pipeTiming?.budget ?? Infinity); if (t.fail) break; ii++; timed = t; }
      return { ii, plan: timed.fail ? plan : timed, timed, why, slowWhy };
    };
    let found = search();
    // (a two-port memory's accesses shared between its ports, where the II is lower so, #2247)
    const shared = this.pairs && found.ii > asked ? sharedPorts(ops, (m) => this.slots.get(m)?.storage === 't2p') : null;
    if (shared) {
      const was = ops.map((op) => op.mem), first = found, take = (mems) => { ops.forEach((op, k) => { op.mem = mems[k]; }); count(); };
      take(shared);
      found = search();
      // (no lower: as it was, and what keeps the II is what kept it with both ports)
      if (found.ii >= first.ii || (found.timed.fail && !first.timed.fail)) { const by = found.slowWhy || found.why; take(was); found = by ? { ...first, why: by, slowWhy: found.slowWhy, both: true } : first; }
      else (this.paired ||= new Map()).set(p.info, { file: this.file(), line: p.info.loc.line, col: p.info.loc.col });
    }
    if (p.info.apart) (this.paired ||= new Map()).set(p.info, { file: this.file(), line: p.info.loc.line, col: p.info.loc.col, apart: true });
    const { ii, plan, timed, slowWhy } = found;
    let { why } = found;
    // (no hardware of a plan that uses a value before it is there, #10187)
    const early = tooEarly({ g, ops, updates, exit: exitNode }, plan);
    if (early) this.error(p.loc, `internal: this pipelined loop's schedule uses a value before it is there (${early}): not made; #pragma HLS PIPELINE off in it makes it without a pipeline`);
    // (of two as crowded, the one of one port: the other's accesses would have shared its two, #11540)
    const two = ([m]) => (this.slots.get(m)?.storage === 't2p' ? 1 : 0), crowded = [...perMem].filter(([, n]) => n > asked).sort((x, y) => y[1] - x[1] || two(x) - two(y))[0];
    if (slowWhy) why = slowWhy;
    if (ii > asked) {
      const clockSaid = slowWhy ? ' at this clock' : '';
      p.info.memII = crowded && crowded[1] >= ii && !found.both ? saidPorts(called(memOf(crowded[0])), crowded[1], (perMem.get(memOf(crowded[0])) || 0) + (perMem.get(`${memOf(crowded[0])}#1`) || 0), !this.pairs && !!sharedPorts(ops, (m) => this.slots.get(m)?.storage === 't2p'), isStream(crowded[0]))
        : why?.kind === 'var' ? `a dependence${clockSaid}: the next iteration reads ${element.has(why.reg) ? `an element of '${element.get(why.reg)}'` : `'${vals.get(why.reg).name}'`} before this one has written it`
          : why?.kind === 'mem' ? `a dependence${clockSaid}: another iteration's ${why.way === 'raw' ? 'read' : 'write'} of the memory '${called(why.mem)}' must come after this one's ${why.way === 'war' ? 'read' : 'write'}`
            : why?.kind === 'stream' ? `the stream '${called(why.mem)}' is accessed in the order of the iterations`
              : why?.kind === 'exit' ? `a dependence${clockSaid}: the next iteration must wait for this one to say the loop goes on` : null;
    }
    // (not pipelined, and no plan by the clock keeps its iterations apart: never kept, core/c-schedule.js, #2247)
    p.info.pipeII = p.info.apart && (timed.fail || plan.depth > ii) ? Infinity : ii;
    p.info.depth = plan.depth;
    // (the end known in the last stage, iterations started after it: dropped then, and left a cycle later, #10752)
    p.info.late = plan.squash && plan.exitStage === plan.depth - 1;
    // (this II and these stages proved the least, or not, for the report, #10171; not of a path longer than the clock)
    if (this.pipeTiming && !timed.fail && !p.info.apart) {
      const least = leastII({ g, ops, updates, exit: exitNode, pinned: latched.map((r) => this.regNode(r)), own, free, sameIndex, together, dep, budget: this.pipeTiming.budget, family: this.pipeTiming.family },
        { ii, plan, asked, ports: (mem) => (this.slots.get(mem)?.storage === 't2p' ? 2 : 1) });
      if (least) p.info.least = leastSaid(least, called, (r) => element.has(r) ? `an element of '${element.get(r)}'` : `'${vals.get(r).name}'`);
    }
    // (the pipeline's problem and its schedule, to measure it against an exact one, #6625)
    if (!p.info.apart) this.pipeTiming?.observe?.({ kind: 'modulo', g, ops, updates, exit: exitNode, pinned: latched.map((r) => this.regNode(r)), own, free, sameIndex, together, dep,
      budget: this.pipeTiming.budget, family: this.pipeTiming.family, asked, ii, plan, loc: p.loc ?? b.loc ?? null });
    return this.pipeMachine(b, { ops, updates, exitNode, plan, ii, latched, vals, free });
  },
  /** Whether any of some bits is 1: a tree of ORs, as the synthesis makes it, not a chain of one a stage (#10197). */
  anyOf(bits) {
    if (bits.length < 2) return bits[0] ?? this.F;
    const half = bits.length >> 1;
    return this.or(this.anyOf(bits.slice(0, half)), this.anyOf(bits.slice(half)));
  },
  /** The state of a pipeline scheduled: its valid bits, its pipeline registers, its accesses and next values. */
  pipeMachine(b, { ops, updates, exitNode, plan, ii, latched, vals, free = new Set() }) {
    const g = this.g, p = b.pipe, D = plan.depth, pre = `ap_pipe${b.num}`;
    const st = (n) => g.const(n, this.stateT);
    const memo = new Map(), upd = new Map();
    const inOf = new Map(latched.map((r) => { const id = r.latch; r.latch = null; return [this.regNode(r), id]; }));
    const qMem = new Map(ops.filter((o) => !o.stream).flatMap((o) => [o.q, ...(o.alias || [])].filter((q) => q != null).map((q) => [q, o.mem])));
    const qFifo = new Map(ops.filter((o) => o.stream && o.q != null).map((o) => [o.q, this.fifoIn(this.slots.get(o.fifo), 'dout')]));
    const stageOf = (v) => {
      if (qMem.has(v) || qFifo.has(v)) return plan.stage.get(v);
      if (!g.get(v).args.length) return vals.has(v) || inOf.has(v) ? (plan.read.get(v) ?? 0) : -1;
      return plan.stage.get(v);
    };
    // (an earlier stage's value: a register written at the end of its stage, that holds it for the ii cycles until the next
    // iteration's, so one for each ii stages it crosses, not one a stage, #10107; at II=1 one a stage)
    const held = new Map();   // name -> [the stage that writes it, the last one that reads it]
    const cut = (v, c) => {
      const node = g.get(v), s = stageOf(v), k = s + ii * Math.floor((c - 1 - s) / ii), name = `${pre}_${v}_s${k + 1}`, t = { w: node.w, s: node.s };
      const r = this.reg(name, t);
      if (!upd.has(name)) { held.set(name, [k, c]); upd.set(name, null); upd.set(name, at(k, v)); }
      held.get(name)[1] = Math.max(held.get(name)[1], c);
      return this.regNode(r);
    };
    // (a value widened: the narrower one kept, widened where it is read, #10107)
    const widened = (v) => { const n = g.get(v); return n.op === 'ext' && !qMem.has(v) && !qFifo.has(v) && !inOf.has(v) && g.get(n.args[0]).w < n.w; };
    // (whether at(c, v) is v's operands as stage c computes them: a chain of them followed by a stack of its own, #3595)
    const deeper = (c, v) => (!(stageOf(v) < c) || (stageOf(v) >= 0 && widened(v))) && !qFifo.has(v) && !qMem.has(v) && !inOf.has(v) && g.get(v).args.length > 0;
    /** The node v as stage c computes it: what an earlier stage gave from its registers. */
    const at = (c, v) => bottomUp([v], (x) => deeper(c, x) ? g.get(x).args : [], (x) => atOne(c, x), (x) => memo.has(`${c}:${x}`))[0];
    const atOne = (c, v) => {
      const key = `${c}:${v}`;
      if (memo.has(key)) return memo.get(key);
      const node = g.get(v), s = stageOf(v);
      let out = v;
      if (s < 0) out = v;
      else if (s < c && !widened(v)) out = cut(v, c);
      else if (qFifo.has(v)) out = qFifo.get(v);
      else if (qMem.has(v)) out = this.memQ(this.slots.get(memOf(qMem.get(v))), qMem.get(v) === memOf(qMem.get(v)) ? 0 : 1);
      else if (inOf.has(v)) out = inOf.get(v);
      else if (node.args.length) {
        const args = node.args.map((a) => atOne(c, a));
        out = args.every((a, k) => a === node.args[k]) ? v : g.add(node.op, args, { w: node.w, s: node.s }, extraOf(node));
      }
      memo.set(key, out);
      return out;
    };
    // the valid bits; a function's first stage when ap_start, a loop's until it stopped
    const start = p.fn ? g.add('in', [], BOOL, { port: { key: 'ap_start', name: 'ap_start', protocol: true } }) : null;
    const reg1 = (name) => this.regNode(this.reg(name, BOOL));
    const phT = { w: Math.max(1, (ii - 1).toString(2).length), s: false };
    const ph = ii > 1 ? this.regNode(this.reg(`${pre}_ph`, phT)) : null;
    const ph0 = ii > 1 ? g.add('eq', [ph, g.const(0, phT)], BOOL) : this.T;
    const stop = p.fn ? null : reg1(`${pre}_stop`);
    let v0 = p.fn ? this.and(start, ph0) : this.and(this.not(stop), ph0);
    // (a loop that never ends, #11077: an iteration whose first stage's streams wait not started, those before it going on to
    // write their values, which none after would push out; one that reads in a later stage: its states kept, core/c-schedule.js)
    if (p.endless) ops.forEach((op, k) => {
      if (!op.stream) return;
      if (plan.opStage[k] === 0) v0 = this.and(v0, this.or(this.not(at(0, op.a.g)), op.a.ok));
      else if (!op.write) p.info.holds = true;
    });
    const last = p.fn ? D : D - 1;   // (a function: a call done when its last stage's values are in their registers)
    const valid = [v0];
    for (let k = 1; k <= last; k++) valid.push(reg1(`${pre}_v${k}`));
    const updatesOut = new Map();
    // (the iterations started after one that ends, the exit known late: squashed)
    const endNow = p.fn ? this.F : this.and(valid[plan.exitStage], at(plan.exitStage, exitNode));
    for (let k = 1; k <= last; k++) updatesOut.set(`${pre}_v${k}`, plan.squash && k <= plan.exitStage ? this.and(valid[k - 1], this.not(endNow)) : valid[k - 1]);
    // the streams' accesses, each in its stage; while one waits (its FIFO empty or full), every stage held (#2182)
    const fifo = new Map();
    let stall = this.F;
    ops.forEach((op, k) => {
      if (!op.stream) return;
      const c = plan.opStage[k], g0 = this.and(valid[c], at(c, op.a.g));
      // (several of a stream an iteration: no two in a cycle, #2455)
      const was = fifo.get(op.fifo), f = this.slots.get(op.fifo);
      fifo.set(op.fifo, { g: was ? this.or(was.g, g0) : g0, ok: op.a.ok, ...(op.write ? { d: was ? this.mux(valid[c], at(c, op.a.d), was.d, f.t) : at(c, op.a.d) } : {}) });
      stall = this.or(stall, this.and(g0, this.not(op.a.ok)));
    });
    const go = this.not(stall);
    // the memories' accesses, each in its stage (its other stages never in the same cycle: modulo the II)
    const access = new Map();
    ops.forEach((op, k) => {
      if (op.stream) return;
      const c = plan.opStage[k], v = stall === this.F ? valid[c] : this.and(valid[c], go);
      const addr = at(c, op.a.addr), ce = this.and(v, at(c, op.a.ce));
      const prev = access.get(op.mem);
      const w = op.write ? this.and(v, at(c, op.a.we)) : null, d = op.write ? at(c, op.a.d) : null;
      const slot = this.slots.get(memOf(op.mem)), memT = slot.t, aT = { w: slot.aw, s: false };
      if (!prev) access.set(op.mem, { addr, ce, we: w ?? this.F, d });
      else access.set(op.mem, { addr: this.mux(v, addr, prev.addr, aT), ce: this.or(prev.ce, ce), we: w ? this.or(prev.we, w) : prev.we, d: d === null ? prev.d : prev.d === null ? d : this.mux(v, d, prev.d, memT) });
    });
    // the variables' next values, each in its stage
    for (const [r, val] of updates) {
      const reg = vals.get(r), c = plan.written.get(r), v = valid[c];
      // (an element at the counter: written alone, the others as they are now, not as its stage read them)
      if (free.has(r)) { const [sel, x] = g.get(val).args; updatesOut.set(reg.name, this.mux(this.and(v, at(c, sel)), at(c, x), r, reg.t)); continue; }
      const x = at(c, val);
      updatesOut.set(reg.name, reg.t === BOOL && /_vld_reg$/.test(reg.name) ? this.and(v, x) : this.mux(v, x, r, reg.t));
    }
    // the loop's end
    let next = st(b.num), busy = last ? this.or(this.anyOf(valid.slice(1, last)), v0) : this.F;
    if (!p.fn) {
      const ending = this.or(stop, endNow);
      const leave = this.and(ending, this.not(busy));
      next = this.mux(leave, st(b.term.goto.num), st(b.num), this.stateT);
      updatesOut.set(`${pre}_stop`, this.and(ending, this.not(leave)));
      if (ii > 1) {
        const wrap = g.add('eq', [ph, g.const(ii - 1, phT)], BOOL);
        updatesOut.set(`${pre}_ph`, this.mux(this.or(wrap, leave), g.const(0, phT), g.add('add', [ph, g.const(1, phT)], phT), phT));
      }
    } else if (ii > 1) {
      const wrap = g.add('eq', [ph, g.const(ii - 1, phT)], BOOL);
      const hold = this.and(ph0, this.not(start));
      updatesOut.set(`${pre}_ph`, this.mux(this.or(wrap, hold), g.const(0, phT), g.add('add', [ph, g.const(1, phT)], phT), phT));
    }
    for (const [name, v] of upd) {
      const [k, end] = held.get(name), rg = this.regs.get(name);
      updatesOut.set(name, end > k + 1 ? this.mux(valid[k], v, this.regNode(rg), rg.t) : v);
    }
    // (a stream that waits: every register as it is, the state again)
    if (stall !== this.F) {
      for (const [name, v] of updatesOut) { const r = this.regs.get(name); updatesOut.set(name, r.t === BOOL && /_vld_reg$/.test(name) ? this.and(go, v) : this.mux(stall, this.regNode(r), v, r.t)); }
      next = this.mux(stall, st(b.num), next, this.stateT);
    }
    if (p.fn) {
      const any = this.or(this.anyOf(valid.slice(1)), start);
      // (idle: no call in it, and a new one taken at once: at a II over 1, not before the last one's II cycles, #10108)
      this.freeRun = { ready: v0, done: valid[last], idle: ii > 1 ? this.and(this.not(any), ph0) : this.not(any), state: b.num };
    }
    return { id: b.num, updates: updatesOut, next, line: p.loc.line, access, fifo, stall };
  },
};

// Silinx HLS (#10171): whether a schedule is proved the least possible, for View C Synthesis Report. A bound from below is
// computed on the problem the schedulers solve, some of its rules left out: when what was made reaches it, nothing less can
// be made of the same operations (as Silinx makes them of the source, with its pragmas, its memories' ports, and the
// delays core/c-timing.js estimates), whatever the order of choices. What does not reach it is not said to be more than
// needed: the bound may be what falls short. No solver: the exact schedules of core/c-ilp-*.js (#6625) are the tests' reference.
//   - A state's cycles (leastCycles): its operations each as early as its operands allow, chained while they fit the
//     period; with few multiplier blocks, also its multiplications over the blocks a cycle.
//   - A pipeline's II (leastII): the II below it refused, by a port with more accesses an iteration than that, or by the
//     dependences between iterations. Those are inequalities between stages (a variable written no later than II - 1 stages
//     after it is read; a memory's accesses that may meet), so each stage has a least value, found by going round them until
//     none moves; a round of dependences that asks more than it gives moves for ever, and then no schedule exists. Left
//     out: that two accesses of a port are in different cycles modulo the II.
// Isomorphic ES module: no DOM and no Node APIs.
//
//   leastCycles(g, roots, { budget, family, mults }) -> the fewest cycles a state's operations can take, at least
//   leastDepth(problem, ii) -> the fewest stages at that II, at least; null: no schedule has it; undefined: not known
//     (problem: moduloSchedule's, core/c-pipe-sched.js, its variables with a `free` and an `own` set)
//   leastII(problem, { ii, plan, asked, ports }) -> { ii, depth, by } or null when the II is not proved the least. by:
//     { kind: 'one' } (II=1), { kind: 'port', mem, n }, { kind: 'var', reg }, { kind: 'mem', mem }, { kind: 'exit' } or
//     { kind: 'several' } (the dependences together), those with `clock` when a slower clock alone would allow less; depth: whether
//     the stages are proved the fewest too
import { bindable } from './c-bind.js';
import { nodeDelay, over } from './c-timing.js';

// (the work past which nothing is said: rounds times what is gone over in each)
const MAX_WORK = 3e6;
const memOf = (key) => key.replace(/#1$/, '');

/** The fewest cycles a state's operations can take: its longest path's, and its multiplications' over the blocks. */
export function leastCycles(g, roots, { budget, family, mults = null }) {
  const stage = new Map(), at = new Map();
  let n = 1, muls = 0;
  for (const node of g.needed(roots)) {
    let s = 0, t = 0;
    for (const a of node.args) { const sa = stage.get(a) ?? 0, ta = at.get(a) ?? 0; if (sa > s || (sa === s && ta > t)) { s = sa; t = ta; } }
    const d = nodeDelay(g, node, family);
    if (d > 0 && t > 0 && over(t + d, budget)) { s++; t = 0; }
    stage.set(node.id, s);
    at.set(node.id, t + d);
    n = Math.max(n, s + 1);
    if (mults !== null && bindable(g, node)) muls++;
  }
  return mults !== null ? Math.max(n, Math.ceil(muls / Math.max(1, mults))) : n;
}

/** What a pipeline's body holds, gone over once: its operations and accesses, each after what it reads in its iteration. */
function bodyOf({ g, ops, updates, exit, family, dep = () => false, sameIndex = () => false }) {
  const items = [], seen = new Set(), ports = new Map();
  const qs = new Set(ops.flatMap((o) => [o.q, ...(o.alias || [])]).filter((q) => q != null));
  const add = (roots) => {
    for (const n of g.needed(roots)) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      if (n.args.length && !qs.has(n.id)) items.push({ id: n.id, args: n.args, d: nodeDelay(g, n, family) });
    }
  };
  for (const o of ops) { const m = memOf(o.mem); ports.set(m, (ports.get(m) || new Set()).add(o.mem)); }
  ops.forEach((o, k) => {
    add(o.roots);
    // (after an earlier access of its memory, in the C's order: a cycle after on its one port, or a read of what was
    // written; with it at the earliest, a write after a read)
    const after = [];
    for (let j = 0; j < k; j++) {
      const a = ops[j], m = memOf(o.mem);
      if (memOf(a.mem) !== m || (!a.write && !o.write)) continue;
      if (ports.get(m).size === 1) after.push([j, 1]);
      else if (!a.write && !dep(m, 'intra', 'war')) after.push([j, 0]);
      else if (a.write && !o.write && !dep(m, 'intra', 'raw')) after.push([j, 1]);
    }
    items.push({ access: k, roots: o.roots, after, q: [o.q, ...(o.alias || [])].filter((q) => q != null), late: o.stream ? 0 : 1 });
  });
  add([...updates.map((u) => u[1]), ...(exit != null ? [exit] : [])]);
  // (another iteration's access after this one's, when they may meet: how many iterations on)
  const meets = [];
  ops.forEach((x, i) => ops.forEach((y, j) => {
    const m = memOf(x.mem), way = !x.write ? 'war' : y.write ? 'waw' : 'raw';
    // (a stream's: the C's order, reads too, #2455)
    if (i !== j && x.stream && y.mem === x.mem) { meets.push({ x: i, y: j, gap: 1, far: 1, mem: m }); return; }
    if (i === j || (!x.write && !y.write) || memOf(y.mem) !== m || dep(m, 'inter', way)) return;
    const far = sameIndex(x, y);
    if (far !== true) meets.push({ x: i, y: j, gap: way === 'war' ? 0 : 1, far: far || 1, mem: m });
  }));
  // (a value read that nothing uses takes no stage)
  return { items, meets, qs: new Set([...qs].filter((q) => seen.has(q))) };
}

// (the fewest stages at an II, one way of the exit: known before the next iteration starts, or every write after it)
function settle(p, body, ii, late) {
  const { g, ops, updates, exit, budget, free = new Set(), own = new Set(), pinned = [], together = [] } = p;
  const read = new Map(), write = new Map(), turn = ops.map(() => 0), moved = new Set(), first = new Set(pinned);
  const readers = new Set();
  for (const it of body.items) for (const a of it.args || it.roots) readers.add(a);
  for (const [, v] of updates) readers.add(v);
  if (exit != null) readers.add(exit);
  const rounds = Math.floor(MAX_WORK / (body.items.length + body.meets.length + updates.length + 1));
  for (let k = 0; k < rounds; k++) {
    const stage = new Map(), at = new Map(), access = [];
    const of = (v) => stage.get(v) ?? read.get(v) ?? 0;
    let depth = 0;
    for (const it of body.items) {
      if (it.access !== undefined) {
        let s = turn[it.access];
        for (const r of it.roots) s = Math.max(s, of(r));
        for (const [j, gap] of it.after) s = Math.max(s, access[j] + gap);
        access[it.access] = s;
        for (const q of it.q) { stage.set(q, s + it.late); at.set(q, 0); }
        depth = Math.max(depth, s);
        continue;
      }
      let s = 0, t = 0;
      for (const a of it.args) { const sa = of(a), ta = at.get(a) ?? 0; if (sa > s || (sa === s && ta > t)) { s = sa; t = ta; } }
      if (it.d > 0 && t > 0 && over(t + it.d, budget)) { s++; t = 0; }
      stage.set(it.id, s);
      at.set(it.id, t + it.d);
      depth = Math.max(depth, s);
    }
    for (const q of body.qs) depth = Math.max(depth, stage.get(q) ?? 0);
    const end = exit != null ? of(exit) : 0;
    if (exit != null && !late && end > ii - 1) return null;
    let more = false;
    const raise = (map, key, to, name) => { if (to > (map.get(key) ?? 0)) { map.set(key, to); moved.add(name); more = true; } };
    const turnTo = (j, to) => { if (to > turn[j]) { turn[j] = to; moved.add(`t${j}`); more = true; } };
    const written = new Map();
    for (const [r, v] of updates) {
      const w = Math.max(of(v), read.get(r) ?? 0, write.get(r) ?? 0);
      written.set(r, w);
      depth = Math.max(depth, w);
      if (!free.has(r) && readers.has(r)) {
        if (first.has(r) && w > ii - 1) return null;
        raise(read, r, w - (ii - 1), `r${r}`);
      }
      if (late && !own.has(r)) raise(write, r, end, `w${r}`);
    }
    for (const [a, b] of together) if (written.has(a) && written.has(b)) { raise(write, a, written.get(b), `w${a}`); raise(write, b, written.get(a), `w${b}`); }
    for (const m of body.meets) turnTo(m.y, access[m.x] + m.gap - ii * m.far);
    if (late) ops.forEach((o, j) => { if (o.write || o.stream) turnTo(j, end); });
    if (!more) return depth + 1;
    // (each round moves what the round before moved: more rounds than things that ever moved, one moved itself)
    if (k > moved.size) return null;
  }
  return undefined;
}

/** The fewest stages a pipeline's iteration can have at an II; null when no schedule has that II. */
export function leastDepth(p, ii, body = bodyOf(p)) {
  const ways = [settle(p, body, ii, false), ...(p.exit != null ? [settle(p, body, ii, true)] : [])];
  if (ways.includes(undefined)) return undefined;
  const made = ways.filter((d) => d !== null);
  return made.length ? Math.min(...made) : null;
}

/** Whether a pipeline's II (and its stages) are proved the least, and what keeps a lower II from being made. */
export function leastII(p, { ii, plan, asked = 1, ports = () => 1 }) {
  if (ii === asked && ii > 1) return null;   // (the II asked for: a lower one was not tried)
  const body = bodyOf(p);
  const by = ii === 1 ? { kind: 'one' } : portOf(p, ii, ports) || roundOf(p, body, ii);
  return by && { ii, depth: leastDepth(p, ii, body) === plan.depth, by };
}

// (a port with more accesses an iteration than the II below has cycles; a memory's two like ports share theirs)
function portOf({ ops }, ii, ports) {
  const n = new Map();
  for (const o of ops) { const k = ports(memOf(o.mem)) > 1 ? memOf(o.mem) : o.mem; n.set(k, (n.get(k) || 0) + 1); }
  for (const [k, c] of n) if (Math.ceil(c / ports(memOf(k))) >= ii) return { kind: 'port', mem: memOf(k), n: c, ports: ports(memOf(k)) };
  return null;
}

// (the dependence that alone refuses the II below, else all of them together)
function roundOf(p, body, ii) {
  const refused = (q, b = body) => leastDepth(q, ii - 1, b) === null;
  if (!refused(p)) return null;
  const alone = { ...p, exit: null, together: [], pinned: [] }, regs = p.updates.map(([r]) => r).filter((r) => !p.free?.has(r));
  const clocked = (by, q, b) => ({ ...by, ...(refused({ ...q, budget: Infinity }, b) ? {} : { clock: true }) });
  const none = { ...body, meets: [] };
  if (regs.length <= 64) for (const r of regs) { const q = { ...alone, free: new Set(p.updates.map(([x]) => x).filter((x) => x !== r)) }; if (refused(q, none)) return clocked({ kind: 'var', reg: r }, q, none); }
  const noVars = { ...alone, free: new Set(p.updates.map(([x]) => x)) };
  for (const m of new Set(body.meets.map((x) => x.mem))) { const b = { ...body, meets: body.meets.filter((x) => x.mem === m) }; if (refused(noVars, b)) return clocked({ kind: 'mem', mem: m }, noVars, b); }
  if (p.exit != null) { const q = { ...noVars, exit: p.exit }; if (refused(q, none)) return clocked({ kind: 'exit' }, q, none); }
  return clocked({ kind: 'several' }, p, body);
}

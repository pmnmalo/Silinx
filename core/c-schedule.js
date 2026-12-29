// Silinx HLS (#2080): a sequential function's states scheduled against the clock, as Vitis HLS schedules them. A state of
// core/c-fsmd.js runs its block in one cycle, however long its path; here its operations are chained while they fit the
// period less its uncertainty (core/c-timing.js's delays), and a state whose path does not fit becomes a chain of states,
// the values crossing from one to the next in registers of their own. The C's registers are written in the chain's last
// state only, and a memory is accessed there (its address, enables and data computed by then; a value read before the
// chain held on its q0, no other access to it in between), and a stream too (the machine waits for its FIFO in that last
// state, not computing again; a read with what computes with its value waits in the first, #2967): every state of the
// chain reads the same values, so the machine does what it did, in more cycles. Not split: a pipelined loop's state, its II kept, and reported when its path does not fit (`slow`). The split is made
// inside core/c-fsmd.js (its `split`), before the ports the states drive. The multiplications of different states are then
// bound to one unit (core/c-bind.js, #2125), and with `mults` (the device's multiplier blocks) a cycle takes no more than
// that many: the others wait for a later cycle, every multiplication split to 18 x 18, the blocks given to those on the
// longest paths first (listStages, #6998).
// Isomorphic ES module: no DOM and no Node APIs.
//
//   listStages(g, roots, { budget, family, mults, held, spare }) -> { n, stage }: a state's cycles with few blocks (#6998)
//   scheduled(checked, opts, { clock, family, mults, observe }) -> fsmd's result, its states split; subStates: Map state id
//     -> [ids of the states after it in its chain]; units: core/c-bind.js's; observe(x): told each state's schedule and each
//     pipeline's (core/c-pipe-sched.js), only to measure them (core/c-ilp-*.js, #6625)
import { balanceSums } from './c-balance.js';
import { bindable, bindMuls } from './c-bind.js';
import { fsmd } from './c-fsmd.js';
import { hdlName } from './c-graph.js';
import { operandOf, splitMuls } from './c-mul-split.js';
import { leastCycles } from './c-least.js';
import { placeLate } from './c-schedule-late.js';
import { BOOL } from './c-types.js';
import { mulBlocks } from './c-mul-blocks.js';
import { fewer, logicOf, notUnrolled, overLuts, regBits } from './c-area.js';
import { DEFAULT_CLOCK, UNCERTAINTY, lutsOf, nodeDelay, over } from './c-timing.js';
import { isRouted, loadsOf, missesClock, routedPeriod } from './c-routed.js';

// (its loops unrolled past twice the LUTs, marked: core/c-hdl.js goes back to that limit when the whole module is too large)
const roomyOf = (m) => ({ ...m, banked: m.banked?.map((at) => ({ ...at, roomy: true })) });

// (a loop on a memory's words in stages that misses a clock its states fit, no loop starting more often for it, #10953)
const missed = (m, states) => [...(states.wordLoops || [])].some(([k, w]) => !w.late && m.lateLoops?.has(k))
  && m.loops.every((l) => !l.pipeline || states.loops.some((x) => x.line === l.line && x.pipeline && x.ii <= l.ii));

/** The loops unrolled whole over a memory (#2247) that take no fewer cycles so than as with no UNROLL, pipelined: their copies
 *  wait for one another, or for the memory's ports. -> the options with them in rolled (key -> why), or null. */
function noGain(m, checked, opts, timing) {
  if (!m.whole) return null;
  const rolled = new Map(opts.rolled), all = new Map([...rolled, ...m.whole.map(({ key }) => [key, ''])]);
  const without = machine(checked, { ...opts, rolled: all }, { ...timing, observe: null });
  const cycles = (x, line) => Math.max(...x.loops.filter((l) => l.line === line).map((l) => l.cycles ?? 0));
  for (const { key, line } of m.whole) {
    const now = cycles(m, line), was = cycles(without, line);
    if (now >= was) rolled.set(key, `it would take ${now} cycles, ${was} as it is`);
  }
  return rolled.size > (opts.rolled?.size ?? 0) ? { ...opts, rolled } : null;
}
/** A sequential function's machine (core/c-fsmd.js) with its states split by the clock (ns). */
export function scheduled(checked, opts = {}, timing = {}) {
  let m = machine(checked, opts, timing);
  const less = noGain(m, checked, opts, timing);
  if (less) { opts = less; m = machine(checked, opts, timing); }
  const { mults = null, luts = null, roomy = false } = timing;
  // (more multiplier blocks than the device has, or than ALLOCATION lets it take: made without its inner loops unrolled
  // over a partitioned array's memories, #2249, then without a loop pipelined automatically around others, those inside
  // it instead, #9882; a loop pipelined by its pragma is kept, core/c-hdl.js says the blocks it takes)
  if (mults !== null && m.made > mults) {
    const less = fewer(m, mults, (o) => machine(checked, { ...opts, ...o }, { ...timing, observe: null }));
    if (less.how) { const p = machine(checked, { ...opts, ...less.how }, timing); return { ...p, diagnostics: [...p.diagnostics, ...less.said] }; }
    return m;
  }
  if (!m.banked) return m;
  // (or more than twice the LUTs, an operation of many copied (a floating-point one, a division); or over half the
  // device's LUTs, more than without them)
  const instead = (why, banks = false, not = m.banked) => {
    const p = machine(checked, { ...opts, banks }, timing);
    return { ...p, diagnostics: [...p.diagnostics, ...not.map(({ file, line, col }) => ({ file, line, col, message: notUnrolled(why), severity: 'warning' }))] };
  };
  const how = { inLuts: mults === null && luts !== null, ...lutsOf(timing.family) }, now = logicOf(m, how);
  const without = machine(checked, { ...opts, banks: false }, { ...timing, observe: null }), was = logicOf(without, how);
  if (missed(m, without)) return timing.observe ? machine(checked, { ...opts, banks: false }, timing) : without;
  // (a design of whole vectors no larger than the one by their elements: its loops unrolled as they are, #2454)
  if (now > 2 * was && now > (checked.most ?? 0)) {
    // (roomy: the loops pipelined by their pragma up to half the device's LUTs, the whole module's, core/c-hdl.js; those
    // pipelined automatically up to twice the LUTs without any, by what they alone add, #2454)
    const twice = `about ${now} LUTs, ${was} without`, auto = m.banked.filter((at) => at.auto), most = luts === null ? Infinity : luts / 2;
    if (!roomy || auto.length === m.banked.length) return instead(twice);
    const own = auto.length ? logicOf(machine(checked, { ...opts, banks: 'pragma' }, { ...timing, observe: null }), how) : now, adds = now - own > was;
    if (now <= most && !adds) return roomyOf(m);
    return auto.length && own <= most ? roomyOf(instead(adds ? twice : overLuts(now, luts), 'pragma', auto)) : instead(overLuts(now, luts));
  }
  return luts !== null && now > luts / 2 && now > was ? instead(overLuts(now, luts)) : m;
}
function machine(checked, opts, { clock = DEFAULT_CLOCK, family = 'artix7', mults = null, uncertainty = null, observe = null }) {
  // (uncertainty: more of the period left for the wires, core/c-margin.js, #10292)
  const budget = clock * (1 - (uncertainty ?? UNCERTAINTY));
  // (observed: each machine made, its start said, the last the one kept; the observer reads the graph when told, the
  // graph changing after, #6625)
  const split = (ctx) => schedule(ctx, budget, family, mults, observe, clock);
  const timing = { budget, family, ...(observe ? { observe } : {}) };
  const make = (o) => { observe?.({ kind: 'machine', top: checked.top }); return fsmd(checked, { ...opts, split, timing, ...o }); };
  let m = make({});
  // (a pipelined loop of one state an iteration whose path does not fit the clock: made again as a pipeline of stages,
  // its iteration over several cycles at its II, as Vitis HLS makes it, #2182)
  let deep = m.deepen ? new Set(m.deepen) : null;
  const crowded = m.crowded;
  // (one on a memory's words in stages that misses the clock, as it did, at a greater II, or as it did not; or that takes
  // more multiplier blocks, past the device's: as it was, #10953)
  const words = m.wordLoops, blocks = (x) => (mults !== null && words?.size ? mulBlocks(x) : 0), most = Math.max(mults, blocks(m));
  const gains = (now, k) => {
    if (now.holds.has(k)) return false;   // (one that never ends, a stream read in a later stage: its last values would stay in, #11077)
    const was = words?.get(k);
    return !was || !((now.lateLoops?.has(k) && (!was.late || now.crowded.get(k) > was.ii)) || blocks(now) > most);
  };
  if (deep) {
    m = make({ deep });
    const kept = [...deep].filter((k) => gains(m, k));
    if (kept.length < deep.size) {
      deep = kept.length ? new Set(kept) : null;
      m = make({ deep });
    }
  }
  // (or one with a stream, its accesses a state each, whose II is more than asked: as a pipeline of stages when that makes
  // its II less, #2455)
  if (crowded?.size) {
    const tried = make({ deep: new Set([...(deep || []), ...crowded.keys()]) });
    const less = [...crowded].filter(([k, ii]) => !deep?.has(k) && (tried.crowded?.get(k) ?? Infinity) < ii && gains(tried, k)).map(([k]) => k);
    if (less.length) deep = new Set([...(deep || []), ...less]);
    if (less.length || observe) m = make({ deep });   // (the observer's last machine the one kept)
  }
  // (a loop in stages that misses the clock: again with its memories' ports counted, the multiplexer that chooses between the
  // accesses of one after their operations, where that makes it meet the clock at its II or a lower one, #11011)
  const staged = m.staged, late = [...(m.lateLoops || [])].filter((k) => staged?.has(k));
  let chosen = null;
  if (late.length) {
    const tried = make({ deep, chosen: new Set(late) });
    const met = late.filter((k) => !tried.lateLoops?.has(k) && (tried.staged?.get(k) ?? Infinity) <= staged.get(k));
    if (met.length) chosen = new Set(met);
    if (met.length < late.length || observe) m = make({ deep, chosen }); else m = tried;
  }
  // (the state's register wide enough for the states added: the machine made again with room for them)
  if (m.overflow) m = make({ spare: m.overflow, deep, chosen });
  if (m.diagnostics.some((d) => d.severity === 'error')) return m;
  const subStates = m.subStates || new Map();
  // (a loop's states an iteration: its states' chains in them)
  const loops = m.loops.map((l, k) => {
    const more = (m.loopStates?.[k] || []).reduce((a, s) => a + (subStates.get(s)?.length || 0), 0);
    if (!more || l.unroll === 'whole' || l.pipeline) return l;
    const ii = l.ii + more, n = l.trip ?? l.max;
    return { ...l, ii, cycles: n === null ? null : Math.ceil(n / (typeof l.unroll === 'number' ? l.unroll : 1)) * ii + 1 };
  });
  return { ...m, loops, subStates, ...(opts.rolled ? { rolled: opts.rolled } : {}), ...(mults !== null ? { made: mulBlocks(m), logic: { luts: logicOf(m, lutsOf(family)), regs: regBits(m) } } : {}) };
}

// (a state that accesses a stream: next is "this state again while it waits, else where it goes", core/c-fsmd.js; the value
// it writes to compute, its flags read in the last state)
const waits = (g, st) => {
  if (!st.fifo?.size) return false;
  const n = g.get(st.next);
  return n.op === 'mux' && g.isConst(n.args[1]) && g.k(n.args[1]) === BigInt(st.id) && [...st.fifo.values()].every((a) => g.isConst(a.g));
};
// (a stream's read with what computes with its value: held while it waits, #2967)
const splittable = (g, st) => (st.chain || (!st.gate && g.isConst(st.stall) && !g.k(st.stall))) && (!st.fifo?.size || waits(g, st));
const onward = (g, st) => (st.fifo?.size ? g.get(st.next).args[2] : st.next);
// (a state's roots: where it goes, its registers' next values, its memories' accesses, the values it writes to streams)
const ACC = ['addr', 'ce', 'we', 'd'];
const rootsOf = (g, st) => [onward(g, st), ...st.updates.values(), ...[...st.access.values()].flatMap((a) => ACC.map((k) => a[k]).filter((x) => x != null)),
  ...[...st.fifo.values()].map((a) => a.d).filter((x) => x !== undefined)];
function rebuilt(g, st, f, stateT, self) {
  const access = new Map([...st.access].map(([k, a]) => [k, Object.fromEntries(ACC.map((x) => [x, a[x] == null ? a[x] : f(a[x])]))]));
  const fifo = new Map([...st.fifo].map(([k, a]) => [k, a.d === undefined ? a : { ...a, d: f(a.d) }]));
  const on = f(onward(g, st));
  const next = st.fifo?.size ? g.add('mux', [g.get(st.next).args[0], g.const(self, stateT), on], stateT) : on;
  return { ...st, next, updates: new Map([...st.updates].map(([r, v]) => [r, f(v)])), access, fifo };
}
/** The longest path of a state, in ns. */
const longest = (g, st, family) => longestOf(g, [st], family);

// (all that a state's paths end at)
const endsOf = (st, loads = (key, v) => [v]) => [st.next, ...[...st.updates].flatMap(([key, v]) => loads(key, v)), ...[...st.access.values()].flatMap((a) => ACC.map((k) => a[k]).filter((x) => x != null)), ...[...st.fifo.values()].map((a) => a.d).filter((x) => x !== undefined)];

/** The longest path of all the states, in ns. */
function longestOf(g, states, family) {
  const at = new Map();
  let worst = 0;
  for (const n of g.needed(states.flatMap((st) => endsOf(st)))) {
    at.set(n.id, n.args.reduce((t, a) => Math.max(t, at.get(a) ?? 0), 0) + nodeDelay(g, n, family));
    worst = Math.max(worst, at.get(n.id));
  }
  return worst;
}

/** The states of the machine core/c-fsmd.js makes, split by the clock: { states, regs, subStates, slow: Map pipelined
 *  loop's state -> its path, when over the budget }, or { overflow: the states added } when the state's register is too
 *  narrow for them. */
function schedule({ graph: g, states, stateT, done, piped, balance = true }, budget, family, mults, look, clock) {
  // (a sum of many terms a tree, as Vitis HLS's EXPRESSION_BALANCE, #2613)
  if (balance) balanceSums(g, states.flatMap((st) => [st.next, st.stall, ...rootsOf(g, st)]));
  // (a wide multiplication of a state split: 18 x 18 ones, chained as the other operations, core/c-mul-split.js)
  const sts = states.map((st) => {
    if (piped.has(st.id) || !splittable(g, st)) return st;
    const roots = rootsOf(g, st), out = splitMuls(g, roots, mults != null);
    const m = new Map(roots.map((r, i) => [r, out[i]]));
    return rebuilt(g, st, (x) => m.get(x), stateT, st.id);
  });
  const slow = new Map();
  for (const st of sts) if (piped.has(st.id)) { const d = longest(g, st, family); if (over(d, budget)) slow.set(st.id, d); }
  // (the pipelined loops said not to reach the clock: by their period once routed, where the family's is measured; no
  // schedule is made by it, #10292)
  const late = isRouted(family) ? new Map(sts.filter((st) => piped.has(st.id)).map((st) => [st.id, routedPeriod(g, endsOf(st, (key, v) => loadsOf(g, key, v)), family)]).filter(([, ns]) => missesClock(ns, clock, family))) : slow;
  const plans = sts.map((st) => (piped.has(st.id) || !splittable(g, st) ? null : stagesOf(g, st, budget, family, mults)));
  // (each state's operations and their cycles, to measure the schedule against an exact one, #6625)
  if (look) sts.forEach((st, k) => { if (!piped.has(st.id) && splittable(g, st)) look({ kind: 'chain', state: st.id, g, roots: rootsOf(g, st), budget, family, mults, plan: plans[k] }); });
  // (the states of several cycles, and whether they are proved the fewest, for the report, #10171)
  const chains = (ps) => sts.flatMap((st, k) => (ps[k]?.n > 1 ? [{ state: st.id, cycles: ps[k].n, least: ps[k].n === leastCycles(g, rootsOf(g, st), { budget, family, mults }) }] : []));
  const made = chains(plans);
  const extra = plans.reduce((a, p) => a + (p ? p.n - 1 : 0), 0);
  if ((done + extra).toString(2).length > stateT.w) return { overflow: extra };
  const r = extra ? split(g, sts, plans, stateT, done) : { states: sts, regs: [], subStates: new Map() };
  const bound = bindMuls(g, r.states, stateT, { family, budget, always: mults != null });
  // (the longest path once bound, the units' multiplexers in it: what a state does not choose counts for the tools too)
  const unitsNs = bound.units.some((u) => u.inputs > 1) ? longestOf(g, bound.states, family) : 0;
  // (the device's blocks shared and their multiplexers over the period: each multiplication's operands held in the unit's
  // registers, written the cycle before it, the multiplexers before them, #2273; kept when the path is shorter so)
  if (mults != null && over(unitsNs, budget)) {
    // (two ways: a multiplication whose operands come late in their cycle two cycles after them, so their registers'
    // multiplexers are within the clock (as before #6998), or one after; the one within the clock, then the shorter, #6998)
    const plansOf = (spare, place = true) => sts.map((st) => (piped.has(st.id) || !splittable(g, st) ? null : stagesOf(g, st, budget, family, mults, true, spare, place)));
    const heldWay = (plansH) => {
      const extraH = plansH.reduce((a, p) => a + (p ? p.n - 1 : 0), 0);
      if ((done + extraH).toString(2).length > stateT.w) return { overflow: extraH };
      const rH = split(g, sts, plansH, stateT, done, mults);
      const boundH = bindMuls(g, rH.states, stateT, { family, budget, always: true, held: rH.operands });
      const nsH = Math.max(boundH.heldNs, boundH.units.some((u) => u.inputs > 1) ? longestOf(g, boundH.states, family) : 0);
      return { plansH, extraH, rH, boundH, nsH };
    };
    // (the second way made only when the first is within the clock (it has less room, never within it when the first is
    // not: sin's, pow's) and it takes fewer cycles, its cycles known before its operations are placed late)
    const cycles = (ps) => ps.reduce((a, p) => a + (p ? p.n : 0), 0);
    const spared = plansOf(true), first = heldWay(spared);
    const ways = [first, ...(!first.overflow && !over(first.nsH, budget) && cycles(plansOf(false, false)) < cycles(spared) ? [heldWay(plansOf(false))] : [])];
    if (ways[0].overflow) return { overflow: ways[0].overflow };
    const fit = (w) => !w.overflow && !over(w.nsH, budget);
    const best = ways.filter((w) => !w.overflow).sort((x, y) => (fit(y) - fit(x)) || (fit(x) ? x.extraH - y.extraH : x.nsH - y.nsH))[0];
    const { plansH, rH, boundH, nsH } = best;
    if (nsH < unitsNs) {
      // (the multiplications' operands held instead: a cycle more before each, #2273)
      look?.({ kind: 'held', plans: new Map(sts.map((st, k) => [st.id, plansH[k]]).filter(([, p]) => p)) });
      return { ...rH, ...boundH, regs: [...rH.regs.filter((x) => !boundH.dropped.has(x.name)), ...boundH.regs], unitsNs: nsH, slow, late, chains: chains(plansH) };
    }
  }
  return { ...r, ...bound, regs: r.regs, unitsNs, slow, late, chains: made };
}

/** A state's operations by the cycle they run in: { n: cycles, stage: Map node -> cycle }, or null when it fits one
 *  cycle. */
function stagesOf(g, st, budget, family, mults, held = false, spare = true, place = true) {
  const late = (n, stage) => (n > 1 ? placeLate(g, rootsOf(g, st), { n, stage, ...(held ? { held: true } : {}) }, { budget, family, mults, held }) : null);
  // (the device's blocks a limit: cycle by cycle, the blocks to the multiplications on the longest paths first, #6998)
  if (mults != null) {
    const p = listStages(g, rootsOf(g, st), { budget, family, mults, held, spare });
    return place ? late(p.n, p.stage) : (p.n > 1 ? p : null);
  }
  const stage = new Map(), at = new Map();
  let n = 1;
  for (const node of g.needed(rootsOf(g, st))) {
    let s = 0, t = 0;
    for (const a of node.args) {
      const sa = stage.get(a) ?? 0, ta = at.get(a) ?? 0;
      if (sa > s || (sa === s && ta > t)) { s = sa; t = ta; }
    }
    const d = nodeDelay(g, node, family);
    // (a new cycle when it does not fit what is left of this one; an operation longer than the period alone in its own)
    if (d > 0 && t > 0 && over(t + d, budget)) { s++; t = 0; }
    stage.set(node.id, s);
    at.set(node.id, t + d);
    n = Math.max(n, s + 1);
  }
  // (then each operation with slack as late as its readers allow, when fewer bits are then held in registers, #6996)
  return late(n, stage);
}

// (#6998) A state's operations scheduled cycle by cycle when the device's multiplier blocks are few (`mults`),
// as a list scheduler with a priority. stagesOf took the operations in the graph's order, so a
// cycle's blocks went to the multiplications met first, not to those whose path to the end of the state is longest; the
// state then took more cycles than it needed. Here, in each cycle, every operation whose operands are known is placed in
// it while its path fits the period less its uncertainty (`budget`, an operation longer than it alone with nothing
// before it), as stagesOf chains them; when more multiplications are ready than the cycle has blocks left, those with the
// longest path from them to the end of the state (in ns, as the critical path's) take them, the others a later cycle.
// With `held` (#2273), a multiplication's operands are held in registers written the cycle before it: it is ready only
// in a cycle after theirs, at its start, and with `spare` two after when they come late in theirs (as stagesOf placed it,
// their registers' multiplexers then within the clock).
/** A state's operations by the cycle they run in, the multiplier blocks of a cycle given by priority. */
export function listStages(g, roots, { budget, family, mults, held = false, spare = true }) {
  const nodes = g.needed(roots), stage = new Map(), at = new Map();
  const d = new Map(nodes.map((n) => [n.id, nodeDelay(g, n, family)]));
  const mul = new Set(nodes.filter((n) => bindable(g, n)).map((n) => n.id));
  // (each node's path to the end of the state: its delay and its longest reader's)
  const readers = new Map(nodes.map((n) => [n.id, []]));
  for (const n of nodes) for (const a of new Set(n.args)) readers.get(a)?.push(n);
  const prio = new Map();
  for (let k = nodes.length - 1; k >= 0; k--) {
    const n = nodes[k];
    let p = 0;
    for (const r of readers.get(n.id)) p = Math.max(p, prio.get(r.id));
    prio.set(n.id, d.get(n.id) + p);
  }
  const order = new Map(nodes.map((n, k) => [n.id, k]));
  // (the pool: the nodes whose operands are all placed, a node joining it when its last one is)
  const unknown = new Map(nodes.map((n) => [n.id, new Set(n.args).size]));
  let pool = nodes.filter((n) => !unknown.get(n.id)), n = 1, left = nodes.length;
  for (let c = 0; left; c++) {
    let taken = 0;
    // (the cycle filled until nothing more fits: an operation placed may make its readers ready in the same cycle)
    for (let more = true; more;) {
      more = false;
      const ready = [];
      for (const node of pool) {
        let s = 0, t = 0;
        for (const a of node.args) {
          const sa = stage.get(a), ta = at.get(a);
          if (sa > s || (sa === s && ta > t)) { s = sa; t = ta; }
        }
        const dn = d.get(node.id), m = mul.has(node.id);
        // (held: its operands written to the unit's registers the cycle before it, their path and the registers'
        // multiplexers then in that cycle; with spare, operands that come late in theirs (the multiplication over the
        // period after them) written the cycle after, as stagesOf did, #2273)
        if (m && held) { if (c < s + 1 + (spare && dn > 0 && t > 0 && over(t + dn, budget) ? 1 : 0)) continue; t = 0; }
        if (s < c) t = 0;
        if (dn > 0 && t > 0 && over(t + dn, budget)) continue;
        ready.push({ node, t, m });
      }
      const plain = ready.filter((r) => !r.m);
      const muls = ready.filter((r) => r.m).sort((x, y) => prio.get(y.node.id) - prio.get(x.node.id) || order.get(x.node.id) - order.get(y.node.id));
      const placed = [...plain, ...muls.slice(0, Math.max(0, mults - taken))];
      if (!placed.length) break;
      taken += placed.length - plain.length;
      more = true;
      const done = new Set();
      for (const r of placed) {
        stage.set(r.node.id, c);
        at.set(r.node.id, r.t + d.get(r.node.id));
        n = Math.max(n, c + 1);
        done.add(r.node);
        left--;
      }
      pool = pool.filter((x) => !done.has(x));
      for (const r of placed) {
        for (const x of readers.get(r.node.id)) {
          const k = unknown.get(x.id) - 1;
          unknown.set(x.id, k);
          if (!k) pool.push(x);
        }
      }
    }
  }
  return { n, stage };
}

function split(g, sts, plans, stateT, done, mults = null) {
  const regs = [], states = [], subStates = new Map(), operands = new Map();
  let id = done;
  sts.forEach((st, k) => {
    const p = plans[k];
    if (!p) { states.push(st); return; }
    // the registers of the values a later cycle of the chain reads
    const cut = new Map();
    const cutReg = (v) => {
      if (!cut.has(v)) {
        const node = g.get(v), name = `s${st.id}_c${p.stage.get(v)}_${v}`, t = { w: node.w, s: node.s };
        const r = { name, w: t.w, s: t.s, t, reset: 0n, latch: null };
        regs.push(r);
        cut.set(v, { reg: r, node: g.add('reg', [], t, { port: { key: `reg:${name}`, name: `ap_r_${hdlName(name)}` } }) });
      }
      return cut.get(v).node;
    };
    // (held: a multiplication's operands in registers of their own, written the cycle before it, #2273; a register holds
    // the value an extension widens, as core/c-mul-split.js's operandOf takes it; a constant stays one)
    const held = [];
    const operand = (v, k) => {
      const node = g.get(v), a = node.args[k], [base] = operandOf(g, a, node.s), b = g.get(base);
      if (b.op === 'const') return null;
      let h = held.find((x) => x.v === v && x.k === k);
      if (!h) {
        const name = `s${st.id}_u${v}_${k}`, t = { w: b.w, s: b.s };
        h = { v, k, base, reg: { name, w: t.w, s: t.s, t, reset: 0n, latch: null }, node: g.add('reg', [], t, { port: { key: `reg:${name}`, name: `ap_r_${hdlName(name)}` } }) };
        regs.push(h.reg);
        held.push(h);
      }
      return base === a ? h.node : g.add('ext', [h.node], { w: g.get(a).w, s: g.get(a).s });
    };
    // a node as the cycle `c` computes it: its operands of an earlier cycle read from their registers
    const at = (c) => {
      const memo = new Map();
      const f = (v) => {
        const node = g.get(v);
        if (!node.args.length || !p.stage.has(v)) return v;
        const s = p.stage.get(v);
        if (p.held && s === c && s > 0 && mults != null && bindable(g, node)) {
          if (memo.has(v)) return memo.get(v);
          const r = g.add(node.op, node.args.map((a, k) => operand(v, k) ?? f(a)), { w: node.w, s: node.s }, extraOf(node));
          memo.set(v, r);
          return r;
        }
        // (a value widened: its register as narrow as the value, a multiplication then knowing its operand's width, #1961)
        if (s < c && node.op === 'ext' && g.get(node.args[0]).w < node.w) return g.add('ext', [f(node.args[0])], { w: node.w, s: node.s });
        if (s < c) return cutReg(v);
        if (memo.has(v)) return memo.get(v);
        const r = s === 0 && c === 0 ? v : g.add(node.op, node.args.map(f), { w: node.w, s: node.s }, extraOf(node));
        memo.set(v, r);
        return r;
      };
      return f;
    };
    const ids = [st.id, ...Array.from({ length: p.n - 1 }, () => ++id)];
    subStates.set(st.id, ids.slice(1));
    const last = p.n - 1;
    const end = rebuilt(g, st, at(last), stateT, ids[last]);
    // (the cycles before the last, from the last back: each writes the registers of the values it computes for a later
    // one, those its own operations read from an earlier one known before that one is made)
    const handOn = Array.from({ length: last }, () => new Map()), holds = Array.from({ length: last }, () => new Map());
    for (let c = last - 1; c >= 0; c--) {
      const f = at(c);
      // (the operands held for a multiplication of the next cycle)
      for (const h of held) if (p.stage.get(h.v) === c + 1 && !holds[c].has(h.reg.name)) { holds[c].set(h.reg.name, f(h.base)); operands.set(h.reg.name, { writer: ids[c], user: ids[c + 1] }); }
      for (const v of [...cut.keys()]) if (p.stage.get(v) === c) handOn[c].set(v, f(v));
    }
    for (let c = 0; c < last; c++) {
      const u = new Map(holds[c]);
      for (const [v, val] of handOn[c]) u.set(cut.get(v).reg.name, val);
      // (a stream's read with what computes with its value, #2967: the wait in the first, the value then there until
      // the last takes it)
      const wait = c === 0 && st.chain;
      const next = wait ? g.add('mux', [st.stall, g.const(ids[0], stateT), g.const(ids[1], stateT)], stateT) : g.const(ids[c + 1], stateT);
      states.push({ ...st, id: ids[c], updates: u, next, access: new Map(), fifo: new Map(), stall: wait ? st.stall : g.const(0, BOOL), sub: c > 0 });
    }
    states.push({ ...end, id: ids[last], sub: true });
  });
  return { states, regs, subStates, operands };
}

const extraOf = (node) => {
  const { id, op, args, w, s, ...extra } = node;
  return extra;
};

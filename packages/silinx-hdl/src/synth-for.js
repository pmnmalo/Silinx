// Silinx - the synthesis of a Verilog `for` whose body changes the loop's own variable (#11780):
//   for (i = 0; i < 4; i = i + 1) begin q[i] = d[i]; if (i == 1) i = i + 1; end
// Yosys unrolls a loop with its variable a constant in each turn and drops, with no word, what the body writes to it: the
// circuit was another than the source. Here the turns are gone through with the values known at the synthesis (constants, the
// loops' variables and what is computed of them) and written one after another, the variable an ordinary one. A change that the
// circuit's inputs decide, by its value or by a condition, is an error: the loop's turns are not known. So is one by a variable that
// is given its value before the loop: only what the loop itself does is gone through.
import * as V from './values.js';
import { isConstNode, constOf } from './elaborate.js';
import { caseHit } from './interp.js';
import { collectRW, walk } from './bound-walk.js';

const MAX_TURNS = 10000, MAX_STEPS = 1000000, MAX_CALLS = 50;
const isVar = n => n?.k === 'sig' || n?.k === 'loc';
const rootOf = n => { while (n?.base) n = n.base; return isVar(n) ? n : null; };
export const targets = L => (L?.k === 'cat' ? L.parts.flatMap(targets) : [rootOf(L)].filter(Boolean));
const sameVar = (a, b) => a.k === b.k && (a.k === 'sig' ? a.sig === b.sig : a.i === b.i && a.up == null && b.up == null);

/** The variables that the statement s, a loop's first or step, assigns. */
export const assigned = s => { const out = []; walk(s, x => { if (x.k === 'asg') out.push(...targets(x.target)); return true; }); return out; };

/** The signals that the function fn, or one that it calls, assigns. */
export function writtenBy(fn, seen = new Set()) {
  if (!fn?.body || seen.has(fn)) return new Set();
  seen.add(fn);
  const out = new Set(collectRW(fn.body).writes);
  walk(fn.body, x => { if (x.k === 'call' || x.k === 'task') for (const s of writtenBy(x.fn, seen)) out.add(s); return true; });
  return out;
}
/** Whether the tree n assigns one of the variables vars: itself, through a task or in a function of an expression. */
function writesTo(n, vars) {
  let found = false;
  const hit = L => { if (targets(L).some(r => vars.some(v => sameVar(v, r)))) found = true; };
  walk(n, x => {
    if (x.k === 'asg') hit(x.target);
    x.outTargets?.forEach(L => L && hit(L));
    if ((x.k === 'call' || x.k === 'task') && x.fn) { const by = writtenBy(x.fn); if (vars.some(v => v.k === 'sig' && by.has(v.sig))) found = true; }
    return !found;
  });
  return found;
}

const moving = new WeakMap();
/** Whether the loop s changes its own variable in its body, or has a loop in it that does so. */
export function movesItself(s) {
  if (moving.has(s)) return moving.get(s);
  const vars = [...assigned(s.init), ...assigned(s.step)];
  let yes = vars.length > 0 && writesTo(s.body, vars);
  if (!yes) walk(s.body, x => { if (x.k === 'for' && movesItself(x)) yes = true; return !yes; });
  moving.set(s, yes);
  return yes;
}

/** The loop s, one that movesItself, as its turns: { k: 'turns', init, turns: [body, …], step, of: s }, each body with the loops in it
 *  that do so written the same way, and without what the known conditions leave out. fail: says an error, with its node. */
export function turnsOf(s, fail) {
  // a state: env, the values known (variable -> { v, at: the statement that gave it }); dead: left, nothing after it is reached
  let steps = 0, frame = 0, frames = 0, depth = 0, backs = [];
  const loops = [], active = [];   // (the loops around: { label, exits, nexts }; the variables of those that move themselves)
  const keyOf = n => (n.k === 'sig' ? n.sig : n.up == null ? `${frame}:${n.i}` : null);
  const copy = st => ({ env: new Map(st.env) });
  const kill = st => { st.dead = true; };
  const nameOf = n => n.name ?? n.sig.name.split('.').pop();
  const unknown = (name, at) => fail(`the for loop's variable '${name}' is changed in its body by a value or a condition that is not constant`, at);
  const forget = (st, key, at) => { st.env.delete(key); const own = active.find(a => a.has(key)); if (own) unknown(own.get(key), at); };
  const own = new Set();   // (the loops' first assignments and steps: not what an error is said of)
  const meet = (st, ways) => {
    const on = ways.filter(w => !w.dead);
    st.dead = !on.length;
    if (st.dead) return;
    st.env = new Map(on[0].env);
    for (const key of new Set(on.flatMap(w => [...w.env.keys()]))) {
      const all = on.map(w => w.env.get(key)), same = all.every(x => x && all[0] && V.toBin(x.v) === V.toBin(all[0].v));
      if (!same) forget(st, key, (all.find(x => x && !own.has(x.at)) ?? all.find(Boolean)).at);
    }
  };

  // the expression n with the variables known in their places, and its value: null when it is not known
  const put = (n, env) => {
    if (!n || typeof n !== 'object') return n;
    if (Array.isArray(n)) return n.map(x => put(x, env));
    if (isVar(n)) { const at = env.get(keyOf(n)); return at ? { k: 'c', val: V.withSign(at.v, n.t.s), t: n.t, ew: n.ew, es: n.es } : n; }
    if (!n.k) return n;
    const out = { ...n };
    for (const key of ['a', 'b', 'c', 'base', 'index', 'left', 'right', 'start', 'count', 'parts', 'elems', 'args']) if (n[key] && typeof n[key] === 'object') out[key] = put(n[key], env);
    return out;
  };
  const value = (n, st) => {
    const x = put(n, st.env);
    if (!isConstNode(x)) return null;
    try { const v = x.k === 'c' ? x.val : constOf({}, x); return typeof v?.v === 'bigint' && !v.x ? v : null; } catch { return null; }
  };
  const truth = (n, st) => { const v = value(n, st); return v && V.isTrue(v); };   // (null: not known)

  // the target L with its known indexes as the turn's constants (#11936): Yosys takes the loop's variable for no constant in a turn, a bit at
  // it for any bit, and warned of a latch of each
  const placed = (L, st) => {
    if (L.k === 'cat') { const parts = L.parts?.map(p => placed(p, st)); return parts?.some((p, k) => p !== L.parts[k]) ? { ...L, parts } : L; }
    if (!L.base) return L;
    const out = { ...L, base: placed(L.base, st) };
    for (const key of ['index', 'start']) { const v = L[key] && L[key].k !== 'c' ? value(L[key], st) : null; if (v) out[key] = { k: 'c', val: v, t: L[key].t }; }
    return ['base', 'index', 'start'].some(key => out[key] !== L[key]) ? out : L;
  };

  // what the functions called in n assign outside them is not followed
  const calls = (n, st, at) => walk(n, x => { if (x.k === 'call') { for (const sg of writtenBy(x.fn)) forget(st, sg, at); x.outTargets?.forEach(L => L && write(L, null, st, at)); } return true; });
  const write = (L, v, st, at) => {
    if (isVar(L) && v && L.t.kind !== 'array' && !L.t.fields) { const key = keyOf(L); if (key !== null) st.env.set(key, { v: V.withSign(V.resize(v, L.t.w), L.t.s), at }); return; }
    for (const r of targets(L)) { const key = keyOf(r); if (key !== null) forget(st, key, at); }
  };

  // one statement done on the state st: what is left of it to write
  const run = (s, st) => {
    if (!s || st.dead) return s && { k: 'blk', stmts: [] };
    if (++steps > MAX_STEPS) fail(`a for loop of more than ${MAX_TURNS} turns`, s);
    switch (s.k) {
      case 'blk': { const stmts = []; for (const x of s.stmts) { if (st.dead) break; stmts.push(run(x, st)); } return { ...s, stmts }; }
      case 'asg': {
        calls([s.value, s.target], st, s);
        const to = active.length ? placed(s.target, st) : s.target;
        write(s.target, s.nb ? null : value(s.value, st), st, s);
        return to === s.target ? s : { ...s, target: to };
      }
      case 'if': {
        calls(s.c, st, s);
        const c = truth(s.c, st);
        if (c !== null) return run(c ? s.then : s.else, st) ?? { k: 'blk', stmts: [] };
        const [a, b] = [copy(st), copy(st)], out = { ...s, then: run(s.then, a), else: run(s.else, b) };
        meet(st, [a, b]);
        return out;
      }
      case 'case': {
        calls([s.sel, s.items.map(it => it.choices)], st, s);
        const sel = value(s.sel, st), all = s.items.flatMap(it => it.choices);
        if (sel && all.every(c => !c.range && isConstNode(put(c, st.env)))) {
          const hit = s.items.find(it => it.choices.some(c => caseHit(s, sel, put(c, st.env), { frame: [], sim: null, depth: 0, budget: { n: 0 } })));
          return run(hit ? hit.body : s.def, st) ?? { k: 'blk', stmts: [] };
        }
        const ways = [], way = x => { const w = copy(st); ways.push(w); return run(x, w); };
        const out = { ...s, items: s.items.map(it => ({ ...it, body: way(it.body) })), def: way(s.def) };
        meet(st, ways);
        return out;
      }
      case 'for': return loop(s, st);
      case 'exit': case 'next': {
        const lp = loops.findLast(x => !s.label || x.label === s.label), c = s.c ? truth(s.c, st) : true;
        if (!lp || c === false) return s;
        lp[s.k === 'exit' ? 'exits' : 'nexts'].push(copy(st));
        if (c) kill(st);
        return s;
      }
      case 'ret': backs.push(copy(st)); kill(st); return s;
      case 'task': return task(s, st);
      default: {   // (one that writes nothing, or that the synthesis refuses)
        for (const key of [...st.env.keys()]) if (typeof key !== 'string' && collectRW(s).writes.has(key)) forget(st, key, s);
        return s;
      }
    }
  };
  // a task's body, its arguments known; its text is written by the call as ever
  const task = (s, st) => {
    calls(s.args, st, s);
    if (!s.fn?.body) return s;
    if (++depth > MAX_CALLS) fail(`a for loop of more than ${MAX_TURNS} turns`, s);
    const given = s.fn.params.map((p, k) => (s.args[k] && p.i !== undefined ? value(s.args[k], st) : null)), from = [frame, backs];
    frame = ++frames; backs = [];
    s.fn.params.forEach((p, k) => { if (given[k]) write({ k: 'loc', i: p.i, t: p.t }, given[k], st, s); });
    run(s.fn.body, st);
    meet(st, [...(st.dead ? [] : [copy(st)]), ...backs]);
    const back = s.fn.params.map((p, k) => (s.outTargets?.[k] ? value({ k: 'loc', i: p.i, t: p.t }, st) : null));
    [frame, backs] = from; depth--;
    s.outTargets?.forEach((L, k) => { if (L) write(L, back[k], st, s); });
    return s;
  };
  const loop = (s, st) => {
    const moves = movesItself(s), turns = [], lp = { label: s.label, exits: [], nexts: [] }, of = new Map([...assigned(s.init), ...assigned(s.step)].map(n => [keyOf(n), nameOf(n)]));
    walk([s.init, s.step], x => { if (x.k === 'asg') own.add(x); return true; });
    run(s.init, st);
    loops.push(lp);
    if (moves) active.push(of);
    for (;;) {
      const c = truth(s.cond, st);
      if (c === null) {
        if (moves) fail('a loop whose bounds are not constant', s);
        for (const r of assigned(s.body)) write(r, null, st, s);
        for (const sg of collectRW(s.body).writes) forget(st, sg, s);
        loops.pop();
        return s;
      }
      if (!c) break;
      if (turns.length >= MAX_TURNS) fail(`a for loop of more than ${MAX_TURNS} turns`, s);
      turns.push(run(s.body, st));
      meet(st, [...(st.dead ? [] : [copy(st)]), ...lp.nexts]);
      lp.nexts = [];
      if (st.dead) break;
      run(s.step, st);
    }
    loops.pop();
    if (moves) active.pop();
    meet(st, [...(st.dead ? [] : [copy(st)]), ...lp.exits]);
    // (one inside a loop that changes its variable too: its bounds may read it, no constant for Yosys)
    return moves || active.length ? { k: 'turns', of: s, init: s.init, step: s.step, body: s.body, label: s.label, turns, loc: s.loc, file: s.file } : s;
  };
  return loop(s, { env: new Map() });
}

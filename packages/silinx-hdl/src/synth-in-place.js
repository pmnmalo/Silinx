// The calls that give a Z, written in their caller's place (#10902): a function's result, or what a task or a procedure
// assigns, may be Z as a statement of the process itself is, so the tri-states (synth-tristate.js) are read in one place
// only. A subprogram's variables become the process's own, under names of the call; a return in the middle of it leaves a loop of one
// turn around it. What cannot be written so (one that calls itself a number of times not known) is left as it is, and said by who asks. Isomorphic.
import * as V from './values.js';

const KEPT = ['sig', 't', 'val', 'loc', 'inst', 'fn', 'src', 'env', 'within', 'varT'];
const INT = { kind: 'int', w: 32, s: true };
const PATH = { __proto__: null, cond: ['a', 'b'], conv: ['a'], repl: ['a'], bit: ['base'], slice: ['base'], dslice: ['base'], pslice: ['base'], elem: ['base'] };
const some = (root, f) => {   // (whether f says yes of a node, the bodies of the subprograms called not looked into)
  const stack = [root], seen = new Set();
  while (stack.length) {
    const x = stack.pop();
    if (!x || typeof x !== 'object' || seen.has(x)) continue;
    seen.add(x);
    if (!Array.isArray(x) && f(x)) return true;
    for (const [k, v] of Object.entries(x)) if (!KEPT.includes(k)) stack.push(v);
  }
  return false;
};

/** The statement s with each statement that is not a group of others replaced by f(statement); the same object when none is. */
function mapLeaves(s, f) {
  if (!s) return s;
  if (s.k === 'if') {   // (an else if chain in a loop: thousands of branches, #2577)
    const links = [];
    let x = s, same = true;
    for (; x?.k === 'if'; x = x.else) { const then = mapLeaves(x.then, f); same &&= then === x.then; links.push([x, then]); }
    let tail = mapLeaves(x, f);
    if (same && tail === x) return s;
    for (const [l, then] of links.reverse()) tail = { ...l, then, else: tail };
    return tail;
  }
  if (s.k === 'blk') { const stmts = s.stmts.map(x => mapLeaves(x, f)); return stmts.every((x, i) => x === s.stmts[i]) ? s : { ...s, stmts }; }
  if (s.k === 'case') {
    const items = s.items.map(it => { const body = mapLeaves(it.body, f); return body === it.body ? it : { ...it, body }; }), def = mapLeaves(s.def, f);
    return def === s.def && items.every((x, i) => x === s.items[i]) ? s : { ...s, items, def };
  }
  if (s.k === 'for' || s.k === 'forrange') { const body = mapLeaves(s.body, f); return body === s.body ? s : { ...s, body }; }
  return f(s);
}

/** A subprogram's body with its variables, and those of the subprograms around it (env: level -> prefix), named the process's. */
function renamed(body, level, env, within) {
  const name = (lvl, i) => { const pre = env[lvl] ?? ''; return pre ? `${pre}${i}` : i; };
  const copy = x => {
    if (!x || typeof x !== 'object') return x;
    if (Array.isArray(x)) return x.map(copy);
    const out = {};
    for (const [k, v] of Object.entries(x)) out[k] = KEPT.includes(k) ? v : copy(v);
    if (x.k === 'loc') { out.i = name(x.up ?? level, x.i); delete out.up; }
    if (x.k === 'forrange') out.var = name(level, x.var);
    if (x.k === 'call' || x.k === 'task') { out.env = env; out.within = within; }
    return out;
  };
  return copy(body);
}

/** Its returns made assignments of `result` (null: a task's); one that is not the last thing done leaves the loop `label`. */
function returned(body, result, label, loc) {
  let left = false;
  const turn = (s, last) => {
    if (!s) return s;
    if (s.k === 'ret') {
      const stmts = s.value && result ? [{ k: 'asg', target: result, value: s.value, nb: false, delay: null, loc: s.loc }] : [];
      if (!last) { left = true; stmts.push({ k: 'exit', c: null, label, loc: s.loc }); }
      return { k: 'blk', stmts, loc: s.loc };
    }
    if (s.k === 'blk') return { ...s, stmts: s.stmts.map((x, i) => turn(x, last && i === s.stmts.length - 1)) };
    if (s.k === 'if') return { ...s, then: turn(s.then, last), else: turn(s.else, last) };
    if (s.k === 'case') return { ...s, items: s.items.map(it => ({ ...it, body: turn(it.body, last) })), def: turn(s.def, last) };
    if (s.k === 'for' || s.k === 'forrange') return { ...s, body: turn(s.body, false) };
    return s;
  };
  const made = turn(body, true), at = { k: 'c', val: V.mk(32, 0n, 0n, true), t: INT };
  return left ? { k: 'forrange', var: `${label}turn`, varT: INT, from: at, to: at, down: false, label, body: made, loc } : made;
}

/**
 * The design with the calls that give a Z written in place, those inside them too; the same object when there is none.
 * processes(design): { procs: Set of the processes to look into, isZ(value, process), taskZ(statement, process) }, read again after each level.
 */
export function callsInPlace(design, processes) {
  let n = 0;
  // the call c (a function's, or a task's statement): { before, body, after } statements, and the function's result; null: it stays
  const write = c => {
    const f = c.fn, within = c.within ?? [], call = c.k === 'call';
    if (!f?.body || within.includes(f) || within.length > 40 || n > 4000) return null;
    if (call ? !(f.retT?.kind === 'logic' || f.retT?.kind === 'array' || f.retT?.fields) : f.params.some((q, k) => q.dir !== 'in' && !q.alias && !c.outTargets?.[k])) return null;
    if (some(f.body, x => x.fk || ['while', 'repeat', 'forever', 'delay', 'wait', 'event', 'fork'].includes(x.k))) return null;
    const label = `call${n++}_`, level = f.level ?? 0, env = {};
    for (const [l, pre] of Object.entries(c.env ?? {})) if (+l < level) env[l] = pre;
    env[level] = label;
    const loc = c.loc, own = (i, t, name) => ({ k: 'loc', i: `${label}${i}`, t, name }), set = (target, value) => ({ k: 'asg', target, value, nb: false, delay: null, loc });
    const inits = f.frameInit?.() ?? [], kinds = f.varTypes ?? [], params = new Map(f.params.map((q, k) => [q.i, k]));
    const before = f.params.flatMap((q, k) => (q.alias || !c.args[k] || q.dir === 'out' ? [] : [set(own(q.i, q.t, q.name), c.args[k])]));
    inits.forEach((v, i) => {
      const q = f.params[params.get(i)];   // (an out parameter starts as a variable does: nothing of it is kept from the last call)
      if ((q && q.dir !== 'out') || !kinds[i] || !v || v.str !== undefined || !(Array.isArray(v) || v.v !== undefined)) return;
      before.push(set(own(i, kinds[i]), { k: 'c', val: v, t: kinds[i] }));
    });
    const result = !call ? null : f.retSlot != null ? own(f.retSlot, f.retT) : own('ret', f.retT);
    if (call && f.retSlot == null && f.retT.kind === 'logic' && !f.retT.fields) before.push(set(result, { k: 'c', val: V.allX(f.retT.w, !!f.retT.s), t: f.retT }));
    const body = returned(renamed(f.body, level, env, [...within, f]), result, label, loc);
    const after = f.params.flatMap((q, k) => (q.alias || q.dir === 'in' || call ? [] : [set(c.outTargets[k], own(q.i, q.t, q.name))]));
    return { stmts: [...before, body, ...after], result };
  };
  // an assignment's value: the calls whose result it passes on, each written before it
  const valueOf = (v, z, first, sure) => {
    if (!v || !z(v)) return v;
    if (v.k === 'call') {
      // (one that assigns a signal, only where it is always called)
      if (!sure && some(v.fn?.body, x => { let T = x.k === 'asg' ? x.target : null; while (T?.base) T = T.base; return T?.k === 'sig' || T?.k === 'cat'; })) return v;
      const made = write(v);
      if (!made) return v;
      first.push(...made.stmts);
      return { ...made.result, t: v.t ?? made.result.t };
    }
    if (v.k === 'cat') return { ...v, parts: v.parts.map(x => valueOf(x, z, first, sure)) };
    if (!PATH[v.k]) return v;
    const out = { ...v };
    for (const k of PATH[v.k]) out[k] = valueOf(v[k], z, first, sure && v.k !== 'cond');
    return out;
  };
  for (let d = design; ; ) {
    const { procs: into, isZ, taskZ } = processes(d);
    let any = false;
    const procs = d.procs.map(p => {
      if (!into.has(p)) return p;
      let tasks = false;
      mapLeaves(p.body, s => { tasks ||= s.k === 'task' && taskZ(s, p); return s; });
      const body = mapLeaves(p.body, s => {
        if (s.k === 'task' && tasks) { const made = write(s); return made ? { k: 'blk', stmts: made.stmts, loc: s.loc } : s; }   // (all those of the process, or none)
        if (s.k !== 'asg') return s;
        const first = [], value = valueOf(s.value, v => isZ(v, p), first, true);
        return first.length ? { k: 'blk', stmts: [...first, { ...s, value }], loc: s.loc } : s;
      });
      if (body === p.body) return p;
      any = true;
      return { ...p, body };
    });
    if (!any) return d;
    d = { ...d, procs };
  }
}

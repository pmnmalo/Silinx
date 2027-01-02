// The output and inout arguments of a procedure's or a task's call written in place (#11893). The language copies them: in at the
// call (an inout's), out when it ends. The caller's variable stands for the argument where nobody sees the difference; where one
// would, the argument is a variable of its own, copied.
import { collectRW, walk } from './bound-walk.js';

const rootsOf = L => {
  if (L.k === 'cat') return L.parts.flatMap(rootsOf);
  let x = L;
  while (x.base) x = x.base;
  return [x];
};
// what says which element or bits of its object a target is
const placesOf = L => {
  if (L.k === 'cat') return L.parts.flatMap(placesOf);
  const out = [];
  for (let x = L; x.base; x = x.base) for (const k of ['index', 'left', 'right', 'start']) if (x[k]?.k) out.push(x[k]);
  return out;
};

/** Whether the body reads its own variable i: in a value, a condition or an index, or as another call's argument. */
function readsBack(body, i) {
  let read = false;
  const look = n => walk(n, x => {
    if (read) return false;
    if (x.k === 'loc') { if (x.up == null && x.i === i) read = true; return undefined; }
    if (x.k !== 'asg' && x.k !== 'task') return undefined;
    for (const L of x.k === 'asg' ? [x.target] : x.outTargets ?? []) if (L) placesOf(L).forEach(look);
    if (x.k === 'asg') look(x.value);
    else x.args.forEach((arg, k) => { if (arg && (x.fn?.params[k]?.dir !== 'out' || x.fn.params[k].alias)) look(arg); });
    return false;
  });
  look(body);
  return read;
}

/** The arguments of the call s, in the frame `level`, that need a variable of their own, by number, each with whether the body or another
 *  argument reaches its variable too (without one the circuit is wrong, #11899): one of another width than the
 *  variable it is given, an output one that the body reads back, one of a signal of several drivers (`wired`), one whose variable or
 *  whose element the body, or another argument, reads or writes by itself, one that says another's element. */
export function ownArguments(s, level, { wOf, wired }) {
  const outs = s.fn.params.flatMap((p, k) => (!p.alias && p.dir !== 'in' && s.outTargets?.[k] ? [{ k, p, target: s.outTargets[k] }] : []));
  if (!outs.length) return new Map();
  const key = (n, at) => (n.k === 'sig' ? n.sig : n.k === 'loc' ? `${n.up ?? at}/${n.i}` : null);
  // the signals and the enclosing frames' variables the body names, in the procedures it calls too
  const named = new Set(), seen = new Set();
  const look = f => {
    if (!f?.body || seen.has(f)) return;
    seen.add(f);
    const { reads, writes } = collectRW(f.body);
    for (const x of [...reads, ...writes]) named.add(x);
    walk(f.body, x => {
      if (x.k === 'loc' && x.up != null) named.add(key(x));
      if (x.k === 'asg' || x.k === 'task') for (const L of x.k === 'asg' ? [x.target] : x.outTargets ?? []) if (L) for (const r of rootsOf(L)) if (r.up != null) named.add(key(r));
      if (x.fn) look(x.fn);
    });
  };
  look(s.fn);
  const wide = L => (L.k === 'cat' ? L.parts.reduce((n, q) => n + wide(q), 0) : wOf(L.t ?? L.sig.t));
  const roots = outs.map(o => new Set(rootsOf(o.target).map(n => key(n, level))));
  return new Map(outs.flatMap(({ k, p, target }, j) => {
    const others = new Set(roots.flatMap((r, i) => (i === j ? [] : [...r]))), touched = x => named.has(x) || others.has(x);
    const uses = (L, hit) => { let used = false; for (const n of placesOf(L)) walk(n, x => { if ((x.k === 'sig' || x.k === 'loc') && hit(key(x, level))) used = true; }); return used; };
    if ([...roots[j]].some(touched) || uses(target, touched) || outs.some((o, i) => i !== j && uses(o.target, x => roots[j].has(x)))) return [[k, true]];
    const alone = (p.t.kind !== 'array' && wide(target) !== wOf(p.t)) || named.has(`${s.fn.level}/${p.i}`) || (p.dir === 'out' && readsBack(s.fn.body, p.i)) || [...roots[j]].some(wired);
    return alone ? [[k, false]] : [];
  }));
}

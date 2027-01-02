// A Verilog task or function that is not automatic (#11963): its arguments and variables are one set, which every call uses, two at
// once and one inside another too, and which stays as a call leaves it (IEEE 1364-2005, 10.2.3 and 10.4).
import { walk } from './bound-walk.js';

const hasAutomatic = x => !!x && typeof x === 'object' && (Array.isArray(x) ? x.some(hasAutomatic)
  : x.lifetime === 'automatic' || ['decls', 'body', 'stmts', 'then', 'else', 'items', 'def', 'branches'].some(k => hasAutomatic(x[k])));

/** Of the subprogram fn of `entry`, declared static: its variables' key, one per declaration, so per instance of its module; and mixed, that
 *  some of its variables are declared automatic. */
export function makeStatic(fn, entry) {
  fn.static = entry.static ??= Symbol(entry.decl.name);
  fn.mixed = entry.mixed ??= hasAutomatic(entry.decl);
}

/** A call's frame, { frame, done }: a new one, at its declarations' initial values, or a static subprogram's, kept by the simulator. (One with
 *  automatic variables too: its own in a call while another runs.) */
export function calleeFrame(f, ctx) {
  const st = f.static && ctx.sim?.statics;
  if (!st) return { frame: f.frameInit() };
  let s = st.get(f.static);
  if (!s) st.set(f.static, s = { frame: f.frameInit(), busy: false });
  if (!f.mixed) return s;
  if (s.busy) return { frame: f.frameInit() };
  s.busy = true;
  return { frame: s.frame, done: () => { s.busy = false; } };
}

/** Whether a static function may read a variable of its own, or return it, before the call gives it a value: what an earlier call left
 *  there, or what its call of itself does, so that none of its calls is worked out alone (fold). */
export function readsKept(fn) {
  if (!fn.static || fn.task || !fn.body) return false;
  let kept = false;
  walk(fn.body, x => { if (x.k === 'call' && x.fn === fn) kept = true; });
  const own = L => L?.k === 'loc' && L.up == null && !L.fk;
  const read = (n, set) => { if (n) walk(n, x => { if (own(x) && !set.has(x.i)) kept = true; }); };
  const both = (a, b) => (a && b ? new Set([...a].filter(i => b.has(i))) : a ?? b);   // (null: a path that does not go on)
  const returned = set => { if (fn.retSlot != null && !set.has(fn.retSlot)) kept = true; };
  const go = (s, set) => {
    if (kept || !s || !set) return set;
    switch (s.k) {
      case 'null': return set;
      case 'asg':
        read(s.value, set);
        if (own(s.target)) return new Set(set).add(s.target.i);
        read(s.target, set);
        return set;
      case 'blk': for (const x of s.stmts) set = go(x, set); return set;
      case 'if': read(s.cond ?? s.c, set); return both(go(s.then, set), go(s.else, set));
      case 'case': {
        read(s.sel, set);
        for (const it of s.items) for (const c of it.choices) read(c, set);
        return s.items.reduce((r, it) => both(r, go(it.body, set)), go(s.def, set));
      }
      case 'for': set = go(s.init, set); read(s.cond, set); { const r = go(s.body, set); if (r) go(s.step, r); } return set;
      case 'ret': read(s.value, set); if (!s.value) returned(set); return null;
      default: read(s, set); return set;
    }
  };
  const end = go(fn.body, new Set(fn.params.filter(p => p.dir !== 'out').map(p => p.i)));
  if (end) returned(end);
  return kept;
}

/** A static task or function that calls itself, directly or through another (fn, of `entry`, called while it is bound): kept for its
 *  warning (selfCallWarnings), once for each declaration, whatever its module's instances; none of a library's. */
export function sharesItself(entry, fn) {
  const { E, decl } = entry;
  if (!fn.static || fn.pending || E.library) return;
  (E.ctx.design.selfCalls ??= new Map()).set(fn, { file: E.file, decl });
}

/** The warnings of those (sharesItself) that the design calls as it runs: one that only constant expressions call is worked out by the
 *  elaboration alone, in the circuit as in the simulation. */
export function selfCallWarnings(design) {
  const { selfCalls, diags } = design;
  if (!selfCalls) return design;
  delete design.selfCalls;
  const run = new Set(), todo = design.procs.map(p => p.body);
  while (todo.length) walk(todo.pop(), x => { if (x.fn && !run.has(x.fn)) { run.add(x.fn); todo.push(x.fn.body); } });
  for (const [fn, { file, decl }] of selfCalls) {
    const line = decl.loc?.line || 1, message = `${decl.kind} '${decl.name}' calls itself and is not automatic: all its calls share its variables, so the circuit may not do as the simulation; declare it automatic`;
    if (run.has(fn) && !diags.some(d => d.message === message && d.line === line && d.file === file)) {
      diags.push({ file, line, col: decl.loc?.col || 1, severity: 'warning', message, tool: 'Silinx' });
    }
  }
  return design;
}

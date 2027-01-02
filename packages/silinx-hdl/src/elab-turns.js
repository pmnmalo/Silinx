// Silinx elaboration - VHDL: an index (or a slice's bounds) outside its vector or array, where it is reached, an error (#11614; as in ISE): a
// constant, or one made of a loop's variable in one of its turns. The simulation would stop there; the synthesis would build a circuit with
// nothing said. Looked for when the design is elaborated, from its processes, assignments and port maps into the subprograms that they call. A
// constant one that is not reached (`if W > 4 then … z(W + 3)`, W = 4) keeps the warning that its place gave (elab-expr.js, markOutside).
import { walk } from './bound-walk.js';
import { bitpos } from './interp.js';
import * as V from './values.js';

const NOT_CODE = new Set(['sig', 't', 'fn', 'val', 'loc', 'triggers', 'span']);
const VISITS = 300000;   // (the most nodes looked at in a body: past it nothing more is said)
const DEEP = 200;        // (the deepest expression whose value is worked out)

const isLoop = (n, at) => n.k === 'loc' && !n.up && at.has(n.i);
const parts = n => (n.k === 'dslice' ? [n.left, n.right] : [n.index]);
const isPart = n => !!n.outside || (n.k === 'bit' && n.chk) || (n.k === 'elem' && n.chk) || (n.k === 'dslice' && !!n.dir);

/** [least, greatest] value of an integer or of a condition (0, 1), a loop's variable its turn's (`at`); null: not known. */
function valueOf(n, at, depth = 0) {
  if (!n?.t || depth > DEEP) return null;
  if (n.k === 'c') return n.val.x || !['int', 'bool'].includes(n.t.kind) ? null : [V.toNum(n.val), V.toNum(n.val)];
  if (isLoop(n, at)) return at.get(n.i);
  const of = x => valueOf(x, at, depth + 1);
  if (n.k === 'un') {
    const a = of(n.a);
    return !a ? null : n.o === '-' ? [-a[1], -a[0]] : (n.o === '!' || n.o === '~') && n.t.kind === 'bool' ? [1 - a[1], 1 - a[0]] : null;
  }
  if (n.k === 'bin') {
    const a = of(n.a), b = of(n.b);
    if (n.t.kind === 'bool' && n.a.t.kind === 'bool') {
      const [x, y] = [a ?? [0, 1], b ?? [0, 1]];
      if (n.o === '&' || n.o === '&&') return [x[0] & y[0], x[1] & y[1]];
      if (n.o === '|' || n.o === '||') return [x[0] | y[0], x[1] | y[1]];
    }
    if (!a || !b) return subtype(n);
    const known = a[0] === a[1] && b[0] === b[1];
    switch (n.o) {
      case '+': return [a[0] + b[0], a[1] + b[1]];
      case '-': return [a[0] - b[1], a[1] - b[0]];
      case '*': { const all = [a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1]]; return [Math.min(...all), Math.max(...all)]; }
      case '/': return known && b[0] ? [Math.trunc(a[0] / b[0]), Math.trunc(a[0] / b[0])].map(x => x + 0) : null;
      case 'rem': return known && b[0] ? [a[0] % b[0] + 0, a[0] % b[0] + 0] : null;
      case 'mod': { if (!known || !b[0]) return null; const m = a[0] - b[0] * Math.floor(a[0] / b[0]); return [m, m]; }
      case '**': return known && b[0] >= 0 ? [a[0] ** b[0], a[0] ** b[0]] : null;
      case '<': return a[1] < b[0] ? [1, 1] : a[0] >= b[1] ? [0, 0] : [0, 1];
      case '<=': return a[1] <= b[0] ? [1, 1] : a[0] > b[1] ? [0, 0] : [0, 1];
      case '>': return a[0] > b[1] ? [1, 1] : a[1] <= b[0] ? [0, 0] : [0, 1];
      case '>=': return a[0] >= b[1] ? [1, 1] : a[1] < b[0] ? [0, 0] : [0, 1];
      case '==': case '!=': { const eq = known ? +(a[0] === b[0]) : a[1] < b[0] || a[0] > b[1] ? 0 : null; return eq === null ? [0, 1] : n.o === '==' ? [eq, eq] : [1 - eq, 1 - eq]; }
      default: return subtype(n);
    }
  }
  return subtype(n);
}
const subtype = n => (n.t.kind === 'bool' ? [0, 1] : n.t.kind === 'int' && n.t.rlo != null && n.t.rhi != null ? [Number(n.t.rlo), Number(n.t.rhi)] : null);

/** The message of the part n outside what it is of, its index surely such a value; null: inside, or not known. */
function outsideOf(n, at) {
  const { t } = n.base;
  if (t.unconstrained) return null;   // (a port with no bounds to take: refused for that, its indices are not known, #10263)
  if (n.outside) return n.outside;
  if (n.base.own || t.moving || t.dynamic || n.base.dyn || n.base.len || !['logic', 'array'].includes(t.kind)) return null;
  const values = parts(n).map(x => (x?.t.kind === 'int' ? valueOf(x, at) : null));
  if (!values.every(v => v && v[0] === v[1])) return null;
  const [l, r = l] = values.map(v => v[0]), size = t.kind === 'array' ? t.len : t.w;
  if (n.k === 'dslice' && (n.dir === 'downto' ? l < r : l > r)) return null;   // (a null slice: no element)
  const inside = i => { const p = t.kind === 'array' ? i - t.lo : bitpos(t, i); return p >= 0 && p < size; };
  if (inside(l) && inside(r)) return null;
  const name = `'${n.base.name || 'expression'}'`;
  return n.k === 'dslice' ? `slice out of range for ${name}` : `index ${inside(l) ? r : l} out of range for ${name}`;
}

/** The node n, a part outside its vector by constants: a warning is given here, an error if it is reached (outsideErrors). */
export function markOutside(E, n, text, loc, diag) {
  diag(E, text, loc, 'warning');
  if (E.lang !== 'vhdl') return n;
  const { file, line, col } = E.ctx.design.diags.at(-1);
  return { ...n, outside: text, loc: { file, line, col } };
}

/** The errors of a design: each index outside its vector that is reached. */
export function outsideErrors(design) {
  const entered = new Set(), known = new Map();
  // of those bound for each length of an actual, the longest's are said, where they all have such an index (which lengths it has is not known,
  // #12310): all but a null slice's, in which a loop has no turn
  const empty = fn => fn.params.some(p => p.t?.kind === 'logic' && p.t.w === 0);
  const everyOne = oneOf => { const all = [...oneOf], some = all.filter(fn => !empty(fn)); return (some.length ? some : all).every(outside); };
  const call = (fn, oneOf) => {
    if (entered.has(fn) || (oneOf && !(fn === [...oneOf][0] && everyOne(oneOf)))) return;
    entered.add(fn);
    enter(fn.body, fn.file);
  };
  // whether fn, or one it calls, has such an index
  const has = new Map();
  const outside = fn => {
    if (!has.has(fn)) {
      has.set(fn, false);
      if (fn.body && suspect(fn.body, known)) follow(fn.body, () => has.set(fn, true), (f, oneOf) => { if (oneOf ? everyOne(oneOf) : outside(f)) has.set(fn, true); });
    }
    return has.get(fn);
  };
  const enter = (body, file) => { if (suspect(body, known)) follow(body, (text, loc) => say(design, text, loc, file), call); };
  for (const p of design.procs) if (p.body && (p.lang === 'vhdl' || p.kind === 'glue')) enter(p.body, p.file);
  return design;
}
/** val, the value of the node n of a declaration: the errors of what is outside in it. */
export function valueWithin(E, n, val) {
  if (E.lang === 'vhdl' && (!E.fb || E.inProcess) && suspect(n, new Map())) follow(n, (text, loc) => say(E.ctx.design, text, loc, E.file), () => {});
  return val;
}

/** Follows the body of a process or of a subprogram: tell(text, loc) for each index outside its vector in it, in a loop's turn too, that is
 *  reached, by what the loops' variables and the constants tell; call(fn, oneOf) for each subprogram that is. Nothing is said where a variable decides
 *  it, whose value is not followed. */
function follow(body, tell, call) {
  const at = new Map(), said = new Set();
  let visits = 0, doubt = 0, lost = false;   // (doubt: in branches a variable chooses; lost: one of them may have left the loop)

  // a condition: true, false or null; `byVariable`, one that a variable decides
  const truth = c => { const v = valueOf(c, at); return v && v[0] === v[1] ? !!v[0] : null; };
  const byVariable = c => { let is = false; walk(c, x => { if (x.k === 'loc' && !isLoop(x, at)) is = true; return !is; }); return is; };

  function look(node, loc) {
    const stack = [[node, doubt]];
    while (stack.length && visits++ < VISITS) {
      const [n, d] = stack.pop();
      if (!n || typeof n !== 'object') continue;
      if (Array.isArray(n)) { for (const x of n) stack.push([x, d]); continue; }
      if (n.k === 'bin' && n.t?.kind === 'bool' && n.a.t.kind === 'bool' && ['&', '&&', '|', '||'].includes(n.o)) {   // (and, or: the right side read only where the left one does not decide)
        const a = truth(n.a);
        stack.push([n.a, d]);
        if (a === null || a === n.o.startsWith('&')) stack.push([n.b, d + (a === null && byVariable(n.a) ? 1 : 0)]);
        continue;
      }
      if (n.k === 'cond') {
        const c = truth(n.c), unsure = d + (c === null && byVariable(n.c) ? 1 : 0);
        stack.push([n.c, d]);
        if (c !== false) stack.push([n.a, unsure]);
        if (c !== true) stack.push([n.b, unsure]);
        continue;
      }
      if ((n.k === 'call' || n.k === 'task') && n.fn?.body && !d && !lost) call(n.fn, n.oneOf);
      if (isPart(n) && !d && !lost && !said.has(n)) {
        const text = outsideOf(n, at);
        if (text) { said.add(n); tell(text, n.outside ? n.loc : loc); }
      }
      for (const key in n) if (!NOT_CODE.has(key)) stack.push([n[key], d]);
    }
  }
  // a branch that a condition not known chooses
  function maybe(s, unsure, loc) {
    doubt += unsure;
    const end = run(s, loc);
    doubt -= unsure;
    if (unsure && leaves(s)) lost = true;
    return end;
  }
  /** Runs the statement s; what surely ends it: null, 'ret', or { k: 'exit' | 'next', label }. */
  function run(s, loc) {
    if (!s || visits++ > VISITS) return null;
    loc = s.loc ?? loc;
    switch (s.k) {
      case 'blk': for (const x of s.stmts) { const end = run(x, loc); if (end) return end; } return null;
      case 'if': {
        let sure = true;
        for (; s?.k === 'if'; s = s.else) {   // (a chain of them, in a loop)
          loc = s.loc ?? loc;
          look(s.c, loc);
          const c = truth(s.c);
          if (c) return run(s.then, loc);
          if (c === null) {
            const unsure = byVariable(s.c) ? 1 : 0;
            sure = false;
            maybe(s.then, unsure, loc);
            if (unsure) { maybe(s.else, unsure, loc); return null; }
          }
        }
        const end = run(s, loc);
        return sure ? end : null;
      }
      case 'case': {
        look(s.sel, loc);
        const v = valueOf(s.sel, at), known = v && v[0] === v[1], unsure = byVariable(s.sel) ? 1 : 0;
        if (known) {
          const hit = s.items.find(it => it.choices.some(ch => { const [lo, hi] = (ch.range ? [ch.range.lo, ch.range.hi] : [ch, ch]).map(x => valueOf(x, at)); return lo && hi && v[0] >= Math.min(lo[0], hi[0]) && v[0] <= Math.max(lo[1], hi[1]); }));
          return run(hit ? hit.body : s.def, loc);
        }
        for (const b of [...s.items.map(it => it.body), s.def]) maybe(b, unsure, loc);
        return null;
      }
      case 'exit': case 'next': {
        if (s.c) look(s.c, loc);
        const c = s.c ? truth(s.c) : true;
        if (c) return { k: s.k, label: s.label };
        if (c === null && byVariable(s.c)) lost = true;
        return null;
      }
      case 'ret': look(s.value, loc); return 'ret';
      case 'forrange': return loop(s, loc);
      case 'while': case 'forever': case 'repeat': { look([s.cond, s.count], loc); const was = lost; maybe(s.body, 1, loc); lost ||= was; return null; }
      default: look(s, loc); return null;
    }
  }
  function loop(s, loc) {
    look([s.from, s.to], loc);
    const [from, to] = [valueOf(s.from, at), valueOf(s.to, at)];
    if (!from || !to || from[0] !== from[1] || to[0] !== to[1]) { maybe(s.body, 1, loc); return null; }
    const was = lost;
    let end = null;
    for (let i = from[0]; !end && (s.down ? i >= to[0] : i <= to[0]) && visits < VISITS; i += s.down ? -1 : 1) {
      at.set(s.var, [i, i]);
      end = run(s.body, loc);
      if (end && end !== 'ret' && (!end.label || end.label === s.label)) { if (end.k === 'exit') break; end = null; }
    }
    at.delete(s.var);
    // (an exit of this loop ends with it; a return, or one of a loop around it, does not)
    if (!containsLeave(s.body, s.label)) lost = was;
    return end && end !== 'ret' && (!end.label || end.label === s.label) ? null : end;
  }
  run(body, body.loc);
}

const leaves = s => { let is = false; walk(s, x => { if (x.k === 'exit' || x.k === 'next' || x.k === 'ret') is = true; return !is; }); return is; };
const containsLeave = (s, label) => { let is = false; walk(s, x => { if (x.k === 'ret' || ((x.k === 'exit' || x.k === 'next') && x.label && x.label !== label)) is = true; return !is; }); return is; };

// Whether some index in the body, or in a subprogram that it calls at any depth, may be outside: what is followed statement by statement (most
// bodies have none). known: what each subprogram's own body has
function suspect(body, known) {
  const seen = new Set(), stack = [doubtsOf(body)];
  while (stack.length) {
    const { own, calls } = stack.pop();
    if (own) return true;
    for (const fn of calls) {
      if (seen.has(fn)) continue;
      seen.add(fn);
      if (!known.has(fn)) known.set(fn, doubtsOf(fn.body));
      stack.push(known.get(fn));
    }
  }
  return false;
}
// { own: whether an index of the body itself may be outside, one of constants, or one in a loop by its variables' ranges alone, calls }
function doubtsOf(body) {
  const calls = new Set();
  return { own: ownDoubt(body, calls), calls };
}
function ownDoubt(body, calls) {
  const loops = [], none = new Map();
  let is = false;
  walk(body, x => {
    if (x.k === 'forrange') loops.push(x);
    if (isPart(x) && outsideOf(x, none)) is = true;
    if ((x.k === 'call' || x.k === 'task') && x.fn?.body) calls.add(x.fn);
    return !is;
  });
  if (is) return true;
  if (!loops.length) return false;
  const at = new Map();
  for (const s of loops) { const [a, b] = [valueOf(s.from, at), valueOf(s.to, at)]; if (a && b) at.set(s.var, [Math.min(a[0], b[0]), Math.max(a[1], b[1])]); }
  let found = false;
  walk(loops, n => {
    if (found || !isPart(n)) return !found;
    const { t } = n.base, size = t.kind === 'array' ? t.len : t.w;
    let ofLoop = false;
    walk(parts(n), x => { if (isLoop(x, at)) ofLoop = true; });
    if (ofLoop) found = parts(n).some(x => { const v = valueOf(x, at); return !v || v.some(i => { const p = t.kind === 'array' ? i - t.lo : bitpos(t, i); return !(p >= 0 && p < size); }); });
    return !found;
  });
  return found;
}

// (once a line, whatever the instances and the calls: the warning of its place, made an error)
function say(design, text, loc, file) {
  const line = loc?.line || 1, own = loc?.file || file, is = d => d.message === text && d.line === line && d.file === own;
  const given = design.diags.find(is);
  for (let i = design.diags.length - 1; i >= 0 && given; i--) if (design.diags[i] !== given && is(design.diags[i])) design.diags.splice(i, 1);
  if (given) given.severity = 'error'; else design.diags.push({ file: own, line, col: loc?.col || 1, severity: 'error', message: text });
}

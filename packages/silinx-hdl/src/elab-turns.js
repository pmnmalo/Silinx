// Silinx elaboration - VHDL: an index (or a slice's bounds) made of a loop's variable, outside its vector or array in a turn that is reached
// (#11614). The simulation stops there; the synthesis unrolls the loop and would build a circuit with nothing said. It warns, as for an
// index that is a constant.
import { walk } from './bound-walk.js';
import { bitpos } from './interp.js';
import * as V from './values.js';

const NOT_CODE = new Set(['sig', 't', 'fn', 'val', 'loc', 'triggers', 'span']);
const VISITS = 300000;   // (the most nodes looked at in a body: past it nothing more is said)
const DEEP = 200;        // (the deepest expression whose value is worked out)

const isLoop = (n, at) => n.k === 'loc' && !n.up && at.has(n.i);
const parts = n => (n.k === 'dslice' ? [n.left, n.right] : [n.index]);
const isPart = n => (n.k === 'bit' && n.chk) || (n.k === 'elem' && n.chk) || (n.k === 'dslice' && !!n.dir);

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

/** Warns of each index of the body of a process or of a subprogram, in a loop, that is outside its vector in a turn: one that is reached, by
 *  what the loops' variables and the constants tell. Nothing is said where a variable decides it, whose value is not followed. diag: elaborate.js's. */
export function checkTurns(E, body, diag) {
  if (E.lang !== 'vhdl' || !suspect(body)) return;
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
      if (isPart(n) && !d && !lost && !said.has(n)) {
        const text = outsideOf(n, at);
        if (text) { said.add(n); warn(E, text, loc, diag); }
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

// Whether some index in a loop, by its variables' ranges alone, may be outside: what is run turn by turn (most bodies have none)
function suspect(body) {
  const loops = [];
  walk(body, x => { if (x.k === 'forrange') loops.push(x); });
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

// (once a line, whatever the instances and the calls)
function warn(E, text, loc, diag) {
  const at = loc?.line ? loc : E.at || loc, file = at?.file || E.file;
  if (!E.ctx.design.diags.some(d => d.message === text && d.line === (at?.line || 1) && d.file === file)) diag(E, text, at, 'warning');
}

// Silinx - the initial blocks of a Verilog module written in VHDL (#10243, core/translate-to-vhdl.js): the values they give
// at the start, worked out here, are those of the signals' declarations. A process of their own would be a second driver
// of a signal that another one assigns, whose value would be neither's (X). What is left (delays, a test bench's
// stimuli) stays a process; a signal it shares with another block is refused, with its line.
// Isomorphic ES module.
import { Untranslatable, at, atLine, cannot, intOf, walk, targetName } from './translate-util.js';
import { contextOf, exprH, ownType, toType, valueAt } from './translate-vhdl-expr.js';

const stmtsOf = x => (!x ? [] : x.kind === 'block' ? x.stmts : [x]);
const MOST = 65536; // (a loop's turns and a memory's elements worked out)
class NotConstant extends Error {}
const no = () => { throw new NotConstant(); };

// an expression with the loops' variables as their values
function withValues(cx, e, vars) {
  if (!e || typeof e !== 'object') return e;
  if (Array.isArray(e)) return e.map(x => withValues(cx, x, vars));
  if (e.op === 'ref' && vars.has(e.name)) return { op: 'int', value: String(vars.get(e.name)) };
  let same = true;
  const out = {};
  for (const [k, v] of Object.entries(e)) { out[k] = k === 'loc' ? v : withValues(cx, v, vars); if (out[k] !== v) same = false; }
  return same ? e : out;
}
// (made of literals, parameters and an enclosing generate's variable only: a declaration's value may be it)
function constant(cx, e, vars) {
  const v = withValues(cx, e, vars);
  walk(v, n => {
    if (n.op === 'ref' && !['const', 'param', 'loop'].includes(cx.type(n.name)?.kind)) no();
    if (n.op === 'cond' || n.op === 'call' && n.name !== '$signed' && n.name !== '$unsigned') no();
  });
  return v;
}
/** A loop's or an index's integer. */
function number(cx, e, vars) {
  const v = constant(cx, e, vars), n = intOf(v);
  if (n != null) return n;
  if (v.op === 'ref') return cx.type(v.name)?.v ?? no();
  if (v.op !== 'binary') return no();
  const a = number(cx, v.a, vars), b = number(cx, v.b, vars);
  switch (v.o) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '%': return b ? a % b : no();
    case '<': return +(a < b);
    case '<=': return +(a <= b);
    case '>': return +(a > b);
    case '>=': return +(a >= b);
    case '==': return +(a === b);
    case '!=': return +(a !== b);
  }
  return no();
}
/** A constant's bits at the width of T, the first the most significant (null: not worked out). */
function bitsAt(cx, e, T) {
  if (T.w == null) return null;
  if (e.op === 'lit' && e.bits.length === T.w) return e.bits.replace(/\?/g, 'z');
  const k = contextOf(ownType(cx, e), T.w), v = k.w == null ? null : valueAt(exprH(cx, e, k.w, k), k);
  return v == null ? null : BigInt.asUintN(T.w, v).toString(2).padStart(T.w, '0');
}

/** A statement run on values: Map(name -> { e: an expression } or { elems: Map(index -> expression) }). */
function run(cx, s, values, vars, turns) {
  atLine(s);
  switch (s.kind) {
    case 'null': return;
    case 'block': if (s.decls?.length) no(); for (const x of s.stmts) run(cx, x, values, vars, turns); return;
    case 'if': for (const x of stmtsOf(number(cx, s.cond, vars) ? s.then : s.else)) run(cx, x, values, vars, turns); return;
    case 'for': {
      const v = s.init?.target?.op === 'ref' && s.step?.kind === 'assign' && s.step.target?.name === s.init.target.name ? s.init.target.name : no();
      const own = new Map(vars).set(v, number(cx, s.init.value, vars));
      for (; number(cx, s.cond, own); own.set(v, number(cx, s.step.value, own))) {
        if (++turns.n > MOST) no();
        for (const x of stmtsOf(s.body)) run(cx, x, values, own, turns);
      }
      if (cx.type(v)?.kind === 'signal') values.set(v, { e: { op: 'int', value: String(own.get(v)) } });
      return;
    }
    case 'assign': return s.delay ? no() : assign(cx, s.target, s.value, values, vars);
  }
  no();
}
function assign(cx, t, value, values, vars) {
  const name = targetName(t), T = cx.type(name) ?? no(), given = constant(cx, value, vars);
  // (a comparison: its bit)
  const e = given.op === 'binary' && /^([<>]=?|[!=]=)$/.test(given.o) ? { op: 'int', value: String(number(cx, given, vars)) } : given;
  if (!['signal', 'port'].includes(T.kind) || cx.scope && !cx.scope.has(name)) no();
  if (t.op === 'ref') { if (T.t === 'array') no(); toType(exprH(cx, e, T.w ?? null), T); values.set(name, { e }); return; }
  if (t.base?.op !== 'ref') no();
  if (T.t === 'array') { // (an element of a memory)
    if (t.op !== 'index') no();
    const i = number(cx, t.index, vars), l = intOf(T.range.left) ?? no(), r = intOf(T.range.right) ?? no();
    if (i < Math.min(l, r) || i > Math.max(l, r)) return;
    const c = toType(exprH(cx, e, T.elem.w ?? null), T.elem).c;
    if (!values.has(name)) values.set(name, { elems: new Map() });
    values.get(name).elems.set(i, c);
    return;
  }
  // (a bit or a part of a vector: into the bits it has)
  if (T.w == null || !T.range) no();
  const left = intOf(T.range.left), last = T.asc ? intOf(T.range.right) : left, first = i => (T.asc ? i - left : last - i);
  let from, to;
  if (t.op === 'index') from = to = first(number(cx, t.index, vars));
  else if (t.op === 'slice') [from, to] = [first(number(cx, t.left, vars)), first(number(cx, t.right, vars))];
  else no();
  if (from < 0 || to >= T.w || to < from) no();
  const old = values.get(name)?.e ?? cx.initial.get(name) ?? declared(cx, name), was = old ? bitsAt(cx, old, T) ?? no() : 'x'.repeat(T.w);
  const bits = bitsAt(cx, e, { w: to - from + 1 }) ?? no();
  values.set(name, { e: { op: 'lit', bits: was.slice(0, from) + bits + was.slice(to + 1), signed: T.t === 'sgn' } });
}
const declared = (cx, n) => (cx.mod.decls || []).find(d => d.name === n)?.init ?? (cx.mod.ports || []).find(p => p.name === n)?.default;

// the statement's values, or null when it is not one worked out here
function valuesOf(cx, s, values) {
  const line = at.line, next = new Map([...values].map(([n, v]) => [n, v.elems ? { elems: new Map(v.elems) } : v]));
  try { run(cx, s, next, new Map(), { n: 0 }); return next; } catch (e) {
    if (e instanceof NotConstant || e instanceof Untranslatable) return null;
    throw e;
  } finally { at.line = line; }
}
// the names an item gives a value (an instance: all it is connected to that may be an output)
function drivenBy(cx, it) {
  const out = new Set();
  walk(it, n => {
    if (n.kind === 'assign') { const t = targetName(n.target); if (t) out.add(t); }
    if (n.kind === 'instance') {
      const m = cx.modules.find(x => x.name === n.module);
      (n.conns || []).forEach((c, i) => {
        const port = c.port ? m?.ports.find(p => p.name === c.port) : m?.ports[i], t = c.expr && targetName(c.expr);
        if (t && port && port.dir !== 'in') out.add(t);
      });
    }
  });
  return out;
}
const keep = (cx, values) => { for (const [n, v] of values) cx.initial.set(n, v.e ?? v); };

/**
 * The initial blocks among a module's items (copies: they are changed), or a generate's (local: the names it declares, whose
 * values alone its declarations give): cx.initial, Map(name -> an expression, or { elems } of a memory), the values the
 * signals are declared with. A block given wholly by them is folded (it.folded); of another, the first statements that
 * give a signal another item drives.
 */
export function foldInitials(cx, items, local = null) {
  const blocks = items.filter(it => it.kind === 'process' && it.initial);
  if (!blocks.length) return;
  cx.scope = local;
  for (const it of blocks) {
    let values = new Map();
    for (const s of it.body) { values = valuesOf(cx, s, values); if (!values) break; }
    if (values) { keep(cx, values); it.folded = true; }
  }
  for (const it of blocks) if (!it.folded) startOf(cx, it, items, local);
  cx.scope = null;
}
function startOf(cx, it, items, local) {
  // (of a generate's: the module's other items too, all but the one it is in)
  const inside = x => { let r = false; walk(x, n => { if (n.loc && n.loc === it.loc) r = true; }); return r; };
  const all = [...items.filter(x => x !== it), ...(local ? (cx.mod.items || []).filter(x => !inside(x)) : [])];
  const others = new Set(all.filter(x => !x.folded).flatMap(x => [...drivenBy(cx, x)]));
  const rest = [];
  let start = true;
  for (const s of it.body.flatMap(stmtsOf)) {
    const own = [...drivenBy(cx, s)].filter(n => !cx.loops.has(n)), shared = own.filter(n => others.has(n));
    const values = start && shared.length && shared.length === own.length ? valuesOf(cx, s, new Map()) : null;
    if (values) { keep(cx, values); continue; }
    if (shared.length) cannot(`'${shared[0]}', given a value by an initial block (other than a constant at its start) and by another block,`, s);
    if (!['assign', 'null'].includes(s.kind) || s.delay) start = false;
    rest.push(s);
  }
  it.body = rest;
}

/** A memory's initial value, an aggregate, eight elements a line. */
export function memoryValue(T, { elems }) {
  const n = Math.abs(intOf(T.range.left) - intOf(T.range.right)) + 1, count = new Map();
  for (const c of elems.values()) count.set(c, (count.get(c) ?? 0) + 1);
  // (the most frequent one the others'; no value for those not given: X)
  const [most, times] = [...count].reduce((a, b) => (b[1] > a[1] ? b : a));
  const rest = elems.size < n ? { sl: "'X'", int: '0' }[T.elem.t] ?? "(others => 'X')" : times > 1 ? most : null;
  const items = [...elems].filter(([, c]) => c !== rest).sort((a, b) => a[0] - b[0]).map(([i, c]) => `${i} => ${c}`);
  if (rest != null) items.push(`others => ${rest}`);
  const lines = [];
  for (let i = 0; i < items.length; i += 8) lines.push(items.slice(i, i + 8).join(', '));
  return `(${lines.join(',\n        ')})`;
}

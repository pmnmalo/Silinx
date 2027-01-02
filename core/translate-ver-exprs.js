// Silinx - the types and the expressions of a VHDL unit in its Verilog (core/translate-to-verilog.js, out of it as they were: #11675): how a name is
// written, a type resolved ({ k: 'bit' | 'bool' | 'vec' | 'int' | 'enum' | 'array' | 'real' | 'time' | 'str', … }), declared, its width; and what is
// read, operators, conversions, aggregates, attributes, each as { c: its text, p: its precedence, w: its width, … }. Isomorphic ES module.
import { atLine, cannot, intOf, intRangeBits, reservedInVerilog, targetName } from './translate-util.js';
import { walkItems } from './util.js';
import { absOf, alone, ATOM, binaryOf, bits, byInteger, condOf, convertOf, cutInteger, factorOf, givenTo, intLeaf, leaf, modOf, PREC, readAs, resizeOf, selfOf, signed, signedMore, sizedOf, UNARY, unaryOf, wrap } from './translate-verilog-width.js';
import { arrayCompare } from './translate-ver-arrays.js';
import { matchingV, plainCompare } from './translate-ver-match.js';
import { boundsOf } from './translate-bounds.js';

// ------------------------------------------------------------------ names and types
export const BUILTIN_TYPES = { natural: { k: 'int', bits: null, nn: true }, positive: { k: 'int', bits: null, nn: true, min: 1 }, integer: { k: 'int', bits: null },
  std_logic: { k: 'bit' }, std_ulogic: { k: 'bit' }, bit: { k: 'bit', two: true }, boolean: { k: 'bool' }, real: { k: 'real' }, time: { k: 'time' },
  string: { k: 'str' } };
// a signal's type, before the declarations are written: the types they declare are read first
export function typeBefore(cx) {
  let read = false;
  return t => {
    const types = decls => { for (const d of decls || []) if (d.kind === 'type' || d.kind === 'subtype') { atLine(d); cx.types.set(d.name, resolveType(cx, d.type)); } };
    if (!read) { read = true; types(cx.mod.decls); walkItems(cx.mod.items, it => { if (it.kind !== 'process') types(it.decls); }); }
    return resolveType(cx, t);
  };
}
export function outName(cx, n) {
  const s = cx.spell(n);
  if (!reservedInVerilog(s)) return s;
  if (!cx.renamed.some(([a]) => a === s)) cx.renamed.push([s, `${s}_`]);
  return `${s}_`;
}
export function declare(cx, name, kind, type, more = {}) { cx.names.set(name, { kind, type, ...more }); }

export function resolveType(cx, t) {
  if (!t) return { k: 'bit' };
  switch (t.kind) {
    case 'logic': return t.range ? { k: 'vec', range: t.range, signed: !!t.signed, num: !t.mark || /^(un)?signed$/.test(t.mark), two: t.mark === 'bit_vector' }
      : t.unconstrained ? { k: 'vec', range: null, signed: !!t.signed } : { k: 'bit', two: !!t.bit };
    case 'integer': return { k: 'int', bits: t.range ? intRangeBits(t.range) : null, range: t.range };
    case 'boolean': return { k: 'bool' };
    case 'real': return { k: 'real' };
    case 'time': return { k: 'time' };
    case 'string': return { k: 'str' };
    case 'enum': return enumType(t.values);
    case 'array': {
      const elem = resolveType(cx, t.elem);
      if (elem.k === 'array') cannot('an array of arrays', t);
      return { k: 'array', range: t.range, elem };
    }
    case 'named': {
      const n = String(t.name).toLowerCase();
      // (an unconstrained array given its range: cases_t(0 to 11))
      if (cx.types.has(n)) return t.range && cx.types.get(n).k === 'array' ? { ...cx.types.get(n), range: t.range } : cx.types.get(n);
      if (BUILTIN_TYPES[n]) return BUILTIN_TYPES[n];
      return cannot(`the type '${t.name}' (not declared in this unit)`, t);
    }
    case 'record': return cannot('a record type', t);
  }
  return cannot(`a type of kind '${t.kind}'`, t);
}
function enumType(values) {
  const w = Math.max(1, Math.ceil(Math.log2(values.length)));
  return { k: 'enum', values, w };
}
export const rangeV = (cx, r) => `[${exprV(cx, r.left).c}:${exprV(cx, r.right).c}]`;
// a type's Verilog declaration: its keyword ('reg', 'wire', 'integer'…), what goes before the name ('signed [7:0]')
// and after it (a memory's ' [0:15]')
export function typeDecl(cx, R, reg) {
  const kw = reg ? 'reg' : 'wire';
  switch (R.k) {
    case 'bit': case 'bool': return { kw, pre: '' };
    case 'vec': return R.range ? { kw, pre: `${R.signed ? 'signed ' : ''}${rangeV(cx, R.range)}` } : cannot('an unconstrained vector here');
    case 'int': return R.bits ? { kw, pre: `${R.bits.signed ? 'signed ' : ''}[${R.bits.w - 1}:0]` } : reg ? { kw: 'integer', pre: '' } : { kw, pre: 'signed [31:0]' };
    case 'enum': return { kw, pre: `[${R.w - 1}:0]` };
    case 'array': { const e = typeDecl(cx, R.elem, reg); return { ...e, post: ` ${rangeV(cx, R.range)}` }; }
    case 'real': return { kw: 'real', pre: '' };
    case 'time': return { kw: 'time', pre: '' };
  }
  return cannot(`a signal or a variable of type ${{ str: 'string' }[R.k] || R.k}`);
}
export const declText = (d, name) => `${d.kw}${d.pre ? ` ${d.pre}` : ''} ${name}${d.post || ''}`;
/** A type's width as Verilog text ('8', 'N', '(A)-(B)+1') and as a number when constant (else null). */
export function widthOf(cx, R) {
  if (!R) return null;
  if (R.k === 'bit' || R.k === 'bool') return { c: '1', n: 1 };
  if (R.k === 'enum') return { c: String(R.w), n: R.w };
  if (R.k === 'int') return R.bits ? { c: String(R.bits.w), n: R.bits.w } : { c: '32', n: 32 };
  if (R.k !== 'vec' || !R.range) return null;
  const { left, right } = R.range;
  const l = intOf(left), r = intOf(right);
  if (l != null && r != null) return { c: String(Math.abs(l - r) + 1), n: Math.abs(l - r) + 1 };
  const hi = R.range.dir === 'to' ? right : left, lo = R.range.dir === 'to' ? left : right;
  if (intOf(lo) === 0 && hi.op === 'binary' && hi.o === '-' && intOf(hi.b) === 1) return { c: exprV(cx, hi.a).c, n: null };
  return { c: `(${exprV(cx, hi).c})-(${exprV(cx, lo).c})+1`, n: null };
}
// ------------------------------------------------------------------ expressions
export const typeOfTarget = typeOfExpr;
export function typeOfExpr(cx, e) {
  if (!e) return null;
  if (e.op === 'ref') return cx.names.get(e.name)?.type || null;
  if (e.op === 'apply' || e.op === 'index') {
    const R = cx.names.get(e.op === 'apply' ? e.name : targetName(e.base))?.type;
    return R?.k === 'array' ? R.elem : R?.k === 'vec' ? { k: 'bit' } : (cx.funcs.has(e.name) && cx.funcs.get(funcOf(cx, e))) || null;
  }
  if (e.op === 'slice') { const R = typeOfExpr(cx, e.base); return { k: 'vec', range: { left: e.left, right: e.right, dir: e.dir }, signed: R?.signed, num: R?.num }; }
  return null;
}
/** An expression's width when it is constant (a literal, a slice, a concatenation, a resize…), else null. */
export function widthOfExpr(cx, e) {
  switch (e?.op) {
    case 'lit': return e.scalar ? 1 : e.bits.length;
    case 'ref': case 'index': return widthOf(cx, typeOfExpr(cx, e))?.n ?? null;
    case 'apply': {
      if (/^(resize|to_unsigned|to_signed|conv_std_logic_vector)$/.test(e.name)) return intOf(e.args[1]);
      if (CONV_SAME.has(e.name) || e.name === 'signed') return widthOfExpr(cx, e.args[0]);
      return widthOf(cx, typeOfExpr(cx, e))?.n ?? null;
    }
    case 'slice': {
      const l = intOf(e.left), r = intOf(e.right);
      if (l != null && r != null) return Math.abs(l - r) + 1;
      // (x + k downto x)
      const [hi, lo] = e.dir === 'to' ? [e.right, e.left] : [e.left, e.right];
      return hi.op === 'binary' && hi.o === '+' && JSON.stringify(hi.a) === JSON.stringify(lo) && intOf(hi.b) != null ? intOf(hi.b) + 1 : null;
    }
    case 'concat': { const w = e.parts.map(x => widthOfExpr(cx, x)); return w.includes(null) ? null : w.reduce((a, b) => a + b, 0); }
    case 'binary': {
      const a = widthOfExpr(cx, e.a), b = widthOfExpr(cx, e.b);
      if (e.o === '*') return a != null && b != null ? a + b : null;
      return a != null && b != null ? Math.max(a, b) : a ?? b;
    }
    case 'cond': return widthOfExpr(cx, e.then);
    case 'qualified': return widthOfExpr(cx, e.expr);
    case 'aggregate': {
      // (named choices with no others, #5853: their span; positional ones: their count, of single bits)
      if (e.items.every(i => !i.choices)) return e.items.every(i => widthOfExpr(cx, i.value) === 1) ? e.items.length : null;
      if (e.items.some(i => !i.choices || i.choices.includes('others'))) return null;
      const ends = e.items.flatMap(i => i.choices.flatMap(c => (c.range ? [intOf(c.range.left), intOf(c.range.right)] : [intOf(c)])));
      return ends.includes(null) ? null : Math.max(...ends) - Math.min(...ends) + 1;
    }
  }
  return null;
}
export function rangeOfExpr(cx, e, s) {
  const R = typeOfExpr(cx, e);
  if (R?.k === 'vec' && R.range) return R.range;
  if (R?.k === 'array') return R.range;
  return cannot("a 'range of something other than a vector or an array", s);
}
const bitsLit = bits => {
  if (/^[01]+$/.test(bits) && bits.length >= 8 && bits.length % 4 === 0) return `${bits.length}'h${BigInt(`0b${bits}`).toString(16).toUpperCase().padStart(bits.length / 4, '0')}`;
  return `${bits.length}'b${bits}`;
};
const CONV_SAME = new Set(['std_logic_vector', 'unsigned', 'std_ulogic_vector', 'to_stdlogicvector', 'conv_unsigned', 'to_integer', 'conv_integer', 'std_logic', 'std_ulogic', 'to_stdulogic', 'to_bit', 'to_bitvector']);

/** An expression in Verilog: { c: its text, p: its precedence, t: its kind (bool, bit, vec, int, enum, time…) }.
 *  want: the type it is assigned to (an aggregate's width, a sized literal's). */
export function exprV(cx, e, want = null) {
  switch (e?.op) {
    case 'int': return intLeaf({ c: e.value, p: ATOM, t: 'int' }, { nn: true });
    case 'real': return { c: String(e.value), p: ATOM, t: 'real' };
    case 'str': return { c: JSON.stringify(e.value), p: ATOM, t: 'str' };
    case 'phys': return { c: timeV(cx, e), p: ATOM, t: 'time' };
    case 'lit': return e.scalar ? leaf({ c: `1'b${e.bits}`, p: ATOM, t: 'bit' }, bits(1), false) : leaf({ c: bitsLit(e.bits), p: ATOM, t: 'vec' }, bits(e.bits.length), null);
    case 'ref': {
      const n = cx.names.get(e.name);
      if (!n) {
        if (e.name === 'true' || e.name === 'false') return { c: e.name === 'true' ? "1'b1" : "1'b0", p: ATOM, t: 'bool' };
        return cannot(`the name '${cx.spell(e.name)}' (not declared in this unit: a package's?)`, e);
      }
      // (bits: a variable's or a loop's integer, whose low bits a part-select gives; not a genvar)
      return typed(cx, { c: n.as || outName(cx, e.name), p: ATOM, t: n.type?.k || 'int', bits: n.type?.k === 'int' && /^(var|loop)$/.test(n.kind) && !cx.genvars.has(e.name) }, n.type);
    }
    case 'apply': return applyV(cx, e, want);
    case 'index': { const base = named(cx, e.base); if (!base) return partV(cx, e, e.index, e.index); const b = exprV(cx, base); return typed(cx, { c: `${wrap(b, ATOM)}[${selfV(cx, e.index)}]`, p: ATOM, t: 'bit' }, { k: 'bit' }); }
    case 'slice': {
      const base = named(cx, e.base);
      if (!base) return partV(cx, e, e.left, e.right);
      const b = { ...exprV(cx, base), s: exprV(cx, e.base).s };
      // (bounds that move, of a constant width: an indexed part-select, x[lo +: w])
      const w = intOf(e.left) == null && intOf(e.right) == null ? widthOfExpr(cx, e) : null;
      // (a slice is unsigned in Verilog, a signed vector's too)
      const s = b.w ? b.s : false;
      if (w != null) return leaf({ c: `${wrap(b, ATOM)}[${selfV(cx, e.dir === 'to' ? e.left : e.right)} +: ${w}]`, p: ATOM, t: 'vec' }, bits(w), s, { S: false });
      return leaf({ c: `${wrap(b, ATOM)}[${exprV(cx, e.left).c}:${exprV(cx, e.right).c}]`, p: ATOM, t: 'vec' }, widthOf(cx, { k: 'vec', range: e }), s, { S: false });
    }
    case 'concat': {
      const parts = e.parts.map(x => sized(cx, x)), n = parts.reduce((a, r) => (a == null || r.w?.n == null ? null : a + r.w.n), 0);
      const w = n != null ? bits(n) : parts.every(r => r.w?.c) ? { n: null, c: parts.map(r => r.w.c).join('+') } : null;
      return leaf({ c: `{${parts.map(r => r.c).join(', ')}}`, p: ATOM, t: 'vec' }, w, null);
    }
    case 'aggregate': {
      const r = aggregateV(cx, e, want), n = widthOfExpr(cx, e);
      return leaf(r, want && want.k === 'vec' ? widthOf(cx, want) : n == null ? null : bits(n), null, r.c === '0' ? { V: bits(32), S: true } : {});
    }
    case 'cond': {
      // (a chain x when c0 else y when c1 else …, each else another, as deep as it is long: in a loop, #3375)
      const chain = [];
      let x = e;
      for (; x.op === 'cond'; x = x.else) chain.push([exprV(cx, x.cond), exprV(cx, x.then, want)]);
      let b = exprV(cx, x, want);
      for (let i = chain.length - 1; i >= 0; i--) { const [c, a] = chain[i]; b = condOf(c, a, b); }
      return b;
    }
    case 'unary': return unaryV(cx, e);
    case 'binary': return binaryV(cx, e);
    case 'attr': return attrV(cx, e);
    case 'qualified': {
      // (signed'(0 => x): its bits signed, a 1-bit one -1 or 0, #5853)
      // (named choices of an unconstrained vector: their own range, not the target's, as the elaborator's ownVector, #9777)
      const mark = String(e.type).toLowerCase(), s = mark === 'signed';
      const own = /^(un)?signed$|^(std_u?logic|bit)_vector$/.test(mark) && e.expr.op === 'aggregate' && e.expr.items.every(i => i.choices && !i.choices.includes('others'));
      const r = exprV(cx, e.expr, own ? null : want);
      return s && e.expr.op === 'aggregate' ? leaf({ c: `$signed(${r.c})`, p: ATOM, t: 'vec' }, r.w, true) : r.int ? r : readAs(r, s);
    }
    case 'field': return cannot('a record field', e);
  }
  return cannot(`an expression of kind '${e?.op}'`, e);
}
// a name's, an element's or a function's result: the width and the sign of its type
export function typed(cx, r, R) {
  if (R?.k === 'int') return intLeaf(r, R.bits ? { w: bits(R.bits.w), V: bits(R.bits.w), s: R.bits.signed, S: !!R.bits.signed, nn: !R.bits.signed } : { nn: !!R.nn, min: R.min ?? null });
  return leaf(r, R && /^(bit|bool|vec|enum)$/.test(R.k) ? widthOf(cx, R) : null, R?.k === 'vec' && !!R.signed);
}
// an expression's Verilog given to a target of the type R (#9688); where it is evaluated on its own (an index)
export const givenV = (cx, e, R) => givenTo(exprV(cx, e, R), R && /^(bit|bool|vec|enum|int)$/.test(R.k) ? widthOf(cx, R) : null, R?.k === 'int').c;
export const selfV = (cx, e) => selfOf(exprV(cx, e)).c;
// a loop's last value, compared with its integer: signed, as it is
export const boundV = (cx, e) => { const r = selfOf(exprV(cx, e)); return (r.w && !r.nn ? signed(r) : r).c; };
export const notNegative = (cx, ...es) => es.every(e => exprV(cx, e).nn);
// a part of a concatenation, at its VHDL width
function sized(cx, x) {
  const r = exprV(cx, x);
  if (r.w && (r.w.n != null || x.op === 'binary')) return sizedOf(r);
  return !r.w && x.op === 'binary' && /^([-+*/]|mod|rem|sll|srl)$/.test(x.o) ? cannot('an operation in a concatenation, of a width not known', x) : r;
}
// what a slice or an element is taken of, where Verilog has a part-select of it: a name or an array's element, a conversion keeping its
// indexes and a slice too; null for any other expression (#11720)
const KEEP = new Set(['std_logic_vector', 'std_ulogic_vector', 'unsigned', 'signed', 'to_stdlogicvector']);
function named(cx, e) {
  if (e.op === 'slice') return named(cx, e.base);
  if (e.op === 'apply' && !cx.names.has(e.name) && KEEP.has(e.name) && e.args.length === 1) return named(cx, e.args[0]);
  return e.op === 'ref' || (e.op === 'apply' && cx.names.has(e.name)) ? e : null;
}
// the elements left to right of an expression that Verilog has no part-select of, a function's result: it is shifted, and its low bits are cut (#11720)
function partV(cx, e, left, right) {
  const x = exprV(cx, e.base), at = boundsOf(e.base, null, { typeOf: y => typeOfExpr(cx, y), widthOf: y => widthOfExpr(cx, y) ?? (y === e.base ? x.w?.n : null) }), n = e.op === 'index' ? 1 : widthOfExpr(cx, e);
  if (x.w?.n == null || !at || n == null) return cannot(`${e.op === 'index' ? 'an element' : 'a slice'} of an expression, of a width or bounds not known,`, e);
  const int = v => ({ op: 'int', value: String(v) }), minus = (a, b) => ({ op: 'binary', o: '-', a, b });
  const low = at.dir === 'to' ? minus(int(at.right), right) : at.right === 0 ? right : minus(right, int(at.right)), k = intOf(low);
  const all = readAs(sizedOf(x), false), cut = resizeOf(k === 0 ? all : binaryOf('>>', all, exprV(cx, k == null ? low : int(k)), 'vec'), bits(n), false);
  return e.op === 'index' ? leaf({ c: cut.c, p: cut.p, t: 'bit' }, bits(1), false, { S: cut.S }) : leaf({ c: cut.c, p: cut.p, t: 'vec' }, bits(n), x.s, { S: cut.S });
}
function applyV(cx, e, want) {
  const n = cx.names.get(e.name);
  const args = e.args || [];
  if (n && n.kind !== 'enumlit') {
    if (args.length !== 1) cannot(`'${cx.spell(e.name)}' with ${args.length} indices`, e);
    const R = n.type.k === 'array' ? n.type.elem : { k: 'bit' };
    return typed(cx, { c: `${n.as || outName(cx, e.name)}[${selfV(cx, args[0].named !== undefined ? args[0].value : args[0])}]`, p: ATOM, t: R.k }, R);
  }
  if (cx.funcs.has(e.name)) {
    const d = funcOf(cx, e), F = cx.funcs.get(d);
    return typed(cx, { c: `${d === e.name ? outName(cx, e.name) : funcName(cx, d)}(${args.map((a, i) => givenV(cx, a, F.args?.[i])).join(', ')})`, p: ATOM, t: F.k }, F);
  }
  const a = args.map(x => (x.named !== undefined ? x.value : x));
  switch (e.name) {
    case 'signed': { const x = readAs(exprV(cx, a[0], want), true), r = selfOf(x); return r.S && !x.S ? r : leaf({ c: `$signed(${r.c})`, p: ATOM, t: 'vec' }, r.w, true, r.w ? { V: r.V } : {}); }
    case 'to_unsigned': case 'to_signed': case 'conv_std_logic_vector': {
      const v = intOf(a[0]), w = intOf(a[1]), s = e.name === 'to_signed';
      if (v != null && w != null) {
        const c = v < 0 ? (v === -(2 ** (w - 1)) ? `${w}'sb1${'0'.repeat(w - 1)}` : `-${w}'sd${-v}`) : `${w}'${s ? 's' : ''}d${v}`;
        return leaf({ c, p: c[0] === '-' ? UNARY : ATOM, t: 'vec' }, bits(w), s, { S: s || v < 0 });
      }
      // (its width: a size cast when it is known and not the value's own)
      const x = exprV(cx, a[0]);
      if (!x.w) return cannot(`${e.name}() of a value of a width not known`, e);
      if (w == null) {
        const W = widthTextV(cx, a[1]);
        const r = { ...x, t: 'vec', int: false, w: W, s, low: true, short: false };
        return s ? leaf({ c: `$signed(${x.c})`, p: ATOM, t: 'vec' }, W, true, { V: x.V, low: true }) : r;
      }
      return convertOf(x, bits(w), s);
    }
    case 'conv_unsigned': case 'conv_signed': case 'ext': case 'sxt': {
      // (std_logic_arith's: the value, by its own sign, at another length; a std_logic's 0 or 1)
      if (a.length !== 2) return cannot(`${e.name}() with ${a.length} arguments`, e);
      const v = exprV(cx, a[0]), s = e.name === 'conv_signed', w = intOf(a[1]);
      if (!v.w) return cannot(`${e.name}() of a value of a width not known`, e);
      if (w == null && v.int) return cannot(`${e.name}() of an integer, of a width that is a generic's,`, e);
      const x = e.name === 'ext' || v.t === 'bit' ? readAs(v, false) : e.name === 'sxt' ? readAs(v, true) : v;
      const r = w == null ? resizeOf(x, widthTextV(cx, a[1]), a[0].op === 'ref') : convertOf(x, bits(w), s);
      return s ? r : readAs(r, false);
    }
    case 'resize': {
      const x = exprV(cx, a[0]);
      return x.w ? resizeOf(x, widthTextV(cx, a[1]), a[0].op === 'ref') : cannot('a resize of a value of a width not known', e);
    }
    case 'shift_left': case 'shift_right': {
      const x = exprV(cx, a[0]);
      return binaryOf(e.name === 'shift_left' ? '<<' : x.s ? '>>>' : '>>', x, exprV(cx, a[1]), 'vec');
    }
    // std_logic_arith's, std_logic_unsigned's and std_logic_signed's (#11149): the count unsigned, as Verilog's; a std_logic_vector
    // signed in std_logic_signed
    case 'shl': case 'shr': {
      const pkg = cx.chosen.get(e)?.overload?.pkg;
      if (!pkg) return cannot(`${e.name}() of a type not known`, e);
      const v = exprV(cx, a[0]), x = e.name === 'shr' && pkg === 'ieee.std_logic_signed' ? signed(readAs(v, true)) : v;
      const r = binaryOf(e.name === 'shl' ? '<<' : x.s ? '>>>' : '>>', x, exprV(cx, a[1]), 'vec');
      return x === v ? r : readAs(r, false);
    }
    case 'rising_edge': case 'falling_edge': return cannot(`${e.name}() in this place`, e);
  }
  if (CONV_SAME.has(e.name) && a.length === 1) {
    const r = exprV(cx, a[0], want);
    if (!r.w) return r;
    if (e.name === 'conv_integer' && cx.chosen.get(e)?.overload?.pkg === 'ieee.std_logic_signed') return { ...signed(readAs(r, true)), int: true, nn: false };
    return /integer$/.test(e.name) ? { ...r, int: true, nn: r.s !== true, s: r.s === true } : readAs(r, false);
  }
  return cannot(`the function '${cx.spell(e.name)}' (not declared in this unit)`, e);
}
// a width given to resize or to_unsigned: a number, or its text
const widthTextV = (cx, e) => ({ n: intOf(e), c: intOf(e) != null ? String(intOf(e)) : exprV(cx, e).c });
function aggregateV(cx, e, want) {
  const [first] = e.items;
  const rc = first?.choices?.[0]?.range;
  const others = first?.choices && (first.choices[0] === 'others' || rc);
  if (e.items.length === 1 && others) {
    const R = rc?.of ? typeOfExpr(cx, rc.of) : rc ? { k: 'vec', range: rc } : want;
    const w = widthOf(cx, R);
    const v = exprV(cx, first.value);
    if (!w) return v.c === "1'b0" ? { c: '0', p: ATOM, t: 'vec' } : cannot('an aggregate (others => …) whose width is not known here', e);
    if (w.n != null && v.c === "1'b0") return { c: `${w.n}'d0`, p: ATOM, t: 'vec' };
    return { c: `{${w.c}{${v.c}}}`, p: ATOM, t: 'vec' };
  }
  if (e.items.every(i => !i.choices)) return { c: `{${e.items.map(i => exprV(cx, i.value).c).join(', ')}}`, p: ATOM, t: 'vec' };
  // named choices of single bits (and others, #5853): each bit's value, by its index, of the target's range or, with no
  // others, of the choices' own (unsigned'(0 => ci), a std_logic made a 1-bit vector), the least on the left as
  // the elaborator's ownVector has it (natural's direction, #9727); its literals' runs one literal
  const idx = c => (c.range ? [intOf(c.range.left), intOf(c.range.right)] : [intOf(c), intOf(c)]);
  const named = e.items.flatMap(it => it.choices || []).filter(c => c !== 'others');
  if (named.some(c => idx(c).includes(null))) cannot('an aggregate with named choices that are not constant', e);
  let lo, n, rising = true;
  const w = widthOf(cx, want);
  if (w?.n != null && want.k === 'vec' && intOf(want.range.left) != null && intOf(want.range.right) != null) {
    lo = Math.min(intOf(want.range.left), intOf(want.range.right)); n = w.n;
    rising = intOf(want.range.left) < intOf(want.range.right);
  } else if (!e.items.some(it => !it.choices || it.choices.includes('others'))) {
    const ends = named.flatMap(idx);
    lo = Math.min(...ends); n = Math.max(...ends) - lo + 1;
  } else return cannot('an aggregate with named choices', e);
  const bits = Array(n).fill(null);
  let place = 0;   // (of the elements given by their place, from the left, before `others`: #12013)
  for (const it of e.items) {
    const v = it.value.op === 'lit' && it.value.scalar ? { lit: it.value.bits } : exprV(cx, it.value);
    if (!v.lit && v.t === 'vec') cannot('an aggregate with named choices of values that are not single bits', e);
    if (!it.choices) {
      if (place >= n) cannot('an aggregate of more elements than its vector', e);
      bits[rising ? place : n - 1 - place] = v; place++;
    }
    for (const c of it.choices || []) {
      if (c === 'others') { for (let i = 0; i < n; i++) if (bits[i] == null) bits[i] = v; continue; }
      const [a, b] = idx(c);
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
        if (i < lo || i >= lo + n) cannot('an aggregate with a choice out of its range', e);
        bits[i - lo] = v;
      }
    }
  }
  if (bits.includes(null)) cannot('an aggregate that does not give every bit', e);
  // from the left (the highest index, a rising range's lowest, #9777): a literal per run of literal bits, the others' Verilog
  const parts = [];
  for (const v of rising ? bits : bits.reverse()) {
    if (v.lit && parts.length && parts[parts.length - 1].lit) parts[parts.length - 1].lit += v.lit;
    else parts.push(v.lit ? { lit: v.lit } : v);
  }
  // (a lone bit in no braces: ~x kept to its bit)
  const code = parts.map(v => (v.lit ? bitsLit(v.lit) : parts.length === 1 && v.w ? wrap(alone(v), ATOM) : v.c));
  return { c: code.length === 1 ? code[0] : `{${code.join(', ')}}`, p: ATOM, t: 'vec' };
}
function unaryV(cx, e) {
  return resultAs(cx, e, unary1V(cx, e, operandAs(cx, e, exprV(cx, e.a), 0)));
}
function unary1V(cx, e, a) {
  switch (e.o) {
    case '~': return a.t === 'bool' ? leaf({ c: `!${wrap(a, UNARY)}`, p: UNARY, t: 'bool' }, bits(1), false) : unaryOf('~', a);
    case '-': return unaryOf('-', a);
    case '+': return a;
    case 'abs': return absOf(a);
    case '&': case '|': case '^': return leaf({ c: `${e.o}${wrap(selfOf(a), UNARY)}`, p: UNARY, t: 'bit' }, bits(1), false);
  }
  return cannot(`the operator '${e.o}'`, e);
}
// The least and the greatest value of the integer e, as the elaborator's spanOf has them (#11274): a constant's own (turn: made
// of constants and loops' variables alone, it is one in each turn), else its subtype's, INTEGER's for an operation. end: e is
// an end of a subtype's range, where a generic is of the type it is given, whatever the vectors it gives their width
function spanOf(cx, e, end = false) {
  const INTEGER = { lo: -(2 ** 31), hi: 2 ** 31 - 1 }, k = intOf(e);
  if (k != null) return { lo: k, hi: k, turn: true };
  const n = e.op === 'ref' && cx.names.get(e.name), R = end && n?.given || typeOfExpr(cx, e), turn = eachTurn(cx, e);
  if (n?.kind === 'const' && n.value) return spanOf(cx, n.value, end);
  if (turn && e.op === 'binary' && /^[+-]$/.test(e.o)) {
    const a = spanOf(cx, e.a, end), b = spanOf(cx, e.b, end);
    return e.o === '+' ? { lo: a.lo + b.lo, hi: a.hi + b.hi, turn } : { lo: a.lo - b.hi, hi: a.hi - b.lo, turn };
  }
  if (R?.k !== 'int') return { ...INTEGER, turn };
  if (!R.range || R.busy) return { ...INTEGER, ...(R.nn && { lo: R.min ?? 0 }), turn };
  R.busy = true;   // (a loop's variable of the name of what bounds it, `for n in 0 to N`: any integer)
  const [low, high] = (R.range.dir === 'downto' ? [R.range.right, R.range.left] : [R.range.left, R.range.right]).map(x => spanOf(cx, x, true));
  R.busy = false;
  if (!turn && low.lo < 0 && low.hi >= 0) cannot('an integer whose least value is not known (a generic), compared with a vector,', e);
  return { lo: low.lo, hi: high.hi, turn };
}
const eachTurn = (cx, e) => intOf(e) != null || (e.op === 'binary' ? eachTurn(cx, e.a) && eachTurn(cx, e.b) : e.op === 'unary' ? eachTurn(cx, e.a) : e.op === 'attr'
  || (e.op === 'ref' && /^(const|generic|loop)$/.test(cx.names.get(e.name)?.kind)) || (e.op === 'apply' && !cx.names.has(e.name) && !cx.funcs.has(e.name) && e.args.every(x => eachTurn(cx, x.named !== undefined ? x.value : x))));
const VOPS = { mod: '%', rem: '%', sll: '<<', srl: '>>', sla: '<<<', sra: '>>>' };
// A chain of binary operators (a + b + c …, its left operands nesting as deep as it is long) in a loop (#3375): each
// operator translates its left operand first, so the deepest one's, then each operator up with the one below it
function binaryV(cx, e) {
  const each = arrayCompare(cx, e), side = x => wrap(exprV(cx, x), UNARY);
  for (const p of each?.pairs ?? []) plainCompare(cx, p, typeOfExpr);
  if (each) return leaf({ c: `(${each.pairs.map(p => `${side(p.a)} ${each.same ? '==' : '!='} ${side(p.b)}`).join(each.same ? ' && ' : ' || ')})`, p: ATOM, t: 'bool' }, bits(1), false);
  const chain = [e];
  while (chain[chain.length - 1].a?.op === 'binary') chain.push(chain[chain.length - 1].a);
  let a = exprV(cx, chain[chain.length - 1].a);
  for (let i = chain.length - 1; i >= 0; i--) a = resultAs(cx, chain[i], binary1V(cx, chain[i], a));
  return a;
}
// An operand as the declaration its operator is reads it (#9992): a std_logic_vector signed in std_logic_signed; of
// std_logic_arith's, a std_logic 0 or 1 whatever the other's sign, an unsigned beside a signed one bit longer.
function operandAs(cx, e, r, k) {
  const o = cx.chosen.get(e)?.overload;
  if (!r.w) return r;
  if (!o) return cx.byPackage && r.t === 'vec' && !/^(&|\||\^|~|~\^|nand|nor)$/.test(e.o) ? cannot(`an operation whose types are not known ('${VHDL_OP[e.o] || e.o}'), its sign its package's,`, e) : r;
  if (o.predefined || !o.pkg?.startsWith('ieee.')) return o.predefined ? r : cannot(`the operator '${o.name}' (declared in the design)`, e);
  const t = o.params[k], pkg = o.pkg.slice(5);
  if (pkg === 'std_logic_signed' && t.name === 'std_logic_vector') return readAs(r, true);
  // (numeric_std's integer beside an unsigned is a natural)
  if (pkg === 'numeric_std' && r.int && o.params[1 - k]?.name === 'unsigned') return { ...r, nn: true };
  if (!/^std_logic_(arith|signed|unsigned)$/.test(pkg)) return r;
  if (t.kind === 'enum') return { ...r, int: true, nn: true, s: false };
  return t.name === 'unsigned' && o.params.some(p => p.name === 'signed') ? signedMore(r) : r;
}
const VHDL_OP = { '==': '=', '!=': '/=' };
// its result's sign, of the type the operator gives (a std_logic_vector has none)
function resultAs(cx, e, r) {
  const c = cx.chosen.get(e), pkg = c?.overload && !c.overload.predefined && c.overload.pkg;
  return r.w && r.t !== 'bool' && /^ieee\.std_logic_(arith|signed)$/.test(pkg) ? { ...readAs(r, c.base.name === 'signed'), int: false, nn: false } : r;
}
function binary1V(cx, e, a) {
  a = operandAs(cx, e, a, 0);
  let b = operandAs(cx, e, exprV(cx, e.b), 1);
  if (/^([=!]=|[<>]=?)$/.test(e.o) && a.int !== b.int && /^ieee\.std_logic_(arith|signed|unsigned)$/.test(cx.chosen.get(e)?.overload?.pkg)) {
    if (a.int) [b, a] = cutInteger(b, a, spanOf(cx, e.a)); else [a, b] = cutInteger(a, b, spanOf(cx, e.b));
  }
  if (e.o === '*' && a.int !== b.int) { if (a.int) a = factorOf(b, a, spanOf(cx, e.a)); else b = factorOf(a, b, spanOf(cx, e.b)); }
  const matched = e.match && /^[=!]=$/.test(e.o) ? matchingV(cx, e, a, b, typeOfExpr) : null;   // (#12190)
  if (matched) return matched;
  if (!e.match) plainCompare(cx, e, typeOfExpr);
  // x = '1' is x, x = '0' is !x (a std_logic in a condition)
  if ((e.o === '==' || e.o === '!=') && a.t === 'bit' && e.b.op === 'lit' && e.b.scalar && /^[01]$/.test(e.b.bits)) {
    return (e.b.bits === '1') === (e.o === '==') ? { ...a, t: 'bool' } : leaf({ c: `!${wrap(a, UNARY)}`, p: UNARY, t: 'bool' }, bits(1), false);
  }
  if (e.o === 'nand' || e.o === 'nor' || e.o === '~^' && a.t !== 'bool') {
    const o = { nand: '&', nor: '|', '~^': '^' }[e.o];
    return unaryOf('~', binaryOf(o, a, b, a.t));
  }
  if (e.o === 'rol' || e.o === 'ror') return cannot(`the operator ${e.o}`, e);
  const bool = a.t === 'bool' || b.t === 'bool';
  const o = bool && e.o === '&' ? '&&' : bool && e.o === '|' ? '||' : bool && e.o === '~^' ? '==' : VOPS[e.o] || e.o;
  const p = PREC[o];
  if (p == null) return cannot(`the operator '${e.o}'`, e);
  const t = ['==', '!=', '<', '<=', '>', '>=', '&&', '||'].includes(o) ? 'bool' : a.t === 'int' ? b.t : a.t;
  const r = e.o === 'mod' ? modOf(a, b, t, intOf(e.b)) : binaryOf(o, a, b, t);
  return o === '/' || o === '%' ? byInteger(e.o, r, a, b, intOf(a.int ? e.a : e.b)) : r;
}
function attrV(cx, e) {
  const R = e.prefix?.op === 'ref' ? typeOfExpr(cx, e.prefix) : null;
  const range = R?.k === 'vec' || R?.k === 'array' ? R.range : null;
  switch (e.attr) {
    case 'length': { const w = R?.k === 'array' ? widthOf(cx, { k: 'vec', range }) : widthOf(cx, R); if (w) return intLeaf({ c: w.c, p: ATOM, t: 'int' }, { nn: true }); break; }
    case 'left': if (range) return exprV(cx, range.left); break;
    case 'right': if (range) return exprV(cx, range.right); break;
    case 'high': if (range) return exprV(cx, range.dir === 'to' ? range.right : range.left); break;
    case 'low': if (range) return exprV(cx, range.dir === 'to' ? range.left : range.right); break;
  }
  return cannot(`the attribute '${e.attr}`, e);
}

// a function's Verilog name: its own, or, of several of one name (VHDL's overloads, #9992), f_2, f_3… after the first
export function funcName(cx, f) {
  if (!cx.funcNames.has(f)) {
    const taken = new Set(cx.funcNames.values()), own = outName(cx, f.name);
    let name = own;
    for (let i = 2; taken.has(name) || name !== own && (cx.declared.has(name) || cx.names.has(name.toLowerCase())); i++) name = `${own}_${i}`;
    cx.funcNames.set(f, name);
  }
  return cx.funcNames.get(f);
}
// the function a call is of: its declaration; its name alone when it is the only one
export function funcOf(cx, e) {
  const d = cx.calls.call(e);
  if (!d && cx.calls.several(e.name)) cannot(`a call of '${cx.spell(e.name)}' (more than one function of that name, and which one this is of is not known)`, e);
  return d ?? e.name;
}
export function timeV(cx, e) {
  cx.timescale = true;
  if (e.op === 'phys') {
    const f = { fs: 1e-6, ps: 1e-3, ns: 1, us: 1e3, ms: 1e6, sec: 1e9 }[String(e.unit).toLowerCase()];
    if (f == null) cannot(`a time in ${e.unit}`, e);
    return String(+(e.value * f).toFixed(6));
  }
  if (e.op === 'binary' && e.a.op === 'phys' && (e.o === '*' || e.o === '/')) return `(${timeV(cx, e.a)} ${e.o} ${exprV(cx, e.b).c})`;
  if (e.op === 'binary' && e.b.op === 'phys' && e.o === '*') return `(${exprV(cx, e.a).c} * ${timeV(cx, e.b)})`;
  const r = exprV(cx, e);
  return r.t === 'time' || r.t === 'int' ? (r.p === ATOM ? r.c : `(${r.c})`) : cannot('a time that is not a literal', e);
}

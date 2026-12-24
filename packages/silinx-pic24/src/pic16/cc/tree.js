// silinx-pic24/pic16-cc - an expression's tree, each node with its type (#10325), made as C's rules say: { op, type, at, … }.
// Constants are folded here, in as many bits as their types have; what is not C, or not supported, is an error on its line.
//   const v; var sym; sfr addr; bit addr pos width; cast e; un o e; not e; bin o l r; rel o l r; and / or l r; cond c l r;
//   comma l r; assign target e (post: its value is the old one; o: a compound one's); call fn args; delay cycles; core name;
//   deref e (what a pointer points to); addr e (an object's address); ptradd l r (r elements further); member e off;
//   field e pos width (a bit-field: e its byte)

import { CompileError } from './report.js';
import { BIT, I16, U16, U8, VOID, common, fit, isNumber, pointerTo, promoted } from './types.js';

export const isConst = (e) => e.op === 'const';
export const constant = (v, type, at) => ({ op: 'const', v, type, at });
const isObject = (e) => (e.op === 'member' || e.op === 'field' ? isObject(e.e) : ['var', 'sfr', 'bit', 'deref'].includes(e.op));

/** Whether what a node names is const, volatile. */
export function qualsOf(e) {
  if (e.op === 'var') return { const: Boolean(e.sym.const), volatile: Boolean(e.sym.volatile) };
  if (e.op === 'sfr' || e.op === 'bit') return { const: false, volatile: true };
  if (e.op === 'deref') return { const: e.quals.const, volatile: e.quals.volatile };
  if (e.op === 'field') return qualsOf(e.e);
  if (e.op === 'member') { const q = qualsOf(e.e); return { const: q.const || e.const, volatile: q.volatile || e.volatile }; }
  return { const: false, volatile: false };
}

/** e as a value: an array is the address of its first element. */
export function value(e) {
  if (e.type === VOID) throw new CompileError(e.at, 'a void function gives no value');
  return e.type.array ? { op: 'addr', type: pointerTo(e.type.of, qualsOf(e)), e, at: e.at } : e;
}
function number(e, o) {
  const x = value(e);
  if (!isNumber(x.type)) throw new CompileError(e.at, `${o} does not take ${x.type.struct ? `a whole ${x.type.name}` : 'a pointer'}`);
  return x;
}

/** e brought to a type; said: by a cast in the program, not on its own. */
export function cast(e, type, at = e.at, said = false) {
  if (e.type === type) return e;
  if (type === VOID) return { op: 'cast', type, e, at };
  const x = value(e);
  if (x.type === type) return x;
  if (x.type.struct || type.struct) throw new CompileError(at, `${x.type.name} is not ${type.name}`);
  if (type.array) throw new CompileError(at, 'an array is not given a value whole: element by element');
  if (type.pointer) return toPointer(x, type, at, said);
  if (x.type.pointer && !type.bool && !said) throw new CompileError(at, stringOf(x) ? 'a string is not a character: one is written in single quotes, \'A\'' : 'a pointer is not a number: what it points to is written with a *');
  if (isConst(x)) return constant(fit(BigInt(x.v), type), type, at);
  return { op: 'cast', type, e: x, at };
}
function toPointer(e, type, at, said) {
  if (isConst(e) && !e.type.pointer) {
    if (e.v !== 0 && !said) throw new CompileError(at, 'a number is not a pointer: an address is written with a cast');
    if (e.v < 0 || e.v > 0x1ff) throw new CompileError(at, `${e.v} is no address of the data memory`);
    return constant(e.v, type, at);
  }
  if (!e.type.pointer) throw new CompileError(at, said ? 'a pointer made from a number that is not constant is not supported' : 'a number is not a pointer: an address is written with an &');
  if (e.type.const && !type.const && !(isConst(e) && e.v === 0)) {
    throw new CompileError(at, stringOf(e) ? 'a string is in the program memory: it goes in a const char *' : `what it points to is const, and may be in the program memory: it goes in ${pointerTo(type.to, { const: true }).name}`);
  }
  if (!said && e.type.to !== type.to && e.type.to !== VOID && type.to !== VOID && !(isConst(e) && e.v === 0)) throw new CompileError(at, `${e.type.name} is not ${type.name}`);
  return isConst(e) ? constant(e.v, type, at) : { op: 'cast', type, e, at };
}
const stringOf = (e) => e.op === 'addr' && e.e.op === 'var' && e.e.sym.string;

const FOLD = {
  '+': (x, y) => x + y, '-': (x, y) => x - y, '*': (x, y) => x * y, '&': (x, y) => x & y, '|': (x, y) => x | y, '^': (x, y) => x ^ y,
  '<<': (x, y) => x << y, '>>': (x, y) => x >> y, '/': (x, y) => x / y, '%': (x, y) => x % y,
  '==': (x, y) => x === y, '!=': (x, y) => x !== y, '<': (x, y) => x < y, '>': (x, y) => x > y, '<=': (x, y) => x <= y, '>=': (x, y) => x >= y,
};
const RELATIONS = ['==', '!=', '<', '>', '<=', '>='];

/** e as a condition: a number or a pointer, 0 or not. */
export function truth(e) {
  const x = value(e);
  if (x.type.struct) throw new CompileError(e.at, `a whole ${x.type.name} is not a condition`);
  return x;
}

export function unary(o, e, at) {
  if (o === '!') { const x = truth(e); return isConst(x) ? constant(x.v ? 0 : 1, I16, at) : { op: 'not', type: I16, e: x, at }; }
  const n = number(e, o), type = promoted(n.type), x = cast(n, type);
  if (o === '+') return { ...x, at };
  if (isConst(x)) return constant(fit(o === '-' ? -BigInt(x.v) : ~BigInt(x.v), type), type, at);
  return { op: 'un', o, type, e: x, at };
}

export function binary(o, left, right, at) {
  if (o === '&&' || o === '||') {
    const l = truth(left), r = truth(right);
    if (isConst(l) && (Boolean(l.v) === (o === '||') || isConst(r))) return constant((o === '&&' ? l.v && r.v : l.v || r.v) ? 1 : 0, I16, at);
    return { op: o === '&&' ? 'and' : 'or', type: I16, l, r, at };
  }
  if (value(left).type.pointer || value(right).type.pointer) return ofPointers(o, value(left), value(right), at);
  const l = number(left, o), r = number(right, o);
  const shift = o === '<<' || o === '>>', type = shift ? promoted(l.type) : common(l.type, r.type);
  const x = cast(l, type), y = shift ? cast(r, promoted(r.type)) : cast(r, type), relation = RELATIONS.includes(o);
  if (isConst(y)) {
    if ((o === '/' || o === '%') && y.v === 0) throw new CompileError(at, 'division by zero');
    if (shift && (y.v < 0 || y.v >= type.size * 8)) throw new CompileError(at, `a shift by ${y.v} of a value of ${type.size * 8} bits: C does not say its result${type.size === 2 && o === '<<' ? ' (1UL is a value of 32 bits)' : ''}`);
  }
  if (isConst(x) && isConst(y)) {
    const v = FOLD[o](BigInt(x.v), BigInt(y.v));
    return relation ? constant(v ? 1 : 0, I16, at) : constant(fit(v, type), type, at);
  }
  return { op: relation ? 'rel' : 'bin', o, type: relation ? I16 : type, l: x, r: y, at };
}

// p + 1, 1 + p, p - 1, p - q, p == q, p < q
function ofPointers(o, l, r, at) {
  if (RELATIONS.includes(o)) {
    const type = commonPointer(l, r, at), x = cast(l, type, at), y = cast(r, type, at);
    if (isConst(x) && isConst(y)) return constant(FOLD[o](BigInt(x.v), BigInt(y.v)) ? 1 : 0, I16, at);
    return { op: 'rel', o, type: I16, l: x, r: y, at };
  }
  if (o === '-' && l.type.pointer && r.type.pointer) {
    if (l.type.to !== r.type.to) throw new CompileError(at, `${l.type.name} less ${r.type.name}: pointers to two different types`);
    const bytes = { op: 'bin', o: '-', type: I16, l: cast(l, I16, at, true), r: cast(r, I16, at, true), at };
    return binary('/', bytes, constant(elementSize(l, at), I16, at), at);
  }
  if (!(o === '+' && !(l.type.pointer && r.type.pointer)) && !(o === '-' && !r.type.pointer)) throw new CompileError(at, `${o} does not take ${l.type.pointer && r.type.pointer ? 'two pointers' : 'a pointer'}`);
  return l.type.pointer ? further(l, o === '-' ? unary('-', number(r, o), at) : number(r, o), at) : further(r, number(l, o), at);
}
function elementSize(p, at) {
  const { to } = p.type;
  if (!to.size) throw new CompileError(at, `${p.type.name}: what it points to has no size to count by`);
  return to.size;
}
function further(p, n, at) {
  const size = elementSize(p, at), by = cast(n, n.type.size < 2 || n.type.signed ? I16 : U16);
  if (isConst(by) && isConst(p)) return constant(fit(BigInt(p.v) + BigInt(by.v) * BigInt(size), U16), p.type, at);
  return { op: 'ptradd', type: p.type, l: p, r: by, at };
}
// (0 goes with every pointer, void * with every type; const when one of them is)
function commonPointer(l, r, at) {
  const none = (e) => isConst(e) && e.v === 0;
  if (!l.type.pointer || !r.type.pointer) {
    const p = l.type.pointer ? l : r, n = p === l ? r : l;
    if (!none(n)) throw new CompileError(at, 'a pointer and a number: they do not go together');
    return p.type;
  }
  if (l.type.to !== r.type.to && l.type.to !== VOID && r.type.to !== VOID && !none(l) && !none(r)) throw new CompileError(at, `${l.type.name} and ${r.type.name}: they do not go together`);
  const to = none(l) ? r.type.to : none(r) || l.type.to !== VOID ? l.type.to : l.type.to === VOID && r.type.to !== VOID ? VOID : l.type.to;
  return pointerTo(r.type.to === VOID && !none(r) ? VOID : to, { const: l.type.const || r.type.const, volatile: l.type.volatile || r.type.volatile });
}

export function choice(condition, left, right, at) {
  const c = truth(condition);
  if (left.type === VOID && right.type === VOID) return { op: 'cond', type: VOID, c, l: left, r: right, at };
  const l = value(left), r = value(right);
  const type = l.type.pointer || r.type.pointer ? commonPointer(l, r, at) : l.type.struct || r.type.struct ? l.type : common(l.type, r.type);
  const x = cast(l, type, at), y = cast(r, type, at);
  if (isConst(c)) return c.v ? x : y;
  return { op: 'cond', type, c, l: x, r: y, at };
}

export function assign(target, o, e, at, post = false) {
  if (!isObject(target)) throw new CompileError(at, 'only a variable, a register or a register\'s bit can be given a value');
  if (target.own) throw new CompileError(at, `${target.name} is the compiler's: a program in C reads it and does not write it`);
  if (target.type.array) throw new CompileError(at, 'an array is not given a value whole: element by element');
  if (qualsOf(target).const) throw new CompileError(at, target.sym ? `${target.sym.name} is const: it cannot be given a value` : 'what is given a value here is const');
  const v = o ? binary(o, target, e, at) : value(e);
  return { op: 'assign', type: target.type, target, e: cast(v, target.type, at), o, by: o ? value(e) : null, post, at };
}

/** *e */
export function deref(e, at) {
  const p = value(e);
  if (!p.type.pointer) throw new CompileError(at, 'what a * goes to is no pointer');
  if (p.type.to === VOID) throw new CompileError(at, 'a void * is not read: a cast says what it points to');
  if (!p.type.to.size) throw new CompileError(at, `${p.type.to.name} has no members yet: it is not defined`);
  if (p.op === 'addr' && p.e.type === p.type.to) return p.e;
  return { op: 'deref', type: p.type.to, e: p, quals: p.type, at };
}
/** &e */
export function address(e, at) {
  if (!isObject(e)) throw new CompileError(at, 'only what is in the memory has an address');
  if (e.op === 'field') throw new CompileError(at, 'a bit-field has no address');
  if (e.op === 'bit' || e.type.bit) throw new CompileError(at, 'a bit has no address');
  if (e.own) throw new CompileError(at, `${e.name} is the compiler's: a program in C reads it and does not write it`);
  if (e.op === 'sfr') return constant(e.addr, pointerTo(U8, { volatile: true }), at);
  if (e.op === 'deref') return e.e.type.to === e.type ? { ...e.e, at } : { op: 'cast', type: pointerTo(e.type, e.quals), e: e.e, at };
  return { op: 'addr', type: pointerTo(e.type, qualsOf(e)), e, at };
}
/** e.name */
export function member(e, name, at) {
  if (!e.type.struct) throw new CompileError(at, `.${name}: what is before it is no struct`);
  const m = e.type.members?.get(name);
  if (!m) throw new CompileError(at, e.type.members ? `${e.type.name} has no member ${name}: it has ${[...e.type.members.keys()].join(', ')}` : `${e.type.name} has no members yet: it is not defined`);
  const it = { op: 'member', type: m.type, name, e, off: m.off, const: m.const, volatile: m.volatile, at };
  return m.width ? { op: 'field', type: m.type, name, e: { ...it, type: U8 }, pos: m.pos, width: m.width, at } : it;
}

/** A pointer's expression taken apart: { base (the variable it starts from) or root (the pointer), off (the bytes further, a
 *  constant), indexes ([{ e, size }], further by e * size) }. */
export function chain(pointer) {
  const indexes = [];
  let off = 0, e = pointer;
  for (;;) {
    if (e.op === 'ptradd') {
      const { size } = e.type.to;
      if (isConst(e.r)) off += e.r.v * size; else indexes.push({ e: e.r, size });
      e = e.l;
    } else if (e.op === 'cast' && e.e.type.pointer) ({ e } = e);
    else if (e.op === 'addr') {
      let x = e.e;
      while (x.op === 'member') { off += x.off; x = x.e; }
      if (x.op !== 'deref') return { base: x, root: null, off, indexes };
      e = x.e;
    } else return { base: null, root: e, off, indexes };
  }
}

/** A constant's value or the address of a variable, known before the program runs: { v }, { sym, off }, or null. */
export function known(e) {
  if (isConst(e)) return { v: e.v };
  if (!e.type.pointer) return null;
  const c = chain(e);
  return c.base?.op === 'var' && c.base.sym.global && !c.indexes.length ? { sym: c.base.sym, off: c.off } : null;
}

/** sizeof's value. */
export function sizeOf(type, at) {
  if (!type.size || type.bit || type.field) throw new CompileError(at, `sizeof of ${type === VOID ? 'void' : type.bit || type.field ? 'a bit' : type.name} is no size`);
  return constant(type.size, U16, at);
}

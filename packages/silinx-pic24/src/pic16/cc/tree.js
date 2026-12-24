// silinx-pic24/pic16-cc - an expression's tree, each node with its type (#10325), made as C's rules say: { op, type, at, … }.
// Constants are folded here, in as many bits as their types have; what is not C, or not supported, is an error on its line.
//   const v; var sym; sfr addr; bit addr pos width; cast e; un o e; not e; bin o l r; rel o l r; and / or l r; cond c l r;
//   comma l r; assign target e (post: its value is the old one; o: a compound one's); call fn args; delay cycles; core name

import { CompileError } from './report.js';
import { BIT, I16, U16, VOID, common, fit, promoted } from './types.js';

export const isConst = (e) => e.op === 'const';
export const constant = (v, type, at) => ({ op: 'const', v, type, at });

/** e brought to a type. */
export function cast(e, type, at = e.at) {
  if (e.type === type) return e;
  if (type === VOID) return { op: 'cast', type, e, at };
  if (e.type === VOID) throw new CompileError(at, 'a void function gives no value');
  if (isConst(e)) return constant(fit(BigInt(e.v), type), type, at);
  return { op: 'cast', type, e, at };
}

const FOLD = {
  '+': (x, y) => x + y, '-': (x, y) => x - y, '*': (x, y) => x * y, '&': (x, y) => x & y, '|': (x, y) => x | y, '^': (x, y) => x ^ y,
  '<<': (x, y) => x << y, '>>': (x, y) => x >> y, '/': (x, y) => x / y, '%': (x, y) => x % y,
  '==': (x, y) => x === y, '!=': (x, y) => x !== y, '<': (x, y) => x < y, '>': (x, y) => x > y, '<=': (x, y) => x <= y, '>=': (x, y) => x >= y,
};
const RELATIONS = ['==', '!=', '<', '>', '<=', '>='];

function value(e) { if (e.type === VOID) throw new CompileError(e.at, 'a void function gives no value'); return e; }

export function unary(o, e, at) {
  value(e);
  if (o === '!') return isConst(e) ? constant(e.v ? 0 : 1, I16, at) : { op: 'not', type: I16, e, at };
  const type = promoted(e.type), x = cast(e, type);
  if (o === '+') return { ...x, at };
  if (isConst(x)) return constant(fit(o === '-' ? -BigInt(x.v) : ~BigInt(x.v), type), type, at);
  return { op: 'un', o, type, e: x, at };
}

export function binary(o, l, r, at) {
  value(l); value(r);
  if (o === '&&' || o === '||') {
    if (isConst(l) && (Boolean(l.v) === (o === '||') || isConst(r))) return constant((o === '&&' ? l.v && r.v : l.v || r.v) ? 1 : 0, I16, at);
    return { op: o === '&&' ? 'and' : 'or', type: I16, l, r, at };
  }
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
  if (o === '*' || o === '/' || o === '%') throw new CompileError(at, `${o} of values that are not constant is not supported yet`);
  return { op: relation ? 'rel' : 'bin', o, type: relation ? I16 : type, l: x, r: y, at };
}

export function choice(c, l, r, at) {
  value(c);
  if (l.type === VOID && r.type === VOID) return { op: 'cond', type: VOID, c, l, r, at };
  const type = common(value(l).type, value(r).type), x = cast(l, type), y = cast(r, type);
  if (isConst(c)) return c.v ? x : y;
  return { op: 'cond', type, c, l: x, r: y, at };
}

export function assign(target, o, e, at, post = false) {
  if (!['var', 'sfr', 'bit'].includes(target.op)) throw new CompileError(at, 'only a variable, a register or a register\'s bit can be given a value');
  if (target.own) throw new CompileError(at, `${target.name} is the compiler's: a program in C reads it and does not write it`);
  if (target.sym?.const) throw new CompileError(at, `${target.sym.name} is const: it cannot be given a value`);
  const v = o ? binary(o, target, e, at) : value(e);
  return { op: 'assign', type: target.type, target, e: cast(v, target.type, at), o, by: o ? e : null, post, at };
}

/** A register's bit or field's own type: it holds as many bits as it has. */
export const bitType = (width) => (width === 1 ? BIT : { name: `a field of ${width} bits`, size: 1, signed: false, field: width });

/** sizeof's value. */
export function sizeOf(type, at) {
  if (type === VOID || type.bit || type.field) throw new CompileError(at, `sizeof of ${type === VOID ? 'void' : 'a bit'} is no size`);
  return constant(type.size, U16, at);
}

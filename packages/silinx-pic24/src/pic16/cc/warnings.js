// silinx-pic24/pic16-cc - what is C and is seldom what was meant (#10325): a warning on its line, and the program is made all the
// same. Those of an expression are asked by the parser as it reads it; those of a function, of its code (lower.js), and of the
// interrupt, of the whole program's.

import { fit, isNumber, VOID } from './types.js';
import { isConst } from './tree.js';
import { named } from './objects.js';
import { reached } from './interrupt.js';

// the least and the greatest value of an expression, by its type
function range(e) {
  const { size, signed, bool, bit, field } = e.type;
  if (['rel', 'not', 'and', 'or'].includes(e.op) || bool || bit) return [0, 1];
  const bits = field ?? 8 * size;
  return signed ? [-(2 ** (bits - 1)), 2 ** (bits - 1) - 1] : [0, 2 ** bits - 1];
}
const TURNED = { '<': '>', '>': '<', '<=': '>=', '>=': '<=', '==': '==', '!=': '!=' };

/** An operation on l and r, made: { l, r (as they were written), e (the tree, tree.js binary) }: the warning, or null. */
export function ofOperation(o, l, r, e) {
  if (!isNumber(l.type) || !isNumber(r.type)) return null;
  if (isConst(l) && isConst(r)) {
    if (!['+', '-', '*'].includes(o) || !e.type.signed) return null;
    const x = BigInt(l.v), y = BigInt(r.v), all = o === '+' ? x + y : o === '-' ? x - y : x * y;
    return BigInt(e.v) === all ? null : `${l.v} ${o} ${r.v} is ${all}, over ${e.type.name === 'int' ? 'an int: it becomes' : 'a long: it becomes'} ${e.v}${e.type.size === 2 ? ` (${l.v}L makes it a long)` : ''}`;
  }
  if (!Object.hasOwn(TURNED, o) || isConst(l) === isConst(r)) return null;
  // (the constant as the comparison has it, and the other's values, where the comparison keeps them)
  const [x, op, k] = isConst(r) ? [l, o, e.r.v] : [r, TURNED[o], e.l.v], [least, most] = range(x), type = e.l.type;
  if (fit(BigInt(least), type) !== least || fit(BigInt(most), type) !== most) return null;
  const is = { '<': [most < k, least >= k], '<=': [most <= k, least > k], '>': [least > k, most <= k], '>=': [least >= k, most < k], '==': [false, k < least || k > most], '!=': [k < least || k > most, false] }[op];
  if (!is[0] && !is[1]) return null;
  return `this comparison is always ${is[0] ? 'true' : 'false'}: its other side goes from ${least} to ${most}, and ${k} is compared with it`;
}

/** A constant given to a type that does not hold it: the warning, or null. */
export function ofCut(e, type) {
  if (!isConst(e) || e.type.pointer || !isNumber(type) || type.bool) return null;
  const bits = type.bit ? 1 : type.field ?? 8 * type.size;
  if (e.v >= -(2 ** (bits - 1)) && e.v < 2 ** bits) return null;
  return `${e.v} does not fit in ${type.bit ? 'a bit' : type.name}: it becomes ${type.bit ? e.v & 1 : type.field ? e.v & (2 ** bits - 1) : fit(BigInt(e.v), type)}`;
}

/** An expression alone, as a statement: a warning if it does nothing. */
export function ofStatement(e) {
  if (e.type === VOID || !idle(e)) return null;
  return e.op === 'rel' && e.o === '==' ? 'this compares and does nothing with it: = gives a value' : 'this does nothing';
}
const idle = (e) => {
  if (e.op === 'const') return true;
  if (e.op === 'var') return !e.sym.volatile;
  if (['un', 'not', 'cast'].includes(e.op)) return idle(e.e);
  if (['bin', 'rel', 'ptradd', 'and', 'or'].includes(e.op)) return idle(e.l) && idle(e.r);
  return false;
};

/** An assignment as a condition, not in ( ) of its own. */
export const ofCondition = (e, bare) => (bare && e.op === 'assign' && !e.o ? 'this = gives a value, and the condition is that value: == compares (or a second pair of ( ), if it is meant)' : null);

// ---- of a function's code
/** Its warnings, [{ at, text }]: a variable read that nothing gives a value, an end with no value. */
export function ofFunction(f, { code }) {
  const list = [], given = new Set(), read = new Map();
  for (const op of code) {
    if (op.d?.obj) given.add(op.d.obj);
    for (const k of ['a', 'b', 'p', 'index', 'base']) {
      const x = op[k];
      if (x?.addr) given.add(x.addr);   // (its address goes somewhere: what is done there is not followed)
      else if (x?.obj && !read.has(x.obj)) read.set(x.obj, op.at);
    }
  }
  for (const [obj, at] of read) if (obj.sym && obj.fn === f && !given.has(obj) && !f.params.includes(obj.sym)) list.push({ at, text: `${obj.name} is read and nothing gives it a value` });
  if (f.type !== VOID && f.name !== 'main' && ends(code)) list.push({ at: f.named, text: `${f.name} returns ${f.type.name}, and may come to its end with no value` });
  return list;
}
// whether the end of the code, its last RETURN, is reached
function ends(code) {
  const at = new Map(code.flatMap((op, i) => (op.o === 'label' ? [[op.l, i]] : []))), seen = new Set(), todo = [0];
  while (todo.length) {
    const i = todo.pop(), op = code[i];
    if (seen.has(i)) continue;
    seen.add(i);
    if (op.o === 'jmp' || op.o === 'br') todo.push(at.get(op.l));
    if (op.o !== 'jmp' && op.o !== 'ret') todo.push(i + 1);
  }
  return seen.has(code.length - 1);
}

// whether the interrupts are off at code[i]: a di() before it, and nothing between them that may turn them on, or come from elsewhere
function guarded(code, i) {
  for (let j = i - 1; j >= 0; j--) {
    const { o, name, fn } = code[j];
    if (o === 'core' && (name === 'di' || name === 'ei')) return name === 'di';
    if (['label', 'jmp', 'ret'].includes(o) || (o === 'call' && !fn.header)) return false;
  }
  return false;
}

/** The EEPROM's functions called in the interrupt when the program calls them too, its interrupts on: each has the chip's one address register. */
export function ofEeprom(main, isr, lowered) {
  const callsOf = (f, off) => [...reached(f, lowered)].flatMap((g) => { const { code } = lowered.get(g); return code.filter((op, i) => op.o === 'call' && op.fn.header === 'xc.h' && !(off && guarded(code, i))); });
  if (!callsOf(main, true).length) return [];
  return callsOf(isr).map(({ fn, at }) => ({ at, text: `${fn.name} is called in the interrupt, and the program uses the EEPROM too: the interrupt may change the address between the program's giving it and its use: di() before the program's, ei() after` }));
}

/** The bit-fields that the program changes by their byte read and written back, with the interrupts on, when the interrupt writes that byte:
 *  its, theirs: the code of each one's functions. What a pointer reaches is not followed. */
export function ofFields(its, theirs) {
  const writes = its.flat().flatMap(({ field, d, n = 1 }) => (field ? [field] : d?.obj ? [{ name: d.obj.name, obj: d.obj, off: d.off, n, exact: true }] : [])), list = [], said = new Set();
  const meet = (x, w) => x.obj === w.obj && (x.exact && w.exact ? w.off <= x.off && x.off < w.off + (w.n ?? 1) : x.struct === w.struct && x.inner === w.inner);
  for (const code of theirs) code.forEach(({ back, field, at }, i) => {
    const w = back && field?.obj.sym.global && !said.has(field.name) && !guarded(code, i) && writes.find((x) => meet(field, x));
    if (!w) return;
    said.add(field.name);
    list.push({ at, text: `${field.name} is changed by reading its byte and writing it back, and the interrupt changes ${w.name === field.name ? 'it' : `${w.name}, in the same byte,`} too: what the interrupt writes in between is lost: di() before and ei() after, or ${w.name === field.name ? 'a variable of its own' : 'the two in different bytes'}` });
  });
  return list;
}

/** The variables that the interrupt changes and the program uses, not volatile: its, theirs: the code of each one's functions. */
export function ofInterrupt(its, theirs) {
  const changed = new Set(), used = new Set(theirs.flat().flatMap(named));
  for (const code of its) code.forEach((op, i) => {
    if (op.d?.obj) changed.add(op.d.obj);
    if (op.o === 'point' && op.base?.addr && code.slice(i + 1).find((x) => x.o !== 'label')?.o !== 'load') changed.add(op.base.addr);
  });
  const quiet = ({ type, volatile }) => volatile || (type.struct && [...type.members.values()].some((m) => m.volatile));
  return [...changed].filter((o) => used.has(o) && o.sym?.global && !quiet(o.sym))
    .map(({ sym }) => ({ at: sym.at, text: `${sym.name} is changed in the interrupt and is not volatile: the program may go on with its old value` }));
}

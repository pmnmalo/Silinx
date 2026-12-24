// silinx-pic24/pic16-cc - a function's tree made three-address code (#10325): a list of simple operations on bytes' groups,
// { o, … , n (how many bytes), at }, between labels. An operand is a constant { lit } or an object's bytes { obj, off, size }
// or a register { sfr, size: 1 }; its bytes past its size are 0, so a value that is widened without a sign needs no code.
//
// An expression is asked for its `want` low bytes, never more than its type has: a sum kept in a char is made in one byte,
// though C makes it an int, since its low byte does not depend on the high ones. What does (a comparison, a shift to the
// right) is asked whole. A volatile object is read into a temporary, once, where the program reads it.

import { CompileError } from './report.js';
import { I16, U16, U8, VOID } from './types.js';
import { binary, cast, chain, constant, isConst, qualsOf } from './tree.js';
import { inProgram, objectOf, resultOf } from './objects.js';
import { READ } from './runtime.js';

const RELATION = { '==': ['eq', 0], '!=': ['ne', 0], '<': ['lt', 0], '>=': ['ge', 0], '>': ['lt', 1], '<=': ['ge', 1] };   // (1: its operands exchanged)
const NOT = { eq: 'ne', ne: 'eq', lt: 'ge', ge: 'lt' };
const OPS = { '+': 'add', '-': 'sub', '&': 'and', '|': 'or', '^': 'xor' };
const IN_PLACE = ['+', '-', '&', '|', '^'];

const lit = (v) => ({ lit: v });
const refOf = (obj) => ({ obj, off: 0, size: obj.size });
const mask = (n) => 2 ** (8 * n) - 1;
const sized = (a, n) => ('lit' in a ? lit(Number(BigInt.asUintN(8 * n, BigInt(a.lit)))) : { ...a, size: Math.min(a.size, n) });
const isBool = (e) => ['rel', 'not', 'and', 'or'].includes(e.op) || Boolean(e.type.bool);
const signedOf = (v, n) => Number(BigInt.asIntN(8 * n, BigInt(v)));
const power = (v) => (v > 0 && Number.isInteger(Math.log2(v)) ? Math.log2(v) : -1);
const whole = (n) => (n === 3 ? 4 : n);   // (the runtime's functions: of 1, 2 or 4 bytes)
const sameObject = (d, a) => Boolean(d?.obj) && d.obj === a.obj;

// how many bytes hold a value that is never negative, by its type and what it is made of; 0 when it may be negative
function bytesOf(e) {
  if (isConst(e)) return e.v < 0 ? 0 : e.v < 256 ? 1 : e.v < 65536 ? 2 : 4;
  if (e.op === 'cast' && !e.type.bool && !e.type.bit && !e.type.field && e.e.type.size < e.type.size) { const n = bytesOf(e.e); if (n) return n; }
  if (['rel', 'not', 'and', 'or'].includes(e.op)) return 1;
  if (e.op === 'bin') {
    const l = bytesOf(e.l), r = bytesOf(e.r);
    if (e.o === '&' && (l || r)) return Math.min(l || 4, r || 4);
    if (e.o === '>>' && l) return l;
    if (l && r && ['/', '%', '|', '^'].includes(e.o)) return Math.max(l, r);
    if (l && r && e.o === '+' && Math.max(l, r) < e.type.size) return Math.max(l, r) + 1;
  }
  return e.type.signed ? 0 : e.type.size;
}
// ... and how many hold it with a sign
function signedBytesOf(e) {
  if (isConst(e)) return [1, 2].find((i) => signedOf(e.v, i) === e.v) ?? 4;
  if (e.op === 'cast' && e.type.signed && e.e.type.signed && e.e.type.size < e.type.size) return signedBytesOf(e.e);
  const n = bytesOf(e);
  return n ? Math.min(n + 1, e.type.size) : e.type.size;
}
// an expression that changes nothing and calls nothing: what is read before it is the same after
function still(e) {
  if (!e || typeof e !== 'object') return true;
  return !['assign', 'call', 'delay', 'core'].includes(e.op) && [e.e, e.l, e.r, e.c].every(still);
}

// whether an expression names a variable's object, or may reach it by a pointer or in a call
function named(e, obj) {
  if (!e || typeof e !== 'object') return false;
  if (e.op === 'const') return false;
  if (e.op === 'var') return e.sym.obj === obj;
  return !['rel', 'not', 'and', 'or', 'bin', 'un', 'cast', 'sfr', 'bit'].includes(e.op) || [e.e, e.l, e.r].some((x) => named(x, obj));
}

// where a bit-field is, for the warnings: its name, its object, its byte there (exact: which one is known), and in its struct
function whereOf({ name, e: byte }, f) {
  const names = [name], { off: inner } = byte;
  let x = byte.e, off = inner;
  while (x.op === 'member') { names.unshift(x.name); off += x.off; x = x.e; }
  const c = x.op === 'deref' ? chain(x.e) : { base: x, off: 0, indexes: [] };
  if (c.base?.op !== 'var') return null;
  return { name: `${c.base.sym.name}${c.base.type.array ? '[]' : ''}.${names.join('.')}`, obj: objectOf(c.base.sym, f), off: off + c.off, exact: !c.indexes.length, inner, struct: byte.e.type };
}
const bitsOf = ({ pos, width }) => (2 ** width - 1) << pos;   // (a bit-field's, in its byte)
const countsOf = (t) => (t.of.array ? `${t.count} x ${countsOf(t.of)}` : t.count);
// a variable, or a part of one that is known: its bytes named in the instructions themselves
function isDirect(e) {
  let x = e;
  while (x.op === 'member') x = x.e;
  if (x.op !== 'deref') return true;
  const c = chain(x.e);
  return Boolean(c.base) && !c.indexes.length;
}

/** A function (parse.js): its code, its objects (its variables, its temporaries, its result) and the functions it calls. */
export function lowerFunction(f, runtime) {
  return new Lowering(f, runtime).run();
}

class Lowering {
  constructor(f, runtime) {
    this.f = f;
    this.runtime = runtime;
    this.code = [];
    this.labels = 0;
    this.named = new Map();
    this.loops = [];
    this.free = {};
    this.used = [];
    this.temps = 0;
    this.calls = new Map();
  }
  run() {
    this.statement(this.f.body);
    this.emit({ o: 'ret', at: this.code.at(-1)?.at ?? this.f.at });
    return { name: this.f.name, fn: this.f, code: this.code, calls: this.calls };
  }

  emit(op) { this.code.push({ at: this.at, ...op }); }
  label() { return ++this.labels; }
  put(l) { this.emit({ o: 'label', l }); }
  jump(l) { this.emit({ o: 'jmp', l }); }
  // (a statement's temporaries are free after it)
  temp(n) {
    const t = (this.free[n] ??= []).pop() ?? { name: `temporary ${++this.temps}`, size: n, fn: this.f, temp: true };
    this.used.push(t);
    return refOf(t);
  }
  release() { for (const t of this.used.splice(0)) this.free[t.size].push(t); }
  move(d, a, n) { if (!(d.obj && d.obj === a.obj && d.off === a.off && a.size >= n)) this.emit({ o: 'mov', d, a, n }); return d; }

  // (an address, { addr, off, size: 2 }, is moved as a number is; to be worked on it goes to a temporary)
  solid(a) { return a.addr ? this.move(this.temp(a.size), a, a.size) : a; }

  // ---- statements
  statement(s) {
    if (s.at) this.at = s.at;
    switch (s.s) {
      case 'block': for (const x of s.list) this.statement(x); return;
      case 'expr': this.effect(s.e); break;
      case 'if': {
        const yes = this.label(), no = this.label(), end = s.no ? this.label() : no;
        this.branch(s.c, yes, no, yes);
        this.put(yes); this.statement(s.yes);
        if (s.no) { this.jump(end); this.put(no); this.statement(s.no); }
        this.put(end);
        break;
      }
      case 'while': case 'for': {
        for (const x of s.init ?? []) this.statement(x);
        const top = this.label(), body = this.label(), next = s.step ? this.label() : top, end = this.label();
        this.put(top);
        this.at = s.at;
        this.branch(s.c, body, end, body);
        this.put(body);
        this.inLoop(end, next, s.body);
        if (s.step) { this.put(next); this.statement(s.step); }
        this.at = s.at;
        this.jump(top);
        this.put(end);
        break;
      }
      case 'do': {
        const top = this.label(), next = this.label(), end = this.label();
        this.put(top);
        this.inLoop(end, next, s.body);
        this.put(next);
        this.at = s.c.at;
        this.branch(s.c, top, end, end);
        this.put(end);
        break;
      }
      case 'init': this.initial(s); break;
      case 'switch': this.switching(s); break;
      case 'case': this.put(s.l); this.statement(s.next); break;
      case 'break': this.jump(this.loops.at(-1).end); break;
      case 'continue': this.jump(this.loops.at(-1).next); break;
      case 'goto': this.jump(this.place(s.name)); break;
      case 'label': this.put(this.place(s.name)); this.statement(s.next); break;
      case 'return':
        if (s.e) {
          const d = refOf(resultOf(this.f)), n = d.size;
          this.move(d, this.value(s.e, n), n);
        }
        this.release();
        this.emit({ o: 'ret' });
        break;
      default: throw new Error(`pic16-cc: no rule for the statement '${s.s}'`);
    }
    this.release();
  }
  inLoop(end, next, body) { this.loops.push({ end, next }); this.statement(body); this.loops.pop(); }
  place(name) { if (!this.named.has(name)) this.named.set(name, this.label()); return this.named.get(name); }

  // (a function's array or struct: its values one by one, 0 where none is given)
  initial({ sym, items }) {
    const obj = objectOf(sym, this.f), given = new Set(items.flatMap(({ off, type, width }) => (width ? [] : Array.from({ length: type.size }, (_, i) => off + i))));
    // (the bit-fields that are constants, with their byte)
    const first = ({ off, width, e }) => width && !given.has(off) && isConst(e);
    for (let off = 0; off < obj.size; off++) if (!given.has(off)) this.emit({ o: 'mov', d: { obj, off, size: 1 }, a: lit(items.reduce((v, x) => (x.off === off && first(x) ? v | (x.e.v << x.pos) : v), 0)), n: 1 });
    for (const { off, type, e, pos, width } of items) {
      if (width) {
        const byte = { op: 'member', type: U8, off, e: { op: 'var', type: sym.type, sym, at: e.at }, at: e.at };
        if (!first({ off, width, e })) this.assignField({ target: { op: 'field', type, name: '', e: byte, pos, width }, e, o: null, post: false, at: e.at }, false);
        this.release();
        continue;
      }
      this.emit({ o: 'mov', d: { obj, off, size: type.size }, a: this.value(e, type.size), n: type.size });
      this.release();
    }
  }
  switching(s) {
    const end = this.label(), n = s.type.size, v = this.solid(this.value(s.e, n));
    for (const { v: k, label } of s.cases) this.emit({ o: 'br', cc: 'eq', a: v, b: sized(lit(k), n), n, signed: false, l: (label.l = this.label()) });
    this.jump(s.other ? (s.other.l = this.label()) : end);
    this.release();
    this.inLoop(end, this.loops.at(-1)?.next, s.body);
    this.put(end);
  }

  // ---- expressions: for what they do alone
  effect(e) {
    switch (e.op) {
      case 'const': return;
      case 'var': if (!e.sym.volatile) return; break;
      case 'cast': case 'un': case 'not': this.effect(e.e); return;
      case 'addr': for (const x of chain(e).indexes) this.effect(x.e); return;
      case 'bin': case 'rel': case 'comma': case 'ptradd': this.effect(e.l); this.effect(e.r); return;
      case 'assign': this.assign(e, false); return;
      case 'call': this.call(e, false); return;
      case 'delay': this.emit({ o: 'delay', cycles: e.cycles, at: e.at }); return;
      case 'core': this.emit({ o: 'core', name: e.name, at: e.at }); return;
      case 'and': case 'or': case 'cond': {
        if (e.op !== 'cond') { const end = this.label(); this.branch(e, end, end, end); this.put(end); return; }
        const l = this.label(), r = this.label(), end = this.label();
        this.branch(e.c, l, r, l);
        this.put(l); this.effect(e.l); this.jump(end);
        this.put(r); this.effect(e.r); this.put(end);
        return;
      }
      default:
    }
    this.value(e, e.type.size);   // (a register or a volatile variable, read)
  }

  // ---- ... and for their value: its `want` low bytes, in d if it is given (an object read no more after d is written)
  value(e, want, d = null) {
    switch (e.op) {
      case 'const': return sized(lit(e.v), want);
      case 'var': case 'deref': case 'member': return this.read(e, want, d);
      case 'addr': case 'ptradd': return this.pointer(e, want, d);
      case 'sfr': return this.move(d ?? this.temp(1), { sfr: e.addr, size: 1 }, 1);
      case 'bit': { const t = d ?? this.temp(1); this.emit({ o: 'getbit', d: t, sfr: e.addr, pos: e.pos, width: e.width }); return t; }
      case 'field': return this.field(e, d);
      case 'cast': return this.convert(e, want, d);
      case 'un': return e.o === '-' ? this.operate('sub', lit(0), this.value(e.e, want), want, d) : this.operate('xor', this.value(e.e, want), lit(mask(want)), want, d);
      case 'bin':
        if (e.o === '*') return this.product(e, want, d);
        if (e.o === '/' || e.o === '%') return this.quotient(e, want, d);
        return e.o === '<<' || e.o === '>>' ? this.shift(e, want, d) : this.sum(e, want, d);
      case 'rel': case 'not': case 'and': case 'or': return this.truth(e, want, d);
      case 'comma': this.effect(e.l); return this.value(e.r, want, d);
      case 'cond': {
        const l = this.label(), r = this.label(), end = this.label(), t = d ?? this.temp(want);
        this.branch(e.c, l, r, l);
        this.put(l); this.move(t, this.value(e.l, want, t), want); this.jump(end);
        this.put(r); this.move(t, this.value(e.r, want, t), want); this.put(end);
        return t;
      }
      case 'assign': return this.assign(e, true);
      case 'call': return this.call(e, true, want, d);
      default: throw new Error(`pic16-cc: no rule for the expression '${e.op}'`);
    }
  }

  // (d may be one of the operands: each byte is written after it is read, gen.js)
  operate(o, a, b, n, d) {
    if (a.addr && 'lit' in b && (o === 'add' || o === 'sub')) return { ...a, off: a.off + (o === 'add' ? 1 : -1) * signedOf(b.lit, 2) };
    if (b.addr && 'lit' in a && o === 'add') return this.operate(o, b, a, n, d);
    a = this.solid(a); b = this.solid(b);
    if ('lit' in a && 'lit' in b) {
      const x = a.lit, y = b.lit;
      return sized(lit(o === 'add' ? x + y : o === 'sub' ? x - y : Number(o === 'and' ? BigInt(x) & BigInt(y) : o === 'or' ? BigInt(x) | BigInt(y) : BigInt(x) ^ BigInt(y))), n);
    }
    if ('lit' in a && o !== 'sub') return this.operate(o, b, a, n, d);
    if ('lit' in b) {
      const y = sized(b, n).lit, all = mask(n);
      if (y === 0 && o !== 'and') return a;
      if (o === 'and' && y === all) return a;
      if (o === 'and' && y === 0) return lit(0);
      if (o === 'sub') return this.operate('add', a, sized(lit(-y), n), n, d);
    }
    // (more than two bytes are added in place: gen.js)
    if (n > 2 && o === 'add' && sameObject(d, b)) [a, b] = [b, a];
    const t = d && !(n > 2 && sameObject(d, b)) && !(n > 2 && sameObject(d, a) && d.off !== a.off) ? d : this.temp(n);
    this.emit({ o, d: t, a, b, n });
    return t;
  }
  sum(e, want, d) {
    const a = this.value(e.l, want), b = this.value(e.r, want);
    return this.operate(OPS[e.o], a, b, want, d);
  }

  shift(e, want, d) {
    // (what is never negative is shifted to the right in the bytes that hold it)
    const left = e.o === '<<', few = left ? 0 : bytesOf(e.l), signed = !few && e.type.signed, n = left ? want : few || e.type.size;
    const a = this.solid(this.value(e.l, n));
    if (e.r.op === 'const') {
      const k = e.r.v;
      if (k === 0) return a;
      if ('lit' in a) {   // (a part of the expression that is always the same: x & 0)
        const v = signed ? signedOf(a.lit, n) : a.lit;
        return sized(lit(left ? v * 2 ** k : Math.floor(v / 2 ** k)), n);
      }
      if (left && k >= 8 * n) return lit(0);
      if (!left && !signed) {
        const bytes = k >> 3;
        if (bytes >= a.size) return lit(0);
        const high = { ...a, off: a.off + bytes, size: a.size - bytes }, rest = k & 7;
        if (!rest) return high;
        const t = d && d.size >= high.size && !this.overlaps(d, high) ? d : this.temp(high.size);
        this.emit({ o: 'shr', d: t, a: high, k: rest, n: high.size });
        // (a wider d has its other bytes from the size of what is returned)
        return { ...t, size: high.size };
      }
      const t = d && d.size >= n && !this.overlaps(d, a) ? d : this.temp(n);
      this.emit({ o: left ? 'shl' : 'sar', d: t, a, k, n });
      return t;
    }
    const count = this.solid(this.value(e.r, 1)), t = this.temp(n);
    this.emit({ o: left ? 'shlv' : signed ? 'sarv' : 'shrv', d: t, a, b: count, n });
    return t;
  }
  overlaps(d, a) { return d.obj === a.obj && d.off !== a.off; }

  convert(e, want, d) {
    const from = e.e.type, to = e.type;
    if (to.bool) return isBool(e.e) && !e.e.type.bool ? this.truth(e.e, 1, d) : from.bool ? this.value(e.e, 1, d) : this.truth(e, 1, d);
    if (to.bit) return from.bit || isBool(e.e) ? this.value(e.e, 1, d) : this.operate('and', this.value(e.e, 1), lit(1), 1, d);
    if (to.field) return this.operate('and', this.value(e.e, 1), lit(2 ** to.field - 1), 1, d);
    if (want <= from.size) return sized(this.value(e.e, want, d && d.size <= want ? d : null), want);
    const a = this.solid(sized(this.value(e.e, from.size), from.size));
    if (!from.signed) return a;
    if ('lit' in a) return sized(lit(signedOf(a.lit, from.size)), want);
    const t = d ?? this.temp(want);
    this.emit({ o: 'sext', d: t, a, from: from.size, n: want });
    return t;
  }

  // 1 or 0
  truth(e, want, d) {
    const yes = this.label(), no = this.label(), end = this.label(), t = d ?? this.temp(want);
    if (!d || d.obj.temp || !named(e, d.obj)) {   // (0 before the condition, which does not read it)
      const low = { ...t, size: 1 };
      this.emit({ o: 'mov', d: t, a: lit(0), n: want });
      this.branch(e, yes, end, yes);
      this.put(yes); this.emit({ o: 'add', d: low, a: low, b: lit(1), n: 1 });
      this.put(end);
      return t;
    }
    this.branch(e, yes, no, yes);
    this.put(yes); this.emit({ o: 'mov', d: t, a: lit(1), n: want }); this.jump(end);
    this.put(no); this.emit({ o: 'mov', d: t, a: lit(0), n: want });
    this.put(end);
    return t;
  }

  // ---- a condition: to the label yes or to no; next is the one that follows
  branch(e, yes, no, next) {
    const to = (cc, op) => {
      if (next === yes) this.emit({ o: 'br', cc: NOT[cc], ...op, l: no });
      else { this.emit({ o: 'br', cc, ...op, l: yes }); if (next !== no) this.jump(no); }
    };
    switch (e.op) {
      case 'const': { const l = e.v ? yes : no; if (l !== next) this.jump(l); return; }
      case 'not': this.branch(e.e, no, yes, next); return;
      case 'and': { const m = this.label(); this.branch(e.l, m, no, m); this.put(m); this.branch(e.r, yes, no, next); return; }
      case 'or': { const m = this.label(); this.branch(e.l, yes, m, m); this.put(m); this.branch(e.r, yes, no, next); return; }
      case 'comma': this.effect(e.l); this.branch(e.r, yes, no, next); return;
      case 'cast':   // (a value that is widened, or made a _Bool, is 0 as it was)
        if (e.type.bool || (e.type.size >= e.e.type.size && !e.type.bit && !e.type.field)) { this.branch(e.e, yes, no, next); return; }
        break;
      case 'bit':
        if (e.width === 1) { to('ne', { a: { sfr: e.addr, size: 1 }, bit: e.pos }); return; }
        break;
      case 'field': {
        const a = this.byteOf(e.e);
        if (e.width === 1) to('ne', { a, bit: e.pos }); else to('ne', { a: this.operate('and', a, lit(bitsOf(e)), 1, null), b: lit(0), n: 1, signed: false });
        return;
      }
      case 'bin': if (this.bitTest(e, to)) return; break;
      case 'rel': {
        // (compared in the bytes that hold both)
        const { type } = e.l, plain = bytesOf(e.l) && bytesOf(e.r), n = plain ? Math.max(bytesOf(e.l), bytesOf(e.r)) : type.signed ? Math.max(signedBytesOf(e.l), signedBytesOf(e.r)) : type.size;
        const x = this.solid(this.value(e.l, n)), y = this.solid(this.value(e.r, n)), [cc, turned] = RELATION[e.o];
        to(cc, { a: turned ? y : x, b: turned ? x : y, n, signed: type.signed && !plain });
        return;
      }
      // (a register or a volatile variable: each of its bytes read once by the test itself)
      case 'sfr': to('ne', { a: { sfr: e.addr, size: 1 }, b: lit(0), n: 1, signed: false }); return;
      case 'var': if (e.sym.rom) break; to('ne', { a: refOf(objectOf(e.sym, this.f)), b: lit(0), n: e.type.size, signed: false }); return;
      default:
    }
    const n = e.type.size;
    to('ne', { a: this.solid(this.value(e, n)), b: lit(0), n, signed: false });
  }
  // x & 0x10: its bit tested
  bitTest(e, to) {
    if (e.o !== '&' || e.r.op !== 'const') return false;
    const k = power(sized(lit(e.r.v), e.type.size).lit);
    let x = e.l;
    while (x.op === 'cast' && !x.type.bool && !x.type.bit && !x.type.field && k < 8 * x.e.type.size) x = x.e;
    if (k < 0 || k >= 8 * x.type.size || !['var', 'sfr'].includes(x.op) || x.sym?.rom) return false;
    const a = x.op === 'sfr' ? { sfr: x.addr, size: 1 } : refOf(objectOf(x.sym, this.f));
    to('ne', { a: a.obj ? { ...a, off: k >> 3, size: 1 } : a, bit: k & 7 });
    return true;
  }

  // ---- assignments
  assign(e, needed) {
    const { target } = e;
    if (target.op === 'bit') return this.assignBit(e, needed);
    if (target.op === 'field') return this.assignField(e, needed);
    const n = target.type.size, sfr = target.op === 'sfr';
    if (!sfr && !isDirect(target)) return this.through(e, needed);
    const place = sfr ? { sfr: target.addr, size: 1 } : this.location(target).direct, plain = !sfr && !qualsOf(target).volatile && !place.obj.sym?.volatile, x = plain || sfr ? place : { ...place, volatile: true };
    const old = e.post && needed ? (plain ? this.move(this.temp(n), x, n) : this.value(target, n)) : null;
    if (e.o && !needed && !plain && n === 1 && IN_PLACE.includes(e.o) && !target.type.bool && !target.type.bit) {
      // (PORTB ^= 2: one instruction reads it, changes it and writes it)
      const b = this.value(e.by.type.size > 1 ? { op: 'cast', type: target.type, e: e.by, at: e.at } : e.by, 1);
      this.emit({ o: OPS[e.o], d: x, a: x, b, n: 1 });
      return x;
    }
    if (!plain && !needed && n === 1 && e.e.type.size === 1 && ['var', 'sfr'].includes(e.e.op)) {   // (a byte read and written through W)
      this.emit({ o: 'mov', d: x, a: e.e.op === 'sfr' ? { sfr: e.e.addr, size: 1 } : refOf(objectOf(e.e.sym, this.f)), n });
      return x;
    }
    const v = this.value(old && !plain ? this.once(e.e, target, old) : e.e, n, plain ? x : null);
    if (plain) { this.move(x, v, n); return old ?? x; }
    this.emit({ o: 'mov', d: x, a: v, n });
    return old ?? sized(v, n);
  }
  // (a volatile's x++ whose old value is used: the value read is the one changed)
  once(e, target, old) {
    if (e === target) return { op: 'var', type: target.type, sym: { obj: old.obj, type: target.type }, at: e.at };
    const copy = { ...e };
    for (const k of ['e', 'l', 'r']) if (copy[k]) copy[k] = this.once(copy[k], target, old);
    return copy;
  }

  assignBit(e, needed) {
    const { target } = e, at = { sfr: target.addr, pos: target.pos }, wide = target.width > 1;
    const old = e.post && needed ? this.value(target, 1) : null;
    if (!wide && !needed && e.o === '^' && e.by.op === 'const') {
      if (e.by.v & 1) this.emit({ o: 'xor', d: { sfr: target.addr, size: 1 }, a: { sfr: target.addr, size: 1 }, b: lit(1 << target.pos), n: 1 });
      return null;
    }
    const src = old ? this.once(e.e, target, old) : e.e;
    if (wide) {
      const v = this.value(src, 1);
      this.emit({ o: 'setfield', ...at, width: target.width, a: v });
      return old ?? v;
    }
    const inner = src.op === 'cast' && src.type.bit ? src.e : src;   // (its low bit is the bit)
    if (src.op === 'const') { this.emit({ o: 'setbit', ...at, a: lit(src.v) }); return old ?? lit(src.v); }
    if (isBool(inner) && !needed) {
      const yes = this.label(), no = this.label(), end = this.label();
      this.branch(inner, yes, no, yes);
      this.put(yes); this.emit({ o: 'setbit', ...at, a: lit(1) }); this.jump(end);
      this.put(no); this.emit({ o: 'setbit', ...at, a: lit(0) });
      this.put(end);
      return null;
    }
    const v = needed ? this.value(src, 1) : this.value(inner, 1);
    this.emit({ o: 'setbit', ...at, a: sized(v, 1) });
    return old ?? v;
  }

  // ---- bit-fields: the byte they are in, read where it is (volatile: once)
  byteOf(byte) {
    const c = isDirect(byte) && this.location(byte).direct;
    return c ? this.marked(c, byte) : this.value(byte, 1);
  }
  marked(place, byte) { return qualsOf(byte).volatile ? { ...place, volatile: true } : place; }
  field(e, d) {
    const { pos, width } = e;
    if (width === 1 && pos > 1) return this.truth(e, 1, d);
    const v = pos ? this.shift({ op: 'bin', o: '>>', type: U8, l: e.e, r: constant(pos, I16, e.at), at: e.at }, 1, null) : this.value(e.e, 1);
    return pos + width === 8 ? v : this.operate('and', v, lit(2 ** width - 1), 1, d);
  }
  // (its byte read, changed and written. What is constant, and a field of one bit, by one instruction that changes no other bit: the
  // interrupt may change the others)
  assignField(e, needed) {
    const { target } = e, { pos, e: byte } = target, all = bitsOf(target), one = target.width === 1 && !needed;
    const direct = isDirect(byte) ? this.marked(this.location(byte).direct, byte) : null;
    let place = null, old = null, src = e.e;
    const field = whereOf(target, this.f), at = () => { if (direct) return direct; this.point(place ?? this.location(byte)); return { sfr: 0, size: 1 }; };
    const change = (o, k) => { const x = at(); this.emit({ o, d: x, a: x, b: lit(k), n: 1, field }); };
    if (e.o) {
      if (!direct) place = this.location(byte, still(e.by));
      if (!needed && isConst(e.by) && ['|', '^', '&'].includes(e.o) && !target.type.bool) {
        const k = (e.by.v << pos) & all;
        change(OPS[e.o], e.o === '&' ? k | (~all & 0xff) : k);
        return null;
      }
      const x = this.move(this.temp(1), at(), 1);
      old = this.move(this.temp(1), this.field({ ...target, e: { op: 'var', type: U8, sym: { obj: x.obj, type: U8 }, at: e.at } }, null), 1);
      src = this.once(src, target, old);
    }
    if (one && !isConst(src)) {
      const inner = src.op === 'cast' ? src.e : src, is = target.type.bool || src.op !== 'cast' || isBool(inner) ? src.op === 'cast' && !target.type.bool ? inner : src : binary('&', inner, constant(1, I16, e.at), e.at);
      if (!direct) place ??= this.location(byte, still(src));
      const yes = this.label(), no = this.label(), end = this.label();
      this.branch(is, yes, no, yes);
      this.put(yes); change('or', all); this.jump(end);
      this.put(no); change('and', ~all & 0xff);
      this.put(end);
      return null;
    }
    const v = this.solid(this.value(src, 1));
    if ('lit' in v && (v.lit === 0 || (v.lit << pos) === all)) { if (v.lit) change('or', all); else change('and', ~all & 0xff); return v; }
    let bits = 'lit' in v ? lit(v.lit << pos) : v;
    if (pos && !('lit' in v)) { bits = this.temp(1); this.emit({ o: 'shl', d: bits, a: v, k: pos, n: 1 }); }
    const x = at(), now = this.move(this.temp(1), x, 1);
    this.emit({ o: 'and', d: now, a: now, b: lit(~all & 0xff), n: 1 });
    this.emit({ o: 'or', d: now, a: now, b: bits, n: 1 });
    this.emit({ o: 'mov', d: x, a: now, n: 1, field, back: true });
    return e.post ? old : v;
  }

  // ---- a call: its arguments first, all of them, then its parameters (an argument may call the same function)
  call(e, needed, want = 0, d = null) {
    const { fn } = e, args = e.args.map((a) => this.value(a, a.type.size));
    return this.enter(fn, args, e.at, needed ? resultOf(fn) : null, want, d);
  }
  enter(fn, args, at, result, want, d) {
    if (!this.calls.has(fn)) this.calls.set(fn, at);
    args.forEach((a, i) => this.emit({ o: 'mov', d: refOf(objectOf(fn.params[i], fn)), a, n: fn.params[i].type.size }));
    this.emit({ o: 'call', fn, at });
    if (!result) return null;
    const r = refOf(result);
    return d ? this.move(d, r, want) : this.move(this.temp(r.size), r, r.size);
  }

  // ---- products and divisions: a shift where the constant is a power of 2, or one of the runtime's functions (runtime.js)
  product(e, want, d) {
    const [l, r] = isConst(e.l) ? [e.r, e.l] : [e.l, e.r];
    if (isConst(r)) {
      const k = sized(lit(r.v), want).lit, n = power(k);
      if (k === 0) { this.effect(l); return lit(0); }
      if (n >= 0) return n === 0 ? this.value(l, want, d) : this.shift({ op: 'bin', o: '<<', type: e.type, l, r: constant(n, I16, e.at), at: e.at }, want, d);
    }
    // (the second is the one counted down to 0: the shorter)
    const n = whole(want);
    let a = this.value(l, n), b = this.value(r, n);
    if (!('lit' in b) && a.size < b.size) [a, b] = [b, a];
    const fn = this.runtime.get('multiply', n);
    return this.enter(fn, [a, b], e.at, resultOf(fn), want, d);
  }
  quotient(e, want, d) {
    const n = bytesOf(e.l), m = bytesOf(e.r), k = isConst(e.r) ? power(e.r.v) : -1, rest = e.o === '%';
    if (n && k >= 0) {
      if (k === 0) { if (rest) { this.effect(e.l); return lit(0); } return this.value(e.l, want, d); }
      const unsigned = { ...e.type, signed: false };
      return rest ? this.operate('and', this.value(e.l, want), sized(lit(e.r.v - 1), want), want, d)
        : this.shift({ op: 'bin', o: '>>', type: unsigned, l: { ...e.l, type: unsigned }, r: constant(k, I16, e.at), at: e.at }, want, null);
    }
    const size = n && m ? whole(Math.max(n, m)) : e.type.size, a = this.value(e.l, size), b = this.value(e.r, size);
    const fn = this.runtime.get(n && m ? 'divide' : 'divideSigned', size);
    return sized(this.enter(fn, [a, b, lit(0)], e.at, rest ? objectOf(fn.params[2], fn) : resultOf(fn), size, null), want);
  }

  // ---- what is read or written by its place: { direct (its bytes) }; or in the data memory by FSR { p (a pointer) or base
  // (an object), index (a byte, or null), off }; or { a } (an address of either memory, a const's)
  location(e, lasting = true) {
    let off = 0, x = e;
    while (x.op === 'member') { off += x.off; x = x.e; }
    const c = x.op === 'deref' ? chain(x.e) : { base: x, root: null, off: 0, indexes: [] };
    off += c.off;
    const size = e.type.size, keep = (a) => (lasting || !a || 'lit' in a || a.obj?.temp ? a : this.move(this.temp(a.size), a, a.size));
    if (c.base) {
      if (c.base.op !== 'var') {   // (a struct that a function gives)
        const v = this.value(c.base, c.base.type.size);
        return { direct: { ...v, off: v.off + off, size } };
      }
      const obj = objectOf(c.base.sym, this.f);
      if (!c.indexes.length && (off < 0 || off + size > obj.size)) throw new CompileError(e.at, `this is outside ${obj.name}: it has ${c.base.type.array ? `${countsOf(c.base.type)} elements` : `${obj.size} byte(s)`}`);
      if (!inProgram(obj)) return c.indexes.length ? { base: { addr: obj }, index: keep(this.solid(this.index(c.indexes, 1))), off } : { direct: { obj, off, size } };
      const at = { addr: obj, off, size: 2 };
      return { a: c.indexes.length ? this.operate('add', this.index(c.indexes, 2), at, 2, null) : at };
    }
    const p = this.value(c.root, 2);
    if (!c.root.type.const) return { p: keep(this.solid(p)), index: c.indexes.length ? keep(this.solid(this.index(c.indexes, 1))) : null, off };
    const from = this.operate('add', p, sized(lit(off), 2), 2, null);
    return { a: c.indexes.length ? this.operate('add', this.index(c.indexes, 2), from, 2, null) : from };
  }
  // (the bytes further that its indexes say, their sum: its low byte is enough in the data memory, where an object is in one bank)
  index(list, want) {
    let sum = lit(0);
    for (const { e, size } of list) sum = this.operate('add', this.value(size === 1 ? e : binary('*', cast(e, U16), constant(size, U16, e.at), e.at), want), sum, want, null);
    return sum;
  }
  point({ p, base, index, off }) { this.emit({ o: 'point', p, base, index, off }); }
  read(e, want, d) {
    const place = this.location(e), n = d ? want : e.type.size;
    if (place.direct) return e.type.struct || !(qualsOf(e).volatile || place.direct.obj.sym?.volatile) ? place.direct : this.move(d ?? this.temp(n), { ...place.direct, volatile: true }, n);
    const t = d ?? this.temp(n);
    if (place.a) {
      if (!this.calls.has(READ)) this.calls.set(READ, e.at);
      this.emit({ o: 'fetch', d: t, a: place.a, n, fn: READ });
      return t;
    }
    this.point(place);
    this.emit({ o: 'load', d: t, n });
    return t;
  }
  // a pointer's value: the address it starts from, and what is added to it
  pointer(e, want, d) {
    const c = chain(e);
    let p;
    if (c.base) {
      if (c.base.op !== 'var') throw new CompileError(e.at, 'what a function gives has no address');
      p = { addr: objectOf(c.base.sym, this.f), off: c.off, size: 2 };
    } else p = this.operate('add', this.value(c.root, 2), sized(lit(c.off), 2), 2, c.indexes.length ? null : d);
    if (c.indexes.length) p = this.operate('add', p, this.index(c.indexes, 2), 2, d);
    return sized(p, want);
  }
  // an assignment to a place that FSR reaches
  through(e, needed) {
    const { target } = e, n = target.type.size, indf = { sfr: 0, size: 1 };
    if (!e.o) {
      const v = this.value(e.e, n);
      this.point(this.location(target));
      this.emit({ o: 'store', a: v, n });
      return sized(v, n);
    }
    const place = this.location(target, still(e.by));
    if (!needed && n === 1 && IN_PLACE.includes(e.o) && !target.type.bool) {
      const b = this.solid(this.value(cast(e.by, target.type, e.at), 1));
      this.point(place);
      this.emit({ o: OPS[e.o], d: indf, a: indf, b, n: 1 });
      return null;
    }
    const old = this.temp(n);
    this.point(place);
    this.emit({ o: 'load', d: old, n });
    const v = this.value(this.once(e.e, target, old), n);
    this.point(place);
    this.emit({ o: 'store', a: v, n });
    return e.post ? old : sized(v, n);
  }
}

// silinx-pic24/pic16-cc - a function's tree made three-address code (#10325): a list of simple operations on bytes' groups,
// { o, … , n (how many bytes), at }, between labels. An operand is a constant { lit } or an object's bytes { obj, off, size }
// or a register { sfr, size: 1 }; its bytes past its size are 0, so a value that is widened without a sign needs no code.
//
// An expression is asked for its `want` low bytes, never more than its type has: a sum kept in a char is made in one byte,
// though C makes it an int, since its low byte does not depend on the high ones. What does (a comparison, a shift to the
// right) is asked whole. A volatile object is read into a temporary, once, where the program reads it.

import { CompileError } from './report.js';
import { VOID } from './types.js';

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
const power = (v) => (v > 0 && (v & (v - 1)) === 0 ? Math.log2(v) : -1);

/** A function (parse.js): its code, its objects (its variables, its temporaries, its result) and the functions it calls. */
export function lowerFunction(f) {
  return new Lowering(f).run();
}
/** A function's result, where it leaves it. */
const resultOf = (f) => (f.type === VOID ? null : (f.result ??= { name: `${f.name}'s result`, size: f.type.size, fn: f }));
/** A variable's object: the program's (global) or its function's. */
const objectOf = (sym, fn) => (sym.obj ??= { name: sym.name, size: sym.type.size, fn: sym.global ? null : fn, sym });

class Lowering {
  constructor(f) {
    this.f = f;
    this.code = [];
    this.labels = 0;
    this.named = new Map();
    this.loops = [];
    this.free = { 1: [], 2: [] };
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
    const t = this.free[n].pop() ?? { name: `temporary ${++this.temps}`, size: n, fn: this.f, temp: true };
    this.used.push(t);
    return refOf(t);
  }
  release() { for (const t of this.used.splice(0)) this.free[t.size].push(t); }
  move(d, a, n) { if (!(d.obj && d.obj === a.obj && d.off === a.off && a.size >= n)) this.emit({ o: 'mov', d, a, n }); return d; }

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

  // ---- expressions: for what they do alone
  effect(e) {
    switch (e.op) {
      case 'const': return;
      case 'var': if (!e.sym.volatile) return; break;
      case 'cast': case 'un': case 'not': this.effect(e.e); return;
      case 'bin': case 'rel': case 'comma': this.effect(e.l); this.effect(e.r); return;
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
    if (e.op !== 'const' && e.type.size === 4) throw new CompileError(e.at, 'a value of 32 bits that is not constant is not supported yet');
    switch (e.op) {
      case 'const': return sized(lit(e.v), want);
      case 'var': {
        const a = refOf(objectOf(e.sym, this.f));
        return e.sym.volatile ? this.move(d ?? this.temp(a.size), a, d ? want : a.size) : a;
      }
      case 'sfr': return this.move(d ?? this.temp(1), { sfr: e.addr, size: 1 }, 1);
      case 'bit': { const t = d ?? this.temp(1); this.emit({ o: 'getbit', d: t, sfr: e.addr, pos: e.pos, width: e.width }); return t; }
      case 'cast': return this.convert(e, want, d);
      case 'un': return e.o === '-' ? this.operate('sub', lit(0), this.value(e.e, want), want, d) : this.operate('xor', this.value(e.e, want), lit(mask(want)), want, d);
      case 'bin': return e.o === '<<' || e.o === '>>' ? this.shift(e, want, d) : this.sum(e, want, d);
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
    const all = mask(n);
    if ('lit' in a && 'lit' in b) {
      const x = a.lit, y = b.lit;
      return sized(lit(o === 'add' ? x + y : o === 'sub' ? x - y : o === 'and' ? x & y : o === 'or' ? x | y : x ^ y), n);
    }
    if ('lit' in a && o !== 'sub') return this.operate(o, b, a, n, d);
    if ('lit' in b) {
      const y = b.lit & all;
      if (y === 0 && o !== 'and') return a;
      if (o === 'and' && y === all) return a;
      if (o === 'and' && y === 0) return lit(0);
      if (o === 'sub') return this.operate('add', a, sized(lit(-y), n), n, d);
    }
    const t = d ?? this.temp(n);
    this.emit({ o, d: t, a, b, n });
    return t;
  }
  sum(e, want, d) {
    const a = this.value(e.l, want), b = this.value(e.r, want);
    return this.operate(OPS[e.o], a, b, want, d);
  }

  shift(e, want, d) {
    const left = e.o === '<<', full = e.type.size, n = left ? want : full;
    const a = this.value(e.l, n);
    if (e.r.op === 'const') {
      const k = e.r.v;
      if (k === 0) return a;
      if ('lit' in a) {   // (a part of the expression that is always the same: x & 0)
        const v = !left && e.type.signed ? signedOf(a.lit, n) : a.lit;
        return sized(lit(left ? v * 2 ** k : Math.floor(v / 2 ** k)), n);
      }
      if (left && k >= 8 * n) return lit(0);
      if (!left && !e.type.signed) {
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
    const count = this.value(e.r, 1), t = this.temp(n);
    this.emit({ o: left ? 'shlv' : e.type.signed ? 'sarv' : 'shrv', d: t, a, b: count, n });
    return t;
  }
  overlaps(d, a) { return d.obj === a.obj && d.off !== a.off; }

  convert(e, want, d) {
    const from = e.e.type, to = e.type;
    if (to.bool) return isBool(e.e) && !e.e.type.bool ? this.truth(e.e, 1, d) : from.bool ? this.value(e.e, 1, d) : this.truth(e, 1, d);
    if (to.bit) return from.bit || isBool(e.e) ? this.value(e.e, 1, d) : this.operate('and', this.value(e.e, 1), lit(1), 1, d);
    if (to.field) return this.operate('and', this.value(e.e, 1), lit(2 ** to.field - 1), 1, d);
    if (want <= from.size) return sized(this.value(e.e, want, d && d.size <= want ? d : null), want);
    const a = sized(this.value(e.e, from.size), from.size);
    if (!from.signed) return a;
    if ('lit' in a) return sized(lit(signedOf(a.lit, from.size)), want);
    const t = d ?? this.temp(want);
    this.emit({ o: 'sext', d: t, a, from: from.size, n: want });
    return t;
  }

  // 1 or 0
  truth(e, want, d) {
    const yes = this.label(), no = this.label(), end = this.label(), t = d ?? this.temp(want);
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
      case 'bin': if (this.bitTest(e, to)) return; break;
      case 'rel': {
        const { type } = e.l, n = type.size;
        if (n === 4) throw new CompileError(e.at, 'a comparison of 32 bits is not supported yet');
        const x = this.value(e.l, n), y = this.value(e.r, n), [cc, turned] = RELATION[e.o];
        to(cc, { a: turned ? y : x, b: turned ? x : y, n, signed: type.signed });
        return;
      }
      // (a register or a volatile variable: each of its bytes read once by the test itself)
      case 'sfr': to('ne', { a: { sfr: e.addr, size: 1 }, b: lit(0), n: 1, signed: false }); return;
      case 'var': to('ne', { a: refOf(objectOf(e.sym, this.f)), b: lit(0), n: e.type.size, signed: false }); return;
      default:
    }
    const n = e.type.size;
    to('ne', { a: this.value(e, n), b: lit(0), n, signed: false });
  }
  // x & 0x10: its bit tested
  bitTest(e, to) {
    if (e.o !== '&' || e.r.op !== 'const') return false;
    const k = power(e.r.v & mask(e.type.size));
    let x = e.l;
    while (x.op === 'cast' && !x.type.bool && !x.type.bit && !x.type.field && k < 8 * x.e.type.size) x = x.e;
    if (k < 0 || k >= 8 * x.type.size || !['var', 'sfr'].includes(x.op) || x.sym?.volatile) return false;
    const a = x.op === 'sfr' ? { sfr: x.addr, size: 1 } : refOf(objectOf(x.sym, this.f));
    to('ne', { a: a.obj ? { ...a, off: k >> 3, size: 1 } : a, bit: k & 7 });
    return true;
  }

  // ---- assignments
  assign(e, needed) {
    const { target } = e;
    if (target.op === 'bit') return this.assignBit(e, needed);
    const n = target.type.size, sfr = target.op === 'sfr';
    const x = sfr ? { sfr: target.addr, size: 1 } : refOf(objectOf(target.sym, this.f)), plain = !sfr && !target.sym.volatile;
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

  // ---- a call: its arguments first, all of them, then its parameters (an argument may call the same function)
  call(e, needed, want = 0, d = null) {
    const { fn } = e, args = e.args.map((a) => this.value(a, a.type.size));
    if (!this.calls.has(fn)) this.calls.set(fn, e.at);
    args.forEach((a, i) => this.emit({ o: 'mov', d: refOf(objectOf(fn.params[i], fn)), a, n: fn.params[i].type.size }));
    this.emit({ o: 'call', fn, at: e.at });
    if (!needed) return null;
    const r = refOf(resultOf(fn));
    return d ? this.move(d, r, want) : this.move(this.temp(r.size), r, r.size);
  }
}

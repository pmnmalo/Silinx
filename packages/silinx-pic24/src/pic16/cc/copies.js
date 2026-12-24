// silinx-pic24/pic16-cc - the copies that need not be made (#10325): an operation reads a variable where it is, not from a
// temporary it was copied to, and leaves its result in the variable, not in a temporary copied to it. On a function's
// three-address code (lower.js), inside its blocks: between two labels or jumps.
//
// A volatile variable or a register is still read once, and written once, where the program does: it is passed over no other
// one, no call and nothing that FSR reaches; and an operation that writes its result in more than one step (a shift) does so
// in a temporary. The registers that the compiler itself uses are left as they are.

import { REG } from '../device.js';

const OWN = [0, REG.STATUS, REG.FSR, REG.PCL, REG.PCLATH];   // (0: INDF)
const READS = ['a', 'b', 'p', 'index'], APART = ['call', 'core', 'delay'];
const LOGIC = ['and', 'or', 'xor'], SUMS = ['add', 'sub'];

const width = (op) => op.n ?? 1;
const isVolatile = (x) => x?.sfr !== undefined || Boolean(x?.volatile || x?.obj?.sym?.volatile);
const isPlace = (x) => Boolean(x) && !x.addr && !('lit' in x) && !OWN.includes(x.sfr);
const sameThing = (x, y) => Boolean(x && y) && (x.sfr !== undefined ? x.sfr === y.sfr : x.obj !== undefined && x.obj === y.obj);
const readsOf = (op) => READS.filter((k) => op[k]).map((k) => op[k]);
const reads = (op, t) => readsOf(op).some((x) => x.obj === t);
const whole = (op, t) => op.d?.obj === t && op.d.off === 0 && width(op) >= t.size;
const throughFsr = (op) => ['load', 'store'].includes(op.o) || [op.d, ...readsOf(op)].some((x) => x?.sfr === 0);
// (a fetch reads the data memory too, by a pointer to a const)
const readsAnywhere = (op) => throughFsr(op) || op.o === 'fetch';
const seen = (op) => APART.includes(op.o) || throughFsr(op) || ['getbit', 'setbit', 'setfield'].includes(op.o) || [op.d, ...readsOf(op)].some(isVolatile);

// (two volatile variables that one expression reads: in either order)
const onlyReads = (op) => !throughFsr(op) && ['mov', 'sext', 'br', 'shl', 'shr', 'sar', ...LOGIC, ...SUMS].includes(op.o) && !isVolatile(op.d) && readsOf(op).every((x) => x.sfr === undefined);

/** The code of a function f, with fewer copies. */
export const withoutCopies = (code, f) => new Copies(code, f).run();

class Copies {
  constructor(code, f) { this.f = f; this.list = [...code]; this.live = liveAfter(code); }
  run() {
    const { list } = this;
    for (let changed = true; changed;) {
      changed = false;
      for (let i = list.length - 1; i >= 0; i--) if (list[i]?.o === 'mov' && (this.forward(i) || this.backward(i) || this.before(i))) changed = true;
    }
    return list.filter(Boolean);
  }

  // The memory of two functions that this one calls may be the same (memory.js): g's result and h's first parameter
  apart(x, y) { return [x, y].every((z) => z.obj?.fn && z.obj.fn !== this.f) && x.obj.fn !== y.obj.fn; }
  // whether n bytes from x and m from y may have one in common
  meet(x, n, y, m) { return this.apart(x, y) || (sameThing(x, y) && (x.sfr !== undefined || (x.off < y.off + m && y.off < x.off + n))); }
  writesTo(op, x, n) { return Boolean(op.d) && this.meet(op.d, width(op), x, n); }

  // whether nothing reads t after list[i], before it is written again
  isDead(i, t) {
    for (let j = i; j < this.list.length; j++) {
      const op = this.list[j];
      if (op && j > i) { if (reads(op, t)) return false; if (whole(op, t)) return true; }
      if (this.live.has(j)) return !this.live.get(j).has(t);
    }
    return true;
  }

  // ---- t = x; ... t ...: x in t's place
  forward(i) {
    const { list, live } = this, { d, a: x, n } = list[i], t = d.obj;
    if (!t?.temp || d.off !== 0 || n < t.size || !isPlace(x) || x.obj === t) return false;
    const once = isVolatile(x), made = [];
    for (let j = i + 1; ; j++) {
      if (live.has(j - 1)) return false;
      const op = list[j];
      if (!op) continue;
      if (APART.includes(op.o)) return false;
      const used = READS.filter((k) => op[k]?.obj === t);
      if (used.length) {
        if (once && used.length > 1) return false;
        const changed = { ...op };
        for (const k of used) changed[k] = part(x, op[k]);
        if (!this.allowed(changed)) return false;
        made.push([j, changed]);
        if (this.isDead(j, t)) break;
        if (once) return false;
      } else if (once && seen(op) && !(x.obj && onlyReads(op))) return false;
      if (op.d?.obj === t || this.writesTo(op, x, n) || (throughFsr(op) && !x.obj.temp)) return false;
    }
    for (const [j, op] of made) list[j] = op;
    list[i] = null;
    return true;
  }

  // ---- t = x; x = x + 1; ... t ... (*p++): what reads t done before x changes, from x
  before(i) {
    const { list, live } = this, { d, a: x, n } = list[i], t = d.obj, next = (j) => { while (!live.has(j) && !list[++j]); return live.has(j) && !list[j] ? -1 : j; };
    if (!t?.temp || d.off !== 0 || n < t.size || !isPlace(x) || isVolatile(x) || live.has(i)) return false;
    const j = next(i), step = list[j];
    if (!step || live.has(j) || !SUMS.includes(step.o) || !step.b || !('lit' in step.b) || !sameThing(step.d, x) || !sameThing(step.a, x) || step.d.off !== x.off || step.a.off !== x.off) return false;
    const k = next(j), op = list[k];
    if (!op || live.has(k) || !['point', 'fetch', 'mov', ...LOGIC, ...SUMS].includes(op.o) || !this.isDead(k, t)) return false;
    if (!reads(op, t) || readsOf(op).some((y) => y.obj !== t && this.meet(y, y.size, step.d, width(step))) || this.writesTo(op, step.d, width(step)) || [op.d, ...readsOf(op)].some((y) => y?.sfr === 0)) return false;
    const changed = { ...op };
    for (const r of READS) if (op[r]?.obj === t) changed[r] = part(x, op[r]);
    list[i] = null; list[j] = changed; list[k] = step;
    return true;
  }

  // ---- t = a + b; x = t: x = a + b
  backward(i) {
    const { list, live } = this, { d: x, a, n } = list[i], t = a.obj;
    if (!t?.temp || a.off !== 0 || !isPlace(x) || x.obj === t || !this.isDead(i, t)) return false;
    const once = isVolatile(x);
    for (let j = i - 1; j >= 0 && !live.has(j); j--) {
      const op = list[j];
      if (!op) continue;
      if (op.d?.obj === t) {
        const w = width(op), rest = n - w;
        if (op.d.off !== 0 || w > n || a.size < w || (rest && a.size > w)) return false;
        const made = { ...op, d: { ...x, size: w } };
        if (!this.allowed(made)) return false;
        list[j] = made;
        list[i] = rest ? { ...list[i], d: { ...x, off: x.off + w, size: rest }, a: { lit: 0 }, n: rest } : null;   // (its other bytes)
        return true;
      }
      if (reads(op, t) || APART.includes(op.o) || (once ? seen(op) || readsAnywhere(op) : readsAnywhere(op) && !x.obj.temp)) return false;
      if (this.writesTo(op, x, n) || readsOf(op).some((y) => this.meet(y, y.size, x, n))) return false;
    }
    return false;
  }

  // whether the instructions of an operation (gen.js) may leave its result where one of its operands is, and write it but
  // once where it is volatile
  allowed(op) {
    const { d } = op;
    if (!d) return true;
    const n = width(op), long = SUMS.includes(op.o) && n > 2;
    for (const k of READS) {
      const y = op[k];
      if (!y || !this.meet(y, y.size, d, n)) continue;
      if (this.apart(y, d) ? n > 1 : d.sfr === undefined && (y.off !== d.off || (long && k === 'b'))) return false;
    }
    if (!isVolatile(d)) return true;
    return ['mov', 'load', 'fetch', ...LOGIC].includes(op.o) || (op.o === 'getbit' && op.width === 1)
      || (SUMS.includes(op.o) && (!long || (sameThing(op.a, d) && op.a.off === d.off)));
  }
}

// The temporaries still read after each block, by the position of its last operation: what is done inside a block changes
// none of them.
function liveAfter(list) {
  const labels = new Map(), blocks = [];
  let block = null;
  list.forEach((op, at) => {
    if (op.o === 'label') block = null;
    if (!block) blocks.push(block = { ops: [], in: new Set(), out: new Set(), end: 0 });
    block.end = at;
    if (op.o === 'label') labels.set(op.l, block);
    block.ops.push(op);
    if (['jmp', 'br', 'ret'].includes(op.o)) block = null;
  });
  for (let changed = true; changed;) {
    changed = false;
    for (let i = blocks.length - 1; i >= 0; i--) {
      const { ops } = blocks[i], last = ops.at(-1), next = [];
      if (['jmp', 'br'].includes(last.o)) next.push(labels.get(last.l));
      if (!['jmp', 'ret'].includes(last.o) && blocks[i + 1]) next.push(blocks[i + 1]);
      const now = new Set(next.flatMap((b) => [...b.in]));
      blocks[i].out = new Set(now);
      for (const op of [...ops].reverse()) {
        if (op.d?.obj?.temp && whole(op, op.d.obj)) now.delete(op.d.obj);
        for (const x of readsOf(op)) if (x.obj?.temp) now.add(x.obj);
      }
      if (now.size !== blocks[i].in.size) { blocks[i].in = now; changed = true; }
    }
  }
  return new Map(blocks.map((b) => [b.end, b.out]));
}
// the part of x that `use` is of its copy
function part(x, use) {
  const size = Math.min(x.size - use.off, use.size);
  return size <= 0 ? { lit: 0 } : x.sfr !== undefined ? { ...x, size } : { ...x, off: x.off + use.off, size };
}

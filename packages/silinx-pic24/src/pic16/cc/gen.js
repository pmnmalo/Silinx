// silinx-pic24/pic16-cc - the three-address code (lower.js) made PIC16 instructions (#10325), byte by byte through W: a list
// of { op, f (the byte it works on: { obj, off } or { sfr }), b (a bit), k (a literal), d (its destination: 'W' or 'F'), l (a
// label), at }, of { label } and of { call }. The banks and the pages are asm.js's.
//
// A skip's next instruction works on the same byte as the skip, on W, or is a GOTO: no bank can be chosen between them
// (asm.js stops the build if one had to be); { bank: f } has it chosen before the skip.
//
// Through FSR: a pointer's low byte goes to FSR and its bit 8 to IRP; { irp: obj } sets it as an object's address asks. What
// is written through INDF may be any variable, so W is then known to hold none of them.

import { REG, C, Z, IRP } from '../device.js';
import { delayCode } from './delay.js';

/** The compiler's own bytes: the first four of those that every bank of the chip sees. */
export const scratchOf = ({ shared: [first] }) => [0, 1, 2, 3].map((i) => first + i);
const STATUS = { sfr: REG.STATUS }, FSR = { sfr: REG.FSR }, INDF = { sfr: 0 };
const flag = (m) => Math.log2(m);
const stays = (x) => x.sfr === undefined && !x.volatile && !x.obj?.sym?.volatile;
// (what Z tells of: the result of these, in W or in their byte; W itself, among what `z` lists)
const TO_Z = ['ADDWF', 'SUBWF', 'ANDWF', 'IORWF', 'XORWF', 'MOVF', 'COMF', 'INCF', 'DECF', 'CLRF', 'ADDLW', 'SUBLW', 'ANDLW', 'IORLW', 'XORLW'], W = { w: true };
const same = (x, y) => (x.sfr !== undefined ? x.sfr === y.sfr : x.obj !== undefined && x.obj === y.obj && x.off === y.off);

/** The reading of a byte of either memory (runtime.js READ): its address in the first two of the compiler's bytes, the byte in
 *  W. In the program memory each byte is a RETLW, and a jump to it comes back with it. */
export function readingCode(device) {
  const g = new Generator(device), [low, high] = g.scratch;
  g.bit('BTFSS', high, 7); g.go('data');
  g.ins('MOVF', { f: high, d: 'W' }); g.ins('MOVWF', { f: { sfr: REG.PCLATH } });
  g.ins('MOVF', { f: low, d: 'W' }); g.ins('MOVWF', { f: { sfr: REG.PCL } });
  g.label('data');
  g.ins('MOVF', { f: low, d: 'W' }); g.ins('MOVWF', { f: FSR });
  g.upper(high);
  g.ins('MOVF', { f: INDF, d: 'W' }); g.ins('RETURN');
  return g.out;
}

/** A function's instructions. */
export function generate({ code }, device) {
  return new Generator(device).run(code);
}

/** The interrupts off: GIE cleared until it reads 0 (one that comes as it is cleared would set it again as it returns). */
export const interruptsOff = (l, at) => [{ label: l }, { op: 'BCF', f: { sfr: REG.INTCON }, b: 7, at }, { op: 'BTFSC', f: { sfr: REG.INTCON }, b: 7, at }, { op: 'GOTO', l, at }];

class Generator {
  constructor(device) { this.scratch = scratchOf(device).map((a) => ({ sfr: a })); this.out = []; this.locals = 0; this.w = []; this.z = []; }
  run(code) {
    for (const op of code) {
      this.at = op.at;
      const rule = this[`op_${op.o}`];
      if (!rule) throw new Error(`pic16-cc: no rule for '${op.o}'`);
      rule.call(this, op);
    }
    return tidy(this.out);
  }

  // ---- what is written, and what W holds since ({ lit } or a byte of an object; a register's or a volatile variable's may
  // change by itself: read each time)
  ins(op, o = {}) { this.flags(op, o); this.out.push({ op, at: this.at, ...o }); }
  label(l) { this.out.push({ label: l }); this.w = []; this.z = []; }
  // the bytes that are 0 when Z is 1 (after a skip nothing is known of an instruction's result)
  flags(op, { f, d, b }) {
    const to = !f || d === 'W' ? W : f, maybe = SKIPS.includes(this.out.at(-1)?.op), known = to === W || stays(to);
    if (TO_Z.includes(op)) { this.z = maybe || !known ? [] : [to]; return; }
    if (['BTFSC', 'BTFSS', 'GOTO', 'NOP', 'CLRWDT'].includes(op)) return;
    if (['CALL', 'RETURN', 'SLEEP'].includes(op) || (f?.sfr === REG.STATUS && b !== flag(C) && b !== flag(IRP))) { this.z = []; return; }
    if (op === 'MOVWF' && !maybe && known && this.z.includes(W)) { this.z.push(to); return; }
    this.z = f?.sfr === INDF.sfr && to !== W ? this.z.filter((x) => x === W) : this.z.filter((x) => x !== to && !same(x, to));
  }
  zeroSaid(x) { return stays(x) && this.z.some((y) => same(x, y)); }
  local() { return `.${++this.locals}`; }
  // (a byte written: W's copies of it are old; by INDF, of any variable)
  wrote(x) { this.w = this.w.filter((y) => 'lit' in y || (x.sfr !== INDF.sfr && !same(x, y))); }
  holds(x) { return this.w.some((y) => ('lit' in x ? y.lit === x.lit : same(x, y))); }
  byte(a, i) { return a.addr ? (i > 1 || i >= a.size ? { lit: 0 } : { ref: a.addr, off: a.off, part: i }) : 'lit' in a ? { lit: Math.floor(a.lit / 2 ** (8 * i)) & 0xff } : i >= a.size ? { lit: 0 } : a.sfr !== undefined ? { sfr: a.sfr } : { obj: a.obj, off: a.off + i, volatile: a.volatile }; }

  load(x) {
    if (this.holds(x)) return;
    if (x.ref) { this.ins('MOVLW', { k: x }); this.w = []; return; }
    if ('lit' in x) this.ins('MOVLW', { k: x.lit });
    else this.ins('MOVF', { f: x, d: 'W' });
    this.w = stays(x) ? [x] : [];
  }
  store(x) {
    this.ins('MOVWF', { f: x });
    this.wrote(x);
    if (stays(x)) this.w.push(x);
  }
  // (an operation on W: ADDLW…; one on a byte, its result in W or in the byte)
  onW(op, k) { this.ins(op, { k }); this.w = []; }
  on(op, f, d) {
    this.ins(op, { f, d });
    if (d === 'W') this.w = []; else this.wrote(f);
  }
  clear(x) { this.ins('CLRF', { f: x }); this.wrote(x); }
  bit(op, f, b) { this.ins(op, { f, b }); if (op === 'BCF' || op === 'BSF') this.wrote(f); }
  // the next instruction only if the flag is 1 (or 0)
  ifFlag(m, is) { this.bit(is ? 'BTFSC' : 'BTFSS', STATUS, flag(m)); }
  go(l) { this.ins('GOTO', { l }); }

  // ---- the operations
  op_label({ l }) { this.label(l); }
  op_jmp({ l }) { this.go(l); }
  op_ret() { this.ins('RETURN'); this.w = []; }
  op_call({ fn }) { this.ins('CALL', { call: fn }); this.w = []; }
  op_core({ name }) {
    if (name === 'ei') this.bit('BSF', { sfr: REG.INTCON }, 7);
    else if (name === 'di') { this.out.push(...interruptsOff(this.local(), this.at)); this.w = []; this.z = []; } else this.ins(name);
  }
  op_delay({ cycles }) { delayCode(this, cycles, this.scratch); this.w = []; this.z = []; }

  copy(x, a) {
    if (same(x, a)) { if (!stays(x)) this.on('MOVF', x, 'F'); return; }   // (PORTB = PORTB: read and written)
    if (a.lit === 0) { this.clear(x); return; }
    this.load(a); this.store(x);
  }
  op_mov({ d, a, n }) { for (let i = 0; i < n; i++) this.copy(this.byte(d, i), this.byte(a, i)); }
  op_sext({ d, a, from, n }) {
    for (let i = 0; i < from; i++) this.copy(this.byte(d, i), this.byte(a, i));
    // (the low bytes' top bit repeated)
    const low = this.byte(d, from - 1);
    this.ins('MOVLW', { k: 0 }); this.bit('BTFSC', low, 7); this.ins('MOVLW', { k: 0xff });
    this.w = [];
    for (let i = from; i < n; i++) this.store(this.byte(d, i));
  }

  // ---- through FSR (its low byte: an object is whole in one bank, so no carry goes to bit 8)
  op_point({ p, base, index, off }) {
    const from = base ? { ref: base.addr, off, part: 0 } : this.byte(p, 0);
    if (index) {
      this.load(this.byte(index, 0));
      if ('lit' in from || from.ref) this.onW('ADDLW', from.ref ? from : from.lit); else this.on('ADDWF', from, 'W');
    } else this.load(from);
    if (!base && off & 0xff) this.onW('ADDLW', off & 0xff);
    this.store(FSR);
    if (base) this.out.push({ irp: base.addr, at: this.at }); else this.upper(this.byte(p, 1));
  }
  // IRP: bit 0 of an address's high byte
  upper(x) {
    if ('lit' in x) { this.bit(x.lit & 1 ? 'BSF' : 'BCF', STATUS, flag(IRP)); return; }
    this.bit('BCF', STATUS, flag(IRP)); this.bit('BTFSC', x, 0); this.bit('BSF', STATUS, flag(IRP));
  }
  op_load({ d, n }) { this.each(n, (i, last) => { this.load(INDF); this.store(this.byte(d, i)); if (!last) this.on('INCF', FSR, 'F'); }); }
  op_store({ a, n }) { this.each(n, (i, last) => { this.copy(INDF, this.byte(a, i)); if (!last) this.on('INCF', FSR, 'F'); }); }
  op_fetch({ d, a, n, fn }) {
    const [low, high] = this.scratch;
    this.copy(low, this.byte(a, 0)); this.copy(high, this.byte(a, 1));
    this.each(n, (i, last) => {
      this.ins('CALL', { call: fn, reading: true });
      this.w = [];
      this.store(this.byte(d, i));
      if (!last) { this.on('INCF', low, 'F'); this.ifFlag(Z, true); this.on('INCF', high, 'F'); }
    });
  }

  op_and(op) { this.logic(op, 'ANDWF', 'ANDLW'); }
  op_or(op) { this.logic(op, 'IORWF', 'IORLW'); }
  op_xor(op) { this.logic(op, 'XORWF', 'XORLW'); }
  logic({ o, d, a, b, n }, onByte, onLit) {
    for (let i = 0; i < n; i++) {
      const x = this.byte(d, i), into = same(x, this.byte(a, i));
      let p = this.byte(a, i), q = this.byte(b, i);
      if (!into && 'lit' in p) [p, q] = [q, p];
      if ('lit' in q) {
        const k = q.lit, nothing = o === 'and' ? 0xff : 0;
        if ('lit' in p) { this.copy(x, { lit: o === 'and' ? p.lit & k : o === 'or' ? p.lit | k : p.lit ^ k }); continue; }
        if (k === nothing) { if (into && x.sfr !== undefined) this.on('MOVF', x, 'F'); else this.copy(x, p); continue; }
        if (o === 'and' && k === 0) { this.clear(x); continue; }
        if (o === 'xor' && k === 0xff) { if (into) this.on('COMF', x, 'F'); else { this.on('COMF', p, 'W'); this.store(x); } continue; }
        const one = o === 'and' ? k ^ 0xff : k;
        if (into && o !== 'xor' && (one & (one - 1)) === 0) { this.bit(o === 'and' ? 'BCF' : 'BSF', x, Math.log2(one)); continue; }
        if (into) { this.load(q); this.on(onByte, x, 'F'); continue; }
        this.load(p); this.onW(onLit, k); this.store(x);
        continue;
      }
      if (into) { this.load(q); this.on(onByte, x, 'F'); continue; }
      if (same(x, q)) [p, q] = [q, p];
      this.load(q);
      if (same(x, p)) this.on(onByte, x, 'F');
      else { this.on(onByte, p, 'W'); this.store(x); }
    }
  }

  op_add({ d, a, b, n }) {
    if (b.lit === 1 && [...Array(n).keys()].every((i) => same(this.byte(d, i), this.byte(a, i)))) { this.step('INCF', d, n); return; }
    if (b.lit === 2 ** (8 * n) - 1 && n === 1 && same(this.byte(d, 0), this.byte(a, 0))) { this.on('DECF', this.byte(d, 0), 'F'); return; }
    if (n > 2) { this.long('ADDWF', d, a, b, n); return; }
    this.each(n, (i) => {
      const x = this.byte(d, i);
      let p = this.byte(a, i), q = this.byte(b, i);
      if (i === 0) {
        if ('lit' in p) [p, q] = [q, p];
        if (!same(x, p) && same(x, q)) [p, q] = [q, p];
        if (same(x, p)) { this.load(q); this.on('ADDWF', x, 'F'); return; }
        if ('lit' in q) { this.load(p); this.onW('ADDLW', q.lit); } else { this.load(q); this.on('ADDWF', p, 'W'); }
        this.store(x);
        return;
      }
      // (the carry added to one of them first: the last byte's own carry is lost)
      if ('lit' in p) [p, q] = [q, p];
      this.carried(p, C, true);
      if ('lit' in q) { if (q.lit) this.onW('ADDLW', q.lit); } else this.on('ADDWF', q, 'W');
      this.store(x);
    });
  }
  op_sub({ d, a, b, n }) {
    if (n > 2) { this.long('SUBWF', d, a, b, n); return; }
    this.each(n, (i) => {
      const x = this.byte(d, i), p = this.byte(a, i), q = this.byte(b, i);
      if (i === 0) this.load(q);
      else this.carried(q, C, false);
      // (p - W; C is 0 when it borrows)
      if ('lit' in p) this.onW('SUBLW', p.lit);
      else if (same(x, p)) { this.on('SUBWF', x, 'F'); return; } else this.on('SUBWF', p, 'W');
      this.store(x);
    });
  }
  each(n, fn) { for (let i = 0; i < n; i++) fn(i, i === n - 1); }
  // W = x, and 1 more when the flag is `is`
  carried(x, m, is) {
    this.w = [];
    this.load(x);
    this.ifFlag(m, is);
    this.onW('ADDLW', 1);
  }
  step(op, d, n) {
    this.on(op, this.byte(d, 0), 'F');
    for (let i = 1; i < n; i++) { this.ifFlag(Z, true); this.on(op, this.byte(d, i), 'F'); }
  }
  // d = a, then b added to it (or taken from it) in place. The carry goes into b's byte before it is added; where that gives
  // 256, nothing is added and the carry stays as it is
  long(op, d, a, b, n) {
    if (!same(this.byte(d, 0), this.byte(a, 0))) this.op_mov({ d, a, n });
    const carry = op === 'ADDWF', takes = carry ? 'BTFSC' : 'BTFSS', not = carry ? 'BTFSS' : 'BTFSC';   // (a borrow is C at 0)
    for (let i = 0; i < n; i++) {
      const x = this.byte(d, i), q = this.byte(b, i);
      if (i === 0) { this.load(q); this.on(op, x, 'F'); continue; }
      this.w = [];
      this.load(q);
      if (q.lit === 0xff) this.bit(not, STATUS, flag(C));
      else if ('lit' in q) { this.bit(takes, STATUS, flag(C)); this.ins('MOVLW', { k: q.lit + 1 }); } else {
        this.store(this.scratch[0]);
        this.out.push({ bank: x, at: this.at });
        this.bit(takes, STATUS, flag(C)); this.on('INCFSZ', this.scratch[0], 'W');
      }
      if (q.lit === 0xff) this.preselect(x);
      this.on(op, x, 'F');
      this.w = [];
    }
  }
  // (the bank of the byte after a skip, chosen before it)
  preselect(x) { this.out.splice(-1, 0, { bank: x, at: this.at }); }

  // ---- shifts by a constant
  rotate(op, d, n) {
    const list = [...Array(n).keys()];
    for (const i of op === 'RLF' ? list : list.reverse()) this.on(op, this.byte(d, i), 'F');
  }
  op_shl({ d, a, k, n }) {
    const bytes = k >> 3, from = (i) => (i < bytes ? { lit: 0 } : this.byte(a, i - bytes)), first = (k & 7) > 0 && this.elsewhere(d, a, n);
    if (first && n - bytes === 1) {
      this.leftFrom(this.byte(d, n - 1), from(n - 1), k & 7);
      for (let i = 0; i < n - 1; i++) this.clear(this.byte(d, i));
      return;
    }
    if (first) {
      this.bit('BCF', STATUS, flag(C));
      for (let i = 0; i < n; i++) if (i < bytes) this.clear(this.byte(d, i)); else this.turned('RLF', this.byte(d, i), from(i));
    } else for (let i = n - 1; i >= 0; i--) this.copy(this.byte(d, i), from(i));
    if (n - bytes === 1) { this.byteLeft(this.byte(d, n - 1), k & 7); return; }
    for (let j = first ? 1 : 0; j < (k & 7); j++) { this.bit('BCF', STATUS, flag(C)); this.rotate('RLF', d, n); }
  }
  // whether a shift may read its bytes where they are and write them, turned, in another place
  elsewhere(d, a, n) { return !('lit' in a) && !same(this.byte(d, 0), this.byte(a, 0)) && [...Array(n).keys()].every((i) => !this.byte(a, i).lit); }
  turned(op, x, from) {
    if ('lit' in from) { this.clear(x); this.on(op, x, 'F'); } else { this.on(op, from, 'W'); this.store(x); }
  }
  leftFrom(x, from, k) {
    if (k >= 4) { this.on('SWAPF', from, 'W'); this.onW('ANDLW', 0xf0); this.store(x); this.byteLeft(x, k - 4); } else { this.bit('BCF', STATUS, flag(C)); this.turned('RLF', x, from); this.byteLeft(x, k - 1); }
  }
  // (one byte: by 4 its halves exchanged)
  byteLeft(x, k) {
    if (k >= 4) { this.on('SWAPF', x, 'F'); this.load({ lit: 0xf0 }); this.on('ANDWF', x, 'F'); }
    for (let j = 0; j < (k & 3); j++) { this.bit('BCF', STATUS, flag(C)); this.on('RLF', x, 'F'); }
  }
  op_shr({ d, a, k, n }) {
    let left = k;
    if (n === 1 && k >= 4) { this.on('SWAPF', this.byte(a, 0), 'W'); this.onW('ANDLW', 0x0f); this.store(this.byte(d, 0)); left -= 4; } else if (this.elsewhere(d, a, n)) { this.rightFrom(d, a, n, false); left--; } else this.op_mov({ d, a, n });
    for (let j = 0; j < left; j++) this.once(d, n, false);
  }
  op_sar({ d, a, k, n }) {
    // (the first byte is read twice)
    const first = this.elsewhere(d, a, n) && a.size >= n && stays(this.byte(a, n - 1));
    if (first) this.rightFrom(d, a, n, true); else this.op_mov({ d, a, n });
    for (let j = first ? 1 : 0; j < k; j++) this.once(d, n, true);
  }
  rightFrom(d, a, n, signed) {
    if (signed) this.on('RLF', this.byte(a, n - 1), 'W'); else this.bit('BCF', STATUS, flag(C));
    for (let i = n - 1; i >= 0; i--) this.turned('RRF', this.byte(d, i), this.byte(a, i));
  }
  // one place to the right, its sign kept or a 0 in
  once(d, n, signed) {
    if (signed) this.on('RLF', this.byte(d, n - 1), 'W');
    else this.bit('BCF', STATUS, flag(C));
    this.rotate('RRF', d, n);
  }
  // ---- ... and by a count: none when it is 0
  op_shlv(op) { this.counted(op, () => { this.bit('BCF', STATUS, flag(C)); this.rotate('RLF', op.d, op.n); }); }
  op_shrv(op) { this.counted(op, () => this.once(op.d, op.n, false)); }
  op_sarv(op) { this.counted(op, () => this.once(op.d, op.n, true)); }
  counted({ d, a, b, n }, once) {
    const count = this.scratch[1], top = this.local(), end = this.local();
    this.load(this.byte(b, 0)); this.store(count);
    this.op_mov({ d, a, n });
    this.on('MOVF', count, 'F');
    this.ifFlag(Z, true); this.go(end);
    this.label(top);
    once();
    this.on('DECFSZ', count, 'F'); this.go(top);
    this.label(end);
  }

  // ---- a register's bits
  op_getbit({ d, sfr, pos, width }) {
    const r = { sfr }, x = this.byte(d, 0);
    if (width === 1) {
      this.ins('MOVLW', { k: 0 }); this.bit('BTFSC', r, pos); this.ins('MOVLW', { k: 1 });
      this.w = [];
      this.store(x);
      return;
    }
    this.on(pos >= 4 ? 'SWAPF' : 'MOVF', r, 'W');
    this.store(x);
    for (let j = 0; j < (pos & 3); j++) this.on('RRF', x, 'F');
    this.load({ lit: 2 ** width - 1 }); this.on('ANDWF', x, 'F');
  }
  op_setbit({ sfr, pos, a }) {
    const r = { sfr }, x = this.byte(a, 0);
    if ('lit' in x) { this.bit(x.lit & 1 ? 'BSF' : 'BCF', r, pos); return; }
    const one = this.local(), end = this.local();
    this.bit('BTFSC', x, 0); this.go(one);
    this.bit('BCF', r, pos); this.go(end);
    this.label(one); this.bit('BSF', r, pos);
    this.label(end);
  }
  op_setfield({ sfr, pos, width, a }) {
    const r = { sfr }, m = (2 ** width - 1) << pos, x = this.byte(a, 0);
    if ('lit' in x) {
      this.on('MOVF', r, 'W'); this.onW('ANDLW', ~m & 0xff); this.onW('IORLW', (x.lit << pos) & m); this.store(r);
      return;
    }
    // (the new bits in place, then the register read, changed and written once)
    this.load(x); this.store(this.scratch[0]);
    this.byteLeft(this.scratch[0], pos);
    this.load({ lit: m }); this.on('ANDWF', this.scratch[0], 'F');
    this.on('MOVF', r, 'W'); this.onW('ANDLW', ~m & 0xff); this.on('IORWF', this.scratch[0], 'W'); this.store(r);
  }

  // ---- a branch: to l when a is cc b, or when a's bit is 1 (cc ne) or 0 (eq)
  op_br(op) {
    const { cc, a, b, bit, l } = op;
    let { n } = op, { signed } = op;
    if (bit !== undefined) { this.bit(cc === 'ne' ? 'BTFSC' : 'BTFSS', this.byte(a, 0), bit); this.go(l); return; }
    // (bytes that are 0 on both sides count for nothing, a sign neither then)
    while (n > 1 && this.byte(a, n - 1).lit === 0 && this.byte(b, n - 1).lit === 0) { n--; signed = false; }
    if ('lit' in a && 'lit' in b) {
      const v = (x) => Number(BigInt[signed ? 'asIntN' : 'asUintN'](8 * n, BigInt(x.lit))), x = v(a), y = v(b);
      if (cc === 'eq' ? x === y : cc === 'ne' ? x !== y : cc === 'lt' ? x < y : x >= y) this.go(l);
      return;
    }
    if (cc === 'eq' || cc === 'ne') { this.equal(cc, a, b, n, l); return; }
    if (signed && b.lit === 0) { this.bit(cc === 'lt' ? 'BTFSC' : 'BTFSS', this.byte(a, n - 1), 7); this.go(l); return; }
    this.less(a, b, n, signed);
    this.ifFlag(C, cc === 'ge');   // (C: no borrow, a >= b)
    this.go(l);
  }
  equal(cc, a, b, n, l) {
    if (b.lit === 0) {   // (Z of all its bytes together)
      if (n > 1 || !this.zeroSaid(this.byte(a, 0))) this.on('MOVF', this.byte(a, 0), 'W');
      for (let i = 1; i < n; i++) if (!('lit' in this.byte(a, i))) this.on('IORWF', this.byte(a, i), 'W');
      this.ifFlag(Z, cc === 'eq'); this.go(l);
      return;
    }
    const no = this.local();
    this.each(n, (i, last) => {
      let p = this.byte(a, i), q = this.byte(b, i);
      if ('lit' in p) [p, q] = [q, p];
      if ('lit' in p) { this.w = []; this.load(p); this.onW('XORLW', q.lit); } else if (q.lit === 0) this.on('MOVF', p, 'W');
      else if ('lit' in q) { this.load(p); this.onW('XORLW', q.lit); } else { this.load(q); this.on('XORWF', p, 'W'); }
      if (cc === 'ne') { this.ifFlag(Z, false); this.go(l); } else if (last) { this.ifFlag(Z, true); this.go(l); } else { this.ifFlag(Z, false); this.go(no); }
    });
    if (n > 1 && cc === 'eq') this.label(no);
  }
  // C = a >= b: the high bytes', or the low ones' when those are the same
  less(a, b, n, signed) {
    const low = this.local();
    for (let i = n - 1; i >= 0; i--) {
      const p = this.byte(a, i), q = this.byte(b, i);
      if (i === n - 1 && signed) this.signs(p, q);
      else {
        if (q.lit && this.holds(p)) this.onW('ADDLW', 256 - q.lit);
        else { this.load(q); if ('lit' in p) this.onW('SUBLW', p.lit); else this.on('SUBWF', p, 'W'); }
      }
      if (i > 0) { this.ifFlag(Z, false); this.go(low); }
    }
    if (n > 1) this.label(low);
  }
  // (two signed bytes compared as unsigned ones, their top bits turned)
  signs(p, q) {
    const turn = (x) => { if ('lit' in x) this.load({ lit: x.lit ^ 0x80 }); else { this.load(x); this.onW('XORLW', 0x80); } };
    if ('lit' in p) { turn(q); this.onW('SUBLW', p.lit ^ 0x80); return; }
    turn(p);
    if ('lit' in q && q.lit !== 0x80) { this.onW('ADDLW', 256 - (q.lit ^ 0x80)); return; }   // (C: no borrow, as SUBWF's)
    this.store(this.scratch[0]);
    turn(q); this.on('SUBWF', this.scratch[0], 'W');
  }
}

/** The instructions that may skip the next one. */
export const SKIPS = ['BTFSC', 'BTFSS', 'DECFSZ', 'INCFSZ'];
// a bit's skip, GOTO a, GOTO b, a:
function aroundJump(code, i) {
  if (!['BTFSC', 'BTFSS'].includes(code[i - 1]?.op) || code[i + 1]?.op !== 'GOTO' || code[i + 1].next) return false;
  for (let j = i + 2; code[j]?.label !== undefined; j++) if (code[j].label === code[i].l) return true;
  return false;
}
// a jump to a jump goes where that one does
function threaded(code) {
  const next = new Map();
  for (let i = code.length - 1, to = null; i >= 0; i--) {
    if (code[i].label === undefined) to = code[i].op === 'GOTO' && !code[i].next ? code[i].l : null;
    else if (to !== null) next.set(code[i].label, to);
  }
  const last = (l) => { const seen = new Set(); while (next.has(l) && !seen.has(l)) { seen.add(l); l = next.get(l); } return l; };
  return code.map((i) => (i.op === 'GOTO' && !i.next ? { ...i, l: last(i.l) } : i));
}
/** The code that no jump reaches taken out, and a jump to the next instruction (but after a skip, which needs one). */
function tidy(list) {
  let code = list, before;
  do {
    before = code.length;
    code = threaded(code);
    const targets = new Set(code.filter((i) => i.op === 'GOTO').map((i) => i.l));
    const out = [];
    let dead = false;
    code.forEach((ins, i) => {
      if (ins.label !== undefined) { if (!targets.has(ins.label)) return; dead = false; out.push(ins); return; }
      if (dead) return;
      const skipped = SKIPS.includes(out.at(-1)?.op);
      if (ins.op === 'GOTO' && !ins.next && !skipped) {
        let j = i + 1;
        while (code[j]?.label !== undefined) if (code[j++].label === ins.l) return;
      }
      if (ins.op === 'GOTO' && skipped && aroundJump(code, i)) {   // (a jump around a jump: the skip turned)
        const skip = out.pop();
        out.push({ ...skip, op: skip.op === 'BTFSC' ? 'BTFSS' : 'BTFSC' });
        return;
      }
      out.push(ins);
      if ((ins.op === 'RETURN' || (ins.op === 'GOTO' && !ins.next)) && !skipped) dead = true;
    });
    code = out;
  } while (code.length !== before);
  return code;
}

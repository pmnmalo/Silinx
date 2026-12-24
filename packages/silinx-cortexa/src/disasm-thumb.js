// silinx-cortexa - a Thumb instruction's text (#4690; DDI 0406C A6), beside disasm.js's A32 ones, whose rules it keeps. In an
// IT block a name has the block's condition (addeq) and a 16-bit data instruction no S. A 32-bit instruction whose name has a
// 16-bit form too says .w.
import {
  CONDITIONS, ORDER, SHIFTS, address, at, barrier, bitField, changeState, coprocessor, extend, hint, imm, list, offset, parallel, reg, shifted,
  signedMultiply, status, turned,
} from './disasm.js';

const f = (w, k) => (w >>> k) & 15;
const to = (name, a) => ({ text: `${name} ${address(a)}`, to: a });

export function thumbText(w, pc, it) {
  const c = it ? CONDITIONS[it >>> 4] ?? '' : '';
  return w < 0x10000 ? narrow(w, pc, it, c) : wide(w, pc, c);
}

/** ITSTATE after the instruction `w` that found it as `it`: an IT's own, the block's next, 0 out of one. */
export function itAfter(w, it) {
  if (w < 0x10000 && (w & 0xff00) === 0xbf00 && w & 15) return w & 255;
  return it & 7 ? (it & 0xe0) | ((it << 1) & 31) : 0;
}

const REGISTERS = ['and', 'eor', 'lsl', 'lsr', 'asr', 'adc', 'sbc', 'ror', 'tst', 'rsb', 'cmp', 'cmn', 'orr', 'mul', 'bic', 'mvn'];
const OFFSETS = ['str', 'strh', 'strb', 'ldrsb', 'ldr', 'ldrh', 'ldrb', 'ldrsh'];

function narrow(w, pc, it, c) {
  const s = it ? c : 's', d = reg(w & 7), m = reg((w >>> 3) & 7), h = reg((w >>> 8) & 7), n = w & 255, x5 = (w >>> 6) & 31, load = w & 0x800;
  switch (w >>> 11) {
    case 0: case 1: case 2: {
      const type = w >>> 11;
      return !type && !x5 ? `mov${s} ${d}, ${m}` : `${SHIFTS[type]}${s} ${d}, ${m}, #${x5 || 32}`;
    }
    case 3: return `${w & 0x200 ? 'sub' : 'add'}${s} ${d}, ${m}, ${w & 0x400 ? `#${x5 & 7}` : reg(x5 & 7)}`;
    case 4: return `mov${s} ${h}, ${imm(n)}`;
    case 5: return `cmp${c} ${h}, ${imm(n)}`;
    case 6: return `add${s} ${h}, ${imm(n)}`;
    case 7: return `sub${s} ${h}, ${imm(n)}`;
    case 8: return w & 0x400 ? high(w, c) : registers(w, s, c, d, m);
    case 9: return { text: `ldr${c} ${h}, ${at(15, offset(true, 4 * n), true)}`, to: (pc & ~3) + 4 + 4 * n };
    case 10: case 11: return `${OFFSETS[(w >>> 9) & 7]}${c} ${d}, [${m}, ${reg(x5 & 7)}]`;
    case 12: case 13: return `${load ? 'ldr' : 'str'}${c} ${d}, ${at((w >>> 3) & 7, x5 && imm(4 * x5), true)}`;
    case 14: case 15: return `${load ? 'ldrb' : 'strb'}${c} ${d}, ${at((w >>> 3) & 7, x5 && imm(x5), true)}`;
    case 16: case 17: return `${load ? 'ldrh' : 'strh'}${c} ${d}, ${at((w >>> 3) & 7, x5 && imm(2 * x5), true)}`;
    case 18: case 19: return `${load ? 'ldr' : 'str'}${c} ${h}, ${at(13, n && imm(4 * n), true)}`;
    case 20: return { text: `adr${c} ${h}, ${imm(4 * n)}`, to: (pc & ~3) + 4 + 4 * n };
    case 21: return `add${c} ${h}, sp, ${imm(4 * n)}`;
    case 22: case 23: return miscellaneous(w, pc, c, d, m);
    case 24: return n ? `stm${c} ${h}!, ${list(n)}` : null;
    case 25: return n ? `ldm${c} ${h}${(n >>> ((w >>> 8) & 7)) & 1 ? '' : '!'}, ${list(n)}` : null;
    case 26: case 27:
      if (f(w, 8) === 15) return `svc${c} ${imm(n)}`;
      return f(w, 8) === 14 ? `udf ${imm(n)}` : to(`b${CONDITIONS[f(w, 8)]}`, (pc + 4 + ((w << 24) >> 23)) >>> 0);
    default: return to(`b${c}`, (pc + 4 + ((w << 21) >> 20)) >>> 0);
  }
}

function registers(w, s, c, d, m) {
  const op = (w >>> 6) & 15, name = REGISTERS[op];
  if (op === 8 || op === 10 || op === 11) return `${name}${c} ${d}, ${m}`;
  if (op === 9) return `rsb${s} ${d}, ${m}, #0`;
  return op === 13 ? `mul${s} ${d}, ${m}, ${d}` : `${name}${s} ${d}, ${m}`;
}

function high(w, c) {
  const m = f(w, 3), d = ((w >>> 4) & 8) | (w & 7), op = (w >>> 8) & 3;
  if (op === 3) return w & 7 ? null : `${w & 0x80 ? 'blx' : 'bx'}${c} ${reg(m)}`;
  if (op === 1 && d < 8 && m < 8) return null;
  if (!op && m === 13) return `add${c} ${reg(d)}, sp, ${reg(d)}`;
  return `${['add', 'cmp', 'mov'][op]}${c} ${reg(d)}, ${reg(m)}`;
}

const EXTENDS = ['sxth', 'sxtb', 'uxth', 'uxtb'], REVERSALS = ['rev', 'rev16', null, 'revsh'];
function miscellaneous(w, pc, c, d, m) {
  if ((w & 0x0500) === 0x0100) return to(`cb${w & 0x800 ? 'nz' : 'z'} ${d},`, (pc + 4 + (((w >>> 3) & 0x40) | ((w >>> 2) & 0x3e))) >>> 0);
  const n = w & 255;
  switch (f(w, 8)) {
    case 0: return `${n & 128 ? 'sub' : 'add'}${c} sp, ${imm(4 * (n & 127))}`;
    case 2: return `${EXTENDS[(w >>> 6) & 3]}${c} ${d}, ${m}`;
    case 4: case 5: return w & 0x1ff ? `push${c} ${list(n | ((w & 0x100) << 6))}` : null;
    case 6:
      if ((w & 0xf7) === 0x50) return `setend ${w & 8 ? 'be' : 'le'}`;
      return (w & 0xe8) === 0x60 ? changeState(w & 16 ? 3 : 2, 0, w & 7, 0) : null;
    case 10: { const name = REVERSALS[(w >>> 6) & 3]; return name && `${name}${c} ${d}, ${m}`; }
    case 12: case 13: return w & 0x1ff ? `pop${c} ${list(n | ((w & 0x100) << 7))}` : null;
    case 14: return `bkpt ${imm(n)}`;
    case 15: return n & 15 ? itText(n) : hintText(n >>> 4, c, '');
    default: return null;
  }
}

function hintText(n, c, w) { const [name, operand] = hint(n); return `${name}${c}${w && name !== 'dbg' && name !== 'csdb' ? w : ''}${operand}`; }

/** IT and its block's t and e: the mask's bits above its last 1, the condition's low bit then. */
function itText(n) {
  const cond = n >>> 4, mask = n & 15;
  if (cond === 15 || (cond === 14 && mask & (mask - 1))) return null;
  let t = 'it';
  for (let k = 3; mask & ((1 << k) - 1); k--) t += ((mask >>> k) & 1) === (cond & 1) ? 't' : 'e';
  return `${t} ${CONDITIONS[cond] || 'al'}`;
}

function wide(w, pc, c) {
  const op2 = (w >>> 20) & 0x7f;
  switch ((w >>> 27) & 3) {
    case 1:
      if (op2 & 0x40) return coprocessors(w, c);
      if (op2 & 0x20) return shiftedRegister(w, c);
      return op2 & 4 ? dualOrExclusive(w, pc, c) : multiple(w, c);
    case 2:
      if (w & 0x8000) return branchOrControl(w, pc, c);
      return w & 0x02000000 ? plainImmediate(w, pc, c) : operate(w, c, modified(w), true);
    case 3:
      if (op2 & 0x40) return coprocessors(w, c);
      if (!(op2 & 0x20)) return (op2 & 0x11) === 0x10 ? null : loadStore(w, pc, c);
      return op2 & 0x10 ? multiplies(w, c) : registerForms(w, c);
    default: return null;
  }
}

const coprocessors = (w, c) => ((w & 0x03000000) === 0x03000000 ? null : coprocessor(w, w & 0x10000000 ? '' : c, w & 0x10000000 ? '2' : ''));

const OPS = ['and', 'bic', 'orr', 'orn', 'eor', null, null, null, 'add', null, 'adc', 'sbc', null, 'sub', 'rsb', null];
const TESTS = { 0: 'tst', 4: 'teq', 8: 'cmn', 13: 'cmp' };
// (with an immediate, those with a 16-bit form of one)
const WIDE_IMMEDIATE = new Set(['mov', 'cmp', 'cmn', 'add', 'sub', 'rsb', 'tst']);

function operate(w, c, b, immediate) {
  const op = (w >>> 21) & 15, s = w & (1 << 20) ? 's' : '', rn = f(w, 16), rd = f(w, 8);
  if (!OPS[op] || b === null) return null;
  const say = (name, flags, rest) => `${name}${flags}${c}${(immediate ? WIDE_IMMEDIATE.has(name) : name !== 'orn' && name !== 'rsb') ? '.w' : ''} ${rest}`;
  if (rd === 15 && s && TESTS[op]) return say(TESTS[op], '', `${reg(rn)}, ${b}`);
  if (rn === 15 && (op === 2 || op === 3)) return say(op === 2 ? 'mov' : 'mvn', s, `${reg(rd)}, ${b}`);
  return say(OPS[op], s, `${reg(rd)}, ${reg(rn)}, ${b}`);
}

function shiftedRegister(w, c) {
  const op = (w >>> 21) & 15, type = (w >>> 4) & 3, n = ((w >>> 10) & 28) | ((w >>> 6) & 3), rn = f(w, 16), rd = reg(f(w, 8)), rm = reg(w);
  if (w & 0x8000) return null;
  if (op === 6) return w & (1 << 20) || w & 16 ? null : `pkh${type ? 'tb' : 'bt'}${c} ${rd}, ${reg(rn)}, ${rm}${shifted(type, n)}`;
  if (op === 2 && rn === 15 && (type || n)) {
    const s = w & (1 << 20) ? 's' : '';
    return type === 3 && !n ? `rrx${s}${c} ${rd}, ${rm}` : `${SHIFTS[type]}${s}${c}.w ${rd}, ${rm}, #${n || 32}`;
  }
  return operate(w, c, rm + shifted(type, n), false);
}

// i:imm3:imm8 as 32 bits (ThumbExpandImm); null for 0 repeated
function modified(w) {
  const b = w & 255, top = ((w >>> 23) & 8) | ((w >>> 12) & 7);
  if (top < 4) return top && !b ? null : imm((b * [1, 0x00010001, 0x01000100, 0x01010101][top]) >>> 0);
  const turn = (top << 1) | (b >>> 7), v = 128 | (b & 127);
  return imm(((v >>> turn) | (v << (32 - turn))) >>> 0);
}

function plainImmediate(w, pc, c) {
  const op = (w >>> 20) & 31, rn = f(w, 16), rd = f(w, 8), n = ((w >>> 15) & 0x800) | ((w >>> 4) & 0x700) | (w & 255), shift = ((w >>> 10) & 28) | ((w >>> 6) & 3), last = w & 31;
  if (op >= 16 && (w & (1 << 26) || w & 32)) return null;
  switch (op) {
    case 0: case 10:
      if (rn === 15) return { text: `adr${c}.w ${reg(rd)}, ${offset(!op, n)}`, to: (pc & ~3) + 4 + (op ? -n : n) };
      return `${op ? 'subw' : 'addw'}${c} ${reg(rd)}, ${reg(rn)}, ${imm(n)}`;
    case 4: case 12: return `mov${op === 4 ? 'w' : 't'}${c} ${reg(rd)}, ${imm((rn << 12) | n)}`;
    case 16: case 18: case 24: case 26: {
      const u = op & 8, bits = last + (u ? 0 : 1), name = u ? 'usat' : 'ssat';
      if (op & 2 && !shift) return last & 16 ? null : `${name}16${c} ${reg(rd)}, #${bits}, ${reg(rn)}`;
      return `${name}${c} ${reg(rd)}, #${bits}, ${reg(rn)}${shifted(op & 2, shift)}`;
    }
    case 20: case 28: return shift + last > 31 ? null : `${op === 20 ? 'sbfx' : 'ubfx'}${c} ${reg(rd)}, ${reg(rn)}, #${shift}, #${last + 1}`;
    case 22: return bitField(c, rd, rn, shift, last);
    default: return null;
  }
}

const EXTEND_OPS = [3, 7, 0, 4, 2, 6], PARALLEL_OPS = [4, 0, 1, null, 7, 3, 2, null];
function registerForms(w, c) {
  const op1 = (w >>> 20) & 15, op2 = f(w, 4), rn = f(w, 16), rd = reg(f(w, 8)), rm = reg(w), k = op2 & 3;
  if (f(w, 12) !== 15) return null;
  if (op1 < 8) {
    if (!op2) return `${SHIFTS[op1 >>> 1]}${op1 & 1 ? 's' : ''}${c}.w ${rd}, ${reg(rn)}, ${rm}`;
    if (!(op2 & 8) || op1 > 5 || op2 & 4) return null;
    return `${extend(EXTEND_OPS[op1], rn)}${c}${rn === 15 && op1 !== 2 && op1 !== 3 ? '.w' : ''} ${rd}, ${rn === 15 ? '' : `${reg(rn)}, `}${rm}${turned(k)}`;
  }
  if (!(op2 & 8)) {
    const name = k === 3 || PARALLEL_OPS[op1 & 7] === null ? null : parallel(op2 & 4, k + 1, PARALLEL_OPS[op1 & 7]);
    return name && `${name}${c} ${rd}, ${reg(rn)}, ${rm}`;
  }
  if (op2 > 11) return null;
  if (op1 === 8) return `${['qadd', 'qdadd', 'qsub', 'qdsub'][k]}${c} ${rd}, ${rm}, ${reg(rn)}`;
  if (op1 === 10) return k ? null : `sel${c} ${rd}, ${reg(rn)}, ${rm}`;
  if (rn !== (w & 15)) return null;                      // (the register given twice)
  if (op1 === 9) return `${['rev', 'rev16', 'rbit', 'revsh'][k]}${c}${k === 2 ? '' : '.w'} ${rd}, ${rm}`;
  return op1 === 11 && !k ? `clz${c} ${rd}, ${rm}` : null;
}

const LONG = { 8: 'smull', 10: 'umull', 12: 'smlal', 14: 'umlal' };
function multiplies(w, c) {
  const op1 = (w >>> 20) & 15, op2 = f(w, 4), rn = w >>> 16 & 15, ra = f(w, 12), rd = f(w, 8), rm = w & 15, x = op2 & 1, three = `${reg(rd)}, ${reg(rn)}, ${reg(rm)}`;
  const half = (b) => (b ? 't' : 'b');
  if (op1 < 8) {
    if (op2 > 3 || (op2 > 1 && op1 !== 1) || (op1 === 7 && op2)) return null;
    const plus = ra === 15 ? '' : `, ${reg(ra)}`, name = (one, two) => `${ra === 15 ? one : two}`;
    switch (op1) {
      case 0: return x ? `mls${c} ${three}, ${reg(ra)}` : `${name('mul', 'mla')}${c} ${three}${plus}`;
      case 1: return `${name('smul', 'smla')}${half(op2 & 2)}${half(x)}${c} ${three}${plus}`;
      case 2: return signedMultiply(0, x, c, rd, ra, rm, rn);
      case 3: return `${name('smulw', 'smlaw')}${half(x)}${c} ${three}${plus}`;
      case 4: return signedMultiply(0, 2 | x, c, rd, ra, rm, rn);
      case 5: return signedMultiply(5, x, c, rd, ra, rm, rn);
      case 6: return signedMultiply(5, 6 | x, c, rd, ra, rm, rn);
      default: return `${name('usad8', 'usada8')}${c} ${three}${plus}`;
    }
  }
  const four = `${reg(ra)}, ${three}`;
  if (!op2 && LONG[op1]) return `${LONG[op1]}${c} ${four}`;
  if (op1 === 14 && op2 === 6) return `umaal${c} ${four}`;
  if (op1 === 12 && op2 >>> 2 === 2) return `smlal${half(op2 & 2)}${half(x)}${c} ${four}`;
  return (op1 === 12 || op1 === 13) && op2 >>> 1 === 6 ? signedMultiply(4, (op1 & 1) * 2 | x, c, rd, ra, rm, rn) : null;
}

function branchOrControl(w, pc, c) {
  const s = (w >>> 26) & 1, j1 = (w >>> 13) & 1, j2 = (w >>> 11) & 1;
  if (w & 0x5000) {
    const link = w & 0x4000, thumb = w & 0x1000;
    const off = (-s << 24) | ((j1 ^ s ^ 1) << 23) | ((j2 ^ s ^ 1) << 22) | ((w >>> 4) & 0x3ff000) | ((w & 0x7ff) << 1);
    if (!thumb) return w & 1 ? null : to(`blx${c}`, ((pc & ~3) + 4 + off) >>> 0);
    return to(link ? `bl${c}` : `b${c}.w`, (pc + 4 + off) >>> 0);
  }
  if ((w & 0x03800000) !== 0x03800000) return to(`b${CONDITIONS[(w >>> 22) & 15]}.w`, (pc + 4 + ((-s << 20) | (j2 << 19) | (j1 << 18) | ((w >>> 4) & 0x3f000) | ((w & 0x7ff) << 1))) >>> 0);
  return control(w, c);
}

function control(w, c) {
  const op = (w >>> 20) & 0x7f, rd = f(w, 8), rn = f(w, 16);
  switch (op) {
    case 0x38: case 0x39: return w & 0x20ff || !rd ? null : `msr${c} ${status(op & 1, rd)}, ${reg(rn)}`;
    case 0x3a:
      if ((w & 0x000f2800) !== 0x000f0000) return null;
      return w & 0x700 ? changeState((w >>> 9) & 3, w & 0x100, (w >>> 5) & 7, w & 31, w & 0x600 ? '.w' : '') : hintText(w & 255, c, '.w');
    case 0x3b: return (w & 0x000f2f00) === 0x000f0f00 ? barrier(f(w, 4), w & 15) : null;
    case 0x3c: return (w & 0xffff) === 0x8f00 ? `bxj${c} ${reg(rn)}` : null;
    case 0x3d: return (w & 0x000f2f00) === 0x000e0f00 ? `subs${c} pc, lr, ${imm(w & 255)}` : null;
    case 0x3e: case 0x3f: return (w & 0x000f20ff) === 0x000f0000 ? `mrs${c} ${reg(rd)}, ${op & 1 ? 'spsr' : 'cpsr'}` : null;
    case 0x7f:
      if (w & 0x2000) return `udf.w ${imm(((w >>> 4) & 0xf000) | (w & 0xfff))}`;
      return w & 0xfff ? null : `smc${c} #${rn}`;
    default: return null;
  }
}

function multiple(w, c) {
  const op = (w >>> 23) & 3, load = w & (1 << 20), back = w & (1 << 21) ? '!' : '', rn = f(w, 16), regs = w & 0xffff;
  if (op === 0 || op === 3) {
    const order = op ? 'ia' : 'db';
    if (load) return regs === 0xc000 ? `rfe${order}${c} ${reg(rn)}${back}` : null;
    return (w & 0xffe0) === 0xc000 && rn === 13 ? `srs${order}${c} sp${back}, #${w & 31}` : null;
  }
  if (!(regs & (regs - 1)) || regs & 0x2000 || (!load && regs & 0x8000)) return null;
  if (rn === 13 && back && (load ? op === 1 : op === 2)) return `${load ? 'pop' : 'push'}${c}.w ${list(regs)}`;
  return `${load ? 'ldm' : 'stm'}${ORDER(op === 2, op === 1)}${c}${op === 1 ? '.w' : ''} ${reg(rn)}${back}, ${list(regs)}`;
}

const SIZES = { 4: 'b', 5: 'h', 7: 'd' };
function dualOrExclusive(w, pc, c) {
  const pre = w & (1 << 24), up = w & (1 << 23), back = w & (1 << 21), load = w & (1 << 20), n = (w & 255) * 4;
  const rn = f(w, 16), rt = reg(f(w, 12)), rt2 = f(w, 8), rd = w & 15;
  if (pre || back) {
    const text = `${load ? 'ldrd' : 'strd'}${c} ${rt}, ${reg(rt2)}, ${at(rn, pre && !back && up && !n ? '' : offset(up, n), pre, back)}`;
    return rn === 15 && load && !back ? { text, to: (pc & ~3) + 4 + (up ? n : -n) } : text;
  }
  if (!up) {
    if (load) return rt2 === 15 ? `ldrex${c} ${rt}, ${at(rn, n && imm(n), true)}` : null;
    return `strex${c} ${reg(rt2)}, ${rt}, ${at(rn, n && imm(n), true)}`;
  }
  const op = f(w, 4), size = SIZES[op];
  if (load && op < 2) return (w & 0xff00) === 0xf000 ? `tb${op ? 'h' : 'b'}${c} [${reg(rn)}, ${reg(rd)}${op ? ', lsl #1' : ''}]` : null;
  if (!size || (size !== 'd' && rt2 !== 15) || (load && rd !== 15)) return null;
  return `${load ? 'ldrex' : 'strex'}${size}${c} ${load ? '' : `${reg(rd)}, `}${rt}, ${size === 'd' ? `${reg(rt2)}, ` : ''}[${reg(rn)}]`;
}

function loadStore(w, pc, c) {
  const signed = w & (1 << 24), up = w & (1 << 23), code = (w >>> 21) & 3, load = w & (1 << 20), rn = f(w, 16), rt = f(w, 12), n = w & 0xfff;
  if (code === 3 || (signed && code === 2) || (rn === 15 && !load)) return null;
  const hinted = load && rt === 15 && code < 2;
  const name = hinted ? (signed ? (code ? null : 'pli') : code ? (rn === 15 ? null : 'pldw') : 'pld') : `${load ? 'ldr' : 'str'}${signed ? 's' : ''}${['b', 'h', ''][code]}`;
  const head = (n2, wd) => `${n2}${c}${hinted ? '' : wd} ${hinted ? '' : `${reg(rt)}, `}`;
  if (!name) return null;
  if (rn === 15) return { text: head(name, '.w') + at(15, offset(up, n), true), to: (pc & ~3) + 4 + (up ? n : -n) };
  if (up) return head(name, '.w') + at(rn, n && imm(n), true);
  if (!(w & 0x800)) return w & 0x7c0 ? null : `${head(name, '.w')}[${reg(rn)}, ${reg(w)}${shifted(0, (w >>> 4) & 3)}]`;
  const pre = w & 0x400, back = w & 0x100, v = w & 255, plus = w & 0x200;
  if (!pre && !back) return null;
  if (pre && plus && !back) return hinted ? null : head(`${name}t`, '') + at(rn, v && imm(v), true);
  if (hinted && back) return null;
  return head(name, '') + at(rn, pre && !back && plus && !v ? '' : offset(plus, v), pre, back);
}

// silinx-cortexa - an instruction's text (#4690): the A32 ones here, the Thumb ones in disasm-thumb.js, in the unified
// assembly language (DDI 0406C A8.1), registers r0 to r12, sp, lr and pc, a condition last in the name (addseq). What has
// no text here is null, never another instruction's: a floating-point or NEON one, one of a coprocessor but the register
// transfers, an encoding the architecture does not allocate or whose fixed bits are wrong. A number up to 255 is in
// decimal, a larger one in hexadecimal.
import { thumbText } from './disasm-thumb.js';

const REG = ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'r9', 'r10', 'r11', 'r12', 'sp', 'lr', 'pc'];
export const CONDITIONS = ['eq', 'ne', 'hs', 'lo', 'mi', 'pl', 'vs', 'vc', 'hi', 'ls', 'ge', 'lt', 'gt', 'le', ''];
export const reg = (k) => REG[k & 15];
const number = (v) => (v < 0 ? `-${number(-v)}` : v > 255 ? `0x${v.toString(16)}` : `${v}`);
export const imm = (v) => `#${number(v)}`;
export const address = (a) => `0x${(a >>> 0).toString(16)}`;
/** A list of registers: {r0, r4, pc}. */
export const list = (bits) => `{${REG.filter((_, k) => (bits >>> k) & 1).join(', ')}}`;
/** An offset, its sign apart: 0 below the base is not 0 above it. */
export const offset = (up, v) => (up ? imm(v) : `#-${number(v)}`);
/** A register shifted by 0 to 31 places as the encoding has it (`, lsl #2`; '' none). */
export const SHIFTS = ['lsl', 'lsr', 'asr', 'ror'];
export const shifted = (type, n) => (n ? `, ${SHIFTS[type]} #${n}` : type === 0 ? '' : type === 3 ? ', rrx' : `, ${SHIFTS[type]} #32`);
/** [base], [base, offset], [base, offset]!, [base], offset. */
export const at = (rn, off, pre, back) => (pre ? `[${reg(rn)}${off ? `, ${off}` : ''}]${back ? '!' : ''}` : `[${reg(rn)}], ${off}`);

const OPS = ['and', 'eor', 'sub', 'rsb', 'add', 'adc', 'sbc', 'rsc', 'tst', 'teq', 'cmp', 'cmn', 'orr', 'mov', 'bic', 'mvn'];
const f = (w, k) => (w >>> k) & 15;

/** The text of the instruction `w` at the address `pc`: { text, to }, `to` the address it branches to or loads from when
 *  the encoding alone says it, else null; null when it is none known. In the Thumb state (`thumb`), w is a halfword, or a
 *  32-bit instruction with its first halfword at the top, and `it` ITSTATE as it finds it (0 out of an IT block). */
export function disassemble(w, { pc = 0, thumb = false, it = 0 } = {}) {
  const r = thumb ? thumbText(w >>> 0, pc >>> 0, it) : armText(w >>> 0, pc >>> 0);
  if (r === null) return null;
  return typeof r === 'string' ? { text: r, to: null } : { text: r.text, to: r.to >>> 0 };
}

function armText(w, pc) {
  if (w >>> 28 === 15) return unconditional(w, pc);
  const c = CONDITIONS[w >>> 28];
  switch ((w >>> 25) & 7) {
    case 0: return registerForms(w, c);
    case 1:
      if ((w & 0x01900000) === 0x01000000) return wideOrStatus(w, c);
      return data(w, c, modified(w));
    case 2: return single(w, c, pc);
    case 3: return w & 16 ? media(w, c) : single(w, c, pc);
    case 4: return multiple(w, c);
    case 5: { const to = (pc + 8 + ((w << 8) >> 6)) >>> 0; return { text: `b${w & (1 << 24) ? 'l' : ''}${c} ${address(to)}`, to }; }
    default:
      if ((w & 0x0f000000) === 0x0f000000) return `svc${c} ${imm(w & 0xffffff)}`;
      return coprocessor(w, c, '');
  }
}

// an immediate of 8 bits turned right (its rotation said when it is not the least one that gives it)
function modified(w) {
  const b = w & 255, turn = (w >>> 7) & 30, v = ((b >>> turn) | (turn ? b << (32 - turn) : 0)) >>> 0;
  for (let k = 0; k < turn; k += 2) if ((((v << k) | (k ? v >>> (32 - k) : 0)) >>> 0) < 256) return `${imm(b)}, #${turn}`;
  return imm(v);
}

function data(w, c, b) {
  const op = (w >>> 21) & 15, s = w & (1 << 20) ? 's' : '', rd = f(w, 12), rn = f(w, 16);
  if (op >= 8 && op < 12) return rd ? null : `${OPS[op]}${c} ${reg(rn)}, ${b}`;
  if (op === 13 || op === 15) return rn ? null : `${OPS[op]}${s}${c} ${reg(rd)}, ${b}`;
  return `${OPS[op]}${s}${c} ${reg(rd)}, ${reg(rn)}, ${b}`;
}

function registerForms(w, c) {
  if ((w & 0x90) === 0x90) return w & 0x60 ? extra(w, c) : w & (1 << 24) ? exclusive(w, c) : multiply(w, c);
  if ((w & 0x01900000) === 0x01000000) return w & 0x80 ? halfMultiply(w, c) : miscellaneous(w, c);
  const type = (w >>> 5) & 3, n = (w >>> 7) & 31, rm = reg(w), move = ((w >>> 21) & 15) === 13, s = w & (1 << 20) ? 's' : '';
  if (move && f(w, 16)) return null;
  if (w & 16) {
    if (move) return `${SHIFTS[type]}${s}${c} ${reg(f(w, 12))}, ${rm}, ${reg(f(w, 8))}`;
    return data(w, c, `${rm}, ${SHIFTS[type]} ${reg(f(w, 8))}`);
  }
  if (move && (type || n)) return type === 3 && !n ? `rrx${s}${c} ${reg(f(w, 12))}, ${rm}` : `${SHIFTS[type]}${s}${c} ${reg(f(w, 12))}, ${rm}, #${n || 32}`;
  return data(w, c, rm + shifted(type, n));
}

const MULTIPLIES = ['mul', 'mla', 'umaal', 'mls', 'umull', 'umlal', 'smull', 'smlal'];
function multiply(w, c) {
  const op = (w >>> 21) & 7, s = w & (1 << 20) ? 's' : '', hi = reg(f(w, 16)), lo = reg(f(w, 12)), rest = `${reg(w)}, ${reg(f(w, 8))}`;
  if (s && (op === 2 || op === 3)) return null;
  const name = `${MULTIPLIES[op]}${s}${c}`;
  if (op === 0) return f(w, 12) ? null : `${name} ${hi}, ${rest}`;
  return op === 1 || op === 3 ? `${name} ${hi}, ${rest}, ${lo}` : `${name} ${lo}, ${hi}, ${rest}`;
}

const half = (bit) => (bit ? 't' : 'b');
function halfMultiply(w, c) {
  const op = (w >>> 21) & 3, x = half(w & 32), y = half(w & 64), rd = reg(f(w, 16)), ra = f(w, 12), rest = `${reg(w)}, ${reg(f(w, 8))}`;
  if (op === 0) return `smla${x}${y}${c} ${rd}, ${rest}, ${reg(ra)}`;
  if (op === 2) return `smlal${x}${y}${c} ${reg(ra)}, ${rd}, ${rest}`;
  if (op === 1 && !(w & 32)) return `smlaw${y}${c} ${rd}, ${rest}, ${reg(ra)}`;
  return ra ? null : `smul${op === 1 ? 'w' : x}${y}${c} ${rd}, ${rest}`;
}

/** A status register and its fields, the flags' first: cpsr_fc. */
export const status = (spsr, mask) => `${spsr ? 'spsr' : 'cpsr'}_${mask & 8 ? 'f' : ''}${mask & 4 ? 's' : ''}${mask & 2 ? 'x' : ''}${mask & 1 ? 'c' : ''}`;
const HINTS = { 0: 'nop', 1: 'yield', 2: 'wfe', 3: 'wfi', 4: 'sev', 20: 'csdb' };
/** A hint's name and what follows its condition: [name, operand]. */
export const hint = (n) => (HINTS[n] ? [HINTS[n], ''] : n >= 240 ? ['dbg', ` #${n & 15}`] : ['hint', ` ${imm(n)}`]);

function wideOrStatus(w, c) {
  const op = (w >>> 21) & 3, mask = f(w, 16);
  if (op === 0 || op === 2) return `mov${op ? 't' : 'w'}${c} ${reg(f(w, 12))}, ${imm(((w >>> 4) & 0xf000) | (w & 0xfff))}`;
  if (f(w, 12) !== 15) return null;
  if (op === 1 && !mask) { if (f(w, 8)) return null; const [name, operand] = hint(w & 255); return `${name}${c}${operand}`; }
  return mask ? `msr${c} ${status(op === 3, mask)}, ${modified(w)}` : null;
}

function miscellaneous(w, c) {
  const op = (w >>> 21) & 3, rd = f(w, 12), rm = reg(w);
  switch ((w >>> 4) & 7) {
    case 0:
      if (w & 0x200) return null;
      if (op & 1) return (w & 0xff00) === 0xf000 && f(w, 16) ? `msr${c} ${status(op === 3, f(w, 16))}, ${rm}` : null;
      return (w & 0x000f0fff) === 0x000f0000 ? `mrs${c} ${reg(rd)}, ${op ? 'spsr' : 'cpsr'}` : null;
    case 1:
      if (op === 1) return (w & 0x000fff00) === 0x000fff00 ? `bx${c} ${rm}` : null;
      return op === 3 && (w & 0x000f0f00) === 0x000f0f00 ? `clz${c} ${reg(rd)}, ${rm}` : null;
    case 2: return op === 1 && (w & 0x000fff00) === 0x000fff00 ? `bxj${c} ${rm}` : null;
    case 3: return op === 1 && (w & 0x000fff00) === 0x000fff00 ? `blx${c} ${rm}` : null;
    case 5: return f(w, 8) ? null : `${['qadd', 'qsub', 'qdadd', 'qdsub'][op]}${c} ${reg(rd)}, ${rm}, ${reg(f(w, 16))}`;
    case 7:
      if (op === 1) return c ? null : `bkpt ${imm(((w >>> 4) & 0xfff0) | (w & 15))}`;
      return op === 3 && !(w & 0x000fff00) ? `smc${c} #${w & 15}` : null;
    default: return null;
  }
}

function single(w, c, pc) {
  const rn = f(w, 16), pre = w & (1 << 24), up = w & (1 << 23), wb = w & (1 << 21), n = w & 0xfff;
  const name = `${w & (1 << 20) ? 'ldr' : 'str'}${w & (1 << 22) ? 'b' : ''}${!pre && wb ? 't' : ''}${c} ${reg(f(w, 12))}`;
  if (w & (1 << 25)) return `${name}, ${at(rn, `${up ? '' : '-'}${reg(w)}${shifted((w >>> 5) & 3, (w >>> 7) & 31)}`, pre, wb)}`;
  const text = `${name}, ${at(rn, pre && !wb && up && !n ? '' : offset(up, n), pre, wb)}`;
  return rn === 15 && pre && !wb ? { text, to: pc + 8 + (up ? n : -n) } : text;
}

const EXTRAS = [null, ['strh', 'ldrh'], ['ldrd', 'ldrsb'], ['strd', 'ldrsh']];
function extra(w, c, op = (w >>> 5) & 3) {
  const load = (w >>> 20) & 1, dual = !load && op !== 1, rt = f(w, 12), rn = f(w, 16);
  const pre = w & (1 << 24), up = w & (1 << 23), wb = w & (1 << 21), byImmediate = w & (1 << 22), n = (f(w, 8) << 4) | (w & 15);
  if ((dual && rt & 1) || (!byImmediate && f(w, 8))) return null;
  const off = byImmediate ? (pre && !wb && up && !n ? '' : offset(up, n)) : `${up ? '' : '-'}${reg(w)}`;
  if (dual && !pre && wb) return null;
  return `${EXTRAS[op][load]}${!pre && wb ? 't' : ''}${c} ${reg(rt)}${dual ? `, ${reg(rt + 1)}` : ''}, ${at(rn, off, pre, wb)}`;
}

function multiple(w, c) {
  const rn = f(w, 16), pre = w & (1 << 24), up = w & (1 << 23), wb = w & (1 << 21), load = w & (1 << 20), regs = w & 0xffff, user = w & (1 << 22) ? ' ^' : '';
  if (!regs) return null;
  if (rn === 13 && wb && !user && regs & (regs - 1)) {
    if (load && up && !pre) return `pop${c} ${list(regs)}`;
    if (!load && !up && pre) return `push${c} ${list(regs)}`;
  }
  return `${load ? 'ldm' : 'stm'}${ORDER(pre, up)}${c} ${reg(rn)}${wb ? '!' : ''}, ${list(regs)}${user}`;
}
/** How several registers are loaded or stored: after the base, going up, unless said. */
export const ORDER = (pre, up) => (up ? (pre ? 'ib' : '') : pre ? 'db' : 'da');

const pair = (k) => !(k & 1) && k !== 14;
function exclusive(w, c) {
  const op = (w >>> 20) & 15, rn = `[${reg(f(w, 16))}]`, rd = reg(f(w, 12)), size = ['', 'd', 'b', 'h'][(op >>> 1) & 3], rm = w & 15;
  if (!(op & 8)) return op & 3 || f(w, 8) ? null : `swp${op & 4 ? 'b' : ''}${c} ${rd}, ${reg(rm)}, ${rn}`;
  if (f(w, 8) !== 15) return null;
  if (op & 1) return rm !== 15 || (size === 'd' && !pair(f(w, 12))) ? null : `ldrex${size}${c} ${rd}, ${size === 'd' ? `${reg(f(w, 12) + 1)}, ` : ''}${rn}`;
  return size === 'd' && !pair(rm) ? null : `strex${size}${c} ${rd}, ${reg(rm)}, ${size === 'd' ? `${reg(rm + 1)}, ` : ''}${rn}`;
}

const LANES = ['add16', 'asx', 'sax', 'sub16', 'add8', null, null, 'sub8'];
/** The parallel additions: form 1 to 3 (plain, saturating, halving), unsigned or not; null for none. */
export const parallel = (unsigned, form, op) => (form && LANES[op] ? `${unsigned ? ['', 'u', 'uq', 'uh'][form] : ['', 's', 'q', 'sh'][form]}${LANES[op]}` : null);
const EXTENDS = { 0: 'sxtab16', 2: 'sxtab', 3: 'sxtah', 4: 'uxtab16', 6: 'uxtab', 7: 'uxtah' };
/** An extend's name, with no addition when Rn is the PC: sxtah, sxth. */
export const extend = (op, rn) => (rn === 15 ? EXTENDS[op].replace('ta', 't') : EXTENDS[op]);

function packing(w, c) {
  const op1 = (w >>> 20) & 7, op2 = (w >>> 5) & 7, rn = f(w, 16), rd = reg(f(w, 12)), rm = reg(w), n = (w >>> 7) & 31;
  if (op1 === 0 && !(op2 & 1)) return `pkh${op2 & 2 ? 'tb' : 'bt'}${c} ${rd}, ${reg(rn)}, ${rm}${shifted(op2 & 2, n)}`;
  if (op1 & 2 && !(op2 & 1)) return `${op1 & 4 ? 'usat' : 'ssat'}${c} ${rd}, #${((w >>> 16) & 31) + (op1 & 4 ? 0 : 1)}, ${rm}${shifted(op2 & 2, n)}`;
  if (op2 === 3 && EXTENDS[op1]) {
    if ((w >>> 8) & 3) return null;
    return `${extend(op1, rn)}${c} ${rd}, ${rn === 15 ? '' : `${reg(rn)}, `}${rm}${turned(w >>> 10)}`;
  }
  if (f(w, 8) !== 15) return null;
  if (op1 === 0 && op2 === 5) return `sel${c} ${rd}, ${reg(rn)}, ${rm}`;
  if ((op1 === 2 || op1 === 6) && op2 === 1) return `${op1 === 6 ? 'usat16' : 'ssat16'}${c} ${rd}, #${op1 === 6 ? rn : rn + 1}, ${rm}`;
  if (rn === 15 && (op1 === 3 || op1 === 7) && (op2 === 1 || op2 === 5)) return `${op1 === 3 ? (op2 === 1 ? 'rev' : 'rev16') : op2 === 1 ? 'rbit' : 'revsh'}${c} ${rd}, ${rm}`;
  return null;
}
/** An extend's rotation, by 8 bits: `, ror #8`. */
export const turned = (k) => (k & 3 ? `, ror #${(k & 3) * 8}` : '');

/** The signed multiplies, dual (`op1` 0, long 4) or of the most significant word (5): Rd, Ra, Rm, Rn by their numbers. */
export function signedMultiply(op1, op2, c, rd, ra, rm, rn) {
  const rest = `${reg(rn)}, ${reg(rm)}`;
  if (op1 === 5 && (op2 < 2 || op2 > 5)) {
    const r = op2 & 1 ? 'r' : '';
    return op2 & 4 ? `smmls${r}${c} ${reg(rd)}, ${rest}, ${reg(ra)}` : ra === 15 ? `smmul${r}${c} ${reg(rd)}, ${rest}` : `smmla${r}${c} ${reg(rd)}, ${rest}, ${reg(ra)}`;
  }
  if ((op1 !== 0 && op1 !== 4) || op2 > 3) return null;
  const x = op2 & 1 ? 'x' : '', s = op2 & 2 ? 's' : 'a';
  if (op1 === 4) return `sml${s}ld${x}${c} ${reg(ra)}, ${reg(rd)}, ${rest}`;
  return ra === 15 ? `smu${s}d${x}${c} ${reg(rd)}, ${rest}` : `sml${s}d${x}${c} ${reg(rd)}, ${rest}, ${reg(ra)}`;
}

function media(w, c) {
  const op1 = (w >>> 20) & 31, op2 = (w >>> 5) & 7, rd = f(w, 12), lsb = (w >>> 7) & 31, top = (w >>> 16) & 31;
  if (op1 < 8) {
    const name = parallel(w & (1 << 22), op1 & 3, op2);
    return name && f(w, 8) === 15 ? `${name}${c} ${reg(rd)}, ${reg(f(w, 16))}, ${reg(w)}` : null;
  }
  if (op1 < 16) return packing(w, c);
  if (op1 < 24) return signedMultiply(op1 & 7, op2, c, f(w, 16), rd, f(w, 8), w & 15);
  if (op1 === 24 && !op2) return rd === 15 ? `usad8${c} ${reg(f(w, 16))}, ${reg(w)}, ${reg(f(w, 8))}` : `usada8${c} ${reg(f(w, 16))}, ${reg(w)}, ${reg(f(w, 8))}, ${reg(rd)}`;
  if ((op1 & 26) === 26 && (op2 & 3) === 2) return lsb + top > 31 ? null : `${op1 & 4 ? 'ubfx' : 'sbfx'}${c} ${reg(rd)}, ${reg(w)}, #${lsb}, #${top + 1}`;
  if ((op1 & 30) === 28 && !(op2 & 3)) return bitField(c, rd, w & 15, lsb, top);
  return op1 === 31 && op2 === 7 && !c ? `udf ${imm(((w >>> 4) & 0xfff0) | (w & 15))}` : null;
}
/** BFI, or BFC when Rn is the PC; null when the last bit is before the first. */
export const bitField = (c, rd, rn, lsb, top) => (top < lsb ? null : `${rn === 15 ? 'bfc' : 'bfi'}${c} ${reg(rd)}, ${rn === 15 ? '' : `${reg(rn)}, `}#${lsb}, #${top - lsb + 1}`);

/** The transfers between a coprocessor's registers and the core's; `two` '2' in the unconditional space. */
export function coprocessor(w, c, two) {
  const cp = f(w, 8), p = `p${cp}, #`;
  if (cp === 10 || cp === 11) return null;
  if ((w & 0x0fe00000) === 0x0c400000) return `${w & (1 << 20) ? 'mrrc' : 'mcrr'}${two}${c} ${p}${f(w, 4)}, ${reg(f(w, 12))}, ${reg(f(w, 16))}, c${w & 15}`;
  if ((w & 0x0f000010) !== 0x0e000010) return null;
  const rt = f(w, 12), load = w & (1 << 20);
  return `${load ? 'mrc' : 'mcr'}${two}${c} ${p}${(w >>> 21) & 7}, ${load && rt === 15 ? 'apsr_nzcv' : reg(rt)}, c${f(w, 16)}, c${w & 15}, #${(w >>> 5) & 7}`;
}

const BARRIERS = { 2: 'oshst', 3: 'osh', 6: 'nshst', 7: 'nsh', 10: 'ishst', 11: 'ish', 14: 'st', 15: 'sy' };
/** CLREX, DSB, DMB and ISB by their bits 7:4 and 3:0. */
export function barrier(op, option) {
  if (op === 2) return option === 15 ? 'clrex' : null;
  if (op < 4 || op > 6) return null;
  return `${['dsb', 'dmb', 'isb'][op - 4]} ${op === 6 ? (option === 15 ? 'sy' : `#${option}`) : BARRIERS[option] ?? `#${option}`}`;
}

/** CPS: imod 2 (enable) or 3 (disable), the masks, the mode when it is changed. */
export function changeState(imod, m, aif, mode, wide = '') {
  if (imod === 1 || (!imod && !m) || (mode && !m) || !!(imod & 2) !== !!aif) return null;
  if (!imod) return `cps${wide} #${mode}`;
  return `cpsi${imod & 1 ? 'd' : 'e'}${wide} ${aif & 4 ? 'a' : ''}${aif & 2 ? 'i' : ''}${aif & 1 ? 'f' : ''}${m ? `, #${mode}` : ''}`;
}

const returns = (w, pre, up) => ({ rfe: `rfe${ORDER(pre, up) || 'ia'} ${reg(f(w, 16))}`, srs: `srs${ORDER(pre, up) || 'ia'} sp` });
/** RFE and SRS by their A32 words. */
function exceptionReturn(w) {
  const pre = w & (1 << 24), up = w & (1 << 23), wb = w & (1 << 21) ? '!' : '', t = returns(w, pre, up);
  if (w & (1 << 20)) return !(w & (1 << 22)) && (w & 0xffff) === 0x0a00 ? `${t.rfe}${wb}` : null;
  return w & (1 << 22) && (w & 0x000fffe0) === 0x000d0500 ? `${t.srs}${wb}, #${w & 31}` : null;
}

function unconditional(w, pc) {
  if ((w & 0x0e000000) === 0x0a000000) { const to = (pc + 8 + ((w << 8) >> 6) + ((w >>> 23) & 2)) >>> 0; return { text: `blx ${address(to)}`, to }; }
  if ((w & 0x0e000000) === 0x08000000) return exceptionReturn(w);
  if ((w & 0x0c000000) === 0x0c000000) return (w & 0x0f000000) === 0x0f000000 ? null : coprocessor(w, '', '2');
  if ((w & 0x0ff1fe20) === 0x01000000) return changeState((w >>> 18) & 3, w & (1 << 17), (w >>> 6) & 7, w & 31);
  if ((w & 0x0ffffdff) === 0x01010000) return `setend ${w & 0x200 ? 'be' : 'le'}`;
  const kind = w & 0x0d70f000, up = w & (1 << 23), rn = f(w, 16);
  if (kind === 0x0550f000 || kind === 0x0510f000 || kind === 0x0450f000) {
    const name = kind === 0x0550f000 ? 'pld' : kind === 0x0510f000 ? 'pldw' : 'pli', n = w & 0xfff;
    if (w & (1 << 25)) return w & 16 ? null : `${name} ${at(rn, `${up ? '' : '-'}${reg(w)}${shifted((w >>> 5) & 3, (w >>> 7) & 31)}`, true)}`;
    const text = `${name} ${at(rn, up && !n ? '' : offset(up, n), true)}`;
    return rn === 15 ? { text, to: pc + 8 + (up ? n : -n) } : text;
  }
  return (w & 0x0fffff00) === 0x057ff000 ? barrier(f(w, 4), w & 15) : null;
}

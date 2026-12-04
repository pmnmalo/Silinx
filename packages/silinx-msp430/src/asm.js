// silinx-msp430 - a small MSP430 and MSP430X assembler (#6648), for the emulator's tests and for a program written in
// assembly: the instructions of SLAU144 §3.4 and SLAU445 §4.5-4.6 (the core ones, the emulated ones, the MSP430X's
// extended ones with RPT, its address instructions, CALLA, PUSHM, POPM, RRCM…), labels, and the directives .org,
// .word, .byte, .equ (NAME, VALUE), .align. Two passes; an immediate the constant generators hold (0, 1, 2, 4, 8, -1)
// is one of them when its value is a number known in the first pass, as GNU as does, so the sizes agree.
//
//   assemble(text, { x }) -> { bytes: Map address -> byte, symbols: Map }   throws "line N: …" on an error

import { register, evaluate, parseOperand, splitOperands } from './asm-expr.js';

const F1 = { MOV: 4, ADD: 5, ADDC: 6, SUBC: 7, SUB: 8, CMP: 9, DADD: 10, BIT: 11, BIC: 12, BIS: 13, XOR: 14, AND: 15 };
const F2 = { RRC: 0, SWPB: 1, RRA: 2, SXT: 3, PUSH: 4, CALL: 5 };
const JUMPS = { JNE: 0, JNZ: 0, JEQ: 1, JZ: 1, JNC: 2, JLO: 2, JC: 3, JHS: 3, JN: 4, JGE: 5, JL: 6, JMP: 7 };
// the emulated instructions (SLAU144 table 3-17, SLAU445 table 4-15): [instruction, source] with dst its operand
const EMU1 = { CLR: ['MOV', '#0'], INC: ['ADD', '#1'], INCD: ['ADD', '#2'], DEC: ['SUB', '#1'], DECD: ['SUB', '#2'],
  TST: ['CMP', '#0'], INV: ['XOR', '#-1'], ADC: ['ADDC', '#0'], SBC: ['SUBC', '#0'], DADC: ['DADD', '#0'] };
const EMU0 = { NOP: 'MOV #0, R3', RET: 'MOV @SP+, PC', SETC: 'BIS #1, SR', CLRC: 'BIC #1, SR', SETZ: 'BIS #2, SR',
  CLRZ: 'BIC #2, SR', SETN: 'BIS #4, SR', CLRN: 'BIC #4, SR', EINT: 'BIS #8, SR', DINT: 'BIC #8, SR', RETA: 'MOVA @SP+, PC',
  RETI: null };
const ADDRESS = { MOVA: 0, CMPA: 1, ADDA: 2, SUBA: 3 };
const RRM = { RRCM: 0, RRAM: 1, RLAM: 2, RRUM: 3 };

/** The mnemonics the assembler knows (upper case, sorted), for an editor's completion. */
export const MNEMONICS = [...new Set([...Object.keys(F1), ...Object.keys(F1).map((m) => `${m}X`), ...Object.keys(F2),
  'RRCX', 'RRAX', 'RRUX', 'SWPBX', 'SXTX', 'PUSHX', 'POPX', ...Object.keys(JUMPS), ...Object.keys(EMU1),
  ...Object.keys(EMU1).map((m) => `${m}X`), ...Object.keys(EMU0), 'POP', 'BR', 'RLA', 'RLC', 'RLAX', 'RLCX', 'BRA', 'CALLA',
  'CLRA', 'TSTA', 'INCDA', 'DECDA', ...Object.keys(ADDRESS), ...Object.keys(RRM), 'PUSHM', 'POPM', 'RPT'])].sort();

const CG = (v, bits) => {
  const all = bits === 8 ? 0xff : bits === 16 ? 0xffff : 0xfffff;
  if (v === -1 || v === all) return [3, 3];
  return { 0: [3, 0], 1: [3, 1], 2: [3, 2], 4: [2, 2], 8: [2, 3] }[v] ?? null;
};

export function assemble(text, { x = true } = {}) {
  const lines = String(text).split(/\r?\n/);
  const symbols = new Map();
  let bytes;
  for (let pass = 1; pass <= 2; pass++) {
    bytes = new Map();
    let pc = 0, rpt = null;
    lines.forEach((raw, i) => {
      try {
        // (the comment cut at its ';', and the mnemonic split from its operands, with no regular expression that
        // backtracks on a line of many ';' or spaces: CodeQL's js/polynomial-redos, #7145-#7147)
        const semi = raw.indexOf(';');
        let s = (semi < 0 ? raw : raw.slice(0, semi)).trim();
        const lab = /^([A-Za-z_.][\w.]*):\s*/.exec(s);
        if (lab) {
          if (pass === 1 && symbols.has(lab[1])) throw new Error(`${lab[1]} is defined twice`);
          symbols.set(lab[1], pc);
          s = s.slice(lab[0].length);
        }
        if (!s) return;
        const m = /^\S+/.exec(s);
        const mn = m[0].toUpperCase(), rest = s.slice(m[0].length).trimStart();
        const ev = (e) => {
          const r = evaluate(e, symbols, pc);
          if (!r.known && pass === 2) throw new Error(`an undefined symbol in ${e.trim()}`);
          return r;
        };
        const emit = (words) => { for (const w of words) { bytes.set(pc, w & 0xff); bytes.set(pc + 1, (w >> 8) & 0xff); pc += 2; } };
        if (mn === '.ORG') { pc = ev(rest).value; return; }
        if (mn === '.ALIGN') { pc += pc & 1; return; }
        if (mn === '.EQU' || mn === '.SET') {
          const [name, val] = splitOperands(rest);
          symbols.set(name, ev(val).value);
          return;
        }
        if (mn === '.WORD') { emit(splitOperands(rest).map((e) => ev(e).value)); return; }
        if (mn === '.BYTE') { for (const e of splitOperands(rest)) bytes.set(pc++, ev(e).value & 0xff); return; }
        if (pc & 1) throw new Error('an instruction at an odd address');
        if (mn === 'RPT' || mn === 'RPTC' || mn === 'RPTZ') { rpt = repeat(rest, mn === 'RPTZ', ev); return; }
        const words = encode(mn, splitOperands(rest), { pc, ev, x, rpt });
        rpt = null;
        emit(words);
      } catch (e) {
        throw new Error(`line ${i + 1}: ${e.message}`);
      }
    });
  }
  return { bytes, symbols };
}

function repeat(text, zc, ev) {
  const t = text.trim();
  if (t[0] === '#') {
    const n = ev(t.slice(1)).value;
    if (n < 1 || n > 16) throw new Error(`RPT #${n}: 1 to 16 repetitions`);
    return { field: n - 1, zc };
  }
  const r = register(t);
  if (r === null) throw new Error(`RPT ${t}: a register or #n`);
  return { field: 0x80 | r, zc };
}

// the size suffix: .B, .W or .A (none: .W)
function sized(mn) {
  const m = /^(.*?)(?:\.([BWA]))?$/.exec(mn);
  return { base: m[1], suffix: m[2] ?? 'W', bits: { B: 8, W: 16, A: 20 }[m[2] ?? 'W'] };
}

function encode(mnemonic, ops, ctx) {
  const { base, suffix, bits } = sized(mnemonic);
  const want = (n) => { if (ops.length !== n) throw new Error(`${mnemonic} takes ${n} operand${n === 1 ? '' : 's'}`); };
  if (base in EMU0 && suffix === 'W' && !mnemonic.includes('.')) {
    want(0);
    if (base === 'RETI') return [0x1300];
    const [m, o] = /^(\S+)\s+(.*)$/.exec(EMU0[base]).slice(1);
    return encode(m, splitOperands(o), ctx);
  }
  if (base in JUMPS) {
    want(1);
    const t = ctx.ev(ops[0]);
    const off = (t.value - (ctx.pc + 2)) / 2;
    if (t.known && (off % 1 || off < -512 || off > 511)) throw new Error(`${base} to ${ops[0]}: out of reach`);
    return [0x2000 | (JUMPS[base] << 10) | (off & 0x3ff)];
  }
  const ext = /X$/.test(base) && !(base in F2) && base !== 'SXT';
  const core = ext ? base.slice(0, -1) : base;
  if (ext && !ctx.x) throw new Error(`${mnemonic} is an MSP430X instruction`);
  if (!ext && bits === 20 && !(base in ADDRESS || base in RRM || base === 'PUSHM' || base === 'POPM')) throw new Error(`${mnemonic}: .A needs an MSP430X instruction`);
  if (core in EMU1) { want(1); const [m, src] = EMU1[core]; return format1(F1[m], parseOperand(src), parseOperand(ops[0]), bits, ext, ctx); }
  if (core === 'POP') { want(1); return format1(F1.MOV, parseOperand('@SP+'), parseOperand(ops[0]), bits, ext, ctx); }
  if (core === 'BR') { want(1); return format1(F1.MOV, parseOperand(ops[0]), parseOperand('PC'), 16, false, ctx); }
  if (core === 'RLA' || core === 'RLC') { want(1); const d = parseOperand(ops[0]); return format1(core === 'RLA' ? F1.ADD : F1.ADDC, d, d, bits, ext, ctx); }
  if (core in F1) { want(2); return format1(F1[core], parseOperand(ops[0]), parseOperand(ops[1]), bits, ext, ctx); }
  if (core === 'RRU' && ext) { want(1); return format2(F2.RRC, parseOperand(ops[0]), bits, true, { ...ctx, rpt: { field: ctx.rpt?.field ?? 0, zc: true } }); }
  if (core in F2 || ext && (core === 'SWPB' || core === 'SXT' || core === 'PUSH' || core === 'RRC' || core === 'RRA')) {
    want(1);
    if (core === 'CALL' && ext) throw new Error('CALLX does not exist: CALLA');
    return format2(F2[core], parseOperand(ops[0]), bits, ext, ctx);
  }
  if (!ctx.x) throw new Error(`${mnemonic} is not an MSP430 instruction`);
  return encodeX(base, suffix, ops, ctx);
}

// an operand's As/Ad, register and extra word (null: none); value: its 20-bit value for the extension word's bits 19:16
function operandBits(o, bits, ctx, wordAt, isDst) {
  switch (o.mode) {
    case 'reg': return { a: 0, reg: o.reg, word: null };
    case 'ind': return isDst ? { a: 1, reg: o.reg, word: 0, hi: 0 } : { a: 2, reg: o.reg, word: null };
    case 'inc': if (isDst) throw new Error('@Rn+ is not a destination'); return { a: 3, reg: o.reg, word: null };
    case 'idx': { const v = ctx.ev(o.expr).value; return { a: 1, reg: o.reg, word: v & 0xffff, hi: (v >> 16) & 0xf }; }
    case 'abs': { const v = ctx.ev(o.expr).value; return { a: 1, reg: 2, word: v & 0xffff, hi: (v >> 16) & 0xf }; }
    case 'sym': {
      const t = ctx.ev(o.expr), d = t.value - wordAt;
      // (an MSP430X instruction's index is 16 bits, signed: PC ± 32 KB, SLAU445 §4.4.3; the MSP430's wraps in 64 KB)
      if (ctx.x && !ctx.ext && t.known && (d < -0x8000 || d > 0x7fff)) throw new Error(`${o.expr.trim()} is out of reach of the symbolic mode (PC ± 32 KB): &${o.expr.trim()}, or an extended instruction`);
      const v = d & 0xfffff;
      return { a: 1, reg: 0, word: v & 0xffff, hi: (v >> 16) & 0xf };
    }
    case 'imm': {
      if (isDst) throw new Error('an immediate is not a destination');
      const r = ctx.ev(o.expr);
      const cg = r.known && /^-?\s*(?:0[xX][0-9A-Fa-f]+|\d+)$/.test(o.expr.trim()) && !ctx.noCg?.(r.value) ? CG(r.value, bits) : null;
      if (cg) return { a: cg[1], reg: cg[0], word: null };
      return { a: 3, reg: 0, word: r.value & 0xffff, hi: (r.value >> 16) & 0xf };
    }
    default: throw new Error(`a bad operand mode ${o.mode}`);
  }
}

function extWord(bits, regMode, srcHi, dstHi, rpt) {
  const al = bits === 20 ? 0 : 1;
  if (regMode) return 0x1800 | (rpt?.zc ? 0x100 : 0) | (al << 6) | (rpt?.field ?? 0);
  if (rpt) throw new Error('RPT repeats a register mode instruction only');
  return 0x1800 | ((srcHi & 0xf) << 7) | (al << 6) | (dstHi & 0xf);
}

function format1(opc, src, dst, bits, ext, ctx) {
  const base = ctx.pc + (ext ? 4 : 2);
  const s = operandBits(src, bits, { ...ctx, ext }, base, false);
  const d = operandBits(dst, bits, { ...ctx, ext }, base + (s.word === null ? 0 : 2), true);
  const bw = bits === 8 || bits === 20 ? 1 : 0;
  const op = (opc << 12) | (s.reg << 8) | (d.a << 7) | (bw << 6) | (s.a << 4) | d.reg;
  const words = [op, ...(s.word === null ? [] : [s.word]), ...(d.word === null ? [] : [d.word])];
  if (!ext) {
    if (ctx.rpt) throw new Error('RPT repeats an MSP430X instruction only');
    return words;
  }
  return [extWord(bits, s.a === 0 && d.a === 0, s.hi ?? 0, d.hi ?? 0, ctx.rpt), ...words];
}

function format2(opc, o, bits, ext, ctx) {
  const base = ctx.pc + (ext ? 4 : 2);
  // (PUSH #4 and #8 by an immediate word: the constant generator's R2 fails PUSH on the old MSP430s, CPU4)
  const s = operandBits(o, bits, { ...ctx, ext, noCg: opc === F2.PUSH ? (v) => v === 4 || v === 8 : null }, base, false);
  const word = opc === F2.SWPB || opc === F2.SXT;
  const bw = !word && (bits === 8 || bits === 20) ? 1 : 0;
  const op = 0x1000 | (opc << 7) | (bw << 6) | (s.a << 4) | s.reg;
  const words = [op, ...(s.word === null ? [] : [s.word])];
  if (!ext) {
    if (ctx.rpt) throw new Error('RPT repeats an MSP430X instruction only');
    return words;
  }
  // SWPBX.A and SXTX.A: A/L 0 and B/W 0
  const al = bits === 20 ? 0 : 1;
  if (s.a === 0) return [0x1800 | (ctx.rpt?.zc ? 0x100 : 0) | (al << 6) | (ctx.rpt?.field ?? 0), ...words];
  if (ctx.rpt) throw new Error('RPT repeats a register mode instruction only');
  return [0x1800 | (al << 6) | ((s.hi ?? 0) & 0xf), ...words];
}

// the MSP430X's address instructions, CALLA, PUSHM / POPM, RRCM…, and their emulated forms
function encodeX(base, suffix, ops, ctx) {
  const want = (n) => { if (ops.length !== n) throw new Error(`${base} takes ${n} operand${n === 1 ? '' : 's'}`); };
  if (base === 'BRA') { want(1); return encodeX('MOVA', 'A', [ops[0], 'PC'], ctx); }
  if (base === 'CLRA') { want(1); return format1(F1.MOV, parseOperand('#0'), parseOperand(ops[0]), 16, false, ctx); }
  if (base === 'TSTA' || base === 'INCDA' || base === 'DECDA') {
    want(1);
    const [m, v] = { TSTA: ['CMPA', '#0'], INCDA: ['ADDA', '#2'], DECDA: ['SUBA', '#2'] }[base];
    return encodeX(m, 'A', [v, ops[0]], ctx);
  }
  if (base in ADDRESS) {
    want(2);
    const s = parseOperand(ops[0]), d = parseOperand(ops[1]), id = ADDRESS[base];
    const v = (e) => ctx.ev(e).value & 0xfffff;
    if (d.mode === 'reg') {
      if (s.mode === 'reg') return [((s.reg) << 8) | ((0xc + id) << 4) | d.reg];
      if (s.mode === 'imm') { const i = v(s.expr); return [((i >> 16) << 8) | ((0x8 + id) << 4) | d.reg, i & 0xffff]; }
      if (id !== 0) throw new Error(`${base}: Rsrc or #imm20 into a register`);
      if (s.mode === 'ind') return [(s.reg << 8) | d.reg];
      if (s.mode === 'inc') return [(s.reg << 8) | 0x10 | d.reg];
      if (s.mode === 'abs') { const a = v(s.expr); return [((a >> 16) << 8) | 0x20 | d.reg, a & 0xffff]; }
      if (s.mode === 'idx') return [(s.reg << 8) | 0x30 | d.reg, ctx.ev(s.expr).value & 0xffff];
      if (s.mode === 'sym') return [0x30 | d.reg, (ctx.ev(s.expr).value - (ctx.pc + 2)) & 0xffff];
    }
    if (id === 0 && s.mode === 'reg') {
      if (d.mode === 'abs') { const a = v(d.expr); return [(s.reg << 8) | 0x60 | (a >> 16), a & 0xffff]; }
      if (d.mode === 'idx') return [(s.reg << 8) | 0x70 | d.reg, ctx.ev(d.expr).value & 0xffff];
      if (d.mode === 'sym') return [(s.reg << 8) | 0x70, (ctx.ev(d.expr).value - (ctx.pc + 2)) & 0xffff];
    }
    throw new Error(`${base} ${ops.join(', ')}: an addressing mode it does not have`);
  }
  if (base === 'CALLA') {
    want(1);
    const o = parseOperand(ops[0]);
    const v = (e) => ctx.ev(e).value & 0xfffff;
    switch (o.mode) {
      case 'reg': return [0x1340 | o.reg];
      case 'idx': return [0x1350 | o.reg, ctx.ev(o.expr).value & 0xffff];
      case 'ind': return [0x1360 | o.reg];
      case 'inc': return [0x1370 | o.reg];
      case 'abs': { const a = v(o.expr); return [0x1380 | (a >> 16), a & 0xffff]; }
      case 'sym': { const d = (ctx.ev(o.expr).value - (ctx.pc + 2)) & 0xfffff; return [0x1390 | (d >> 16), d & 0xffff]; }
      default: { const i = v(o.expr); return [0x13b0 | (i >> 16), i & 0xffff]; }
    }
  }
  if (base === 'PUSHM' || base === 'POPM' || base in RRM) {
    want(2);
    if (ops[0].trim()[0] !== '#') throw new Error(`${base}: #n first`);
    const n = ctx.ev(ops[0].trim().slice(1)).value, r = register(ops[1]);
    if (r === null) throw new Error(`${base}: a register, not ${ops[1]}`);
    if (base in RRM) {
      if (n < 1 || n > 4) throw new Error(`${base} #${n}: 1 to 4 bits`);
      return [((n - 1) << 10) | (RRM[base] << 8) | (suffix === 'A' ? 0x40 : 0x50) | r];
    }
    if (n < 1 || n > 16) throw new Error(`${base} #${n}: 1 to 16 registers`);
    const lo = base === 'POPM' ? r - n + 1 : r;
    if (lo < 0) throw new Error(`${base} #${n}, R${r}: below R0`);
    return [0x1400 | (base === 'POPM' ? 0x200 : 0) | (suffix === 'A' ? 0 : 0x100) | ((n - 1) << 4) | lo];
  }
  throw new Error(`an unknown instruction ${base}${suffix === 'W' ? '' : `.${suffix}`}`);
}

// silinx-pic24 - the assembler's dsPIC33 instructions (#5506), in xc16-as's syntax: the DSP engine's, with their
// prefetches ([w8]+=2, w4) and write-back (w13, [w13]+=2), the accumulators' (A, B), DO, DIVF and BRA on the
// accumulators' flags; and the dsPIC33E's own forms of the program flow (flow.js). An extension of the PIC24's assembler (asm.js), which knows none of them:
//
//   const { words, labels } = dspAssemble(['mac w4*w5, a, [w8]+=2, w4, [w10]+=2, w5']);

import { assemble, asmMessage, operand, value, range, fail } from '../asm.js';
import { DSP_SFR } from './cpu.js';
import { MU810_LINK } from './mu810-map.js';

const PAIRS = { '4*5': 0, '4*6': 1, '4*7': 2, '5*6': 4, '5*7': 5, '6*7': 6 };
const FLAGS = { OA: 0x0c, OB: 0x0d, SA: 0x0e, SB: 0x0f };
const isW = (t) => /^w(1[0-5]|\d)$/i.test(t ?? '');
const accOf = (t) => ({ A: 0, B: 1 }[t?.toUpperCase()]);
const A = (t) => (accOf(t) ?? fail('an accumulator expected, A or B')) << 15;

function lit(c, t, lo, hi, what) {
  if (!t.startsWith('#')) fail(`#${what} expected`);
  return range(value(t.slice(1), c.env), lo, hi, what);
}
const w = (t) => { const o = operand(t); return o.kind === 'w' ? o.n : fail(`a register expected: ${t}`); };

// a prefetch: { y, code } ([w8], [w8]+=2 … -=6, [w9+w12]; Y: w10, w11), or null
function prefetch(t) {
  const m = /^\[w(\d+)(\+w12)?\](?:([+-])=(\d+))?$/i.exec(t.replace(/\s+/g, ''));
  if (!m || +m[1] < 8 || +m[1] > 11) return null;
  const n = +m[1], k = m[4] == null ? 0 : +m[4];
  if (m[2] ? !(n & 1) || m[4] != null : ![0, 2, 4, 6].includes(k) || (m[4] != null && !k)) return fail(`no such prefetch: ${t}`);
  return { y: n > 9, code: m[2] ? 12 : ((n & 1) << 3) | ((m[3] === '-' ? -k / 2 : k / 2) & 7) };
}
// a prefetch's register, W4 to W7
const target = (t) => { const n = w(t ?? ''); return n >= 4 && n <= 7 ? n - 4 : fail(`a prefetch goes to W4 to W7, not ${t}`); };

// the prefetches and the write-back after an instruction's accumulator: its bits 13:0
function tail(ops, { write }) {
  let x = 4, y = 4, xd = 0, yd = 0, aa = 2, i = 0;
  for (const space of [false, true]) {
    const p = i < ops.length ? prefetch(ops[i]) : null;
    if (!p || p.y !== space) continue;
    const d = target(ops[i + 1]);
    if (space) { y = p.code; yd = d; } else { x = p.code; xd = d; }
    i += 2;
  }
  if (i < ops.length && write) {
    const t = ops[i].replace(/\s+/g, '').toLowerCase();
    aa = t === 'w13' ? 0 : t === '[w13]+=2' ? 1 : 2;
    if (aa !== 2) i++;
  }
  if (i < ops.length) fail(`not a prefetch${write ? ' nor a write-back' : ''} here: ${ops[i]}`);
  return (xd << 12) | (yd << 10) | (x << 6) | (y << 2) | aa;
}

function multiply({ mn, sfx, ops }) {
  const m = /^w([4-7])\s*\*\s*w([4-7])$/i.exec(ops[0] ?? '');
  if (!m) fail(`${mn} Wm*Wn: W4 to W7`);
  const [a, b] = [+m[1], +m[2]].sort(), a15 = A(ops[1]), neg = mn === 'MSC' || sfx[0] === 'N', mpy = mn === 'MPY';
  if (a === b) {
    if (neg) fail(`${[mn, ...sfx].join('.')}: no square (Wm*Wm)`);
    return [0xf00000 | ((a - 4) << 16) | a15 | (tail(ops.slice(2), { write: false }) & ~3) | (mpy ? 1 : 0)];
  }
  return [0xc00000 | (PAIRS[`${a}*${b}`] << 16) | a15 | (neg ? 0x4000 : 0) | tail(ops.slice(2), { write: !mpy }) | (mpy ? 3 : 0)];
}

// ED, EDAC Wm*Wm, Acc, [Wx], [Wy], Wxd
function distance({ mn, ops }) {
  const m = /^w([4-7])\s*\*\s*w\1$/i.exec(ops[0] ?? '');
  if (!m) fail(`${mn} Wm*Wm: W4 to W7`);
  const x = prefetch(ops[2] ?? ''), y = prefetch(ops[3] ?? '');
  if (!x || x.y || !y?.y || ops.length !== 5) fail(`${mn} Wm*Wm, Acc, [Wx], [Wy], Wxd`);
  return [0xf04000 | ((+m[1] - 4) << 16) | A(ops[1]) | (target(ops[4]) << 12) | (x.code << 6) | (y.code << 2) | (mn === 'ED' ? 3 : 2)];
}

// an operand with every mode ([Wn+Wb] too): op<14:11> Wb, op<6:4> the mode, op<3:0> Wn
function any(t) {
  const o = operand(t);
  if (o.kind === 'w') return o.n;
  if (o.kind !== 'mem' || typeof o.mode !== 'number') fail(`a register or an indirect operand expected: ${t}`);
  return ((o.wb ?? 0) << 11) | (o.mode << 4) | o.n;
}
const slit4 = (c, t) => (t == null ? 0 : (lit(c, t, -8, 7, 'Slit4') & 15) << 7);

// CALL.L and GOTO.L Wn: Wn even, W0 to W12, its pair's number at 14:11
function long(t, base) {
  const n = w(t);
  if (n & 1 || n > 12) fail(`W0, W2 to W12, not W${n}`);
  return [base | ((n + 1) << 11) | n];
}
// CPSxx Wb, Wn, a branch by 1, and CPBxx Wb, Wn, an address
function compare(c, base) {
  const n = c.ops.length === 2 ? 1 : (value(c.ops[2], c.env) - (c.pc + 2)) / 2;
  if (c.env.pass === 2) range(n, -32, 31, 'CPBxx\'s branch');
  return [base | (w(c.ops[0]) << 11) | (c.sfx[0] === 'B' ? 0x400 : 0) | ((n & 63) << 4) | w(c.ops[1])];
}
const ENCODERS = {
  MAC: multiply, MSC: multiply, MPY: multiply, ED: distance, EDAC: distance,
  CLR: ({ ops }) => [0xc30000 | A(ops[0]) | tail(ops.slice(1), { write: true })],
  MOVSAC: ({ ops }) => [0xc70000 | A(ops[0]) | tail(ops.slice(1), { write: true })],
  LAC: (c) => [0xca0000 | A(c.ops.at(-1)) | any(c.ops[0]) | slit4(c, c.ops.length > 2 ? c.ops[1] : null)],
  SAC: (c) => [(c.sfx[0] === 'R' ? 0xcd0000 : 0xcc0000) | A(c.ops[0]) | any(c.ops.at(-1)) | slit4(c, c.ops.length > 2 ? c.ops[1] : null)],
  ADD: (c) => (c.ops.length === 1 ? [0xcb0000 | A(c.ops[0])] : [0xc90000 | A(c.ops.at(-1)) | any(c.ops[0]) | slit4(c, c.ops.length > 2 ? c.ops[1] : null)]),
  SUB: ({ ops }) => [0xcb3000 | A(ops[0])],
  NEG: ({ ops }) => [0xcb1000 | A(ops[0])],
  SFTAC: (c) => [0xc80000 | A(c.ops[0]) | (c.ops[1]?.startsWith('#') ? 0x40 | (lit(c, c.ops[1], -16, 16, 'Slit6') & 63) : w(c.ops[1] ?? ''))],
  MUL(c) {
    const kind = c.sfx[0] ?? fail('MUL.UU, .US, .SU or .SS'), s = c.ops[1].startsWith('#') ? null : operand(c.ops[1]);
    if (!s && kind[1] === 'S') fail(`MUL.${kind}: no #lit5 form`);
    if (s?.wb != null) fail(`MUL.${kind} Wb, Ws, Acc: no [Wn+Wb]`);
    const from = s ? any(c.ops[1]) : 0x60 | lit(c, c.ops[1], 0, 31, 'lit5');
    return [0xb80700 | (kind[0] === 'S' ? 0x10000 : 0) | (kind[1] === 'S' ? 0x8000 : 0) | (w(c.ops[0]) << 11) | (A(c.ops[2]) >> 8) | from];
  },
  // (the divisor not W0, the quotient's: xc16-as refuses it)
  DIVF: ({ ops }) => [0xd90000 | (w(ops[0]) << 11) | range(w(ops[1] ?? ''), 1, 15, 'DIVF\'s divisor, W')],
  DO(c) {
    const count = c.ops[0]?.startsWith('#') ? lit(c, c.ops[0], 0, 0x7fff, 'lit15') : 0x8000 | w(c.ops[0] ?? '');
    const n = (value(c.ops[1] ?? fail('DO #lit15 | Wn, the last instruction\'s address'), c.env) - (c.pc + 4)) / 2;
    if (c.env.pass === 2) range(n, -32768, 32767, 'DO\'s end');
    return [0x080000 | count, n & 0xffff];
  },
  // (a computed branch's words the dsPIC33E's: 0x0102, 0x0104, 0x0106)
  RCALL: ({ ops }) => [0x010200 | w(ops[0])],
  GOTO: ({ ops, sfx }) => (sfx[0] === 'L' ? long(ops[0], 0x018400) : [0x010400 | w(ops[0])]),
  CALL: ({ ops }) => long(ops[0], 0x018000),
  REPEAT: (c) => [0x090000 | lit(c, c.ops[0], 0, 0x7fff, 'lit15')],
  MOVPAG(c) {
    const page = ['DSRPAG', 'DSWPAG', 'TBLPAG'].indexOf(c.ops[1].toUpperCase());
    if (page < 0) fail('MOVPAG goes to DSRPAG, DSWPAG or TBLPAG');
    return [(page << 10) | (c.ops[0].startsWith('#') ? 0xfec000 | lit(c, c.ops[0], 0, 0x3ff >> page, `lit${10 - page}`) : 0xfed000 | w(c.ops[0]))];
  },
  // (MUL's word with bit 7 set)
  MULW(c) {
    const kind = c.sfx[0] ?? fail('MULW.SS, SU, US or UU'), d = w(c.ops[2]);
    if (d & 1 || d > 12) fail(`MULW's product goes to W0, W2 to W12, not W${d}`);
    const { words, errors } = assemble([`mul.${kind} ${c.ops.join(',')}`]);
    if (errors.length) fail(errors[0].message);
    return [words[0] | 0x80];
  },
  ...Object.fromEntries(['GT', 'LT', 'NE', 'EQ'].flatMap((k, i) => ['CPS', 'CPB'].map((m) => [m + k, (c) => compare(c, 0xe60000 | (i << 15))]))),
  BRA(c) {
    if (c.ops.length === 1) return [0x010600 | w(c.ops[0])];
    const n = (value(c.ops[1], c.env) - (c.pc + 2)) / 2;
    if (c.env.pass === 2) range(n, -32768, 32767, 'branch');
    return [(FLAGS[c.ops[0].toUpperCase()] << 16) | (n & 0xffff)];
  },
};
const BW = ['B', 'W'], COMPARES = ['CPSGT', 'CPSLT', 'CPSNE', 'CPSEQ', 'CPBGT', 'CPBLT', 'CPBNE', 'CPBEQ'];
const SUFFIXES = { ...Object.fromEntries(COMPARES.map((m) => [m, BW])), CALL: ['L'], GOTO: ['L'], MULW: ['UU', 'US', 'SU', 'SS'], MPY: ['N'], SAC: ['R'], MUL: ['UU', 'US', 'SU', 'SS'] };
const COUNT = {
  ...Object.fromEntries(COMPARES.map((m) => [m, m[2] === 'S' ? [2, 2] : [3, 3]])), CALL: [1, 1], GOTO: [1, 1], RCALL: [1, 1], REPEAT: [1, 1], MOVPAG: [2, 2], MULW: [3, 3],
  CLR: [1, 6], LAC: [2, 3], SAC: [2, 3], SUB: [1, 1], NEG: [1, 1], SFTAC: [2, 2], DIVF: [2, 2], MUL: [3, 3], DO: [2, 2], BRA: [1, 2] };
// what xc16-as refuses right after a REPEAT
const NOT_REPEATED = new Set([...COMPARES, 'CALL', 'GOTO', 'RCALL', 'BRA', 'DO', 'REPEAT']);

// the mnemonics a PIC24 has too: the dsPIC's by their operands (an accumulator, an accumulator's flag)
const SHARED = {
  ADD: (o) => accOf(o.at(-1)) != null && o.length <= 3, SUB: (o) => o.length === 1 && accOf(o[0]) != null,
  MUL: (o) => o.length === 3 && accOf(o[2]) != null, NEG: (o) => o.length === 1 && accOf(o[0]) != null, CLR: (o) => accOf(o[0]) != null, BRA: (o) => (o.length === 1 ? isW(o[0]) : o.length === 2 && o[0].toUpperCase() in FLAGS),
  RCALL: (o) => isW(o[0]), GOTO: (o, sfx) => sfx.length > 0 || isW(o[0]), CALL: (o, sfx) => sfx.length > 0, REPEAT: (o) => o[0]?.startsWith('#'),
};

/** assemble()'s extension: a dsPIC33 instruction's words, or null for one of the PIC24's. */
export function dspExtension({ mn, sfx, rest, env, pc, raw }) {
  const enc = Object.hasOwn(ENCODERS, mn) ? ENCODERS[mn] : null;
  if (!enc) return null;
  const ops = rest.trim() ? rest.split(',').map((t) => t.trim()) : [];
  if (SHARED[mn] && !SHARED[mn](ops, sfx)) return null;
  try {
    if (sfx.length && !(sfx.length === 1 && SUFFIXES[mn]?.includes(sfx[0]))) fail(`Invalid mnemonic: '${[mn, ...sfx].join('.').toLowerCase()}'`);
    const [lo, hi] = COUNT[mn] ?? [1, 7];
    if (ops.length < lo || ops.length > hi) fail(`${mn}: ${lo === hi ? lo : `${lo} to ${hi}`} operand${hi > 1 ? 's' : ''}`);
    return Object.assign(enc({ mn, sfx, ops, env, pc }), { notRepeated: NOT_REPEATED.has(mn) });
  } catch (e) { throw new Error(`${raw.trim()}: ${e.message}`); }
}

/** A dsPIC33 source's words (from program address `org`) and its labels' addresses; its first error thrown. */
export function dspAssemble(lines, options = {}) {
  const r = assemble(lines, { ...options, symbols: { ...DSP_SFR, ...options.symbols }, extension: dspExtension, link: MU810_LINK });
  if (r.errors.length) throw new Error(asmMessage(r.errors[0]));
  return { words: r.words, labels: r.labels };
}

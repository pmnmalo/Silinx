// silinx-pic24 - the assembler's dsPIC33 instructions (#5506), in xc16-as's syntax: the DSP engine's, with their
// prefetches ([w8]+=2, w4) and write-back (w13, [w13]+=2), the accumulators' (A, B), DO, DIVF and BRA on the
// accumulators' flags. An extension of the PIC24's assembler (asm.js), which knows none of them:
//
//   const { words, labels } = dspAssemble(['mac w4*w5, a, [w8]+=2, w4, [w10]+=2, w5']);

import { assemble, asmMessage, operand, value, range, fail } from '../asm.js';
import { DSP_SFR } from './cpu.js';

const PAIRS = { '4*5': 0, '4*6': 1, '4*7': 2, '5*6': 4, '5*7': 5, '6*7': 6 };
const FLAGS = { OA: 0x0c, OB: 0x0d, SA: 0x0e, SB: 0x0f };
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
  BRA(c) {
    const n = (value(c.ops[1], c.env) - (c.pc + 2)) / 2;
    if (c.env.pass === 2) range(n, -32768, 32767, 'branch');
    return [(FLAGS[c.ops[0].toUpperCase()] << 16) | (n & 0xffff)];
  },
};
const SUFFIXES = { MPY: ['N'], SAC: ['R'], MUL: ['UU', 'US', 'SU', 'SS'] };
const COUNT = { CLR: [1, 6], LAC: [2, 3], SAC: [2, 3], SUB: [1, 1], NEG: [1, 1], SFTAC: [2, 2], DIVF: [2, 2], MUL: [3, 3], DO: [2, 2], BRA: [2, 2] };

// the mnemonics a PIC24 has too: the dsPIC's by their operands (an accumulator, an accumulator's flag)
const SHARED = {
  ADD: (o) => accOf(o.at(-1)) != null && o.length <= 3, SUB: (o) => o.length === 1 && accOf(o[0]) != null,
  MUL: (o) => o.length === 3 && accOf(o[2]) != null, NEG: (o) => o.length === 1 && accOf(o[0]) != null, CLR: (o) => accOf(o[0]) != null, BRA: (o) => o.length === 2 && o[0].toUpperCase() in FLAGS,
};

/** assemble()'s extension: a dsPIC33 instruction's words, or null for one of the PIC24's. */
export function dspExtension({ mn, sfx, rest, env, pc, raw }) {
  const enc = Object.hasOwn(ENCODERS, mn) ? ENCODERS[mn] : null;
  if (!enc) return null;
  const ops = rest.trim() ? rest.split(',').map((t) => t.trim()) : [];
  if (SHARED[mn] && !SHARED[mn](ops)) return null;
  try {
    if (sfx.length && !(sfx.length === 1 && SUFFIXES[mn]?.includes(sfx[0]))) fail(`Invalid mnemonic: '${[mn, ...sfx].join('.').toLowerCase()}'`);
    const [lo, hi] = COUNT[mn] ?? [1, 7];
    if (ops.length < lo || ops.length > hi) fail(`${mn}: ${lo === hi ? lo : `${lo} to ${hi}`} operand${hi > 1 ? 's' : ''}`);
    return enc({ mn, sfx, ops, env, pc });
  } catch (e) { throw new Error(`${raw.trim()}: ${e.message}`); }
}

/** A dsPIC33 source's words (from program address `org`) and its labels' addresses; its first error thrown. */
export function dspAssemble(lines, options = {}) {
  const r = assemble(lines, { ...options, symbols: { ...DSP_SFR, ...options.symbols }, extension: dspExtension });
  if (r.errors.length) throw new Error(asmMessage(r.errors[0]));
  return { words: r.words, labels: r.labels };
}

// The MSP430 emulator's arithmetic and logic (#6648): every Format I and Format II operation on registers, byte and word,
// on both CPUs (the G2553's MSP430, the FR2433's CPUXv2), its result and its status bits against a reference computed
// here from the instructions' definitions (SLAU144 §3.4.6, SLAU445 §4.6.2) with signed and unsigned numbers, not the
// emulator's bit operations: V is a signed result out of range, C an unsigned carry (or no borrow), N its sign, Z zero.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICES, exec1, random, flags } from './msp430-lib.mjs';

const signed = (v, bits) => (v >= 2 ** (bits - 1) ? v - 2 ** bits : v);
const fl = ({ v, n, z, c }) => `${v ? 'V' : 'v'}${n ? 'N' : 'n'}${z ? 'Z' : 'z'}${c ? 'C' : 'c'}`;
const bcd = (v, digits) => { let d = 0; for (let i = digits - 1; i >= 0; i--) d = d * 10 + ((v >> (4 * i)) & 0xf); return d; };
const toBcd = (d, digits) => { let v = 0; for (let i = 0; i < digits; i++) { v |= (d % 10) << (4 * i); d = Math.floor(d / 10); } return v; };

// the reference: { value (undefined: dst kept), flags as a string, or null: unchanged }
function reference(op, d, s, c, bits) {
  const M = 2 ** bits, res = (x) => ((x % M) + M) % M;
  const arith = (u, sv) => { const value = res(u); return { value, f: fl({ v: sv < -(M / 2) || sv >= M / 2, n: signed(value, bits) < 0, z: value === 0, c: u >= M }) }; };
  switch (op) {
    case 'ADD': return arith(d + s, signed(d, bits) + signed(s, bits));
    case 'ADDC': return arith(d + s + c, signed(d, bits) + signed(s, bits) + c);
    case 'SUB': case 'CMP': {
      const sv = signed(d, bits) - signed(s, bits), value = res(d - s);
      return { value: op === 'CMP' ? undefined : value, f: fl({ v: sv < -(M / 2) || sv >= M / 2, n: signed(value, bits) < 0, z: value === 0, c: d >= s }) };
    }
    case 'SUBC': { const t = d - s - 1 + c, sv = signed(d, bits) - signed(s, bits) - 1 + c, value = res(t); return { value, f: fl({ v: sv < -(M / 2) || sv >= M / 2, n: signed(value, bits) < 0, z: value === 0, c: t >= 0 }) }; }
    case 'AND': case 'BIT': { const value = d & s; return { value: op === 'BIT' ? undefined : value, f: fl({ v: false, n: signed(value, bits) < 0, z: value === 0, c: value !== 0 }) }; }
    case 'XOR': { const value = d ^ s; return { value, f: fl({ v: signed(d, bits) < 0 && signed(s, bits) < 0, n: signed(value, bits) < 0, z: value === 0, c: value !== 0 }) }; }
    case 'BIS': return { value: d | s, f: null };
    case 'BIC': return { value: d & (M - 1 - s), f: null };
    case 'MOV': return { value: s, f: null };
    default: throw new Error(op);
  }
}

const FORMAT1 = ['MOV', 'ADD', 'ADDC', 'SUB', 'SUBC', 'CMP', 'BIT', 'BIC', 'BIS', 'XOR', 'AND'];
const EDGES = [0, 1, 0x7f, 0x80, 0xff, 0x7fff, 0x8000, 0xfffe, 0xffff];

for (const device of DEVICES) {
  test(`#6648 ${device}: the Format I operations on registers, word and byte, their results and status bits against the reference`, () => {
    const rnd = random(device.length);
    let n = 0;
    for (const op of FORMAT1) {
      for (const bits of [16, 8]) {
        const M = 2 ** bits;
        const pairs = [...EDGES.flatMap((a) => EDGES.map((b) => [a % M, b % M])), ...Array.from({ length: 40 }, () => [Math.floor(rnd() * M), Math.floor(rnd() * M)])];
        for (const [d, s] of pairs) for (const c of [0, 1]) {
          const srIn = (c ? 1 : 0) | 0x0106;   // V, N and Z set before: an operation that sets none keeps them
          // (a byte operation's register: its high byte set before, cleared by the operation, bits 19:8)
          const before = bits === 8 ? 0xa500 | d : d;
          const { cpu } = exec1(device, `${op}.${bits === 8 ? 'B' : 'W'} R4, R5`, { 4: s, 5: before, SR: srIn });
          const ref = reference(op, d, s, c, bits);
          assert.equal(cpu.r[5], ref.value === undefined ? before : ref.value, `${op}.${bits} ${d} ${s} C${c}: the result`);
          assert.equal(flags(cpu), ref.f ?? flags({ r: [0, 0, srIn] }), `${op}.${bits} ${d.toString(16)}, ${s.toString(16)}, C${c}: the flags`);
          n++;
        }
      }
    }
    assert.ok(n > 3000);
  });

  test(`#6648 ${device}: DADD adds decimally with the carry, C the decimal carry out, as the reference in decimal`, () => {
    const rnd = random(7);
    for (const bits of [16, 8]) {
      const digits = bits / 4, M = 10 ** digits;
      for (let i = 0; i < 200; i++) {
        const a = Math.floor(rnd() * M), b = Math.floor(rnd() * M), c = i & 1;
        const { cpu } = exec1(device, `DADD.${bits === 8 ? 'B' : 'W'} R4, R5`, { 4: toBcd(b, digits), 5: toBcd(a, digits), SR: c });
        const sum = a + b + c;
        assert.equal(bcd(cpu.r[5], digits), sum % M, `${a} + ${b} + ${c}`);
        assert.equal(cpu.r[2] & 1, sum >= M ? 1 : 0);
        assert.equal(!!(cpu.r[2] & 2), sum % M === 0);
        assert.equal(!!(cpu.r[2] & 4), !!(toBcd(sum % M, digits) & (1 << (bits - 1))));
      }
    }
  });

  test(`#6648 ${device}: RRA, RRC, SWPB, SXT on a register, word and byte, against their definitions`, () => {
    const rnd = random(3);
    for (let i = 0; i < 300; i++) {
      const v = Math.floor(rnd() * 0x10000), c = i & 1, bits = i & 2 ? 8 : 16, M = 2 ** bits, x = v % M, sz = bits === 8 ? 'B' : 'W';
      let { cpu } = exec1(device, `RRA.${sz} R6`, { 6: v, SR: c });
      const rra = ((signed(x, bits) >> 1) + M) % M;
      assert.equal(cpu.r[6], rra, `RRA ${v}`);
      assert.equal(flags(cpu), fl({ v: false, n: signed(rra, bits) < 0, z: rra === 0, c: x & 1 }));
      ({ cpu } = exec1(device, `RRC.${sz} R6`, { 6: v, SR: c }));
      const rrc = (x >> 1) + c * (M / 2);
      assert.equal(cpu.r[6], rrc, `RRC ${v} C${c}`);
      assert.equal(flags(cpu), fl({ v: false, n: c, z: rrc === 0, c: x & 1 }));
      ({ cpu } = exec1(device, 'SWPB R6', { 6: v, SR: c }));
      assert.equal(cpu.r[6], ((v & 0xff) << 8) | (v >> 8));
      assert.equal(cpu.r[2], c, 'SWPB sets no flag');
      ({ cpu } = exec1(device, 'SXT R6', { 6: v, SR: c }));
      const sxt = (signed(v & 0xff, 8) + 0x10000) % 0x10000;
      // the CPUXv2's register mode extends the sign into bits 19:8 (SLAU445's SXT)
      assert.equal(cpu.r[6], device === 'MSP430FR2433' && sxt & 0x8000 ? sxt | 0xf0000 : sxt);
      assert.equal(flags(cpu), fl({ v: false, n: sxt & 0x8000, z: sxt === 0, c: sxt !== 0 }));
    }
  });

  test(`#6648 ${device}: the emulated instructions are their Format I ones (CLR, INC, INCD, DEC, DECD, TST, INV, RLA, RLC, ADC, SBC, SETC…)`, () => {
    const cases = [
      ['CLR R7', { 7: 0x1234 }, 0, null], ['INC R7', { 7: 0xffff }, 0, 'vnZC'], ['INCD R7', { 7: 0x7ffe }, 0x8000, 'VNzc'],
      ['DEC R7', { 7: 0 }, 0xffff, 'vNzc'], ['DECD R7', { 7: 0x8001 }, 0x7fff, 'VnzC'], ['TST R7', { 7: 0x8000 }, 0x8000, 'vNzC'],
      ['INV R7', { 7: 0x00ff }, 0xff00, 'vNzC'], ['RLA R7', { 7: 0x4001 }, 0x8002, 'VNzc'], ['RLC R7', { 7: 0x8000, SR: 1 }, 0x0001, 'VnzC'],
      ['ADC R7', { 7: 0xffff, SR: 1 }, 0, 'vnZC'], ['SBC R7', { 7: 0, SR: 0 }, 0xffff, 'vNzc'], ['INV.B R7', { 7: 0x1234 }, 0x00cb, 'vNzC'],
    ];
    for (const [line, regs, value, f] of cases) {
      const { cpu } = exec1(device, line, regs);
      assert.equal(cpu.r[7], value, line);
      if (f) assert.equal(flags(cpu), f, line);
    }
    for (const [line, sr] of [['SETC', 1], ['SETZ', 2], ['SETN', 4], ['EINT', 8]]) {
      assert.equal(exec1(device, line).cpu.r[2], sr, line);
      assert.equal(exec1(device, line.replace('SET', 'CLR').replace('EINT', 'DINT'), { SR: 0x10f }).cpu.r[2], 0x10f & ~sr, line);
    }
  });
}

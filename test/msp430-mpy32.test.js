// The FR2433's 32-bit hardware multiplier, MPY32 (#7365, packages/silinx-msp430/src/mpy32.js, SLAU445 chapter 16):
// C's multiplications of every width, signed and unsigned (int, long, long long; int × int to long), built by TI's
// msp430-elf-gcc for the MSP430FR2433 (the pinned @silinx/msp430-gcc, linked with the multiplier's library, libmul_f5)
// and run on the emulator, each product against BigInt's; the same C on the G2553 (no multiplier, libmul_none) the same
// products. Then the registers as the guide gives them: MAC's sum and its carry in SUMEXT and MPYC, MACS's sign, an
// 8-bit operand sign-extended in a signed operation, 32 × 16 bits, OP2H without OP2L ignored, MPY32CTL0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { Msp430, parseHex } from '../packages/silinx-msp430/src/index.js';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';
import { random } from './msp430-lib.mjs';

process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
const { serverMsp430Gcc } = await import('../server/msp430-gcc.js');
const gcc = await serverMsp430Gcc();

// the operands (16 and 32 bits, both signs, the extremes) and the products C gives, each written to OUT
const rnd = random(7365);
const r16 = () => Math.floor(rnd() * 65536) - 32768, r32 = () => Math.floor(rnd() * 2 ** 32) - 2 ** 31;
const PAIRS = [[100000, -3], [-1, -1], [2 ** 31 - 1, 2], [-(2 ** 31), -1], [65535, 65537], ...Array.from({ length: 6 }, () => [r32(), r32()])];
const SHORT = [[-32768, -32768], [32767, -2], [255, 255], ...Array.from({ length: 4 }, () => [r16(), r16()])];
// (where they go in RAM; the G2553's 512 bytes hold fewer of them)
const OUT = { msp430fr2433: 0x2400, msp430g2553: 0x0280 };
const SETS = { msp430fr2433: [PAIRS, SHORT], msp430g2553: [PAIRS.slice(0, 4), SHORT.slice(0, 3)] };
// (its names none of TI's header's: it defines C, N, Z and V, the status register's bits)
const program = (out, PAIRS, SHORT) => `#include <msp430.h>
static volatile long OPA[] = { ${PAIRS.map(([a]) => `${a}L`).join(', ')} }, OPB[] = { ${PAIRS.map(([, b]) => `${b}L`).join(', ')} };
static volatile int SA[] = { ${SHORT.map(([a]) => a).join(', ')} }, SB[] = { ${SHORT.map(([, b]) => b).join(', ')} };
#define NPAIRS ${PAIRS.length}
#define NSHORTS ${SHORT.length}
int main(void) {
  WDTCTL = WDTPW | WDTHOLD;
  volatile long long *out = (volatile long long *)0x${out.toString(16)};
  for (int i = 0; i < NPAIRS; i++) {
    out[4 * i] = OPA[i] * OPB[i];                                           /* long × long */
    out[4 * i + 1] = (long long)OPA[i] * OPB[i];                            /* long long */
    out[4 * i + 2] = (long long)((unsigned long)OPA[i] * (unsigned long)OPB[i]);
    out[4 * i + 3] = (long long)((unsigned long long)(unsigned long)OPA[i] * (unsigned long)OPB[i]);
  }
  for (int i = 0; i < NSHORTS; i++) {
    out[4 * NPAIRS + 2 * i] = SA[i] * SB[i];                                   /* int × int */
    out[4 * NPAIRS + 2 * i + 1] = (long)SA[i] * SB[i];                         /* int × int to long */
  }
  __bis_SR_register(LPM4_bits);
  return 0;
}
`;
const want = (PAIRS, SHORT) => {
  const out = [];
  for (const [a, b] of PAIRS) {
    const A = BigInt(a), B = BigInt(b), ua = BigInt.asUintN(32, A), ub = BigInt.asUintN(32, B);
    out.push(BigInt.asIntN(32, A * B), A * B, BigInt.asIntN(64, BigInt.asUintN(32, ua * ub)), BigInt.asIntN(64, ua * ub));
  }
  for (const [c, d] of SHORT) out.push(BigInt.asIntN(16, BigInt(c) * BigInt(d)), BigInt(c) * BigInt(d));
  return out;
};

for (const device of ['msp430fr2433', 'msp430g2553']) {
  test(`#7365 C's multiplications on the ${device} (${device === 'msp430fr2433' ? 'its MPY32, libmul_f5' : 'no multiplier, libmul_none'}): every product BigInt's`, async () => {
    const r = await gcc.build({ files: { 'main.c': program(OUT[device], ...SETS[device]) }, device });
    assert.equal(r.ok, true, r.log);
    const cpu = new Msp430(device.toUpperCase());
    cpu.load(parseHex(r.hex));
    for (let i = 0; i < 2e6 && !cpu.sleeping; i++) cpu.step();
    assert.equal(cpu.sleeping, true, 'the program ran to its LPM4');
    const read64 = (k) => { let v = 0n; for (let w = 3; w >= 0; w--) v = (v << 16n) | BigInt(cpu.bus.read16(OUT[device] + 8 * k + 2 * w)); return BigInt.asIntN(64, v); };
    const exp = want(...SETS[device]);
    assert.deepEqual(exp.map((_, k) => read64(k)), exp);
    assert.deepEqual(cpu.log, []);
  });
}

test('#7365 the MPY32\'s registers: MAC\'s sum and carry, MACS\'s sign, an 8-bit signed operand, 32 × 16 bits, OP2H without OP2L, MPY32CTL0', () => {
  const cpu = new Msp430('MSP430FR2433'), w = (a, v) => cpu.bus.write16(a, v), r = (a) => cpu.bus.read16(a);
  const RES = () => [0x04e4, 0x04e6, 0x04e8, 0x04ea].map(r);
  // MPY: 0x1234 × 0x5678 = 0x06260060; SUMEXT 0
  w(0x04c0, 0x1234); w(0x04c8, 0x5678);
  assert.deepEqual([r(0x04ca), r(0x04cc), r(0x04ce)], [0x0060, 0x0626, 0]);
  // MPYS: -2 × 3 = -6, SUMEXT 0xFFFF, RES2 and RES3 its sign, MPYC its sign
  w(0x04c2, 0xfffe); w(0x04c8, 3);
  assert.deepEqual([...RES(), r(0x04ce), r(0x04ec) & 1], [0xfffa, 0xffff, 0xffff, 0xffff, 0xffff, 1]);
  // MAC: RES 0xFFFFFFFF + 1 × 1: 0 with a carry (SUMEXT 1, MPYC 1)
  w(0x04ca, 0xffff); w(0x04cc, 0xffff); w(0x04c4, 1); w(0x04c8, 1);
  assert.deepEqual([r(0x04ca), r(0x04cc), r(0x04ce), r(0x04ec) & 1], [0, 0, 1, 1]);
  // MACS: 5 + (-3 × 4) = -7, SUMEXT 0xFFFF
  w(0x04ca, 5); w(0x04cc, 0); w(0x04c6, 0xfffd); w(0x04c8, 4);
  assert.deepEqual([r(0x04ca), r(0x04cc), r(0x04ce)], [0xfff9, 0xffff, 0xffff]);
  // a byte to MPYS: -1 (0xFF sign-extended) × a byte 0x80 (-128) = 128
  cpu.bus.write8(0x04c2, 0xff); cpu.bus.write8(0x04c8, 0x80);
  assert.deepEqual([r(0x04ca), r(0x04cc)], [128, 0]);
  // MPY32L/H × OP2: 0x00010002 × 3 = 0x00030006
  w(0x04d0, 0x0002); w(0x04d2, 0x0001); w(0x04c8, 3);
  assert.deepEqual(RES(), [0x0006, 0x0003, 0, 0]);
  assert.equal(r(0x04ec) & 0xf0, 0x40, 'MPY32CTL0: MPYOP1_32, MPY, MPYOP2_32 clear');
  // OP2H with no OP2L before it: ignored
  w(0x04e2, 0x7777);
  assert.deepEqual(RES(), [0x0006, 0x0003, 0, 0]);
  // 32 × 32 signed: -1 × 0x80000000 = 0x0000000080000000
  w(0x04d4, 0xffff); w(0x04d6, 0xffff); w(0x04e0, 0x0000); w(0x04e2, 0x8000);
  assert.deepEqual(RES(), [0, 0x8000, 0, 0]);
  assert.equal(r(0x04ec) & 0xf0, 0xd0, 'MPY32CTL0: both operands 32 bits, MPYS');
  assert.deepEqual(cpu.log, []);
  // (the G2553 has none: its addresses are not a multiplier's)
  assert.equal(new Msp430('MSP430G2553').mpy32, undefined);
});

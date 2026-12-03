// The Cortex-M emulator's loads, stores and flow of control (#6647, packages/silinx-cortexm/src/thumb16.js,
// thumb32-mem.js, thumb32-ctl.js, bus.js): programs assembled by LLVM's assembler (@silinx/clang-arm) on a buffer in
// the SRAM, each addressing mode's address, writeback and data checked against the bytes the test computes; LDM, STM,
// PUSH, POP, LDRD, STRD, the exclusives; unaligned accesses; the bit-band alias; the IT blocks under every condition
// against the conditions' definitions; the branches (B, B<cond> near and far, CBZ, CBNZ, TBB, TBH, BL, BLX); and C
// programs compiled by clang -O2 for the Cortex-M3 and M4, their results against the same computations in JavaScript.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, call } from './cortexm-lib.mjs';

const BUF = 0x20001000;
const fn = (name, body) => `
  .thumb_func
  .global ${name}
${name}:
${body}
`;

const MEMORY = [
  fn('stores', `
  movs r2, #0x11
  strb r2, [r0, #1]
  movw r2, #0x2233
  strh r2, [r0, #2]
  str r1, [r0, #4]
  movs r3, #2
  str r1, [r0, r3, lsl #2]
  strb.w r2, [r0, #12]
  str r1, [r0, #16]!
  str r1, [r0], #8
  strh r2, [r0, #-4]
  bx lr`),
  fn('loads', `
  ldrb r2, [r0, #3]
  ldrsb r3, [r0, #3]
  ldrh r4, [r0, #2]
  ldrsh r5, [r0, #2]
  movs r6, #1
  ldr r6, [r0, r6, lsl #2]
  ldr r7, [r0, #-0]
  ldr r1, [r0, #4]!
  ldr r8, [r0], #-4
  mov r9, r0
  stm r0!, {r2-r5}
  ldr r0, =0xcafef00d
  ldr r10, lit
  bx lr
  .align 2
lit: .word 0x13579bdf
  .ltorg`),
  fn('multiple', `
  push {r4-r7, lr}
  movs r4, #4
  movs r5, #5
  movs r6, #6
  mov r7, sp
  stmdb r0!, {r4-r6}
  ldm r0, {r1-r3}
  ldmdb r0, {r4, r5}
  add.w r0, r0, #12
  ldrd r4, r5, [r0, #-12]!
  strd r4, r5, [r0, #32]
  ldr.w r6, [r0, #32]
  mov r12, sp
  sub r7, r7, r12
  pop {r4-r7, pc}`),
  fn('unaligned', `
  ldr r1, [r0, #1]
  ldrh r2, [r0, #3]
  str r1, [r0, #9]
  bx lr`),
  fn('bitband', `
  ldr r2, =0x22000000 + (0x1000 * 32) + (5 * 4)
  movs r3, #1
  str r3, [r2]
  ldr r2, =0x22000000 + (0x1001 * 32) + (0 * 4)
  movs r3, #0
  str r3, [r2]
  ldr r2, =0x22000000 + (0x1002 * 32) + (7 * 4)
  ldr r0, [r2]
  bx lr
  .ltorg`),
  fn('exclusive', `
  ldrex r1, [r0]
  adds r1, #1
  strex r2, r1, [r0]
  ldrex r1, [r0]
  clrex
  strex r3, r1, [r0]
  ldrexb r1, [r0]
  strexb r4, r1, [r0]
  ldr r0, [r0]
  bx lr`),
].join('');

test('#6647 the stores: STRB, STRH, STR with immediates, a shifted register, pre-indexed and post-indexed with their writeback', async () => {
  const mcu = await load({ asm: MEMORY });
  const cpu = call(mcu, 'stores', [BUF, 0xdeadbeef]);
  assert.equal(cpu.r[0], BUF + 24, 'STR [r0, #16]! then [r0], #8');
  const b = (o) => mcu.bus.read(BUF + o, 1);
  assert.deepEqual([b(1), mcu.bus.read(BUF + 2, 2), mcu.bus.read(BUF + 4, 4), mcu.bus.read(BUF + 8, 4), b(12)], [0x11, 0x2233, 0xdeadbeef, 0xdeadbeef, 0x33]);
  assert.equal(mcu.bus.read(BUF + 16, 4), 0xdeadbeef);
  assert.equal(mcu.bus.read(BUF + 20, 2), 0x2233, 'STRH [r0, #-4] after the post-index');
});

test('#6647 the loads: sign and zero extension, a shifted register, the literal pool, writeback, STM\'s', async () => {
  const mcu = await load({ asm: MEMORY });
  [0x81, 0x80fe, 0x7f, 0xa1].forEach((v, i) => mcu.bus.write(BUF + i, 1, v));
  mcu.bus.write(BUF + 4, 4, 0x01020304);
  mcu.bus.write(BUF, 4, 0x8081fe7f);
  const cpu = call(mcu, 'loads', [BUF]);
  assert.deepEqual([cpu.r[2], cpu.r[3], cpu.r[4], cpu.r[5]], [0x80, 0xffffff80, 0x8081, 0xffff8081]);
  assert.deepEqual([cpu.r[6], cpu.r[7], cpu.r[1], cpu.r[8], cpu.r[9]], [0x01020304, 0x8081fe7f, 0x01020304, 0x01020304, BUF]);
  assert.deepEqual([cpu.r[0], cpu.r[10]], [0xcafef00d, 0x13579bdf]);
  assert.deepEqual([0, 4, 8, 12].map((o) => mcu.bus.read(BUF + o, 4)), [0x80, 0xffffff80, 0x8081, 0xffff8081], 'STM r0!');
});

test('#6647 STMDB, LDM, LDMDB, LDRD and STRD with writeback, PUSH and POP {.., pc}', async () => {
  const mcu = await load({ asm: MEMORY });
  const cpu = call(mcu, 'multiple', [BUF + 0x100]);
  assert.deepEqual([...cpu.r.slice(1, 4)], [4, 5, 6]);
  assert.equal(cpu.r[0], BUF + 0x100 - 12);
  assert.equal(mcu.bus.read(BUF + 0x100 + 20, 4), 4, 'STRD [r0, #32]');
  assert.equal(mcu.bus.read(BUF + 0x100 + 24, 4), 5);
  assert.equal(cpu.r[13], 0x20000000 + 20 * 1024, 'POP restored SP');
  assert.deepEqual([cpu.r[4], cpu.r[5], cpu.r[6], cpu.r[7]], [0, 0, 0, 0], 'POP restored r4-r7 (0 at the call)');
});

test('#6647 unaligned LDR, LDRH and STR (allowed on the M3 and M4); with CCR.UNALIGN_TRP a UsageFault', async () => {
  const mcu = await load({ asm: MEMORY });
  for (let i = 0; i < 16; i++) mcu.bus.write(BUF + i, 1, i + 1);
  const cpu = call(mcu, 'unaligned', [BUF]);
  assert.deepEqual([cpu.r[1], cpu.r[2]], [0x05040302, 0x0504]);
  assert.deepEqual([9, 10, 11, 12].map((o) => mcu.bus.read(BUF + o, 1)), [2, 3, 4, 5]);
  assert.throws(() => call(mcu, 'unaligned', [BUF], { setup: (c) => { c.scs.ccr |= 8; } }), /did not return/);
  assert.match(mcu.cpu.log[0].message, /^UsageFault at 0x0800[0-9A-F]{4}: unaligned access at 0x20001001$/);
});

test('#6647 the bit-band alias: a word of 0x22000000 + 32 × offset + 4 × bit is a bit of the SRAM', async () => {
  const mcu = await load({ asm: MEMORY });
  mcu.bus.write(BUF, 4, 0x0080ff00);
  const cpu = call(mcu, 'bitband', [0]);
  assert.equal(mcu.bus.read(BUF, 4), 0x0080fe20);
  assert.equal(cpu.r[0], 1);
});

test('#6647 LDREX and STREX: the store done while the monitor is open (0), refused after CLREX (1)', async () => {
  const mcu = await load({ asm: MEMORY });
  mcu.bus.write(BUF, 4, 41);
  const cpu = call(mcu, 'exclusive', [BUF]);
  assert.deepEqual([cpu.r[2], cpu.r[3], cpu.r[4], cpu.r[0]], [0, 1, 0, 42]);
});

// every condition in an IT block (ITE), and as a conditional branch, against their definitions on the flags of CMP
const CONDS = ['eq', 'ne', 'cs', 'cc', 'mi', 'pl', 'vs', 'vc', 'hi', 'ls', 'ge', 'lt', 'gt', 'le'];
const HOLDS = {
  eq: (a, b) => a === b, ne: (a, b) => a !== b, cs: (a, b) => a >>> 0 >= b >>> 0, cc: (a, b) => a >>> 0 < b >>> 0,
  mi: (a, b) => ((a - b) | 0) < 0, pl: (a, b) => ((a - b) | 0) >= 0,
  vs: (a, b) => (a | 0) - (b | 0) !== ((a - b) | 0), vc: (a, b) => (a | 0) - (b | 0) === ((a - b) | 0),
  hi: (a, b) => a >>> 0 > b >>> 0, ls: (a, b) => a >>> 0 <= b >>> 0,
  ge: (a, b) => (a | 0) >= (b | 0), lt: (a, b) => (a | 0) < (b | 0), gt: (a, b) => (a | 0) > (b | 0), le: (a, b) => (a | 0) <= (b | 0),
};
const INV = { eq: 'ne', ne: 'eq', cs: 'cc', cc: 'cs', mi: 'pl', pl: 'mi', vs: 'vc', vc: 'vs', hi: 'ls', ls: 'hi', ge: 'lt', lt: 'ge', gt: 'le', le: 'gt' };
const FLOW = [
  ...CONDS.map((c) => fn(`it_${c}`, `
  cmp r0, r1
  itte ${c}
  mov${c} r0, #1
  add${c} r2, r2, #1
  mov${INV[c]} r0, #0
  bx lr`)),
  ...CONDS.map((c) => fn(`b_${c}`, `
  cmp r0, r1
  b${c}.w 1f
  movs r0, #0
  bx lr
  .space 2048
1:
  movs r0, #1
  bx lr`)),
  ...CONDS.map((c) => fn(`bn_${c}`, `
  cmp r0, r1
  b${c}.n 1f
  movs r0, #0
  bx lr
1:
  movs r0, #1
  bx lr`)),
  fn('cbz', `
  movs r2, #0
  cbz r0, 1f
  adds r2, #1
1:
  cbnz r1, 2f
  adds r2, #2
2:
  mov r0, r2
  bx lr`),
  fn('tbb', `
  tbb [pc, r0]
1:
  .byte (10f - 1b) / 2, (11f - 1b) / 2, (12f - 1b) / 2, (13f - 1b) / 2
10: movs r0, #100
  bx lr
11: movs r0, #101
  bx lr
12: movs r0, #102
  bx lr
13: movs r0, #103
  bx lr`),
  fn('tbh', `
  adr r1, 1f
  tbh [r1, r0, lsl #1]
0:
10: movs r0, #200
  bx lr
  .space 600
11: movs r0, #201
  bx lr
  .align 2
1:
  .hword (10b - 0b) / 2, (11b - 0b) / 2`),
  fn('calls', `
  push {r4, lr}
  bl twice
  mov r4, r0
  ldr r1, =twice
  blx r1
  adds r0, r0, r4
  pop {r4, pc}
  .ltorg
  .thumb_func
twice:
  lsls r0, r0, #1
  bx lr`),
  fn('itShift', `
  cmp r0, #0
  itt ne
  lslne r1, r1, #1
  addne r1, #1
  mov r0, r1
  bx lr`),
].join('');

const VALS = [0, 1, 2, 0x7fffffff, 0x80000000, 0xffffffff, 5];

test('#6647 the IT blocks: every condition\'s Then and Else against its definition, the skipped instructions\' effects none', async () => {
  const mcu = await load({ asm: FLOW });
  for (const c of CONDS) {
    for (const a of VALS) for (const b of VALS) {
      const cpu = call(mcu, `it_${c}`, [a, b, 10]);
      const holds = HOLDS[c](a, b);
      assert.deepEqual([cpu.r[0], cpu.r[2]], [holds ? 1 : 0, holds ? 11 : 10], `${c} ${a} ${b}`);
      assert.equal(cpu.it, 0, 'the IT state ended');
    }
  }
  assert.equal(call(mcu, 'itShift', [1, 3]).r[0], 7);
  assert.equal(call(mcu, 'itShift', [0, 3]).r[0], 3);
});

test('#6647 B<cond> (the 32-bit far form and the 16-bit near one), B.W, CBZ, CBNZ, TBB, TBH, BL, BLX', async () => {
  const mcu = await load({ asm: FLOW });
  for (const c of CONDS) {
    for (const a of VALS) for (const b of VALS) {
      assert.equal(call(mcu, `b_${c}`, [a, b]).r[0], HOLDS[c](a, b) ? 1 : 0, `${c} ${a} ${b}`);
      assert.equal(call(mcu, `bn_${c}`, [a, b]).r[0], HOLDS[c](a, b) ? 1 : 0, `${c}.n ${a} ${b}`);
    }
  }
  assert.deepEqual([[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, b]) => call(mcu, 'cbz', [a, b]).r[0]), [2, 0, 3, 1]);
  assert.deepEqual([0, 1, 2, 3].map((i) => call(mcu, 'tbb', [i]).r[0]), [100, 101, 102, 103]);
  assert.deepEqual([0, 1].map((i) => call(mcu, 'tbh', [i]).r[0]), [200, 201]);
  assert.equal(call(mcu, 'calls', [21]).r[0], 126, 'BL: 42, BLX: 84, their sum');
});

test('#6647 the branches\' cycles: a taken branch 1 + P, not taken 1 (P = cpu.refill, 1 by default)', async () => {
  const mcu = await load({ asm: FLOW });
  const taken = call(mcu, 'cbz', [0, 0]).cycles, notTaken = call(mcu, 'cbz', [1, 1]).cycles;
  // cbz taken (2) vs not taken (1) + adds (1); cbnz not taken (1) + adds (1) vs taken (2)
  assert.equal(taken, notTaken);
  const c1 = call(mcu, 'tbb', [0]).cycles;
  mcu.cpu.refill = 3;
  assert.equal(call(mcu, 'tbb', [0]).cycles, c1 + 2 * 2, 'TBB and BX each 2 cycles more');
  mcu.cpu.refill = 1;
});

const C = `
struct point { int x, y; };
static const int data[] = { 5, -3, 12, 0, 7, -8, 1, 99, -42, 3 };
int sort_checksum(void) {
  int a[10];
  for (int i = 0; i < 10; i++) a[i] = data[i];
  for (int i = 0; i < 10; i++)
    for (int j = 0; j + 1 < 10 - i; j++)
      if (a[j] > a[j + 1]) { int t = a[j]; a[j] = a[j + 1]; a[j + 1] = t; }
  int s = 0;
  for (int i = 0; i < 10; i++) s = s * 31 + a[i];
  return s;
}
int classify(int c) {
  switch (c) {
    case 0: return 10; case 1: return 31; case 2: return 52; case 3: return 73; case 4: return 94;
    case 5: return 115; case 6: return 136; case 7: return 157; default: return -1;
  }
}
unsigned long long mac(unsigned a, unsigned b, unsigned long long acc) { return acc + (unsigned long long)a * b; }
int dist2(struct point *p, struct point *q) { int dx = p->x - q->x, dy = p->y - q->y; return dx * dx + dy * dy; }
int run_dist(void) { struct point p = { 3, -4 }, q = { -1, 2 }; return dist2(&p, &q); }
unsigned gcd(unsigned a, unsigned b) { while (b) { unsigned t = a % b; a = b; b = t; } return a; }
void reverse(char *s) { char *e = s; while (*e) e++; while (s < --e) { char t = *s; *s++ = *e; *e = t; } }
int isqrt(unsigned n) { unsigned r = 0, bit = 1u << 30; while (bit > n) bit >>= 2;
  while (bit) { if (n >= r + bit) { n -= r + bit; r = (r >> 1) + bit; } else r >>= 1; bit >>= 2; } return r; }
`;

for (const part of ['stm32f103c8', 'stm32f401re']) {
  test(`#6647 C compiled by clang -O2 and -Os for the ${part}'s core: sorting, a switch, 64-bit arithmetic, structures, division, strings`, async () => {
    for (const cflags of [['-O2'], ['-Os'], ['-O0']]) {
      const mcu = await load({ c: C, part, cflags });
      const sorted = [5, -3, 12, 0, 7, -8, 1, 99, -42, 3].sort((a, b) => a - b);
      assert.equal(call(mcu, 'sort_checksum').r[0] | 0, sorted.reduce((s, v) => Math.imul(s, 31) + v | 0, 0), cflags.join());
      assert.deepEqual([-1, 0, 3, 7, 8, 1000].map((c) => call(mcu, 'classify', [c >>> 0]).r[0] | 0), [-1, 10, 73, 157, -1, -1]);
      const cpu = call(mcu, 'mac', [0xfffffff0, 0x12345678, 0xffffffff, 0x1]);
      const p = BigInt.asUintN(64, 0xfffffff0n * 0x12345678n + 0x1ffffffffn);
      assert.deepEqual([cpu.r[0], cpu.r[1]], [Number(p & 0xffffffffn), Number(p >> 32n)]);
      assert.equal(call(mcu, 'run_dist').r[0], 52);
      assert.equal(call(mcu, 'gcd', [1071, 462]).r[0], 21);
      assert.equal(call(mcu, 'gcd', [0xfffffffe, 0x7fffffff]).r[0], 0x7fffffff);
      for (const n of [0, 1, 99, 100, 65535, 0xffffffff]) assert.equal(call(mcu, 'isqrt', [n]).r[0], Math.floor(Math.sqrt(n)));
      [...'Silinx\0'].forEach((ch, i) => mcu.bus.write(BUF + i, 1, ch.charCodeAt(0)));
      call(mcu, 'reverse', [BUF]);
      assert.equal(String.fromCharCode(...[0, 1, 2, 3, 4, 5].map((i) => mcu.bus.read(BUF + i, 1))), 'xniliS');
      assert.deepEqual(mcu.cpu.log, [], 'no fault');
    }
  });
}

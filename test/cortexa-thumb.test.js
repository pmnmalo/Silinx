// The Cortex-A9 emulator's Thumb state (#4690): the data instructions, 16-bit and 32-bit, assembled by LLVM, against the
// model of the ARM state's (test/cortexa-model.mjs: the same operations), the flags in and out of an IT block; the changes
// of state, the branches, the loads and stores, the exceptions: values worked out by hand from Arm's pseudocode (DDI
// 0597). The two emulators' agreement, encoding by encoding, is test/cortexa-thumb-m.test.js's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, core, words } from './cortexa-lib.mjs';
import { OPS, S, U, alu, setNZ, shiftC } from './cortexa-model.mjs';

const FLAGS = ['n', 'z', 'c', 'v', 'q', 'ge'];
const T = 0x20;

/** The Thumb assembly `asm` run to its BKPT; the core. */
async function run(asm, { cycles = 1e5, setup = null, ...options } = {}) {
  const cpu = core(await build({ asm: `.thumb\n.global _start\n.thumb_func\n_start:\n${asm}` }), options);
  setup?.(cpu);
  cpu.run(cycles);
  return cpu;
}
const halted = (cpu) => assert.deepEqual([cpu.stopped, cpu.halted?.reason, cpu.log.map((l) => l.message)], [null, 'breakpoint', []]);

/** Each of `list` ([assembly, f(state)]) run `times` times on values of `seed`, as test/cortexa-isa.test.js does. */
async function check(list, { times = 40, seed = 1 } = {}) {
  const cpu = core(await build({ asm: `.thumb\n.global _start\n.thumb_func\n_start:\n${list.map(([t], i) => `t${i}: ${t}\nn${i}: bkpt #0\n`).join('')}` }));
  const w = words(seed);
  for (const [i, [text, f]] of list.entries()) {
    const at = cpu.sym(`t${i}`), next = cpu.sym(`n${i}`);
    for (let k = 0; k < times; k++) {
      const r = Array.from({ length: 13 }, w), bits = w();
      if (/\br5$/.test(text) && k % 2) r[5] = ((r[5] & ~255) | (w() % 40)) >>> 0;
      const s = { r: [...r], n: bits & 1, z: (bits >> 1) & 1, c: (bits >> 2) & 1, v: (bits >> 3) & 1, q: (bits >> 4) & 1, ge: (bits >> 5) & 15 };
      r.forEach((v, j) => { cpu.r[j] = v; });
      for (const x of FLAGS) cpu.psr[x] = s[x];
      cpu.psr.it = 0;
      const before = `${text}, r0-r5 ${r.slice(0, 6).map((v) => v.toString(16)).join(' ')}, flags ${FLAGS.map((x) => s[x])}`;
      cpu.pc = cpu.next = at;
      cpu.halted = null;
      cpu.run(4);
      f(s);
      assert.equal(cpu.stopped, null, `${before}: ${cpu.stopped?.reason}`);
      assert.deepEqual([cpu.halted?.pc, cpu.psr.it], [next, 0], before);
      assert.deepEqual([[...cpu.r.slice(0, 13)], FLAGS.map((x) => cpu.psr[x])], [s.r, FLAGS.map((x) => s[x])], before);
    }
  }
  assert.deepEqual(cpu.log, []);
}

// a data operation on the state: rd = op(a, b), the flags when `sets`
const apply = (s, op, d, a, [b, sc], sets) => {
  const { v, c, o } = alu(op, a, b, s.c, sc, s);
  if (d !== null) s.r[d] = Number(U(v));
  if (sets) { setNZ(s, U(v)); s.c = c; s.v = o; }
};

// ThumbExpandImm_C: the patterns leave the carry, a rotated value gives its bit 31
const IMMEDIATES = [0, 1, 0xff, 0x00ab00ab, 0xab00ab00, 0xabababab, 0xff000000, 0x80000000, 0x3fc, 0x1fe0, 0x00ff0000, 0x40000000];
const pattern = (v) => v < 256 || (v >>> 16) === (v & 0xffff);
const WIDE = [...IMMEDIATES.map((v) => [`#0x${v.toString(16)}`, (s) => [v, pattern(v) ? s.c : v >>> 31]]), ['r3', (s) => [s.r[3], s.c]]];
for (const [t, ns] of [['lsl', [1, 13, 31]], ['lsr', [1, 13, 32]], ['asr', [1, 13, 32]], ['ror', [1, 13, 31]]]) for (const n of ns) WIDE.push([`r3, ${t} #${n}`, (s) => shiftC(s.r[3], t, n, s.c)]);
WIDE.push(['r3, rrx', (s) => shiftC(s.r[3], 'rrx', 1, s.c)]);

for (const op of ['and', 'eor', 'sub', 'rsb', 'add', 'adc', 'sbc', 'tst', 'teq', 'cmp', 'cmn', 'orr', 'orn', 'mov', 'bic', 'mvn']) {
  test(`#4690 Thumb: ${op}, 32-bit, every second operand, its flags set and left, in an IT block too`, async () => {
    const compares = ['tst', 'teq', 'cmp', 'cmn'].includes(op), move = op === 'mov' || op === 'mvn';
    const list = [];
    for (const [text, operand] of WIDE) for (const sets of compares ? [true] : [true, false]) for (const it of [false, true]) {
      const name = `${op}${sets && !compares ? 's' : ''}${it ? 'al' : ''}${/^(adc|sbc)$/.test(op) && text[0] === '#' ? '' : '.w'} ${compares ? 'r2' : move ? 'r0' : 'r0, r2'}, ${text}`;
      list.push([`${it ? 'it al\n ' : ''}${name}`, (s) => {
        const [b, sc] = operand(s);
        if (op === 'orn') apply(s, 'orr', 0, s.r[2], [~BigInt(b), sc], sets);
        else apply(s, op, compares ? null : 0, s.r[2], [b, sc], sets);
      }]);
    }
    await check(list, { times: 12, seed: op.charCodeAt(0) * 256 + op.charCodeAt(1) });
  });
}

test('#4690 Thumb: the 16-bit data instructions: they set the flags, in an IT block they do not', async () => {
  // [mnemonic, operands, f(s, sets)]
  const N = [];
  const n = (m, ops, f) => N.push([m, ops, f]);
  n('mov', 'r0, #0xab', (s, x) => apply(s, 'mov', 0, 0, [0xab, s.c], x));
  n('add', 'r0, r2, #5', (s, x) => apply(s, 'add', 0, s.r[2], [5, 0], x));
  n('sub', 'r0, r2, #5', (s, x) => apply(s, 'sub', 0, s.r[2], [5, 0], x));
  n('add', 'r0, #200', (s, x) => apply(s, 'add', 0, s.r[0], [200, 0], x));
  n('sub', 'r0, #200', (s, x) => apply(s, 'sub', 0, s.r[0], [200, 0], x));
  n('add', 'r0, r2, r3', (s, x) => apply(s, 'add', 0, s.r[2], [s.r[3], 0], x));
  n('sub', 'r0, r2, r3', (s, x) => apply(s, 'sub', 0, s.r[2], [s.r[3], 0], x));
  for (const [t, k] of [['lsl', 1], ['lsl', 31], ['lsr', 1], ['lsr', 32], ['asr', 13], ['asr', 32]]) n(t, `r0, r3, #${k}`, (s, x) => apply(s, 'mov', 0, 0, shiftC(s.r[3], t, k, s.c), x));
  for (const t of ['lsl', 'lsr', 'asr', 'ror']) n(t, 'r0, r5', (s, x) => apply(s, 'mov', 0, 0, shiftC(s.r[0], t, s.r[5] & 255, s.c), x));
  for (const op of ['and', 'eor', 'adc', 'sbc', 'orr', 'bic']) n(op, 'r0, r3', (s, x) => apply(s, op, 0, s.r[0], [s.r[3], s.c], x));
  n('mvn', 'r0, r3', (s, x) => apply(s, 'mvn', 0, 0, [s.r[3], s.c], x));
  n('rsb', 'r0, r3, #0', (s, x) => apply(s, 'rsb', 0, s.r[3], [0, 0], x));
  n('mul', 'r0, r3, r0', (s, x) => { const v = U(BigInt(s.r[0]) * BigInt(s.r[3])); s.r[0] = Number(v); if (x) setNZ(s, v); });
  // (these set them everywhere, or never)
  const same = (m, ops, f) => N.push([m, ops, f, true]);
  same('cmp', 'r2, #200', (s) => apply(s, 'cmp', null, s.r[2], [200, 0], true));
  same('cmp', 'r2, r3', (s) => apply(s, 'cmp', null, s.r[2], [s.r[3], 0], true));
  same('cmp', 'r2, r9', (s) => apply(s, 'cmp', null, s.r[2], [s.r[9], 0], true));
  same('cmp', 'r9, r2', (s) => apply(s, 'cmp', null, s.r[9], [s.r[2], 0], true));
  same('cmn', 'r2, r3', (s) => apply(s, 'cmn', null, s.r[2], [s.r[3], 0], true));
  same('tst', 'r2, r3', (s) => apply(s, 'tst', null, s.r[2], [s.r[3], s.c], true));
  same('add', 'r0, r9', (s) => apply(s, 'add', 0, s.r[0], [s.r[9], 0], false));
  same('add', 'r9, r2', (s) => apply(s, 'add', 9, s.r[9], [s.r[2], 0], false));
  same('mov', 'r0, r9', (s) => { s.r[0] = s.r[9]; });
  same('mov', 'r9, r2', (s) => { s.r[9] = s.r[2]; });
  const byte = (x, i) => (x >>> (8 * i)) & 255;
  same('sxth', 'r0, r3', (s) => { s.r[0] = ((s.r[3] << 16) >> 16) >>> 0; });
  same('sxtb', 'r0, r3', (s) => { s.r[0] = ((s.r[3] << 24) >> 24) >>> 0; });
  same('uxth', 'r0, r3', (s) => { s.r[0] = s.r[3] & 0xffff; });
  same('uxtb', 'r0, r3', (s) => { s.r[0] = s.r[3] & 0xff; });
  same('rev', 'r0, r3', (s) => { s.r[0] = parseInt([0, 1, 2, 3].map((i) => byte(s.r[3], i).toString(16).padStart(2, '0')).join(''), 16); });
  same('rev16', 'r0, r3', (s) => { s.r[0] = parseInt([2, 3, 0, 1].map((i) => byte(s.r[3], i).toString(16).padStart(2, '0')).join(''), 16); });
  same('revsh', 'r0, r3', (s) => { s.r[0] = Number(U(BigInt.asIntN(16, BigInt(byte(s.r[3], 0) * 256 + byte(s.r[3], 1))))); });
  const list = [];
  for (const [m, ops, f, always] of N) {
    list.push([`${m}${always ? '' : 's'}.n ${ops}`, (s) => f(s, true)]);
    list.push([`it al\n ${m}al.n ${ops}`, (s) => f(s, false)]);
  }
  await check(list, { times: 40, seed: 77 });
});

test('#4690 Thumb: the multiplies, the media instructions, the saturating ones and the bit fields, as the ARM state\'s', async () => {
  // (those that set the flags and a shift by 32 are the ARM state's alone)
  const list = OPS.filter(([t]) => !/^(muls|mlas|[us]m[ual]+ls) /.test(t) && !/^[su]sat .*asr #32/.test(t));
  assert.equal(OPS.length - list.length, 13, 'those the Thumb state does not have');
  await check(list, { times: 30, seed: 5 });
});

test('#4690 Thumb: the shifts by a register, 32-bit; ADDW and SUBW, ADR, the stack pointer\'s arithmetic', async () => {
  const list = [];
  for (const t of ['lsl', 'lsr', 'asr', 'ror']) for (const sets of [true, false]) list.push([`${t}${sets ? 's' : ''}.w r0, r3, r5`, (s) => apply(s, 'mov', 0, 0, shiftC(s.r[3], t, s.r[5] & 255, s.c), sets)]);
  list.push(['addw r0, r2, #0xabc', (s) => { s.r[0] = Number(U(BigInt(s.r[2]) + 0xabcn)); }], ['subw r0, r2, #0xabc', (s) => { s.r[0] = Number(U(BigInt(s.r[2]) - 0xabcn)); }]);
  await check(list, { times: 60, seed: 9 });
  const cpu = await run(' nop\nfirst: adr r0, near\n adr.w r1, near\n nop\n adr.w r2, first\n bkpt #0\n .balign 4\nnear: .word 0\n');
  halted(cpu);
  assert.deepEqual([...cpu.r.slice(0, 3)], [cpu.sym('near'), cpu.sym('near'), cpu.sym('first')]);
  const sp = await run(' mov.w r0, #0x1000\n mov sp, r0\n add sp, #16\n sub sp, #4\n add r0, sp, #8\n mov r1, #32\n add sp, r1\n add.w sp, sp, #0x100\n subs.w sp, sp, r1, lsl #1\n mrs r2, cpsr\n mov r3, sp\n add r1, sp, r1\n bkpt #0\n');
  halted(sp);
  assert.deepEqual([sp.r[0], sp.r[3], sp.r[1], sp.r[2] >>> 28], [0x1014, 0x10ec, 0x110c, 2]);
});

test('#4690 Thumb: IT: its conditions, then and else, the flags set inside it read by the next; a branch ends it', async () => {
  for (const [flags, want] of [['0x40000000', [1, 0, 3, 0]], ['0', [0, 2, 0, 4]]]) {
    const cpu = await run(` ldr r7, =${flags}\n msr cpsr_f, r7\n itete eq\n moveq r0, #1\n movne r1, #2\n moveq.w r2, #3\n movne r3, #4\n bkpt #0\n .ltorg\n`);
    halted(cpu);
    assert.deepEqual([...cpu.r.slice(0, 4)], want);
  }
  const chained = await run(' movs r0, #1\n itt ne\n cmpne r0, #1\n movne r1, #7\n mov r2, #5\n bkpt #0\n');
  halted(chained);
  assert.deepEqual([chained.r[1], chained.r[2]], [0, 5]);
  const branch = await run(' movs r0, #0\n itt eq\n moveq r1, #1\n beq out\n mov r1, #9\nout: mov r2, #2\n bkpt #0\n');
  halted(branch);
  assert.deepEqual([branch.r[1], branch.r[2], branch.psr.it], [1, 2, 0]);
});

test('#4690 Thumb: the branches: B near and far, on a condition, CBZ and CBNZ, BL, TBB and TBH', async () => {
  const cpu = await run(` movs r0, #0
 b 1f
 bkpt #1
1: b.w 2f
 bkpt #2
2: cmp r0, #0
 beq 3f
 bkpt #3
3: bne.w 4f
 adds r0, #1
4: beq.w bad
 cbz r0, bad
 cbnz r0, 5f
bad: bkpt #4
5: bl sub
back: movs r1, #2
 tbb [pc, r1]
table: .byte (case0 - table) / 2, (case0 - table) / 2, (case2 - table) / 2, 0
case0: bkpt #5
case2: movs r1, #1
 tbh [pc, r1, lsl #1]
halves: .hword 0, (last - halves) / 2
 bkpt #6
sub: mov r4, lr
 bx lr
last: movs r5, #5
 bkpt #0
`);
  halted(cpu);
  assert.deepEqual([cpu.r[0], cpu.r[4], cpu.r[5], cpu.halted.pc], [1, cpu.sym('back') | 1, 5, cpu.sym('last') + 2]);
});

test('#4690 the two states: BLX and BX between them, each LR its state\'s; LDR, LDM and POP of the PC, an ARM ADD to it', async () => {
  const cpu = await run(` ldr sp, =0x4000
 blx arm
t1: mov r6, lr
 ldr r0, =arm2
 blx r0
t2: ldr r1, =pushed
 push {r1}
 pop {pc}
 bkpt #1
 .thumb_func
pushed: movs r7, #7
 bx pc
 nop
 .arm
 mrs r8, cpsr
 blx thumb2
a1: adr r1, table
 ldr pc, [r1]
 .balign 4
table: .word fin
 .ltorg
arm: mov r4, lr
 mrs r5, cpsr
 bx lr
arm2: mov r9, lr
 orr r2, lr, #0
 add pc, r2, #0
 .thumb
 .thumb_func
thumb2: mov r10, lr
 bx lr
 .thumb_func
fin: mrs r11, cpsr
 bkpt #0
`);
  halted(cpu);
  const at = (n) => cpu.sym(n) & ~1;
  assert.deepEqual([cpu.r[4], cpu.r[9], cpu.r[7], cpu.r[10]], [at('t1') | 1, at('t2') | 1, 7, at('a1')]);
  // (MRS reads the execution state's bits as 0, in both)
  assert.deepEqual([cpu.r[5] & T, cpu.r[8] & T, cpu.r[11] & T, cpu.cpsr & T], [0, 0, 0, T]);
});

test('#4690 Thumb: the loads and stores, every size and addressing mode, LDRD and STRD, LDM, STM, PUSH and POP', async () => {
  const cpu = await run(` ldr sp, =0x4000
 ldr r0, =data
 ldr r1, [r0, #4]
 ldrb r2, [r0, #5]
 ldrh r3, [r0, #6]
 ldrsb r4, [r0, #7]!
 ldrsh r5, [r0, #-1]!
 add.w r0, r0, #2
 ldrd r6, r9, [r0], #-4
 ldr r8, =out
 str r1, [r8]
 strb r1, [r8, #4]
 strh.w r1, [r8, #6]
 movs r7, #2
 str r5, [r8, r7, lsl #2]
 strd r6, r9, [r8, #24]!
 sub.w r8, r8, #12
 stmia r8!, {r1, r2}
 stmdb r8!, {r3, r4}
 push {r1, r2, lr}
 pop {r10, r11, r12}
 ldrb.w lr, [r8], #1
 mov r6, r8
 ldrh.w r7, [r6, #-1]
 bkpt #0
 .balign 4
data: .word 0x11223344, 0x89abcdef, 0xcafebabe, 0x01020304
out: .space 32
 .ltorg
`);
  halted(cpu);
  const out = cpu.sym('out'), word = (i) => cpu.bus.read(out + 4 * i, 4);
  assert.deepEqual([...cpu.r.slice(0, 6)], [cpu.sym('data') + 4, 0x89abcdef, 0xcd, 0x89ab, 0xffffff89, 0xffff89ab]);
  assert.deepEqual([word(0), word(1), word(2)], [0x89abcdef, 0xcdef00ef, 0xffff89ab]);
  assert.deepEqual([word(3), word(4), word(6), word(7)], [0x89ab, 0xffffff89, 0xcafebabe, 0x01020304]);
  assert.deepEqual([cpu.r[9], cpu.r[10], cpu.r[11], cpu.r[12]], [0x01020304, 0x89abcdef, 0xcd, 0]);
  assert.deepEqual([cpu.r[14], cpu.r[7], cpu.r[6], cpu.r[13]], [0xab, 0x89ab, out + 13, 0x4000]);
});

test('#4690 Thumb: the exclusives, each its size, LDREX and STREX an offset', async () => {
  const cpu = await run(` ldr r0, =word
 ldrex r1, [r0, #4]
 adds r1, #1
 strex r2, r1, [r0, #4]
 strex r3, r1, [r0, #4]
 ldrexb r4, [r0]
 strexb r5, r1, [r0]
 ldrexd r6, r9, [r0]
 strexd r8, r9, r6, [r0]
 ldrexh r10, [r0]
 clrex
 strexh r11, r1, [r0]
 bkpt #0
 .balign 8
word: .word 0x11111111, 0x22222222
 .ltorg
`);
  halted(cpu);
  const at = cpu.sym('word');
  assert.deepEqual([...cpu.r.slice(1, 6)], [0x22222223, 0, 1, 0x11, 0]);
  assert.deepEqual([cpu.r[6], cpu.r[9], cpu.r[8], cpu.r[10], cpu.r[11]], [0x11111123, 0x22222223, 0, 0x2223, 1]);
  assert.deepEqual([cpu.bus.read(at, 4), cpu.bus.read(at + 4, 4)], [0x22222223, 0x11111123]);
});

// the ARM vectors, each handler keeping its LR and SPSR, and returning
const VECTORS = `.arm
 .section .vectors, "ax"
 .global vectors
vectors: b reset
 b und
 b svc
 b pabt
 b dabt
 nop
 b irq
 b fiq
reset: ldr r0, =_start
 mov sp, #0x8000
 bx r0
und: mov r8, lr
 mrs r9, spsr
 add lr, lr, #2
 movs pc, lr
svc: mov r10, lr
 mrs r11, spsr
 movs pc, lr
pabt: mov r8, lr
 mrs r9, spsr
 bkpt #0
dabt: mov r8, lr
 mrs r9, spsr
 subs pc, lr, #4
irq: sub lr, lr, #4
 srsdb sp!, #0x13
 cps #0x13
 mov r7, #1
 mrs r12, cpsr
 rfeia sp!
fiq: bkpt #0
 .ltorg
 .text
 .thumb
`;
const vectored = async (asm, o = {}) => {
  const cpu = core(await build({ asm: `${VECTORS} .global _start\n .thumb_func\n_start:\n${asm}` }), o);
  cpu.pc = cpu.next = 0;
  cpu.psr.t = 0;
  cpu.run(o.cycles ?? 1000);
  return cpu;
};

test('#4690 Thumb: the exceptions: taken in the ARM state, their LR (SVC the next instruction, an undefined one its address and 2, an abort 8), the IT block kept', async () => {
  // SVC in an IT block: the block goes on after it; the SPSR has the state advanced
  const svc = await vectored(' movs r0, #0\n itt eq\nat: svceq #1\nafter: moveq r1, #1\n movs r2, #2\n bkpt #0\n');
  halted(svc);
  assert.deepEqual([svc.r[10], svc.r[1], svc.r[2]], [svc.sym('after'), 1, 2]);
  // (IT EQ, one instruction left: 0b00001000, its bits 7:2 in 15:10, 1:0 in 26:25; Z set, I, F and A masked, T)
  assert.equal(svc.r[11], (0x40000000 | 0x0800 | 0x1c0 | T | 0x13) >>> 0);
  // an undefined 32-bit instruction: LR its address and 2 (the handler adds 2 more to return after it)
  const und = await vectored('at: .hword 0xfbb1, 0xf0f2\n bkpt #0\n');
  assert.equal(und.r[8], und.sym('at') + 2);
  assert.equal(und.r[9] & (T | 31), T | 0x13);
  assert.equal(und.log[0].message, 'undefined instruction: UDIV, which the Cortex-A9 does not have, at 0x' + und.sym('at').toString(16).toUpperCase().padStart(8, '0'));
  // a data abort in an IT block: the block's state is the instruction's own, so the return runs what follows
  const dab = await vectored(' mov.w r3, #0x40000000\n movs r0, #0\n itt eq\nat: ldreq r1, [r3]\n moveq r2, #2\n bkpt #0\n');
  assert.equal(dab.r[8], dab.sym('at') + 8);
  assert.equal((dab.r[9] >>> 8) & 0xfc, 0x04, 'IT 0b00000100, its first instruction not run');
  // a prefetch abort (BKPT with no debugger)
  const pab = await vectored(' nop\nat: bkpt #7\n', { debug: false, cycles: 9 });
  assert.equal(pab.r[8], pab.sym('at') + 4);
});

test('#4690 Thumb: an interrupt between two instructions of an IT block: taken in the ARM state, its return goes on with the block', async () => {
  const cpu = core(await build({ asm: `${VECTORS} .global _start\n .thumb_func\n_start:\n cpsie i\n movs r0, #0\n itttt eq\n moveq r1, #1\n moveq r2, #2\n moveq r3, #3\n moveq r4, #4\n movs r5, #5\n bkpt #0\n` }));
  cpu.pc = cpu.next = 0;
  cpu.psr.t = 0;
  cpu.psr.banks[0x12].r13 = 0x7000;
  while (cpu.r[2] !== 2) cpu.step();
  cpu.irq = true;
  cpu.step();
  assert.deepEqual([cpu.psr.mode, cpu.psr.t, cpu.psr.it, cpu.psr.spsr & T], [0x12, 0, 0, T]);
  cpu.irq = false;
  cpu.run(100);
  halted(cpu);
  assert.deepEqual([...cpu.r.slice(1, 6), cpu.r[7]], [1, 2, 3, 4, 5, 1]);
});

test('#4690 Thumb: exceptions taken in the Thumb state (SCTLR.TE), SUBS PC, LR and RFE in it, SRS, CPS, MSR', async () => {
  const cpu = await run(` mrc p15, 0, r0, c1, c0, 0
 orr r0, r0, #0x40000000
 mcr p15, 0, r0, c1, c0, 0
 ldr r0, =0x100
 mcr p15, 0, r0, c12, c0, 0
 ldr r0, =0x5000
 mov sp, r0
 svc #3
 mov r6, #6
 cps #0x12
 mrs r7, cpsr
 cps #0x13
 b other
 .org 0x108
 mov r1, lr
 mrs r2, spsr
 mrs r3, cpsr
 subs pc, lr, #0
other: ldr r0, =target
 mov r4, #0x33
 push {r0, r4}
 rfeia sp!
 bkpt #1
 .balign 4
target: mov r5, #5
 mov lr, #0x77
 movs r0, #0x1f
 msr spsr_c, r0
 srsdb sp!, #0x13
 ldr r8, [sp]
 bkpt #0
 .ltorg
`);
  halted(cpu);
  assert.deepEqual([cpu.r[2] & 0xff, cpu.r[3] & 0xff, cpu.r[5], cpu.r[6], cpu.r[7] & 31, cpu.r[8], cpu.r[13]], [0xf3, 0xd3, 5, 6, 0x12, 0x77, 0x4ff8]);
});

test('#4690 Thumb: the hints, WFI asleep, the barriers, CLREX, the preloads: nothing changed', async () => {
  const cpu = await run(' nop\n nop.w\n yield\n sev\n wfe\n wfe.w\n mov r1, #1\n bkpt #0\n', { cycles: 100 });
  assert.deepEqual([cpu.sleeping, cpu.r[1], cpu.stopped], ['wfe', 0, null]);
  const more = await run(' dsb\n dmb\n isb\n clrex\n pld [r0]\n pld [r0, #-4]\n pld [r0, r1, lsl #2]\n pldw [r0, #40]\n pli [r0]\n dbg #3\n setend le\n wfi\n mov r1, #1\n bkpt #0\n', { cycles: 100 });
  assert.deepEqual([more.sleeping, more.r[1], more.stopped, more.log], ['wfi', 0, null, []]);
});

test('#4690 Thumb: what the engine has not, and what is UNPREDICTABLE, stop the run: named, at its address, nothing changed', async () => {
  // [halfwords, what is said, kind]; LLVM would not assemble most of them
  const cases = [
    [[0xeef1, 0xfa10], /floating-point/, 'unsupported'], [[0xef00, 0x0840], /NEON/, 'unsupported'], [[0xb658], /big-endian/, 'unsupported'], [[0xf3bf, 0x8f1f], /ThumbEE/, 'unsupported'],
    [[0xf7f0, 0x8000], /SMC/, 'unsupported'], [[0xf3c1, 0x8f00], /Jazelle/, 'unsupported'],
    [[0xb400], /empty list/], [[0x4478 | 0x87], /PC/], [[0x4501], /low registers/], [[0x4701], /bits 2 to 0/], [[0xb660], /CPS/],
    [[0xbff8], /IT/], [[0xbf08, 0xbf08], /IT block/], [[0xbf08, 0xb100], /IT block/], [[0xbf08, 0xd0fe], /IT block/], [[0xbf04, 0xe7fe], /last of its IT block/],
    [[0xeb00, 0x0d01], /SP or the PC/], [[0xf100, 0x0f01], /SP or the PC/], [[0xf04f, 0x1000], /immediate/], [[0xfb00, 0xf00d], /SP or the PC/],
    [[0xf850, 0x0d04], /base/], [[0xe8b0, 0x0003], /base/], [[0xe8b0, 0x0002], /one register/], [[0xe8d0, 0xf00f], /SP or the PC/], [[0xe9d0, 0x1100], /same/], [[0xf7a2, 0x0b87], /bit 26/], [[0xf76e, 0x201a], /bit 26/],
  ];
  for (const [code, said, kind = 'unpredictable'] of cases) {
    const cpu = await run(` movs r0, #0\n.hword ${code.map((x) => `0x${x.toString(16)}`).join(', ')}\n bkpt #0\n`);
    const text = code.map((x) => x.toString(16)).join(' ');
    assert.equal(cpu.stopped?.kind, kind, `${text}: ${cpu.stopped?.reason}`);
    assert.match(cpu.stopped.reason, said, text);
    assert.match(cpu.stopped.reason, /: the instruction 0x[0-9A-F]+ at 0x000000/);
    assert.deepEqual([...cpu.r.slice(0, 15)], Array(15).fill(0), text);
  }
});

test('#4690 the C library\'s strlen and memchr, which are Thumb, and printf of a string', async () => {
  const c = `#include <string.h>
#include <stdio.h>
char out[64]; int n; const char text[] = "the Thumb state";
int results[8];
__attribute__((used)) void go(void) {
  for (int i = 0; i < 4; i++) results[i] = strlen(text + i);
  const char *p = memchr(text, 'T', sizeof text);
  results[4] = p - text; results[5] = memchr(text, 'z', sizeof text) == 0;
  n = snprintf(out, sizeof out, "[%s] %5.2f %d", text, 3.14159, results[0]);
  __asm__("bkpt #0");
}
`;
  const cpu = core(await build({ asm: '.global _start\n_start: mov sp, #0x20000\n bl go\n', c, cflags: ['-O1', '-fno-builtin', '-mno-unaligned-access'] }));
  cpu.run(1e6);
  halted(cpu);
  const at = cpu.sym('results');
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => cpu.bus.read(at + 4 * i, 4)), [15, 14, 13, 12, 4, 1]);
  let s = '';
  for (let a = cpu.sym('out'), b; (b = cpu.bus.read(a, 1)); a++) s += String.fromCharCode(b);
  assert.deepEqual([s, cpu.bus.read(cpu.sym('n'), 4)], ['[the Thumb state]  3.14 15', 26]);
  assert.deepEqual(cpu.log, []);
});

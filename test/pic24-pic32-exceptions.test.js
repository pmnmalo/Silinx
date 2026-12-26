// The PIC32MX's core around its instructions (#5506, packages/silinx-pic24/src/pic32/cpu.js, cp0.js): its reset, the fixed
// mapping, the exceptions with their causes and vectors, in a delay slot and in MIPS16e, the external interrupt
// controller's vectors and its shadow set, WAIT, Count and Compare, user mode, the debug exception; the state saved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { m32, m16, bytes32, bytes16, cpuWith, steps, word, texts, AT, DATA } from './pic24-pic32-lib.mjs';

const EBASE = 0x80000000, GENERAL = EBASE + 0x180, BOOT_GENERAL = 0xbfc00380;
const code = (cpu) => (cpu.cp0.cause >>> 2) & 31, inSlot = (cpu) => cpu.cp0.cause >>> 31;
/** Where the exception of one instruction left the CPU. */
const state = (cpu) => ({ pc: cpu.pc, code: code(cpu), epc: cpu.cp0.epc >>> 0, bd: inSlot(cpu), exl: (cpu.cp0.status >> 1) & 1 });
const run1 = (w, regs = {}, options = {}) => { const cpu = cpuWith({ [AT]: bytes32([w].flat()) }, options); for (const [n, v] of Object.entries(regs)) cpu.r[n] = v; return steps(cpu, 1); };
const at = (c, bd = 0, epc = AT) => ({ pc: GENERAL, code: c, epc, bd, exl: 1 });

test('#5506 a reset: the boot flash\'s start, uncached; the boot vectors, the error level; coprocessor 0\'s values', () => {
  const cpu = cpuWith({}, { boot: true });
  assert.deepEqual([cpu.pc, cpu.isa, cpu.cp0.status, cpu.cp0.ebase >>> 0], [0xbfc00000, 0, 0x500004, 0x80000000]);
  const mfc0 = (d, l) => run1(m32('MFC0', { t: 2, d, l })).r[2] >>> 0;
  assert.deepEqual([[16, 0], [16, 1], [16, 2], [16, 3], [12, 2], [15, 0], [23, 0]].map(([d, l]) => mfc0(d, l)), [0xa4010582, 0x80000006, 0x80000000, 0x60, 1 << 26, 0x18700, 0x2010000]);
  steps(cpu, 1);   // (erased flash)
  assert.deepEqual([state(cpu), texts(cpu)], [{ pc: BOOT_GENERAL, code: 10, epc: 0xbfc00000, bd: 0, exl: 1 }, ["warning: exception: 0xFFFFFFFF is no instruction of the PIC32MX's"]]);
  steps(cpu, 1);
  assert.deepEqual([cpu.stuck.pc, texts(cpu)[2]], [BOOT_GENERAL, 'error: the exception handler at 0xBFC00380 raises an exception at its first instruction: the program goes no further']);
  assert.equal(cpu.run(100), 0);
  const none = run1(m32('MFC0', { t: 2, d: 10 }));
  assert.deepEqual([none.r[2], texts(none)], [0, ['warning: coprocessor 0\'s register 10, select 0, is not there or not emulated: it reads 0 and ignores writes']]);
});

test('#5506 the fixed mapping: kseg0 and kseg1 the same memory, kuseg 1 GB up, its low 512 MB themselves at the error level', () => {
  const cpu = cpuWith({});
  assert.deepEqual([0x80000010, 0xa0000010, 0x9d000000, 0xbf800000, 0x00000010, 0x7f000000, 0xc0000000, 0xffffffff].map((a) => cpu.translate(a)),
    [0x10, 0x10, 0x1d000000, 0x1f800000, 0x40000010, 0xbf000000, 0xc0000000, 0xffffffff]);
  cpu.cp0.status = 4;
  assert.deepEqual([0x10, 0x1fffffff, 0x20000000, 0x7f000000].map((a) => cpu.translate(a)), [0x10, 0x1fffffff, 0x60000000, 0xbf000000]);
});

test('#5506 the exceptions an instruction raises: their codes, BadVAddr, what is said', () => {
  const lw = (i) => m32('LW', { s: 4, t: 5, i }), cases = [
    [m32('SYSCALL'), {}, 8, []], [m32('BREAK'), {}, 9, []], [m32('TEQ', { s: 4, t: 5 }), {}, 13, []],
    [m32('ADD', { d: 2, s: 4, t: 5 }), { 4: 0x7fffffff, 5: 1 }, 12, ["ADD's result does not fit in 32 bits"]],
    [m32('SUB', { d: 2, s: 4, t: 5 }), { 4: -0x80000000, 5: 1 }, 12, ["SUB's result does not fit in 32 bits"]],
    [m32('ADDI', { t: 2, s: 4, i: 0xffff }), { 4: -0x80000000 }, 12, ["ADDI's result does not fit in 32 bits"]],
    [lw(2), { 4: DATA }, 4, ['misaligned load of 4 bytes at 0x80004002'], DATA + 2],
    [m32('SH', { s: 4, t: 5, i: 1 }), { 4: DATA }, 5, ['misaligned store of 2 bytes at 0x80004001'], DATA + 1],
    [lw(0), { 4: 0 }, 7, ['read of the physical address 0x40000000: no memory or device there']],
    [m32('SW', { s: 4, t: 5 }), { 4: 0xbfc00000 }, 7, ['write to the physical address 0x1FC00000: the boot flash is read-only']],
    [0x44000000, {}, 11, ['the PIC32MX has no coprocessor 1 (floating point): 0x44000000'], 0, 1],
    [0x48000000, {}, 11, ['the PIC32MX has no coprocessor 2: 0x48000000'], 0, 2],
    // (release 2's COP1X, a sum of products and an indexed load: the floating point's too, not a coprocessor 3's)
    [0x4c483120, {}, 11, ['the PIC32MX has no coprocessor 1 (floating point): 0x4C483120'], 0, 1],
    [0x4c850100, {}, 11, ['the PIC32MX has no coprocessor 1 (floating point): 0x4C850100'], 0, 1],
    [m32('DERET'), {}, 10, ['DERET outside debug mode']],
  ];
  for (const [w, regs, c, said, bad = 0, unit = 0] of cases) {
    const cpu = run1(w, { 2: 55, 5: 0, ...regs });
    assert.deepEqual([state(cpu), texts(cpu), cpu.cp0.badvaddr >>> 0, (cpu.cp0.cause >> 28) & 3], [at(c), said.map((x) => `warning: exception: ${x}`), bad, unit]);
    assert.equal(cpu.r[2], 55, 'no result');
  }
  // a load that raises a bus error is cancelled: its register kept (MD00249 sections 4.1 and 4.8.8, #10986)
  for (const name of ['LW', 'LH', 'LHU', 'LB', 'LBU', 'LWL', 'LWR', 'LL']) {
    const cpu = run1(m32(name, { s: 4, t: 5 }), { 4: 0xa0100000, 5: 0x11 });
    assert.deepEqual([state(cpu), cpu.r[5], texts(cpu)], [at(7), 0x11, ['warning: exception: read of the physical address 0x00100000: no memory or device there']], name);
  }
  // the trap instructions, on what each compares
  const traps = { TGE: [[1, 1], [0, 1]], TGEU: [[-1, 1], [1, -1]], TLT: [[-1, 1], [1, 1]], TLTU: [[1, -1], [-1, 1]], TEQ: [[3, 3], [3, 4]], TNE: [[3, 4], [3, 3]] };
  for (const [name, [yes, no]] of Object.entries(traps)) for (const [pair, want] of [[yes, 13], [no, 0]]) {
    assert.equal(code(run1(m32(name, { s: 4, t: 5 }), { 4: pair[0], 5: pair[1] })), want, name);
    assert.equal(code(run1(m32(`${name.replace(/U$/, '')}I${/U$/.test(name) ? 'U' : ''}`, { s: 4, i: pair[1] & 0xffff }), { 4: pair[0] })), want, `${name}, immediate`);
  }
  // a jump to an odd word: the fetch's exception, its address EPC's too
  const cpu = cpuWith({ [AT]: bytes32([m32('JR', { s: 4 }), 0]) });
  cpu.r[4] = AT + 0x102;
  steps(cpu, 3);
  assert.deepEqual([state(cpu), cpu.cp0.badvaddr >>> 0], [at(4, 0, AT + 0x102), AT + 0x102]);
  const far = cpuWith({ [AT]: bytes32([m32('JR', { s: 4 }), 0]) });
  far.r[4] = 0x9d000000;
  assert.equal(code(steps(far, 3)), 6, 'no memory to fetch from: IBE');
});

test('#5506 an exception in a delay slot: EPC the branch, BD set; ERET runs the branch again; nested, EPC is kept', () => {
  const cpu = cpuWith({ [AT]: bytes32([m32('BEQ', { i: 3 }), m32('SYSCALL'), 0, 0, m32('ADDIU', { t: 3, i: 1 })]), [GENERAL]: bytes32([m32('SW', { s: 4, t: 0 }), m32('ERET')]) });
  cpu.r[4] = AT + 4;   // (the handler makes the slot a NOP)
  steps(cpu, 2);
  assert.deepEqual(state(cpu), at(8, 1));
  steps(cpu, 5);
  assert.deepEqual([cpu.pc, cpu.r[3], cpu.cp0.status], [AT + 20, 1, 0]);
  const nested = cpuWith({ [AT]: bytes32([m32('SYSCALL')]), [GENERAL]: bytes32([0, m32('BREAK')]) });
  steps(nested, 3);
  assert.deepEqual([state(nested), nested.stuck], [at(9), null], 'the code the second\'s, EPC the first\'s');
});

test('#5506 MIPS16e: EPC\'s bit 0 is the instruction set; the handler runs in MIPS32 and ERET goes back', () => {
  const cpu = cpuWith({ [AT]: bytes16([0x6500, m16('BREAK', {}), m16('LI', { x: 2, i: 9 })]), [GENERAL]: bytes32([m32('MFC0', { t: 5, d: 14 }), m32('ADDIU', { s: 5, t: 5, i: 2 }), m32('MTC0', { t: 5, d: 14 }), m32('ERET')]) }, { isa: 1 });
  steps(cpu, 2);
  assert.deepEqual([state(cpu), cpu.isa], [at(9, 0, AT + 3), 0]);
  steps(cpu, 5);
  assert.deepEqual([cpu.pc, cpu.isa, cpu.r[2]], [AT + 6, 1, 9]);
});

test('#5506 an interrupt: above Status\'s level, its vector by the spacing, its shadow set, WAIT\'s end; the level in Cause', () => {
  const prog = { [AT]: bytes32([m32('WAIT'), m32('ADDIU', { s: 2, t: 2, i: 1 }), m32('J', { j: (AT >>> 2) & 0x3ffffff }), 0]),
    [EBASE + 0x200 + 5 * 0x40]: bytes32([m32('RDPGPR', { d: 3, t: 2 }), m32('ADDIU', { t: 2, i: 77 }), m32('WRPGPR', { d: 6, t: 3 }), m32('ERET')]) };
  const cpu = cpuWith(prog, { status: 1 | (2 << 10) });
  cpu.cp0.cause = 0x800000; cpu.cp0.intctl = 0x40; cpu.r[2] = 40;
  cpu.request(2, 5, 1);
  assert.equal(cpu.requested, false, 'the CPU\'s own level');
  steps(cpu, 3);
  assert.deepEqual([cpu.r[2], cpu.sleeping], [40, true]);
  cpu.request(3, 5, 1);
  steps(cpu, 1);
  assert.deepEqual([state(cpu), (cpu.cp0.cause >> 10) & 7, cpu.cp0.srsctl], [{ pc: EBASE + 0x340, code: 0, epc: AT + 4, bd: 0, exl: 1 }, 3, (1 << 26) | (1 << 18) | 1]);
  cpu.request(0);
  steps(cpu, 4);
  assert.deepEqual([cpu.pc, cpu.r[2], cpu.r[6], cpu.sets[1][2], cpu.cp0.css, cpu.log], [AT + 4, 40, 40, 77, 0, []], 'the shadow set\'s r2 apart; RDPGPR and WRPGPR the program\'s');
  // Cause's IV clear: the general vector and the exceptions' set (ESS), whatever the controller asks; with the boot vectors, no
  // other set; not taken at the exception level
  for (const [ess, asked] of [[0, 1], [1, 0]]) {
    const plain = cpuWith(prog, { status: 1 });
    plain.cp0.write(12, 2, ess << 12); plain.request(1, 5, asked);
    assert.deepEqual([steps(plain, 1).pc, plain.cp0.css, plain.cp0.pss, plain.cp0.eicss], [GENERAL, ess, 0, asked]);
  }
  const boot = cpuWith(prog, { status: 1 | 0x400000 });
  boot.cp0.cause = 0x800000; boot.request(1, 5, 1);
  assert.deepEqual([steps(boot, 1).pc, boot.cp0.css], [0xbfc00400, 0]);
  for (const status of [0, 3, 5]) { const no = cpuWith(prog, { status }); no.request(1); assert.equal(steps(no, 1).pc, AT + 4, `Status ${status}`); }
});

test('#5506 a handler that takes the request\'s level and lets interrupts in: a higher one nests, an equal one waits', () => {
  // the prologue: Cause's level into Status's, EXL, ERL and UM cleared
  const cpu = cpuWith({ [AT]: bytes32([0]), [EBASE + 0x200]: bytes32([m32('MFC0', { t: 26, d: 13 }), m32('MFC0', { t: 27, d: 12 }), m32('SRL', { d: 26, t: 26, a: 10 }),
    m32('INS', { s: 26, t: 27, a: 10, m: 15 }), m32('INS', { t: 27, a: 1, m: 4 }), m32('MTC0', { t: 27, d: 12 }), 0, 0]) }, { status: 1 });
  cpu.cp0.cause = 0x800000;
  cpu.request(4);
  steps(cpu, 7);
  assert.deepEqual([cpu.pc, cpu.cp0.status], [EBASE + 0x218, 1 | (4 << 10)]);
  assert.equal(steps(cpu, 1).pc, EBASE + 0x21c, 'its own level: it goes on');
  cpu.request(7);
  assert.deepEqual([state(steps(cpu, 1)), (cpu.cp0.cause >> 10) & 7], [{ pc: EBASE + 0x200, code: 0, epc: EBASE + 0x21c, bd: 0, exl: 1 }, 7]);
});

test('#5506 at the error level an exception keeps the register set; ERET leaves that level first, by ErrorEPC', () => {
  const cpu = cpuWith({ [AT]: bytes32([m32('SYSCALL')]), [GENERAL]: bytes32([m32('ERET')]) }, { status: 4 });
  cpu.cp0.write(12, 2, 1 << 12); cpu.cp0.write(30, 0, AT + 0x40);
  steps(cpu, 1);
  assert.deepEqual([state(cpu), cpu.cp0.css, cpu.cp0.pss], [at(8), 0, 0]);
  steps(cpu, 1);
  assert.deepEqual([cpu.pc, cpu.cp0.status], [AT + 0x40, 2]);
});

test('#5506 an interrupt between a branch and its delay slot: EPC the branch, the program as if there were none', () => {
  const cpu = cpuWith({ [AT]: bytes32([m32('BGEZAL', { i: 3 }), m32('ADDIU', { s: 2, t: 2, i: 1 })]), [GENERAL]: bytes32([m32('ERET')]) }, { status: 1 });
  steps(cpu, 1);
  cpu.request(1);
  steps(cpu, 1);
  assert.deepEqual(state(cpu), at(0, 1));
  cpu.request(0);
  steps(cpu, 3);
  assert.deepEqual([cpu.pc, cpu.r[2], cpu.r[31] >>> 0], [AT + 16, 1, AT + 8]);
});

test('#5506 DI, EI, MTC0: what a program changes of Status, Cause, EBase; the software interrupts told', () => {
  const cpu = cpuWith({ [AT]: bytes32([m32('EI', { t: 2 }), m32('DI', { t: 3 }), m32('MTC0', { t: 4, d: 12 }), m32('MTC0', { t: 5, d: 13 }), m32('MTC0', { t: 6, d: 15, l: 1 }), m32('MTC0', { t: 4, d: 8 })]) });
  const soft = [];
  cpu.onSoftware = (b) => soft.push(b);
  Object.assign(cpu.r, { 4: 0x1000fc00, 5: 0x00b0ff7f, 6: 0x9d001fff });
  steps(cpu, 6);
  assert.deepEqual([cpu.r[2], cpu.r[3], cpu.cp0.status, cpu.cp0.cause, cpu.cp0.ebase >>> 0, cpu.cp0.badvaddr, soft], [0, 1, 0x10001c00, 0x00800300, 0x9d001000, 0, [3]]);
});

test('#10983 Config: a program writes K0 and KU, bits 27 to 25 (DS61113E, register 2-13); K23, read-only, and the rest stay', () => {
  const written = (v) => { const cpu = cpuWith({ [AT]: bytes32([m32('MTC0', { t: 4, d: 16 }), m32('MFC0', { t: 5, d: 16 })]) }); cpu.r[4] = v; return [steps(cpu, 2).r[5] >>> 0, cpu]; };
  assert.equal(cpuWith({}).cp0.read(16, 0) >>> 0, 0xa4010582, 'after a reset: K23 010, KU 010, K0 010');
  assert.deepEqual([0, 0xffffffff, 0x0a000003, 0x70000000].map((v) => written(v)[0]), [0xa0010580, 0xae010587, 0xaa010583, 0xa0010580]);
  const [, cpu] = written(0xffffffff);
  assert.deepEqual(texts(cpu), []);
  const saved = cpu.save();
  cpu.reset();
  assert.equal(cpu.cp0.read(16, 0) >>> 0, 0xa4010582);
  cpu.restore(saved);
  assert.equal(cpu.cp0.read(16, 0) >>> 0, 0xae010587);
});

test('#5506 Status\'s bits: those a program writes, a reset\'s and NMI\'s that it only clears; the reversed bytes said', () => {
  const cpu = cpuWith({}, { boot: true });
  cpu.cp0.write(12, 0, -1);
  assert.deepEqual([cpu.cp0.status, texts(cpu)], [0x1a501c17, ["warning: Status's RE bit, the bytes reversed in user mode, is not emulated"]]);
  cpu.cp0.write(12, 0, 0);
  assert.equal(cpu.cp0.status, 0);
  cpu.cp0.write(12, 0, 0x180000);
  assert.equal(cpu.cp0.status, 0, 'not set by a program');
});

test('#5506 Count, every other cycle; its match with Compare at its own cycle, also in WAIT; Cause\'s DC stops it', () => {
  const cpu = cpuWith({ [AT]: bytes32([m32('MTC0', { t: 0, d: 9 }), m32('MTC0', { t: 4, d: 11 }), m32('MFC0', { t: 5, d: 9 }), m32('WAIT')]) });
  const seen = [];
  cpu.onTimer = (on) => { seen.push([on, cpu.now]); if (on) cpu.request(1); };
  cpu.r[4] = 50;
  steps(cpu, 4);
  assert.deepEqual([cpu.r[5], seen], [1, [[false, 1]]]);
  assert.equal(cpu.run(1000), 1000);
  assert.deepEqual([seen[1], cpu.cp0.cause & 0x40000000, cpu.sleeping], [[true, 100], 0x40000000, false], 'Count 50 at cycle 100');
  cpu.cp0.write(11, 0, 2000);
  assert.equal(cpu.cp0.cause & 0x40000000, 0);
  cpu.cp0.write(13, 0, 0x8000000);
  const was = cpu.cp0.count;
  cpu.run(500);
  assert.equal(cpu.cp0.count, was);
  const asleep = cpuWith({ [AT]: bytes32([m32('WAIT')]) });
  assert.equal(asleep.run(12345), 12345, 'WAIT with nothing to come: the time asked, no more');
});

test('#5506 user mode: no address above 2 GB, no coprocessor 0 but with CU0; RDHWR by HWREna', () => {
  const user = (w, status = 0x10) => {
    const cpu = cpuWith({}, { status, pc: 0x1000 });
    cpu.bus.memory('the user memory', 0x40000000, 0x2000);
    cpu.bus.load(0x40001000, bytes32([w]));
    cpu.r[4] = DATA;
    return steps(cpu, 1);
  };
  assert.deepEqual([code(user(m32('LW', { s: 4, t: 5 }))), code(user(m32('SW', { s: 4, t: 5 }))), code(user(m32('MFC0', { t: 5, d: 12 }))), code(user(m32('RDHWR', { t: 5, d: 2 }))), code(user(m32('SYSCALL')))], [4, 5, 11, 10, 8]);
  assert.deepEqual(texts(user(m32('LW', { s: 4, t: 5 }))), ['warning: exception: address 0x80004000 used in user mode']);
  assert.deepEqual(texts(user(m32('MFC0', { t: 5, d: 12 }))), ['warning: exception: coprocessor 0 used in user mode']);
  const allowed = user(m32('MFC0', { t: 5, d: 12 }), 0x10000010);
  assert.deepEqual([allowed.r[5], allowed.log], [0x10000010, []]);
});

test('#5506 SDBBP: a debugger stops at it; with none, the debug exception, DERET back', () => {
  const prog = { [AT]: bytes32([0, m32('SDBBP')]) }, cpu = cpuWith(prog, { debug: true });
  cpu.run(100);
  assert.deepEqual([cpu.halted, cpu.cycles], [{ reason: 'breakpoint', pc: AT + 4 }, 2]);
  const bare = cpuWith({ ...prog, [0xbfc00480]: bytes32([m32('DERET')]) });
  steps(bare, 2);
  assert.deepEqual([bare.pc, bare.cp0.depc >>> 0, bare.cp0.debug], [0xbfc00480, AT + 4, 0x42110002]);
  assert.deepEqual([steps(bare, 1).pc, bare.cp0.debug], [AT + 4, 0x2010000]);
});

test('#5506 the state saved in a delay slot and restored: the same run', () => {
  const prog = { [AT]: bytes32([m32('ADDIU', { s: 2, t: 2, i: 3 }), m32('SW', { s: 4, t: 2 }), m32('J', { j: (AT >>> 2) & 0x3ffffff }), m32('ADDU', { d: 5, s: 5, t: 2 })]) };
  const cpu = cpuWith(prog);
  cpu.r[4] = DATA;
  steps(cpu, 7);
  const saved = cpu.save(), at7 = [cpu.pc, cpu.slot];
  const end = () => { cpu.run(1000); return [cpu.pc, cpu.r[2], cpu.r[5], word(cpu, DATA), cpu.cycles, cpu.cp0.count]; };
  const first = end();
  cpu.restore(saved);
  assert.deepEqual([[cpu.pc, cpu.slot], end()], [at7, first]);
});

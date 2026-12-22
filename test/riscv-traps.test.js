// The RISC-V emulator's modes, exceptions, interrupts and control registers (#9232, packages/silinx-riscv): against the
// Privileged Architecture (the RISC-V Instruction Set Manual, volume II) for the standard core, and the ESP32-C3
// Technical Reference Manual, version 1.4, chapter 1, for the ESP32-C3's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Cpu, Bus, CORES, StandardInterrupts, exceptionName, MSI, MTI, MEI } from '../packages/silinx-riscv/src/index.js';
import { hart, run, RAM } from './riscv-lib.mjs';

const messages = (cpu) => cpu.log.map((m) => m.message);
const at = (a) => `0x${a.toString(16).toUpperCase().padStart(8, '0')}`;
const C3 = { core: 'esp32-c3' };

/** The CSRs of `names` read into a0… and the program stopped. */
const readAll = (names) => `${names.map((n, i) => `csrr x${10 + i}, ${n}`).join('\n')}\n ebreak`;

test('#9232 the reset: machine mode, interrupts off, the registers 0, each core\'s identification', () => {
  const names = ['mvendorid', 'marchid', 'mimpid', 'mhartid', 'mstatus', 'misa', 'mtvec', 'mepc', 'mcause', 'mtval', 'mscratch'];
  const c3 = run(readAll(names), C3);
  // (the manual's registers 1.1 to 1.11: their reset values)
  assert.deepEqual([...c3.x.slice(10, 21)].map((v) => v >>> 0), [0x612, 0x80000001, 1, 0, 0, 0x40101104, 1, 0, 0, 0, 0]);
  const std = run(readAll(names));
  assert.deepEqual([...std.x.slice(10, 21)].map((v) => v >>> 0), [0, 0, 0, 0, 0, 0x40101105, 0, 0, 0, 0, 0]);
  assert.deepEqual([c3.mode, std.mode, c3.log, std.log], [3, 3, [], []]);
});

test('#9232 CSRRW, CSRRS, CSRRC and their immediates: the old value read, the bits set and cleared; the read-only ones', () => {
  const cpu = run(`li t0, 0xf0
    csrw mscratch, t0
    li t1, 0x0f
    csrrs a0, mscratch, t1
    li t1, 0x30
    csrrc a1, mscratch, t1
    csrrwi a2, mscratch, 5
    csrrsi a3, mscratch, 8
    csrrci a4, mscratch, 1
    csrr a5, mscratch
    csrrs a6, mhartid, zero
    ebreak`);
  assert.deepEqual([...cpu.x.slice(10, 17)], [0xf0, 0xff, 0xcf, 5, 13, 12, 0]);
  assert.deepEqual(cpu.log, []);
  const refused = (code, options) => {
    const c = run(`la t0, handler\n csrw mtvec, t0\n program: ${code}\n ebreak\n .align 8\n handler: ebreak`, options);
    return [c.halted.pc === c.sym('handler'), c.mcause, messages(c)[0]?.replace(/^illegal instruction 0x[0-9A-F]{8} /, '').replace(/, at .*/, '')];
  };
  assert.deepEqual(refused('csrw mhartid, t0'), [true, 2, '(mhartid is read-only)']);
  assert.deepEqual(refused('csrr t0, 0x123'), [true, 2, '(no CSR 0x123)']);
  assert.deepEqual(refused('csrwi 0x804, 1', C3), [true, 2, '(cpu_gpio_in is read-only)']);
  // (the C3 has no mie, no mip, no mcycle; its Debug Mode's registers are not a program's)
  for (const n of ['mie', 'mip', 'mcycle', 'minstret', 'cycle', 'mcounteren', '0x7b0']) {
    assert.deepEqual(refused(`csrr t0, ${n}`, C3).slice(0, 2), [true, 2], n);
  }
});

test('#9232 the registers\' fields: what a write keeps', () => {
  const keep = (n, v, options) => { const c = run(`li t0, ${v}\n csrw ${n}, t0\n csrr a0, ${n}\n ebreak`, options); assert.deepEqual(c.log, []); return c.x[10] >>> 0; };
  assert.equal(keep('mtvec', '0x80000103'), 0x80000101);
  assert.equal(keep('mtvec', '0x80000104'), 0x80000104);
  assert.equal(keep('mtvec', '0x800001fe', C3), 0x80000101);   // (256 bytes, vectored only)
  assert.equal(keep('mepc', '0x80000003'), 0x80000002);
  assert.equal(keep('mcause', '0xffffffff'), 0xffffffff);
  assert.equal(keep('mcause', '0xffffffff', C3), 0x8000001f);
  assert.equal(keep('misa', '0', C3), 0x40101104);
  assert.equal(keep('mstatus', '0xffffffff'), 0x00221888);
  assert.equal(keep('mstatus', '0xffffffff', C3), 0x00201888);
  assert.equal(keep('mstatus', '0x1000'), 0);   // (MPP 2: its lower bit is the one kept, user mode)
  assert.equal(keep('mie', '0xffffffff'), 0x888);
});

test('#9232 ECALL and EBREAK from each mode, MRET back: mcause, mepc, mstatus', () => {
  const source = (mret) => `la t0, handler
    csrw mtvec, t0
    li s0, 0
    csrrsi zero, mstatus, 8
    first: ecall
    li t0, 0x1800
    csrrc zero, mstatus, t0
    la t0, user
    csrw mepc, t0
    mret
    user: ecall
    second: .word 0x00100073
    li a7, 1
    .word 0
    .align 8
    handler: csrr t1, mcause
    addi s0, s0, 1
    li t2, 1
    beq s0, t2, one
    li t2, 2
    beq s0, t2, two
    li t2, 3
    beq s0, t2, three
    csrr a6, mcause
    ebreak
    one: mv a0, t1
    csrr a1, mstatus
    j back
    two: mv a2, t1
    csrr a3, mstatus
    j back
    three: mv a4, t1
    csrr a5, mepc
    back: csrr t3, mepc
    addi t3, t3, 4
    csrw mepc, t3
    ${mret}`;
  for (const core of ['rv32imac', 'esp32-c3']) {
    // (no debugger: EBREAK an exception; the last one at the end stops the hart, stuck in its handler or not)
    const cpu = hart(source('mret'), { core, debug: false });
    while (cpu.x[8] < 4 && cpu.cycles < 2000) cpu.step();
    cpu.step(); cpu.step(); cpu.step(); cpu.step(); cpu.step(); cpu.step(); cpu.step(); cpu.step();
    assert.equal(cpu.x[10], 11, `${core}: ECALL from machine mode`);
    assert.equal(cpu.x[11], 0x1880, 'MPP machine, MPIE the MIE that was, MIE 0');
    assert.equal(cpu.x[12], 8, 'ECALL from user mode');
    // (user mode came from an MRET: its MIE the MPIE of before, 1 on both; MPP user)
    assert.equal(cpu.x[13] & 0x1800, 0);
    assert.equal(cpu.x[14], 3, 'EBREAK');
    assert.equal(cpu.x[15] >>> 0, cpu.sym('second'));
    assert.equal(cpu.x[17], 1, 'the program went on after it');
  }
});

test('#9232 MRET: MIE from MPIE; MPIE then 1 by the standard, 0 on the ESP32-C3 (its manual, 1.5.2)', () => {
  const source = 'li t0, 0x1880\n csrw mstatus, t0\n la t0, on\n csrw mepc, t0\n mret\n on: csrr a0, mstatus\n ebreak';
  assert.equal(run(source).x[10], 0x88);
  assert.equal(run(source, C3).x[10], 0x08);
});

test('#9232 user mode: a machine register, MRET, a WFI with TW are illegal instructions; the counters by mcounteren', () => {
  const user = (code, { before = '', ...options } = {}) => run(`la t0, handler\n csrw mtvec, t0\n la t0, user\n csrw mepc, t0\n ${before}\n mret\n user: ${code}\n ebreak\n .align 8\n handler: ebreak`, options);
  const why = (cpu) => messages(cpu).map((m) => m.replace(/^illegal instruction 0x[0-9A-F]{8} /, '').replace(/, at .*/, ''));
  assert.deepEqual(why(user('csrr a0, mstatus')), ['(mstatus in user mode)']);
  assert.deepEqual(why(user('mret')), ['(MRET in user mode)']);
  const tw = 'li t1, 0x200000\n csrs mstatus, t1';
  assert.deepEqual(why(user('wfi', { before: tw })), ['(WFI in user mode with mstatus.TW set)']);
  assert.deepEqual(why(user('wfi', { before: tw, ...C3 })), ['(WFI in user mode with mstatus.TW set)']);
  assert.deepEqual(why(user('csrr a0, cycle')), ['(cycle in user mode)']);
  const open = user('csrr a0, cycle\n csrr a1, instret', { before: 'csrwi mcounteren, 5' });
  assert.deepEqual([open.log, open.x[10] > 0, open.x[11] > 0, open.mode], [[], true, true, 0]);
});

test('#9232 an access with no memory, a store to a ROM, a jump to nowhere: their faults, said once', () => {
  const program = (code) => `la t0, handler\n csrw mtvec, t0\n li a1, 0x10000000\n li a2, 0x20000000\n ${code}\n ebreak\n .align 8\n handler: csrr t1, mepc\n addi t1, t1, 4\n csrr a0, mcause\n csrr a3, mtval\n csrw mepc, t1\n mret`;
  const go = (code, core) => { const cpu = hart(program(code), { core }); cpu.bus.memory('rom', 0x20000000, 16, { readOnly: true }); cpu.run(1000); return cpu; };
  for (const core of ['rv32imac', 'esp32-c3']) {
    const load = go('lw t2, 4(a1)', core);
    assert.deepEqual([load.x[10], load.x[13] >>> 0, load.x[7]], [5, 0x10000004, 0]);
    assert.match(messages(load)[0], /^load access fault: read of 0x10000004: no memory or device there, at 0x8000/);
    const store = go('sb t2, 3(a2)', core);
    assert.deepEqual([store.x[10], store.x[13] >>> 0], [7, 0x20000003]);
    assert.match(messages(store)[0], /^store access fault: write to 0x20000003: rom is read-only, at 0x8000/);
    // (the same instruction again: the same message, once)
    const again = go('li s1, 3\n 1: lw t2, 4(a1)\n addi s1, s1, -1\n bnez s1, 1b', core);
    assert.deepEqual([again.x[9], again.log.length], [0, 1]);
    assert.equal(again.halted.reason, 'breakpoint');
  }
  const past = go('lw t2, 14(a2)', 'esp32-c3');   // (misaligned, over the ROM's end)
  assert.match(messages(past)[0], /^load access fault: read of 0x2000000E: past the end of rom, at/);
  const amo = go('amoadd.w t2, t2, (a1)', 'rv32imac');
  assert.deepEqual([amo.x[10], amo.x[13] >>> 0], [7, 0x10000000]);
  const jump = run('la t0, handler\n csrw mtvec, t0\n li a1, 0x10000000\n jr a1\n .align 8\n handler: ebreak');
  assert.deepEqual([jump.mcause, jump.mepc, jump.mtval], [1, 0x10000000, 0x10000000]);
  assert.deepEqual(messages(jump), ['instruction access fault: no memory there, at 0x10000000']);
});

test('#9232 a program that runs into a device, or past its memory\'s end in the middle of an instruction', () => {
  const bus = new Bus();
  bus.memory('ram', RAM, 16);
  bus.device('uart', 0x60000000, 16);
  // at the end of the memory, the first half of a 32-bit instruction (addi)
  bus.load(RAM + 14, [0x13, 0x00]);
  const cpu = new Cpu({ bus, pc: RAM + 14 });
  cpu.mtvec = 0x60000000;
  cpu.step();
  assert.deepEqual([cpu.mcause, cpu.mepc, cpu.mtval], [1, RAM + 14, RAM + 16]);
  cpu.step();
  assert.deepEqual(messages(cpu), [
    'instruction access fault: the instruction\'s second half, at 0x80000010, is in no memory, at 0x8000000E',
    'instruction access fault: uart holds no program, at 0x60000000',
    'stopped: the exception handler at 0x60000000 raises an exception at its first instruction (instruction access fault: uart holds no program)',
  ]);
  // (the same with the rest of the instruction in the next memory: it runs)
  const next = new Bus();
  next.memory('a', RAM, 16);
  next.memory('b', RAM + 16, 16);
  next.load(RAM + 14, [0x13, 0x05, 0x70, 0x00]);   // addi a0, zero, 7
  const on = new Cpu({ bus: next, pc: RAM + 14 });
  on.step();
  assert.deepEqual([on.x[10], on.pc, on.log], [7, RAM + 18, []]);
});

test('#9232 an exception with no handler set: the hart stuck, said, until a reset', () => {
  const cpu = hart('ecall', { debug: false });
  assert.equal(cpu.run(1000) < 1000, true);
  assert.equal(cpu.stuck.pc, 0);
  assert.deepEqual(messages(cpu), ['instruction access fault: no memory there, at 0x00000000',
    'stopped: the exception handler at 0x00000000 raises an exception at its first instruction (instruction access fault: no memory there)']);
  assert.equal(cpu.run(1000), 0);
  cpu.reset();
  assert.deepEqual([cpu.stuck, cpu.pc, cpu.mode], [null, RAM, 3]);
});

const WITH_INTERRUPTS = `la t0, vectors
  csrw mtvec, t0
  li t0, 0x888
  csrw mie, t0
  csrrsi zero, mstatus, 8
  li a0, 0
  1: addi a0, a0, 1
  j 1b
  .align 8
  vectors: j exception
  .word 0, 0
  j software
  .word 0, 0, 0
  j timer
  .word 0, 0, 0
  j external
  exception: ebreak
  software: li a1, 3
  ebreak
  timer: li a1, 7
  ebreak
  external: li a1, 11
  ebreak`;

test('#9232 the standard\'s interrupts: their lines, their order, direct and vectored', () => {
  const start = (source = WITH_INTERRUPTS) => { const cpu = hart(source); cpu.run(50); return cpu; };
  for (const [code, name] of [[MSI, 'software'], [MTI, 'timer'], [MEI, 'external']]) {
    const direct = start();
    const pc = direct.pc;
    direct.interrupts.set(code, 1);
    direct.step();
    assert.deepEqual([direct.pc, direct.mcause, direct.mepc, direct.mie, direct.mpie], [direct.sym('vectors'), (0x80000000 | code) >>> 0, pc, false, true], name);
    const vectored = start(WITH_INTERRUPTS.replace('csrw mtvec, t0', 'addi t0, t0, 1\n csrw mtvec, t0'));
    vectored.interrupts.set(code, 1);
    vectored.run(50);
    assert.deepEqual([vectored.halted?.reason, vectored.x[11]], ['breakpoint', code], name);
  }
  const all = start();
  for (const c of [MTI, MSI, MEI]) all.interrupts.set(c, 1);
  assert.equal(all.interrupts.next, MEI);
  all.interrupts.set(MEI, 0);
  assert.equal(all.interrupts.next, MSI);
  all.interrupts.set(MSI, 0);
  assert.equal(all.interrupts.next, MTI);
  assert.throws(() => all.interrupts.set(5, 1), /no interrupt line 5/);
});

test('#9232 a disabled interrupt waits; machine mode\'s MIE does not hold one back in user mode', () => {
  const off = hart(WITH_INTERRUPTS.replace('csrrsi zero, mstatus, 8', 'nop'));
  off.run(50);
  off.interrupts.set(MTI, 1);
  off.run(50);
  assert.deepEqual([off.halted, off.mcause], [null, 0]);
  const user = hart(`la t0, handler\n csrw mtvec, t0\n li t0, 0x80\n csrw mie, t0\n la t0, user\n csrw mepc, t0\n mret\n user: j user\n .align 2\n handler: ebreak`);
  user.run(30);
  assert.deepEqual([user.mode, user.mie], [0, false]);
  user.interrupts.set(MTI, 1);
  user.run(30);
  assert.deepEqual([user.halted?.reason, user.mcause, user.mpp, user.mode], ['breakpoint', 0x80000007, 0, 3]);
});

/** A timer of the tests: its line up at `at` cycles. */
function timer(cpu, due, code = MTI) {
  const t = { now: 0, tick(c) { this.now += c; if (this.now >= due) cpu.interrupts.set(code, 1); }, next() { return this.now < due ? due - this.now : Infinity; } };
  cpu.tickers.push(t);
  return t;
}

test('#9232 WFI: asleep to the timer\'s event, then its handler; with interrupts off it only wakes', () => {
  const source = (mie) => `la t0, handler\n csrw mtvec, t0\n li t0, 0x80\n csrw mie, t0\n ${mie}\n wfi\n after: li a0, 1\n ebreak\n .align 2\n handler: li a0, 2\n ebreak`;
  for (const [mie, a0] of [['csrrsi zero, mstatus, 8', 2], ['nop', 1]]) {
    const cpu = hart(source(mie));
    timer(cpu, 5000);
    cpu.run(4000);
    assert.deepEqual([cpu.sleeping, cpu.cycles, cpu.x[10]], [true, 4000, 0]);
    cpu.run(2000);
    assert.equal(cpu.x[10], a0);
    assert.ok(cpu.cycles >= 5000 && cpu.cycles < 5020, `${cpu.cycles} cycles`);
    if (a0 === 2) assert.equal(cpu.mepc, cpu.sym('after'));
  }
});

test('#9232 a ticker is told the cycles as they were run, and before a device is read', () => {
  const cpu = hart('li a1, 0x60000000\n nop\n nop\n lw a0, 0(a1)\n nop\n lw a2, 0(a1)\n ebreak');
  const t = { now: 0, tick(c) { this.now += c; }, next: () => Infinity };
  cpu.tickers.push(t);
  cpu.bus.device('counter', 0x60000000, 4, { read: () => t.now });
  cpu.run(100);
  assert.deepEqual([cpu.x[10], cpu.x[12], t.now], [4, 6, cpu.cycles]);
});

test('#9232 mcycle and minstret: 64 bits, written, their user views', () => {
  const cpu = run(`csrr a0, minstret
    nop
    csrr a1, minstret
    li t0, -1
    csrw minstret, t0
    nop
    csrr a2, minstret
    csrr a3, minstreth
    csrwi mcycleh, 2
    csrr a4, mcycleh
    csrr a5, cycleh
    csrr a6, mcycle
    ebreak`);
  assert.deepEqual([...cpu.x.slice(10, 16)], [0, 2, 0, 1, 2, 2]);
  assert.ok(cpu.x[16] > 0 && cpu.x[16] < 40);
});

test('#9232 the ESP32-C3\'s performance counter: cycles, instructions, events; its saturation and its overflow', () => {
  const count = (events, body = 'nop\n nop\n c.nop\n lw t2, 0(a1)\n sw t2, 0(a1)') => {
    const cpu = run(`la a1, data\n li t0, ${events}\n csrwi 0x7e2, 0\n csrw 0x7e0, t0\n ${body}\n csrr a0, 0x7e2\n ebreak\n .data\n data: .word 1`, C3);
    return [cpu.x[10], messages(cpu)];
  };
  // (the instruction that selects the events is counted too, being after its write)
  assert.deepEqual(count(2), [6, []]);          // instructions
  assert.deepEqual(count(1), [6, []]);          // cycles
  assert.deepEqual(count(1 << 5), [1, []]);     // loads
  assert.deepEqual(count(1 << 6), [1, []]);     // stores
  assert.deepEqual(count((1 << 5) | (1 << 6)), [2, []]);
  assert.deepEqual(count(1 << 10), [1, []]);    // compressed
  const branches = 'li t1, 3\n 1: addi t1, t1, -1\n bnez t1, 1b\n j 2f\n 2:';
  assert.deepEqual(count(1 << 8, branches), [3, []]);
  assert.deepEqual(count(1 << 9, branches), [2, []]);
  assert.deepEqual(count(1 << 7, branches), [1, []]);
  assert.deepEqual(count(1 << 2), [0, ['mpcer: the load hazards, the jump hazards and the idle cycles are not modelled: not counted']]);
  const full = (mode) => run(`li t0, 0xfffffffe\n csrw 0x7e2, t0\n csrwi 0x7e1, ${mode}\n csrwi 0x7e0, 2\n nop\n nop\n nop\n csrr a0, 0x7e2\n ebreak`, C3).x[10] >>> 0;
  assert.deepEqual([full(3), full(1), full(2)], [0xffffffff, 2, 0xfffffffe]);
});

test('#9232 the ESP32-C3\'s protection and triggers: their registers kept, with no effect, said once', () => {
  const cpu = run('li t0, 0x1f\n csrw 0x3a0, t0\n csrw 0x3a1, t0\n csrw 0x3b0, t0\n csrwi 0x7a0, 9\n csrwi 0x7a1, 4\n csrr a0, 0x3a0\n csrr a1, 0x3b0\n csrr a2, 0x7a0\n ebreak', C3);
  assert.deepEqual([...cpu.x.slice(10, 13)], [0x1f, 0x1f, 1]);
  assert.deepEqual(messages(cpu), ['pmpcfg0: the physical memory protection is not modelled: it has no effect', 'tdata1: the triggers are not modelled: it has no effect']);
});

test('#9232 the bus: its regions, an alias, devices, what it refuses', () => {
  const bus = new Bus();
  bus.memory('ram', 0x3fc80000, 1024);
  bus.alias(0x40380000, 'ram');
  bus.write(0x3fc80010, 4, 0xdeadbeef);
  assert.deepEqual([bus.read(0x40380010, 4), bus.read(0x40380011, 1), bus.read(0x40380012, 2)], [0xdeadbeef, 0xbe, 0xdead]);
  const seen = [];
  bus.device('gpio', 0x60004000, 0x100, { read: (o, s) => { seen.push(['read', o, s]); return -1; }, write: (o, s, v) => seen.push(['write', o, s, v]) });
  assert.equal(bus.read(0x60004004, 4), 0xffffffff);
  bus.write(0x60004008, 1, 5);
  assert.deepEqual(seen, [['read', 4, 4], ['write', 8, 1, 5]]);
  assert.throws(() => bus.read(0x3fc80400, 4), /^BusError|read of 0x3FC80400: no memory or device there/);
  assert.throws(() => bus.write(0x3fc803fe, 4, 0), /write to 0x3FC803FE: past the end of ram/);
  assert.throws(() => bus.load(0x60004000, [1]), /no memory there to load/);
  assert.throws(() => bus.memory('again', 0x3fc80200, 16), /again at 0x3FC80200 overlaps ram/);
  assert.throws(() => bus.alias(0, 'flash'), /no region flash/);
});

test('#9232 the cores and the names; an unknown core refused', () => {
  assert.deepEqual(Object.keys(CORES), ['rv32imac', 'esp32-c3']);
  assert.throws(() => new Cpu({ bus: new Bus(), core: 'rv64gc' }), /unknown core rv64gc/);
  assert.equal(exceptionName(2), 'illegal instruction');
  assert.equal(exceptionName(30), 'exception 30');
  assert.equal(new StandardInterrupts().next, 0);
  assert.equal(at(RAM), '0x80000000');
});

// The dsPIC33EP512MU810's memory map under the dsPIC33's core (#5506, packages/silinx-pic24/src/dspic/mu810-map.js, cpu.js):
// the reset values, the RAM's and the flash's ends, the pages above 0x7FFF, which W15 and a frame's W14 never go through, the
// Y data space, the interrupt controller at its own addresses. The figures are DS70616G's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CPU } from '../packages/silinx-pic24/src/cpu.js';
import { TRAP } from '../packages/silinx-pic24/src/device.js';
import { DspCPU, MU810, dspAssemble } from '../packages/silinx-pic24/src/dspic/index.js';

function chip(lines, regs = {}, vectors = {}) {
  const { words, labels } = dspAssemble(lines, { org: 0x200 }), program = new Array(0x100).fill(0);
  for (const [a, l] of Object.entries(vectors)) program[a >> 1] = labels[l];
  words.forEach((w, i) => { program[0x100 + i] = w; });
  const cpu = new DspCPU(program, { chip: MU810 });
  cpu.pc = 0x200; cpu.winit = 0xffff;
  for (const [k, v] of Object.entries(regs)) { if (k[0] === 'W') cpu.mem[+k.slice(1)] = v; else cpu.mem[k >> 1] = v; }
  return { cpu, labels, run: (n) => { for (let i = 0; i < n; i++) cpu.step(); return cpu; } };
}
const texts = (cpu) => cpu.log.map((l) => l.text);

test('#5506 at a reset: W15 at the RAM\'s start, CORCON, the pages, the interrupts enabled, each IPCx as the data sheet has it', () => {
  const cpu = new DspCPU([], { chip: MU810 });
  assert.deepEqual([cpu.W(15), cpu.mem[0x44 >> 1], cpu.mem[0x32 >> 1], cpu.mem[0x34 >> 1], cpu.mem[0x8c2 >> 1]], [0x1000, 0x0020, 1, 1, 0x8000]);
  const ipc = (n) => cpu.mem[(0x840 >> 1) + n].toString(16).padStart(4, '0');
  assert.deepEqual(Array.from({ length: 36 }, (_, n) => ipc(n)).map((v, n) => (v === '4444' ? '' : `${n}:${v}`)).filter(Boolean),
    ['15:0444', '16:4440', '18:4040', '19:0000', '20:4440', '21:4400', '25:0000', '26:0000', '27:0000', '28:0000', '29:4400', '33:4404', '35:0444']);
  assert.deepEqual([cpu.mem[0x80 >> 1], cpu.mem[0x82 >> 1], cpu.mem[0xa8 >> 1]], [0, 0, 0], 'the PIC24\'s controller not there');
});

test('#5506 the RAM from 0x1000 to 0xDFFF, words and bytes; past it nothing kept and 0 read; a register at 0x0FFE takes 2 cycles, the RAM 1', () => {
  for (const [a, kept] of [[0x1000, 1], [0x7ffe, 1], [0x8000, 1], [0x9000, 1], [0xdffe, 1], [0xe000, 0], [0xfffe, 0]]) {
    const { cpu } = chip(['mov w1, [w2]', 'mov [w2], w3', 'mov.b w4, [w5]', 'mov.b [w5], w6'], { W1: 0x1234, W2: a, W3: 7, W4: 0xab, W5: a + 1, W6: 0 });
    const n = [cpu.step(), cpu.step(), cpu.step(), cpu.step()];
    assert.deepEqual([cpu.W(3), cpu.W(6), n, texts(cpu)], [kept ? 0x1234 : 0, kept ? 0xab : 0, [1, 1, 1, 1], []], a.toString(16));
  }
  assert.deepEqual([chip(['mov [w1], w2'], { W1: 0x0ffe }).cpu.step(), chip(['mov [w1], w2'], { W1: 0x1000 }).cpu.step()], [2, 1]);
});

test('#5506 a stack and a frame above 0x7FFF while the program reads its constants through PSV: W15 and, after LNK, W14 not paged; any other register, and W14 with no frame, paged', () => {
  const { cpu, run } = chip(['movpag #0x200, DSRPAG', 'push w1', 'lnk #4', 'mov w2, [w14]', 'mov [w14], w3', 'mov [w4], w5', 'mov [w14+2], w6', 'ulnk', 'mov [w14], w7', 'pop w8', 'push w1', 'mov [--w15], w9'],
    { W1: 0x1111, W2: 0x2222, W4: 0x8200, W14: 0x8202, W15: 0x9000 });
  const word = (a) => cpu.prog[a >> 1] & 0xffff;
  run(12);
  assert.deepEqual([cpu.W(3), cpu.W(5), cpu.W(7), cpu.W(8), cpu.W(9), cpu.W(15)], [0x2222, word(0x200), word(0x202), 0x1111, 0x1111, 0x9000]);
  assert.equal(cpu.mem[0x9004 >> 1], 0x2222, 'the frame\'s word in the RAM');
  assert.deepEqual(texts(cpu), []);
});

test('#5506 page 0: an address error, but for the stack; the pages\' reads 5 cycles from the program memory', () => {
  for (const [line, regs, want] of [['mov [w1], w2', { W1: 0x9000, 0x32: 0 }, 'a read at 0x9000, above 0x7FFF, with DSRPAG 0'], ['mov w2, [w1]', { W1: 0x9000, 0x34: 0 }, 'a write at 0x9000, above 0x7FFF, with DSWPAG 0']]) {
    const { cpu } = chip([line], regs);
    cpu.step();
    assert.deepEqual(texts(cpu), [`PC 0x000200: ${want}: address error trap. Set ${want.slice(-8, -2)} to the variable's page first (1 for the RAM above 0x7FFF)`]);
  }
  const { cpu } = chip(['push w1', 'pop w2'], { W1: 5, W15: 0x9000, 0x32: 0, 0x34: 0 });
  cpu.step(); cpu.step();
  assert.deepEqual([cpu.W(2), texts(cpu)], [5, []]);
  assert.equal(chip(['mov [w1], w2'], { W1: 0x8200, 0x32: 0x200 }).cpu.step(), 5);
});

test('#5506 the flash to 0x0557FE: past it a table read gives 0 and an instruction an address error; the stack error below 0x1000', () => {
  const { cpu, run } = chip(['tblrdl [w1], w2', 'tblrdl [w3], w4', 'movpag #6, TBLPAG', 'goto 0x55800'], { W1: 0x57fe, W2: 1, W3: 0x5800, W4: 1, 0x54: 5 });
  assert.equal(cpu.prog.length, 175104);
  cpu.prog[0x557fe >> 1] = 0x123456;
  run(4);
  assert.deepEqual([cpu.W(2), cpu.W(4), cpu.pc], [0x3456, 0, 0x55800]);
  cpu.step();
  assert.deepEqual(texts(cpu), ['PC 0x055800: an instruction fetched at 0x055800, outside the program memory: address error trap']);
  const s = chip(['pop w1'], { W15: 0x1000 }).cpu;
  s.step();
  assert.deepEqual(texts(s), ['PC 0x000200: the stack pointer at 0x0FFE (SPLIM 0x0000): stack error trap']);
});

test('#5506 the X and Y data spaces are the chip\'s: a prefetch on its own side reads, on the other 0, said once', () => {
  const { cpu } = chip(['movsac a, [w8], w4, [w10], w5'], { W8: 0x8ffe, W10: 0x9000, 0x8ffe: 0x11, 0x9000: 0x22 });
  cpu.step();
  assert.deepEqual([cpu.W(4), cpu.W(5), texts(cpu)], [0x11, 0x22, []]);
  const b = chip(['movsac a, [w8], w4, [w10], w5'], { W8: 0x9000, W10: 0x8ffe, 0x8ffe: 0x11, 0x9000: 0x22 }).cpu;
  b.step();
  assert.deepEqual([b.W(4), b.W(5), texts(b)], [0, 0, ['an X prefetch at 0x9000, in the Y data space: it reads 0', 'a Y prefetch at 0x8ffe, outside the Y data space: it reads 0']]);
});

test('#5506 the interrupts at the chip\'s registers: the first request, the last of the ninth word; INTTREG; a disabled one not taken; DISI; no request past 142', () => {
  for (const n of [0, 3, 127, 128, 142]) {
    const { cpu, labels } = chip(['nop', 'nop', 'isr: nop', 'retfie'], {}, { [0x14 + 2 * n]: 'isr' });
    cpu.raise(n); cpu.step();
    assert.equal(cpu.pc, 0x202, 'not enabled');
    cpu.wr(0x820 + 2 * (n >> 4), 1 << (n & 15), 0);
    cpu.step();
    assert.deepEqual([cpu.pc, cpu.mem[0x8c8 >> 1], cpu.ipl], [labels.isr, 0x400 | (n + 8), 4], `IRQ ${n}`);
    cpu.wr(0x800 + 2 * (n >> 4), 0, 0);
    cpu.step(); cpu.step();
    assert.deepEqual([cpu.pc, cpu.ipl], [0x202, 0]);
  }
  const { cpu } = chip(['disi #3', ...new Array(8).fill('nop')]);
  cpu.step();
  assert.equal(cpu.mem[0x8c2 >> 1], 0xc000);
  for (let i = 0; i < 6; i++) cpu.step();
  assert.equal(cpu.mem[0x8c2 >> 1], 0x8000);
  assert.throws(() => cpu.raise(143), /no interrupt request 143/);
});

test('#5506 the traps\' flags in the chip\'s INTCON1 and INTCON3: a divide by zero, a fifth DO; the PIC24\'s addresses left alone', () => {
  const { cpu, run } = chip(['repeat #17', 'div.u w2, w3', 'nop'], { W2: 5, W3: 0 });
  run(3);
  assert.equal(cpu.mem[0x8c0 >> 1] & 0x50, 0x50);
  const d = chip(['do #1, e', 'do #1, e', 'do #1, e', 'do #1, e', 'do #1, e', 'nop', 'e: nop']);
  d.run(5);
  assert.equal(d.cpu.mem[0x8c4 >> 1], 0x0010);
  for (const c of [cpu, d.cpu]) assert.deepEqual([c.mem[0x80 >> 1], c.mem[0x84 >> 1]], [0, 0]);
});

test('#5506 the linker\'s names of the stack (#10685) on this device: after the data, to the end of its RAM, as XC16\'s linker gives them; New Source\'s start-up run', () => {
  // (the starter's lines, core/new-source-text.js, but the PIC24's own two: its .inc, its watchdog's configuration word)
  const start = ['.global __reset', '.text', '__reset:', 'mov #__SP_init, w15', 'mov #__SPLIM_init, w0', 'mov w0, SPLIM', 'loop:', 'bra loop'];
  // (each .bss's size and the stack's start, measured with XC16 v2.10's linker for the 33EP512MU810)
  for (const [size, sp] of [[0, 0x1000], [1, 0x1002], [3, 0x1004], [10, 0x100a], [0x6000, 0x7000], [0x7000, 0x8000]]) {
    const { cpu, labels } = chip([...(size ? ['.bss', `v: .space ${size}`, '.text'] : []), ...start]);
    assert.deepEqual([...cpu.prog.slice(0x100, 0x103)], [0x20000f | (sp << 4), 0x2dff00, 0x880100], `${size}`);
    if (size) assert.equal(labels.v, 0x1000);
    for (let i = 0; i < 6; i++) cpu.step();
    assert.deepEqual([cpu.mem[15], cpu.mem[0x20 >> 1], cpu.pc], [sp, 0xdff0, labels.loop], `${size}: W15 and SPLIM`);
  }
  assert.throws(() => dspAssemble(['.bss', 'v: .space 0x7002', '.text', 'nop']), /the data memory overflowed: \.bss reaches 0x8002, past 0x7fff/);
});

test('#10954 XMODEND and YMODEND are 0x0001 after any reset and their bit 0 always 1 (DS70616G\'s CPU register map); the other four of the group 0', () => {
  const cpu = new DspCPU([], { chip: MU810 }), group = () => [0x46, 0x48, 0x4a, 0x4c, 0x4e, 0x50].map((a) => cpu.mem[a >> 1]);
  assert.deepEqual(group(), [0, 0, 1, 0, 1, 0], 'MODCON, XMODSRT, XMODEND, YMODSRT, YMODEND, XBREV');
  for (const a of [0x4a, 0x4e]) { cpu.wr(a, 0x1106, 0); assert.equal(cpu.rd(a, 0), 0x1107); }
  cpu.reset('software');
  assert.deepEqual(group(), [0, 0, 1, 0, 1, 0]);
});

test('#10955 INTCON3 has UAE, DAE and DOOVR alone (DS70616G register 7-5): the others read as 0, by a word and by a byte', () => {
  const { cpu } = chip(['nop']);
  cpu.wr(0x8c4, 0xffff, 0);
  assert.equal(cpu.rd(0x8c4, 0), 0x0070);
  cpu.wr(0x8c4, 0, 0);
  cpu.wr(0x8c5, 0xff, 1);
  assert.equal(cpu.rd(0x8c4, 0), 0);
  cpu.wr(0x8c4, 0x2f, 1);
  assert.equal(cpu.rd(0x8c4, 0), 0x0020);
  const pic24 = new CPU([]);
  pic24.wr(0x84, 0xffff, 0);
  assert.equal(pic24.rd(0x84, 0), 0xffff, 'the PIC24\'s as it was');
});

test('#10957 the traps\' levels (DS70000600D section 2): oscillator failure 15, address error 14, hard and soft 13, stack 12, math 11, in SR, CORCON and INTTREG; the PIC24\'s as they were', () => {
  const taken = (opts, inttreg) => [TRAP.OSCFAIL, TRAP.ADDRERR, TRAP.HARD, TRAP.STKERR, TRAP.MATHERR, TRAP.SOFT].map((n) => {
    const cpu = new opts.CPU([], opts);
    cpu.trap(n);
    cpu.step();
    assert.equal(cpu.mem[0x44 >> 1] & 8, 8, 'IPL3');
    assert.equal(cpu.mem[inttreg >> 1] & 0xff, n, 'the vector\'s number');
    assert.equal(8 + ((cpu.mem[0x42 >> 1] >> 5) & 7), cpu.mem[inttreg >> 1] >> 8, 'SR\'s IPL and INTTREG\'s ILR');
    return cpu.ipl;
  });
  assert.deepEqual(taken({ CPU: DspCPU, chip: MU810 }, 0x8c8), [15, 14, 13, 12, 11, 13]);
  assert.deepEqual(taken({ CPU }, 0xe4), [14, 13, 13, 12, 11, 9]);
  // an address error in a soft trap's handler is taken at once: above it
  const { cpu, labels, run } = chip(['nop', 'soft: mov [w1], w2', 'nop', 'nop', 'bad: nop', 'nop'], { W1: 0x1001 }, { 0x10: 'soft', 0x06: 'bad' });
  cpu.trap(TRAP.SOFT);
  run(3);
  assert.deepEqual([cpu.pc, cpu.ipl, cpu.mem[0x8c8 >> 1]], [labels.bad, 14, 0x0e01]);
  assert.deepEqual(texts(cpu), ['PC 0x000202: a word read at the odd address 0x1001: address error trap']);
});

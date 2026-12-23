// A Zynq PS's compiled program run instruction by instruction (#4690, core/zynq-ps-arm.js): the examples' programs,
// uart-zynq's and regs-zynq's, compiled as the browser edition compiles them (core/zynq-ps-clang.js: Silinx's startup and
// linker script), against the C interpreter's run of the same source on the same model of the PS: the same console, baud,
// GPIO changes and accesses to the PL. Then what only the compiled program has: its memory, its accesses of a byte or a
// halfword, its exceptions, its end. No GCC's ELF here: none on this computer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PsArm, runPsElf } from '../core/zynq-ps-arm.js';
import { runPs } from '../core/zynq-ps-sim.js';
import { psOfBoard, psStarter } from '../core/zynq-ps.js';
import { build as assemble, symbols } from './cortexa-lib.mjs';
import { compilePs as compile } from './zynq-ps-arm-lib.mjs';
import { writeElf32 } from './fixtures/arm-gcc-stub/elf.mjs';

const PS = psOfBoard('zybo-z7', '20');
const CYCLE = 1e12 / (1333333333.3333333 / 2);   // (its Cortex-A9: its ARM PLL / 2, 666.7 MHz)
const text = (r) => String.fromCharCode(...r.uart.bytes.map((b) => b.byte));

// a program with its waits shortened and its endless loop 6 times (the Arty Z7's, empty, left out), so that both runs end
const short = (src) => {
  const out = src.replace('for (;;) { }\n}', '\n}').replaceAll('20000000u', '2000u').replace('for (;;) {', 'for (int k = 0; k < 6; k++) {').replace(/\}\s*$/, '  return 0;\n}\n');
  assert.ok(!out.includes('for (;;)') && !out.includes('20000000u'));
  return out;
};
// the PL: a count that goes up at each read, its accesses kept
const counter = () => { let n = 0; return { read: (off) => (off === 8 ? BigInt(n += 41) : 0n), write: () => {} }; };

const example = (ex) => fs.readFileSync(new URL(`../examples/${ex}/zybo/ps/main.c`, import.meta.url), 'utf8');

const PROGRAMS = [['uart-zynq', PS, example('uart-zynq')], ['regs-zynq', PS, example('regs-zynq')], ...['10', '20'].map((v) => {
  const ps = psOfBoard('arty-z7', v);
  return [`the Arty Z7-${v}'s starter program`, ps, psStarter(ps, 'the Arty Z7')];
})];
for (const [ex, ps, source] of PROGRAMS) {
  test(`#4690 ${ex}: the compiled program's console, baud, GPIO and PL accesses are the interpreter's`, async () => {
    const src = short(source), o = { ps, untilNs: 20e6 };
    const c = runPs(src, { ...o, pl: counter() }), a = runPsElf(await compile(src), { ...o, pl: counter() });
    assert.deepEqual([c.ok, c.error, c.diagnostics, a.ok, a.error, a.messages], [true, null, [], true, null, []]);
    assert.equal(text(a), text(c));
    assert.match(text(a), ex !== 'regs-zynq' ? /^Hello from the Cortex-A9 of .+\r\n$/ : /\r\ncount: 41\r\ncount: 82\r\ncount: 123\r\ncount: 164\r\ncount: 205\r\ncount: 246\r\n$/);
    assert.equal(a.uart.baud, c.uart.baud);
    assert.deepEqual(a.gpio.map((g) => [g.mio, g.value]), c.gpio.map((g) => [g.mio, g.value]));
    assert.deepEqual(a.pl.map((x) => [x.op, x.off, x.value]), c.pl.map((x) => [x.op, x.off, x.value]));
    assert.deepEqual([a.gpio.length, a.pl.length], ex === 'regs-zynq' ? [0, 9] : [(ps.gpio ?? []).some((g) => g.dir === 'out') ? 6 : 0, 0]);
    // (main returned: the startup's wait for ever, to the run's time)
    assert.ok(a.time >= 20e9 && a.time < 20e9 + 2 * CYCLE, String(a.time));
  });
}

test('#4690 printf\'s text and the C library in a PS program: snprintf, strlen and memchr, the .data and the .bss in the on-chip memory', async () => {
  const r = runPsElf(await compile(`#include <stdint.h>
#include <stdio.h>
#include <string.h>
#define REG(a) (*(volatile uint32_t *)(a))
static char line[80]; static int zero; static int seven = 7;
int main(void) {
  REG(0xE0001000) = 0x14;
  snprintf(line, sizeof line, "%s: %d %d %08lx %u|", "a PS program", zero, seven, 0xbeeful, (unsigned)strlen("on-chip"));
  int n = (char *)memchr(line, '|', sizeof line) - line;
  for (int i = 0; i < n; i++) { while (REG(0xE000102C) & 0x10) { } REG(0xE0001030) = line[i]; }
  return 0;
}`), { ps: PS, untilNs: 1e6 });
  assert.deepEqual([r.error, r.messages, text(r)], [null, [], 'a PS program: 0 7 0000beef 7']);
});

const asm = (body) => assemble({ asm: `.global _start\n_start:\n${body}\n.ltorg\n` });
const DONE = '\ndone: wfe\n b done\n';

test('#4690 the time: an instruction a clock, a register\'s write at its instruction\'s; the run the same in one stretch or in many', async () => {
  // (GPIO bank 0: DIRM, OEN, then DATA by the instructions 4, 5 and 6, counted from 0)
  const elf = await asm(` ldr r0, =0xE000A000
 mov r1, #128
 mov r2, #0
 nop
 str r1, [r0, #0x204]
 str r1, [r0, #0x208]
1: str r1, [r0, #0x40]
 str r2, [r0, #0x40]
 b 1b`);
  const whole = new PsArm({ ps: PS, elf });
  whole.runTo(1e6);
  assert.deepEqual(whole.model.gpio.slice(0, 4), [6, 7, 9, 10].map((n, i) => ({ mio: 7, value: (i + 1) % 2, t: Math.round(n * CYCLE) })));
  assert.equal(whole.cpu.cycles, Math.ceil(1e6 / CYCLE));
  const parts = new PsArm({ ps: PS, elf });
  for (let t = 0; t <= 1e6; t += 777) parts.runTo(t);
  parts.runTo(1e6);
  parts.runTo(5e5);                                      // (never back)
  assert.deepEqual([parts.model.gpio, parts.time, [...parts.cpu.r]], [whole.model.gpio, whole.time, [...whole.cpu.r]]);
});

test('#4690 the on-chip memory: its low 192 KB and its last block at 0xFFFF0000; past them the model\'s registers, an address with none ends the run, said with its instruction', async () => {
  const ok = new PsArm({ ps: PS, elf: await asm(` ldr r0, =0x2FFFC
 ldr r1, =0xFFFF0000
 ldr r2, =0x12345678
 str r2, [r0]
 str r2, [r1]
 strb r0, [r1, #0xFFF]
 mvn r3, #3
 str r2, [r3]
 ldr r4, [r0]
 ldr r5, [r1]
 ldrh r6, [r3, #2]${DONE}`) });
  ok.runTo(1e6);
  assert.deepEqual([ok.error, ok.messages(), ...ok.cpu.r.slice(4, 7)], [null, [], 0x12345678, 0x12345678, 0x1234]);
  const model = 'where the PS\'s model has no register (its UART1, GPIO banks 0, 2 and 3 and M_AXI_GP0\'s window 0x40000000 to 0x7FFFFFFF are simulated)';
  for (const [op, a, what] of [['ldr', '0x00030000', 'reads'], ['str', '0x00100000', 'writes'], ['ldr', '0xF8F00200', 'reads'], ['str', '0xFFFEFFFC', 'writes'], ['str', '0xF8000008', 'writes']]) {
    const elf = await asm(` ldr r0, =${a}\n mov r1, #1\nat: ${op} r1, [r0]\n mov r1, #2${DONE}`), at = symbols(elf).get('at');
    const run = new PsArm({ ps: PS, elf });
    run.runTo(1e6);
    const hex = (v) => `0x${v.toString(16).toUpperCase().padStart(8, '0')}`;
    assert.equal(run.error, `the program ${what} ${a}, ${model}, by the instruction at ${hex(at)}`);
    // (the run ended there: nothing after it, and no more time)
    assert.deepEqual([run.cpu.r[1], run.cpu.cycles], [1, 2]);
    run.runTo(2e6);
    assert.equal(run.cpu.cycles, 2);
  }
});

test('#4690 a byte or a halfword of a register: read from its word; written to the UART\'s FIFO only, another ends the run, said', async () => {
  const pl = { log: [], read(off) { this.log.push(off); return 0x89abcdefn; }, write() { assert.fail('written'); } };
  const run = new PsArm({ ps: PS, pl, elf: await asm(` ldr r0, =0xE0001000
 mov r1, #0x14
 str r1, [r0]
 mov r1, #0x141
 strb r1, [r0, #0x30]
 ldrb r2, [r0, #0x18]
 ldrb r3, [r0, #0x19]
 ldrh r4, [r0, #0x18]
 mov r5, #0x40000000
 ldrb r6, [r5, #7]
 ldrsh r7, [r5, #6]
 ldrsb r8, [r5, #4]
at: strh r1, [r5, #4]${DONE}`) });
  run.runTo(1e6);
  assert.deepEqual([...run.cpu.r.slice(2, 5)], [0x8b, 2, 0x28b]);
  assert.deepEqual([...run.cpu.r.slice(6, 9)], [0x89, 0xffff89ab, 0xffffffef]);
  assert.deepEqual([pl.log, run.model.uart.bytes.map((b) => b.byte)], [[4, 4, 4], [0x41]]);
  assert.match(run.error, /^the program writes a halfword at 0x40000004: the PS's model has its registers written as words only \(but its UART's FIFO\), by the instruction at 0x[0-9A-F]{8}$/);
});

test('#4690 the GPIO\'s lines over EMIO: driven, and read at their time', async () => {
  const asked = [], emio = { read: (bank, t) => { asked.push([bank, t]); return 0x80000005; } };
  const r = runPsElf(await asm(` ldr r0, =0xE000A000
 mov r1, #1
 str r1, [r0, #0x284]
 str r1, [r0, #0x288]
 str r1, [r0, #0x48]
 ldr r2, [r0, #0x68]
 str r2, [r0, #0x40]${DONE}`), { ps: PS, emio, untilNs: 1000 });
  assert.deepEqual([r.error, asked, r.emio.map((e) => [e.line, e.value, e.oe])], [null, [[2, Math.round(5 * CYCLE)]], [[0, 0, 1], [0, 1, 1]]]);
});

test('#4690 an exception is said, with its time, and the program goes to its vector; what the engine does not have ends the run; an ELF that is none, or not the on-chip memory\'s', async () => {
  // (SDIV is made by no compiler for the Cortex-A9: its encoding by hand; Silinx's vectors wait for ever there)
  const hang = runPsElf(await compile('int main(void) { __asm__ volatile(".word 0xe710f110"); *(volatile int *)0x40000000 = 1; return 0; }'), { ps: PS, untilNs: 1e5 });
  assert.deepEqual([hang.error, hang.pl, hang.messages.length], [null, [], 1]);
  assert.match(hang.messages[0].text, /^undefined instruction: SDIV, which the Cortex-A9 does not have, at 0x[0-9A-F]{8}$/);
  assert.ok(hang.messages[0].time > 0 && hang.messages[0].time < 1e6);
  const vfp = runPsElf(await asm(' .fpu vfpv3\n vadd.f32 s0, s1, s2'), { ps: PS });
  assert.deepEqual([vfp.ok, vfp.messages], [false, []]);
  assert.match(vfp.error.message, /^the engine does not have a floating-point \(VFP\) or Advanced SIMD \(NEON\) instruction: the instruction 0x[0-9A-F]{8} at 0x00000000$/);
  assert.throws(() => runPsElf(new Uint8Array(100), { ps: PS }), /^Error: its ELF: /);
  // (one that does not fit in the on-chip memory, by its code or by its .bss alone, one elsewhere: refused, none run)
  const code = new Uint8Array([0xfe, 0xff, 0xff, 0xea]), big = new Uint8Array(192 * 1024 + 4);
  for (const [seg, at] of [[{ addr: 0, bytes: big }, '0x00000000–0x00030003'], [{ addr: 0, bytes: code, memsz: 0x7fffffff }, '0x00000000–0x7FFFFFFE'], [{ addr: 0x00100000, bytes: code }, '0x00100000–0x00100003']]) {
    assert.throws(() => runPsElf(writeElf32([seg]), { ps: PS }), { message: `its ELF: a segment at ${at}, outside the on-chip memory's 0x00000000–0x0002FFFF (its linker script)` });
  }
  assert.equal(runPsElf(writeElf32([{ addr: 0, bytes: code, memsz: 192 * 1024 }]), { ps: PS, untilNs: 1000 }).error, null);
});

// A Zynq PS's program simulated (#4689, part 5a of #4688): the C interpreter's program mode (core/c-interp.js, program:
// true: no HLS checks, an integer cast to a pointer a memory-mapped register, its hooks; Stop ends the run) and the PS's
// model (core/zynq-ps-sim.js: its UART, GPIO banks 0, 2 and 3, M_AXI_GP0's window, its time one clock of the Cortex-A9 per step).
// The examples' programs (uart-zynq's, regs-zynq's) run with no diagnostic: their UART's text, its bytes' times at the
// baud the program sets (against the bit time computed here), their registers' accesses in order, LD4's MIO 7.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { simulateC, Stop } from '../core/c-interp.js';
import { runPs, psModel, GP0_BASE } from '../core/zynq-ps-sim.js';
import { psOfBoard } from '../core/zynq-ps.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PS = psOfBoard('zybo-z7', '20');
const CYCLE = 1e12 / (1333333333.3333333 / 2);   // (the Zybo Z7's Cortex-A9: its ARM PLL / 2, 666.7 MHz)
// (the examples' programs with their delay loops shortened: 20 000 000 iterations are seconds of the A9's time)
const program = (ex) => fs.readFileSync(path.join(ROOT, `examples/${ex}/zybo/ps/main.c`), 'utf8').replace(/20000000u/g, '2000u');
const text = (r) => String.fromCharCode(...r.uart.bytes.map((b) => b.byte));

test('#4689 the C interpreter\'s program mode: a memory-mapped register\'s reads and writes the hooks\', in order; = not read back, |= read then written', () => {
  const src = ['#include <stdint.h>', '#define REG(a) (*(volatile uint32_t *)(a))', '#define B (*(volatile uint8_t *)(0x40000011))',
    'static void set(uint32_t v) { REG(0x40000000) = v; }',
    'int main(void) { set(5); REG(0x40000004) |= 0x10; uint32_t x = REG(0x40000000) + 1; B = (uint8_t)x; REG(0x40000008) = REG(0x40000004) = 7; return (int)x; }'].join('\n');
  const log = [], regs = { 0x40000004: 3n };
  const mmio = { read: (a, n) => { log.push(['r', a.toString(16), n]); return regs[a] ?? 0n; }, write: (a, n, v) => { log.push(['w', a.toString(16), n, v]); regs[a] = v; } };
  const r = simulateC(src, { file: 'p.c', program: true, mmio });
  assert.deepEqual([r.ok, r.error, r.exitCode, r.diagnostics], [true, null, 6, []]);
  assert.deepEqual(log, [['w', '40000000', 4, 5n], ['r', '40000004', 4], ['w', '40000004', 4, 0x13n], ['r', '40000000', 4], ['w', '40000011', 1, 6n],
    ['w', '40000004', 4, 7n], ['w', '40000008', 4, 7n]]);
  // (the same program as HLS sees it: refused, unchanged)
  assert.ok(simulateC(src, { file: 'p.c' }).diagnostics.some((d) => d.severity === 'error' && /'\*' reads a pointer parameter/.test(d.message)));
});

test('#4689 the program mode\'s refusals and its stop: a register not aligned, one of floats; Stop from a hook, the clock\'s every N steps', () => {
  const run = (body, opts = {}) => simulateC(`#include <stdint.h>\nint main(void) { ${body} return 0; }`, { file: 'p.c', program: true, mmio: { read: () => 0n, write: () => {} }, ...opts });
  assert.deepEqual(run('*(volatile uint32_t *)0x40000002 = 1;').error.message, 'the register at 0x40000002 is not aligned to its 4 bytes');
  assert.deepEqual(run('*(volatile float *)0x40000000 = 1;').error.message, 'a memory-mapped register is an integer of 8, 16, 32 or 64 bits (uint32_t, uint16_t, uint8_t)');
  const ticks = [];
  const r = run('for (;;) { }', { clock: { every: 100, fn: (s) => { ticks.push(s); if (ticks.length === 3) throw new Stop('enough'); } } });
  assert.deepEqual([r.ok, r.stopped, r.error, ticks], [true, 'enough', null, [100, 200, 300]]);
  // (with no mmio, a program's cast stays a plain value: no register)
  assert.equal(simulateC('int main(void) { return 2; }', { file: 'p.c', program: true }).exitCode, 2);
});

test('#4689 regs-zynq\'s program on the PS\'s model: its UART\'s text at 115207 baud, 10 bits a byte; its registers written in the map\'s order, count read', () => {
  const r = runPs(program('regs-zynq'), { ps: PS, file: 'main.c', untilNs: 2e6 });
  assert.deepEqual([r.ok, r.error, r.diagnostics], [true, null, []]);
  // (the baud: the UART's 100 MHz / (BRGR 124 × (BDIV 6 + 1)))
  assert.equal(r.uart.baud, 100e6 / (124 * 7));
  const frame = Math.round(10 * 1e12 / r.uart.baud);
  assert.ok(r.uart.bytes.every((b, i) => b.end - b.t === frame && (i === 0 || b.t >= r.uart.bytes[i - 1].end)));
  assert.match(text(r), /^The PL's counter, driven by the Cortex-A9 of Digilent Zybo Z7\r\n(count: 0\r\n)+/);
  // (the PL not simulated here: its registers kept, count never written so 0)
  assert.deepEqual(r.pl.slice(0, 4).map((a) => [a.op, a.off, a.value]), [['write', 12, 1n], ['write', 4, 12500000n], ['write', 0, 1n], ['read', 8, 0n]]);
  assert.ok(r.pl.every((a, i) => i === 0 || a.t >= r.pl[i - 1].t));
  // (its time: one clock of the Cortex-A9 a step, the run to 2 ms)
  assert.equal(r.time, Math.round(r.steps * CYCLE));
  assert.ok(r.time >= 2e9 && r.time < 2e9 + 1000 * CYCLE + 1, String(r.time));
});

test('#4689 uart-zynq\'s program on the PS\'s model: its hello, then LD4 (MIO 7) blinking; the UART\'s FIFO: SR\'s TXFULL waited on, every byte sent', () => {
  const r = runPs(program('uart-zynq'), { ps: PS, untilNs: 1e6 });
  assert.deepEqual([r.ok, r.error, r.diagnostics], [true, null, []]);
  assert.equal(text(r), 'Hello from the Cortex-A9 of Digilent Zybo Z7\r\n');
  assert.ok(r.gpio.length >= 4 && r.gpio.every((g, i) => g.mio === 7 && g.value === (i + 1) % 2), JSON.stringify(r.gpio.slice(0, 4)));
  // (100 bytes at 115200 baud, SR polled before each: all sent, back to back)
  const many = runPs('#include <stdint.h>\n#define REG(a) (*(volatile uint32_t *)(a))\nint main(void) { REG(0xE0001018) = 124; REG(0xE0001034) = 6; REG(0xE0001000) = 0x14; for (int i = 0; i < 100; i++) { while (REG(0xE000102C) & 0x10) { } REG(0xE0001030) = 65 + i % 26; } while (!(REG(0xE000102C) & 0x8)) { } return 0; }',
    { ps: PS, untilNs: 20e6 });
  assert.deepEqual([many.ok, many.uart.bytes.length], [true, 100]);
  const frame = Math.round(10 * 1e12 / many.uart.baud);
  assert.ok(many.uart.bytes.every((b, i) => i === 0 || b.t === many.uart.bytes[i - 1].end));
  // (it waited for TXEMPTY: its time past the last byte's end)
  assert.ok(many.time >= many.uart.bytes.at(-1).end && many.uart.bytes.at(-1).end - many.uart.bytes[0].t === 100 * frame);
  // (not polled: the FIFO's 64 bytes and the one shifting out kept, the others lost)
  const lost = runPs('#include <stdint.h>\nint main(void) { *(volatile uint32_t *)0xE0001000 = 0x14; for (int i = 0; i < 100; i++) *(volatile uint32_t *)0xE0001030 = 65; return 0; }', { ps: PS });
  assert.equal(lost.uart.bytes.length, 65);
  // (its baud the UART's reset one: BRGR 0x28B, BDIV 15, 9600)
  assert.equal(lost.uart.baud, 100e6 / (651 * 16));
  // (TX off: nothing sent)
  assert.equal(runPs('#include <stdint.h>\nint main(void) { *(volatile uint32_t *)0xE0001030 = 65; return 0; }', { ps: PS }).uart.bytes.length, 0);
});

test('#4689 the PS\'s model: GPIO bank 0\'s masked writes, its pins as driven; M_AXI_GP0 given to the PL; an address it has no register at stops the run, said', () => {
  const m = psModel(PS);
  m.write(0xE000A204, 4, 0xffn, 0); m.write(0xE000A208, 4, 0x0fn, 0);
  m.write(0xE000A040, 4, 0xa5n, 10);
  // (MASK_DATA_0_LSW: bits 0-3 written to 0b0011, the others kept by the mask 0xfff0)
  m.write(0xE000A000, 4, (0xfff0n << 16n) | 0x3n, 20);
  assert.equal(m.read(0xE000A040, 4, 30), 0xa3n);
  // (the pins: the outputs enabled only, bits 0-3)
  assert.equal(m.read(0xE000A060, 4, 30), 0x3n);
  assert.deepEqual(m.gpio.map((g) => [g.mio, g.value, g.t]), [[0, 1, Math.round(10 * CYCLE)], [2, 1, Math.round(10 * CYCLE)], [2, 0, Math.round(20 * CYCLE)], [1, 1, Math.round(20 * CYCLE)]]
    .sort((a, b) => a[2] - b[2] || a[0] - b[0]));
  // (MASK_DATA_0_MSW: bit 16 set)
  m.write(0xE000A004, 4, (0xfffen << 16n) | 0x1n, 40);
  assert.equal(m.read(0xE000A040, 4, 50), 0x100a3n);
  const pl = { log: [], read(off, t) { this.log.push(['read', off, t]); return 42n; }, write(off, v, t) { this.log.push(['write', off, v, t]); } };
  const r = runPs(`#include <stdint.h>\nint main(void) { *(volatile uint32_t *)${GP0_BASE + 8} = 3; return (int)*(volatile uint32_t *)0x40000010; }`, { ps: PS, pl });
  assert.deepEqual([r.ok, pl.log.map((x) => x.slice(0, 3))], [true, [['write', 8, 3n], ['read', 16, pl.log[1]?.[2]]]]);
  const bad = runPs('#include <stdint.h>\nint main(void) { return (int)*(volatile uint32_t *)0xF8000100; }', { ps: PS });
  assert.deepEqual([bad.ok, bad.error.message], [false, 'the program reads 0xF8000100, where the PS\'s model has no register (its UART1, GPIO banks 0, 2 and 3 and M_AXI_GP0\'s window 0x40000000 to 0x7FFFFFFF are simulated)']);
});

test('#6261 regression: a program polling the UART\'s SR as it prints: every byte back to back at the baud, the FIFO\'s 64 never passed, its run\'s time linear in the bytes sent (the SR read scanned every byte sent: quadratic)', () => {
  const PS = psOfBoard('zybo-z7', '20');
  const src = `#include <stdint.h>
#define REG(a) (*(volatile uint32_t *)(a))
#define SR REG(0xE000102C)
#define FIFO REG(0xE0001030)
int main(void){ REG(0xE0001018) = 4; REG(0xE0001034) = 4; REG(0xE0001000) = 0x14; for(;;){ while (SR & (1u<<4)) { } FIFO = 'x'; } }`;
  const run = ms => { const t0 = performance.now(); const r = runPs(src, { ps: PS, untilNs: ms * 1e6, maxSteps: 1e12 }); return { r, wall: performance.now() - t0 }; };
  const a = run(2), b = run(10);
  for (const { r } of [a, b]) {
    const bytes = r.uart.bytes, frame = Math.round(10 * 1e12 / r.uart.baud);
    assert.ok(bytes.length > 100 && bytes.every(x => x.byte === 0x78));
    assert.ok(bytes.every((x, i) => x.end - x.t === frame && (i === 0 || x.t === bytes[i - 1].end)), 'back to back');
    // (queued at most the FIFO's 64 ahead of the line)
    assert.ok(bytes.length - bytes.filter(x => x.t <= r.time).length <= 64);
  }
  assert.ok(b.r.uart.bytes.length > 4.5 * a.r.uart.bytes.length);
  // (five times the bytes: about five times the time, linear; the scan made it about twenty)
  assert.ok(b.wall < 10 * a.wall, `${Math.round(a.wall)} ms, then ${Math.round(b.wall)} ms`);
});

test('#9245 the PS\'s model: GPIO banks 2 and 3 over EMIO: 0 at reset; an output its DATA whatever its OEN is, its enable DIRM and OEN; the masked writes; DATA_n_RO the PL\'s inputs, its write nothing', () => {
  const lines = { 2: 0x80000001, 3: 0x10 }, asked = [];
  const m = psModel(PS, { emio: { read: (bank, t) => { asked.push([bank, t]); return lines[bank]; } } });
  const G = 0xE000A000, rd = (off, s = 0) => m.read(G + off, 4, s), wr = (off, v, s) => m.write(G + off, 4, BigInt(v), s), at = (s) => Math.round(s * CYCLE);
  // (UG585's register pages gpio DATA_2, DATA_3, DIRM_2, OEN_2, DIRM_3, OEN_3, MASK_DATA_2_LSW … MASK_DATA_3_MSW: each 0 at reset)
  for (const off of [0x48, 0x4C, 0x284, 0x288, 0x2C4, 0x2C8, 0x10, 0x14, 0x18, 0x1C]) assert.equal(rd(off), 0n, off.toString(16));
  assert.deepEqual([rd(0x68, 5), rd(0x6C, 6), asked], [0x80000001n, 0x10n, [[2, at(5)], [3, at(6)]]]);
  // (DATA written with DIRM clear: no line changes; then the outputs, their enables low until OEN)
  wr(0x48, 0x80000003, 10);
  assert.deepEqual(m.emio, []);
  wr(0x284, 0x80000001, 20);
  wr(0x288, 0x1, 30);
  assert.deepEqual(m.emio, [{ line: 0, value: 1, oe: 0, t: at(20) }, { line: 31, value: 1, oe: 0, t: at(20) }, { line: 0, value: 1, oe: 1, t: at(30) }]);
  assert.deepEqual([rd(0x48), rd(0x284), rd(0x288), rd(0x68)], [0x80000003n, 0x80000001n, 1n, 0x80000001n]);
  // (bank 3: MASK_DATA_3_MSW sets its bit 16, the line 48, its LSW's mask keeps every bit but 0, the line 32)
  m.emio.length = 0;
  wr(0x2C4, 0xffffffff, 40); wr(0x1C, 0xfffe0001, 50); wr(0x18, 0xfffeffff, 60);
  assert.deepEqual(m.emio.map((e) => [e.line, e.value, e.oe, e.t]), [[48, 1, 0, at(50)], [32, 1, 0, at(60)]]);
  assert.deepEqual([rd(0x4C), rd(0x18), rd(0x1C)], [0x10001n, 1n, 1n]);
  wr(0x6C, 0xffffffff, 70);
  assert.deepEqual([rd(0x4C), m.emio.length, m.gpio], [0x10001n, 2, []]);
  // (with no PL to read, its inputs low)
  assert.equal(psModel(PS).read(G + 0x68, 4, 0), 0n);
});

test('#9245 a program on EMIO: a switch (line 1) copied to an LED (line 0), with no diagnostic', () => {
  const src = `#include <stdint.h>
#define REG(a) (*(volatile uint32_t *)(a))
int main(void) {
  REG(0xE000A284) = 1u; REG(0xE000A288) = 1u;
  for (int i = 0; i < 200; i++) REG(0xE000A048) = (REG(0xE000A068) >> 1) & 1u;
  return 0;
}`;
  const rise = 500_000;   // (ps)
  const r = runPs(src, { ps: PS, emio: { read: (bank, t) => (bank === 2 && t >= rise ? 2 : 0) } });
  assert.deepEqual([r.ok, r.error, r.diagnostics], [true, null, []]);
  assert.deepEqual(r.emio.map((e) => [e.line, e.value, e.oe]), [[0, 0, 1], [0, 1, 1]]);
  assert.ok(r.emio[1].t > rise && r.emio[1].t < rise + 100 * CYCLE, String(r.emio[1].t));
});

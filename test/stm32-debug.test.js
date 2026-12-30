// An STM32's program in Simulate (#7068, after #6558, #6565, #6609 and #6651 for the AVR and the PIC24): its ELF's
// DWARF 5 line table (clang's: core/elf-dwarf.js) against llvm-objdump -l's (an independent reader), its globals
// against llvm-nm -S's; the adapter (core/bench-sim-stm32.js): its variables recorded at each change, its registers'
// waves from their reset values, a breakpoint on a C line stopping before its first instruction at the time an
// undebugged run reaches it, Step Over, Step Out, Run to Cursor, Continue, Pause, its call stack (BL's LR, an
// exception's), its SRAM's rows; its pins the same watched, stopped or not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildClang, clangRun } from './stm32-lib.mjs';
import { Stm32Board, stm32Image } from '../core/bench-sim-stm32.js';
import { stm32Debug, stm32NodeDebug, isArmElf } from '../core/stm32-debug.js';
import { dwarfLines } from '../core/elf-dwarf.js';
import { nodeBreaks } from '../core/bench-breaks.js';
import { stackText } from '../core/bench-debug.js';

const C = `#include "stm32.h"
volatile uint32_t count;
volatile uint8_t flag;
__attribute__((noinline)) void bump(uint32_t n) {
  count += n;
  flag ^= 1;
}
int main(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
  GPIOA->MODER = (GPIOA->MODER & ~GPIO_MODER_MODER5) | GPIO_MODER_MODER5_0;
  for (;;) {
    bump(3);
    GPIOA->ODR ^= GPIO_ODR_OD5;
  }
}
`;
const NUCLEO = { part: 'stm32f401re', hse: { hz: 8e6, bypassOnly: true } };
const build = () => buildClang('stm32f401re', { 'n/main.c': C }, { dir: 'n', name: 'n' });
const tool = async (name, args, elf) => (await clangRun(name, [...args, 'out/n.elf'], { out: { 'n.elf': elf } })).output;

async function board({ breakpoints = [], watch = true } = {}) {
  const r = await build();
  const d = stm32NodeDebug({ id: 'n' }, ['n/main.c', 'other/main.c'], r.elf);
  const b = new Stm32Board({ ...NUCLEO, firmware: { name: 'n/out/n.elf', data: r.elf, ...(watch ? { vars: d.vars, debug: d } : {}), breaks: nodeBreaks(d, breakpoints) } });
  return { b, d, elf: r.elf };
}
const at = b => { const h = b.takeBreak(); return h && [h.line, stackText(b.debugState().stack)]; };
const step = (b, o, t = 1e8) => { assert.equal(b.resume(o), null); b.run(b.now + t); return at(b); };

test('#7068 an STM32 ELF\'s DWARF 5 lines as llvm-objdump -l says them; its globals as llvm-nm -S; its routines', { timeout: 120000 }, async () => {
  const r = await build();
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  assert.equal(isArmElf(r.elf), true);
  assert.equal(isArmElf(new Uint8Array(64)), false);
  // (objdump's: each `; /src/main.c:N` marker, the address of the instruction after it)
  const dump = (await tool('objdump', ['-d', '-l', '--no-show-raw-insn'], r.elf)).split('\n'), want = [];
  for (let i = 0; i < dump.length; i++) {
    const m = /^; \/?src\/main\.c:(\d+)$/.exec(dump[i].trim());
    const a = m && /^([0-9a-f]+):/.exec(dump[i + 1]?.trim() ?? '');
    if (a) want.push({ file: 'n/main.c', line: Number(m[1]), addr: parseInt(a[1], 16) });
  }
  assert.ok(want.length >= 8, dump.slice(0, 20).join('\n'));
  const d = stm32Debug(r.elf, { 'src/main.c': 'n/main.c' });
  // (LLVM 23, #11271: a row of line 0 at main's first instruction too, after its line 8's; objdump then says no line there,
  // Silinx line 8, where a breakpoint on it stops)
  const last = new Map(dwarfLines(r.elf).filter(x => !x.end).map(x => [x.addr, x.line]));
  assert.deepEqual(d.lines.filter(x => last.get(x.addr) !== 0), want);
  assert.deepEqual(d.lines.filter(x => last.get(x.addr) === 0), [{ file: 'n/main.c', line: 8, addr: d.routines.find(x => x.name === 'main').addr }]);
  const m = (await board({ breakpoints: [{ file: 'n/main.c', line: 8 }] })).b;
  m.run(1e8);
  assert.equal(m.takeBreak()?.line, 8);
  assert.equal(d.file, 'n/main.c');
  // (its rows in every file: Silinx's own startup.c and system.c too, by their build folder's names)
  assert.ok(['silinx/startup.c', 'silinx/system.c', 'src/main.c'].every(f => dwarfLines(r.elf).some(x => x.file === f)));
  // (its globals: nm's B and D symbols in the SRAM, each its size; its functions)
  const nm = (await tool('nm', ['-S'], r.elf)).split('\n').map(l => l.trim().split(/\s+/)).filter(x => x.length === 4);
  const data = nm.filter(x => /^[BbDd]$/.test(x[2]) && x[1] !== '00000000' && !x[3].startsWith('_')).map(x => ({ name: x[3], addr: parseInt(x[0], 16), size: parseInt(x[1], 16) }));
  assert.deepEqual(d.data, data.sort((a, b) => a.addr - b.addr));
  assert.deepEqual(d.data.map(v => [v.name, v.size]), [['count', 4], ['flag', 1]]);
  const fn = name => parseInt(nm.find(x => x[3] === name)[0], 16) & ~1;
  assert.deepEqual(['bump', 'main'].map(n => d.routines.find(x => x.name === n).addr), [fn('bump'), fn('main')]);
  // (a node's: its folder's files only; a firmware not an ARM ELF none)
  assert.equal(stm32NodeDebug({ id: 'm' }, ['n/main.c'], r.elf), null);
  assert.equal(stm32NodeDebug({ id: 'n' }, ['n/main.c'], new Uint8Array(100)), null);
  assert.deepEqual(stm32NodeDebug({ id: 'n' }, ['n/main.c'], r.elf.buffer.slice(r.elf.byteOffset, r.elf.byteOffset + r.elf.length)).vars.map(v => v.name), ['count', 'flag']);
});

test('#7068 a breakpoint on a C line: stopped before its first instruction, when an undebugged run reaches it; Over, Out, Continue, Run to Cursor, Pause; its call stack', { timeout: 120000 }, async () => {
  const { b, d, elf } = await board({ breakpoints: [{ file: 'n/main.c', line: 5 }] });
  const bump = d.lines.find(x => x.line === 5).addr;
  b.run(1e8);
  const hit = b.takeBreak();
  assert.deepEqual([hit.file, hit.line, hit.pc], ['n/main.c', 5, bump]);
  // (the time a run with no debugger reaches bump's first instruction)
  const plain = new Stm32Board({ ...NUCLEO, firmware: { name: 'n/out/n.elf', data: elf } }), soc = plain.node.soc;
  while (soc.cpu.pc !== bump) soc.cpu.step();
  assert.equal(hit.t, soc.ps);
  assert.equal(stackText(b.debugState().stack), 'bump (n/main.c:5) ← main (n/main.c:12) ← Reset_Handler');
  assert.deepEqual(step(b, { mode: 'over' }), [6, 'bump (n/main.c:6) ← main (n/main.c:12) ← Reset_Handler']);
  assert.deepEqual(step(b, { mode: 'out' }), [13, 'main (n/main.c:13) ← Reset_Handler']);
  assert.deepEqual(step(b, { mode: 'continue' }), [5, 'bump (n/main.c:5) ← main (n/main.c:12) ← Reset_Handler']);
  assert.equal(b.varValue({ addr: d.data[0].addr, size: 4 }), 3);
  assert.deepEqual(step(b, { mode: 'cursor', file: 'n/main.c', line: 13 }), [13, 'main (n/main.c:13) ← Reset_Handler']);
  assert.deepEqual(b.resume({ mode: 'cursor', file: 'n/main.c', line: 40 }), { error: 'n/main.c: no instruction at line 40 or after it' });
  // (its SRAM's rows: its globals' with their labels; its stack empty there, its SP the SRAM's top: no row of it)
  const rows = b.debugState().memory;
  assert.equal(b.registers().SP, 0x20018000);
  assert.deepEqual(rows.map(r => r.addr), [0x20000000]);
  assert.deepEqual(rows[0].labels, [{ name: 'count', at: 0 }, { name: 'flag', at: 4 }]);
  assert.deepEqual(rows[0].bytes.slice(0, 5), [6, 0, 0, 0, 0]);
  // (Pause: a run with no breakpoint stopped before its next instruction)
  const p = (await board()).b;
  p.run(5e7);
  p.pause();
  p.run(1e8);
  assert.ok(p.takeBreak(), 'paused');
  assert.equal(p.debuggable(), true);
});

test('#7068 its variables at each change, its registers from their reset values; its pins the same watched, stopped or not', { timeout: 120000 }, async () => {
  const { b, elf } = await board();
  const vars = [], regs = new Map();
  b.watchVars((n, t, x) => vars.push([n, t, x]));
  b.watchRegs((n, t, x) => (regs.get(n) ?? regs.set(n, []).get(n)).push(t, x));
  assert.deepEqual(b.regNames().map(([n, w]) => `${n}:${w}`).join(' '), 'R0:32 R1:32 R2:32 R3:32 R4:32 R5:32 R6:32 R7:32 R8:32 R9:32 R10:32 R11:32 R12:32 SP:32 LR:32 xPSR:32');
  const out = b.run(2e8).outputs.map(o => `${o.pin}@${o.t}=${o.value}`);
  const count = vars.filter(v => v[0] === 'count'), flag = vars.filter(v => v[0] === 'flag');
  assert.deepEqual(count.slice(0, 4).map(v => v[2]), [0, 3, 6, 9]);
  assert.deepEqual(flag.slice(0, 4).map(v => v[2]), [0, 1, 0, 1]);
  assert.ok(count.every((v, i) => !i || v[1] > count[i - 1][1]));
  // (its SP from its vector table's first word; R0 given bump's 3)
  const image = stm32Image({ name: 'n.elf', data: elf }), v = image.segments.find(s => s.address === 0x08000000).bytes;
  assert.equal(regs.get('SP')[1], (v[0] | (v[1] << 8) | (v[2] << 16) | (v[3] << 24)) >>> 0);
  assert.ok(regs.get('R0').filter((_, i) => i % 2).includes(3));
  // (the same pins unwatched, and stopped 10 times on the way)
  const plain = (await board({ watch: false })).b;
  assert.deepEqual(plain.run(2e8).outputs.map(o => `${o.pin}@${o.t}=${o.value}`), out);
  const stopped = (await board({ breakpoints: [{ file: 'n/main.c', line: 6 }] })).b, got = [];
  for (let k = 0; k < 10; k++) { got.push(...stopped.run(2e8).outputs); assert.ok(stopped.takeBreak(), `stop ${k}`); stopped.resume({ mode: k % 2 && k < 9 ? 'over' : 'continue' }); }
  stopped.dbg.breaks.clear();
  got.push(...stopped.run(2e8).outputs);
  assert.deepEqual(got.map(o => `${o.pin}@${o.t}=${o.value}`), out);
  assert.ok(out.length >= 4, out.join());
});

const TICK = `#include "stm32.h"
volatile uint32_t ms;
void SysTick_Handler(void) {
  ms++;
}
int main(void) {
  SysTick_Config(SystemCoreClock / 1000);
  for (;;) __WFI();
}
`;

test('#7068 an exception in the call stack: its handler called from where it was taken, its return back there', { timeout: 120000 }, async () => {
  const r = await buildClang('stm32f401re', { 't/main.c': TICK }, { dir: 't', name: 't' });
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  const d = stm32NodeDebug({ id: 't' }, ['t/main.c'], r.elf);
  const b = new Stm32Board({ ...NUCLEO, firmware: { name: 't/out/t.elf', data: r.elf, vars: d.vars, debug: d, breaks: nodeBreaks(d, [{ file: 't/main.c', line: 4 }]) } });
  const ms = [];
  b.watchVars((n, t, x) => n === 'ms' && ms.push([t, x]));
  // (CMSIS's SystemCoreClock too, Silinx's system.c's: its .data copied in by the start-up code)
  assert.deepEqual(d.vars.map(v => v.name), ['SystemCoreClock', 'ms']);
  b.run(5e9);
  const hit = b.takeBreak();
  // (its first tick a millisecond after SysTick_Config, a few µs after its reset)
  assert.equal(hit.line, 4);
  assert.ok(hit.t > 1e9 && hit.t < 1.01e9, String(hit.t));
  assert.match(stackText(b.debugState().stack), /^SysTick_Handler \(t\/main\.c:4\) ← main \(t\/main\.c:8\)/);
  // (out of it: back in main, its frame gone)
  assert.deepEqual(step(b, { mode: 'out' }), [8, 'main (t/main.c:8) ← Reset_Handler']);
  // (on: its next tick a millisecond later, its count 1 then)
  assert.deepEqual(step(b, { mode: 'continue' }, 2e9), [4, 'SysTick_Handler (t/main.c:4) ← main (t/main.c:8) ← Reset_Handler']);
  assert.deepEqual(ms.map(x => x[1]), [0, 1]);
});

test('#7068 a System run\'s inputs: an STM32 node\'s ELF gives its variables and its breakpoints\' addresses', { timeout: 120000 }, async () => {
  const { systemInputs } = await import('../core/bench-run.js');
  const r = await build(), d = stm32Debug(r.elf, { 'src/main.c': 'n/main.c' });
  const sys = { format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'n', kind: 'mcu', board: 'nucleo-f401re', firmware: 'n/out/n.elf', interfaces: [] }], links: [] };
  const i = await systemInputs(sys, { firmware: async () => r.elf, nodeFiles: async () => ['n/main.c'], breakpoints: [{ file: 'n/main.c', line: 5 }, { file: 'other.c', line: 1 }] });
  assert.equal(i.error, undefined);
  assert.deepEqual(i.firmware.n.vars.map(v => v.name), ['count', 'flag']);
  assert.deepEqual(i.firmware.n.breaks, [{ addr: d.lines.find(x => x.line === 5).addr, file: 'n/main.c', line: 5 }]);
  assert.deepEqual(i.firmware.n.debug.lines, d.lines);
});

test('#7068 the ELF reader shared (an MSP430\'s next, #7071): its globals those of the RAM it is given', { timeout: 120000 }, async () => {
  const { elfDebug } = await import('../core/stm32-debug.js');
  const r = await build(), names = { 'src/main.c': 'n/main.c' };
  assert.deepEqual(elfDebug(r.elf, names, { ram: [0x20000000, 0x20000004] }).data.map(v => v.name), ['count']);
  assert.deepEqual(elfDebug(r.elf, names, { ram: [0x20000000, 0x30000000] }), stm32Debug(r.elf, names));
});

test('#10474 a loop of one instruction, for (;;) { }: Step Into and Step Over stop at its next turn, Step Out does not; a sleep is no step', { timeout: 120000 }, async () => {
  const stoppedIn = async (loop) => {
    const r = await buildClang('stm32f401re', { 'n/main.c': `#include "stm32.h"\nvolatile int x;\nint main(void) {\n  x = 1;\n${loop}\n}\n` }, { dir: 'n', name: 'n' });
    const d = stm32NodeDebug({ id: 'n' }, ['n/main.c'], r.elf);
    const b = new Stm32Board({ ...NUCLEO, firmware: { name: 'n/out/n.elf', data: r.elf, vars: d.vars, debug: d, breaks: nodeBreaks(d, [{ file: 'n/main.c', line: 4 }]) } });
    b.run(1e8);
    assert.equal(at(b)[0], 4);
    return b;
  };
  const b = await stoppedIn('  for (;;) { }'), HERE = [5, 'main (n/main.c:5) ← Reset_Handler'];
  assert.deepEqual(step(b, { mode: 'into' }), HERE);
  for (const mode of ['into', 'over', 'into']) {
    const n = b.node.cpu.instructions;
    assert.deepEqual(step(b, { mode }), HERE, mode);
    assert.equal(b.node.cpu.instructions, n + 1, `${mode}: one turn`);
  }
  assert.equal(step(b, { mode: 'out' }), null);
  const w = await stoppedIn('  for (;;) {\n    __asm volatile ("wfi");\n  }');
  assert.equal(step(w, { mode: 'into' })[0], 6);
  assert.equal(step(w, { mode: 'into' }), null);
});

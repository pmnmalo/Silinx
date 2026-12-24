// A Raspberry Pi Pico's C program's debugger (#9231, after #7068's STM32: core/bench-sim-rp2040-c.js, core/stm32-debug.js,
// core/program-vars.js): its Build's ELF beside its .hex its C lines and its globals, none with no ELF or another firmware;
// a breakpoint stops before its line's first instruction, when an undebugged run reaches it; Step Over, Into, Out, Run to
// Cursor, Continue, Pause; its call stack, an interrupt's handler in it (its core awake or asleep); its SRAM's rows; its
// variables and registers at each change; its pins the same watched, stopped or not; the MCP's simulate, its VCD. The
// programs built by clang as the Build builds them. No warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { programDebug } from '../core/program-vars.js';
import { debugElfPath, elfText } from '../core/c-debug.js';
import { nodeRp2040 } from '../core/bench-plan.js';
import { nodeBreaks } from '../core/bench-breaks.js';
import { stackText } from '../core/bench-debug.js';
import { engineOf } from '../core/bench-contract.js';
import { picoCStarter } from '../core/processor-board.js';
import { buildRp2040Node } from '../core/rp2040-device-build.js';
import { loadRp2040 } from '../core/bench-sim-rp2040.js';
import { rp2040CContract } from '../core/bench-sim-rp2040-c.js';
import { clangRun } from './stm32-lib.mjs';
import { scratchEnv } from './server-helpers.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-pico-c-debug-'); await import('../server/rp2040-firmware.js'); await loadRp2040([]); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const MS = 1e9;   // (ps)
const NODE = { id: 'pico', kind: 'mcu', board: 'pico', lang: 'c', firmware: 'pico/build/pico.hex' };
const FILE = 'pico/main.c';
const MAIN = `#include "pico.h"
volatile uint32_t count;
volatile uint8_t flag;
__attribute__((noinline)) void bump(uint32_t n) {
  count += n;
  flag ^= 1;
}
int main(void) {
  gpio_init(2); gpio_set_dir(2, GPIO_OUT);
  for (;;) {
    bump(3);
    gpio_put(2, flag);
  }
}
`;

const built = new Map();
async function build(text) {
  if (!built.has(text)) {
    const r = await buildRp2040Node(NODE, nodeRp2040(NODE, [FILE]), async () => text, clangRun);
    assert.deepEqual([r.ok, r.warnings], [true, 0], r.lines.join('\n'));
    built.set(text, r);
  }
  return built.get(text);
}
const debugOf = async (text) => {
  const { hex, elf } = await build(text), stored = { [FILE]: text, [debugElfPath('pico')]: elfText(elf) };
  return programDebug(NODE, [FILE], async p => stored[p], hex);
};
/** The engine of the program `text`, its breakpoints on the lines `lines`; `plain`: no debug information. */
async function engine(text, { lines = [], plain = false } = {}) {
  const d = await debugOf(text), program = { name: NODE.firmware, data: (await build(text)).hex };
  if (!plain) Object.assign(program, { vars: d.vars, debug: d, breaks: nodeBreaks(d, lines.map(line => ({ file: FILE, line }))) });
  return { d, e: engineOf(rp2040CContract({ board: 'pico', program })) };
}
const at = e => { const h = e.takeBreak(); return h && [h.line, stackText(e.debugState().stack)]; };
const step = (e, o, t = 5 * MS) => { assert.equal(e.resume(o), null); e.advanceTo(e.now + t); return at(e); };
const pins = out => out.map(o => `${o.pin}@${o.t}=${o.value}`);

test('#9231 programDebug: a Pico in C, its Build\'s ELF beside its .hex its lines, functions and globals; none with no ELF, another firmware or MicroPython', async () => {
  const d = await debugOf(MAIN);
  assert.deepEqual([d.file, d.code], [FILE, {}]);
  assert.deepEqual(d.vars.filter(v => ['count', 'flag'].includes(v.name)).map(v => [v.name, v.size]), [['count', 4], ['flag', 1]]);
  assert.ok(d.lines.every(l => l.file === FILE && !(l.addr & 1) && l.addr >= 0x10000100));
  assert.deepEqual([5, 6, 11, 12].filter(n => !d.lines.some(l => l.line === n)), []);
  assert.deepEqual(['bump', 'main'].filter(n => !d.routines.some(r => r.name === n)), []);
  const { hex, elf } = await build(MAIN), other = await build(MAIN.replace('bump(3)', 'bump(5)'));
  assert.equal(await programDebug(NODE, [FILE], async () => elfText(elf), other.hex), null);
  assert.equal(await programDebug(NODE, [FILE], async () => { throw new Error('none'); }, hex), null);
  assert.equal(await programDebug({ ...NODE, lang: 'micropython' }, [FILE], async () => elfText(elf), hex), null);
});

test('#9231 a breakpoint on a C line: stopped before its first instruction, when an undebugged run reaches it; Over, Out, Into, Continue, Run to Cursor, Pause; its call stack and SRAM', async () => {
  const { e, d } = await engine(MAIN, { lines: [5] }), bump = nodeBreaks(d, [{ file: FILE, line: 5 }])[0].addr;
  e.advanceTo(20 * MS);
  const hit = e.takeBreak();
  assert.deepEqual([hit.file, hit.line, hit.pc], [FILE, 5, bump]);
  const { e: plain } = await engine(MAIN, { plain: true }), { core, clock } = plain.mcu;
  while (((core.PC & ~1) >>> 0) !== bump) clock.tick(core.executeInstruction() * plain.cycleNs);
  assert.equal(hit.t, plain.time);
  const main = 'main (pico/main.c:11) ← Reset_Handler';
  assert.equal(stackText(e.debugState().stack), `bump (pico/main.c:5) ← ${main}`);
  assert.deepEqual(step(e, { mode: 'over' }), [6, `bump (pico/main.c:6) ← ${main}`]);
  assert.deepEqual(step(e, { mode: 'out' }), [12, 'main (pico/main.c:12) ← Reset_Handler']);
  assert.deepEqual(step(e, { mode: 'continue' }), [5, `bump (pico/main.c:5) ← ${main}`]);
  assert.equal(e.varValue(d.data.find(v => v.name === 'count')), 3);
  assert.deepEqual(step(e, { mode: 'cursor', file: FILE, line: 12 }), [12, 'main (pico/main.c:12) ← Reset_Handler']);
  assert.deepEqual(e.resume({ mode: 'cursor', file: FILE, line: 40 }), { error: 'pico/main.c: no instruction at line 40 or after it' });
  const { memory } = e.debugState(), count = memory.find(r => r.labels.some(l => l.name === 'count')), k = count.labels.find(l => l.name === 'count').at;
  assert.deepEqual(count.bytes.slice(k, k + 4), [6, 0, 0, 0]);
  const g = e.registers();
  assert.deepEqual([Object.keys(g).length, g.PC, g.SP >= 0x20000000 && g.SP <= 0x20042000], [17, nodeBreaks(d, [{ file: FILE, line: 12 }])[0].addr, true]);
  const { e: p } = await engine(MAIN);
  assert.deepEqual([p.debuggable(), p.debugging()], [true, false]);
  p.advanceTo(2 * MS); p.pause(); p.advanceTo(3 * MS);
  assert.ok(p.takeBreak(), 'paused');
  // (no ELF: nothing to debug)
  const { e: none } = await engine(MAIN, { plain: true });
  assert.deepEqual([none.debuggable(), none.debugging(), none.takeBreak()], [false, false, null]);
});

test('#9231 its variables and registers at each change; its pins the same watched, stopped or not', async () => {
  const { e } = await engine(MAIN), vars = [], regs = new Map();
  e.watchVars((n, t, x) => vars.push([n, t, x]));
  e.watchRegs((n, t, x) => (regs.get(n) ?? regs.set(n, []).get(n)).push(t, x));
  assert.equal(e.regNames().map(([n, w]) => `${n}:${w}`).join(' '), 'R0:32 R1:32 R2:32 R3:32 R4:32 R5:32 R6:32 R7:32 R8:32 R9:32 R10:32 R11:32 R12:32 SP:32 LR:32 xPSR:32');
  const T = 0.4 * MS, out = pins(e.advanceTo(T));
  assert.deepEqual(vars.filter(v => v[0] === 'count').slice(0, 4).map(v => v[2]), [0, 3, 6, 9]);
  assert.deepEqual(vars.filter(v => v[0] === 'flag').slice(0, 4).map(v => v[2]), [0, 1, 0, 1]);
  assert.ok(vars.every((v, i) => !i || v[1] >= vars[i - 1][1]));
  assert.ok(regs.get('R0').filter((_, i) => i % 2).includes(3));
  assert.ok(out.length >= 4, out.join());
  assert.deepEqual(pins((await engine(MAIN, { plain: true })).e.advanceTo(T)), out);
  const s = (await engine(MAIN, { lines: [6] })).e, got = [];
  for (let k = 0; k < 10; k++) { got.push(...s.advanceTo(T)); assert.ok(s.takeBreak(), `stop ${k}`); s.resume({ mode: k % 2 && k < 9 ? 'over' : 'continue' }); }
  s.dbg.breaks.clear();
  got.push(...s.advanceTo(T));
  assert.deepEqual(pins(got), out);
});

test('#9231 every line of its C a breakpoint of its own: the starter\'s, gpio_put and sleep_ms (pico.h\'s inline functions) among them', async () => {
  const text = picoCStarter('pico'), src = text.split('\n'), d = await debugOf(text);
  for (const [i, l] of src.entries()) if (/^  +(stdio_init_all|printf|gpio_\w+|sleep_ms)\(/.test(l)) assert.deepEqual(nodeBreaks(d, [{ file: FILE, line: i + 1 }]).map(b => b.line), [i + 1], l);
  assert.ok(d.lines.every(l => l.file === FILE));
});

const tick = (wait) => `#include "pico.h"
volatile uint32_t ticks;
void SysTick_Handler(void) {
  ticks++;
  gpio_xor_mask(1u << 2);
}
int main(void) {
  gpio_init(2); gpio_set_dir(2, GPIO_OUT);
  *(volatile uint32_t *) 0xE000E014 = 124999;
  *(volatile uint32_t *) 0xE000E018 = 0;
  *(volatile uint32_t *) 0xE000E010 = 7;
  for (;;) ${wait};
}
`;

for (const [what, wait] of [['awake', '__asm volatile ("nop")'], ['asleep (WFI)', '__asm volatile ("wfi")']]) {
  test(`#9231 an interrupt, its core ${what}: its handler's first line stops, called from where it was taken; out of it, back there; its times an undebugged run's`, async () => {
    const text = tick(wait), { e } = await engine(text, { lines: [4] });
    const out = [...e.advanceTo(5 * MS)];
    const hit = e.takeBreak();
    assert.equal(hit.line, 4);
    assert.match(stackText(e.debugState().stack), /^SysTick_Handler \(pico\/main\.c:4\) ← main \(pico\/main\.c:12\) ← Reset_Handler$/);
    assert.deepEqual(step(e, { mode: 'out' }), [12, 'main (pico/main.c:12) ← Reset_Handler']);
    assert.equal(step(e, { mode: 'continue' })[0], 4);
    assert.equal(e.varValue(e.data.find(v => v.name === 'ticks')), 1);
    e.dbg.breaks.clear(); e.resume({});
    const { e: b } = await engine(text), { e: plain } = await engine(text, { plain: true });
    const want = pins(plain.advanceTo(8 * MS));
    assert.ok(want.length >= 7, want.join());
    assert.deepEqual(pins(b.advanceTo(8 * MS)), want);
    assert.ok(out.length <= want.length);
  });
}

test('#9231 the MCP: simulate stops at a line of a Pico\'s C built by its own Build, Step Out, Continue, its call stack; its globals and registers in the VCD; Pause', { timeout: 180000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  const { readVcd } = await import('../core/vcd.js');
  let id = 0;
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return r; };
  await call('set_device_languages', { languages: { python: 'c' } });
  await call('new_project', { name: 'pc', board: 'pico' });
  await P.writeFile('pc', FILE, MAIN);
  await call('set_process_properties', { project: 'pc', simulation: { breakpoints: [{ file: FILE, line: 5 }] } });
  const r = await call('simulate', { project: 'pc', time_ns: 2e6, debug: ['out', 'continue'] });
  const said = r.content[0].text.split('\n').filter(l => /Call stack/.test(l)).map(l => l.replace(/^Simulate Bench: Call stack: /, ''));
  assert.deepEqual(said, ['bump (pico/main.c:5) ← main (pico/main.c:11) ← Reset_Handler.', 'main (pico/main.c:12) ← Reset_Handler.', 'bump (pico/main.c:5) ← main (pico/main.c:11) ← Reset_Handler.']);
  assert.deepEqual([r.structuredContent.warnings, r.structuredContent.errors], [[], []]);
  const sigs = [...readVcd(fs.readFileSync(path.join(P.projectDir('pc'), r.structuredContent.vcd), 'utf8')).signals.keys()];
  assert.deepEqual(['pc.pico.vars.count', 'pc.pico.vars.flag', 'pc.pico.regs.R0', 'pc.pico.regs.xPSR'].filter(k => !sigs.includes(k)), []);
  // (its firmware built first, its ELF kept by it; no breakpoint: Pause at the run's end)
  assert.match(r.content[0].text, /^Building pico's firmware first \(/);
  await call('set_process_properties', { project: 'pc', simulation: { breakpoints: [] } });
  const p = await call('simulate', { project: 'pc', time_ns: 1e6, pause: true });
  assert.match(p.content[0].text, /^Simulate Bench: Call stack: (bump \(pico\/main\.c:\d+\) ← )?main \(pico\/main\.c:\d+\) ← Reset_Handler\.$/m);
  assert.deepEqual([p.structuredContent.warnings, p.structuredContent.errors], [[], []]);
});

test('#10474 a loop of one instruction, for (;;) { }: Step Into and Step Over stop at its next turn, Step Out does not; a sleep is no step', async () => {
  const text = (loop) => `#include "pico.h"\nvolatile int x;\nint main(void) {\n  x = 1;\n${loop}\n}\n`;
  const { e } = await engine(text('  for (;;) { }'), { lines: [4] }), HERE = [5, 'main (pico/main.c:5) ← Reset_Handler'];
  e.advanceTo(20 * MS);
  assert.equal(at(e)[0], 4);
  assert.deepEqual(step(e, { mode: 'into' }), HERE);
  for (const mode of ['into', 'over', 'into']) assert.deepEqual(step(e, { mode }), HERE, mode);
  assert.equal(step(e, { mode: 'out' }), null);
  const { e: w } = await engine(text('  for (;;) {\n    __asm volatile ("wfi");\n  }'), { lines: [4] });
  w.advanceTo(20 * MS);
  assert.equal(at(w)[0], 4);
  assert.equal(step(w, { mode: 'into' })[0], 6);
  assert.equal(step(w, { mode: 'into' }), null);
});

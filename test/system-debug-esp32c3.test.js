// An ESP32-C3's C program's debugger (#9232, after #9231's Pico: core/bench-sim-esp32c3.js, core/stm32-debug.js,
// core/program-vars.js). An assembled program and the debug information it would have: a stop before
// its line's first instruction, at an undebugged run's time; Over, Into, Out, Run to Cursor, Continue, Pause; its calls of 2 and of
// 4 bytes, a branch just before a call none; an interrupt's handler in the call stack; a watchdog's reset; its variables,
// registers and SRAM's rows; its pins the same watched, stopped or not. By clang
// (test/esp32c3-riscv-lib.mjs): its Build's ELF its lines and globals, none with another firmware; a crash's place; every line of
// the starter; the MCP's simulate, its VCD. No warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { programDebug } from '../core/program-vars.js';
import { debugElfPath, elfText } from '../core/c-debug.js';
import { nodeEsp32c3 } from '../core/bench-plan.js';
import { nodeBreaks } from '../core/bench-breaks.js';
import { stackText } from '../core/bench-debug.js';
import { engineOf } from '../core/bench-contract.js';
import { systemFileText } from '../core/bench-doc.js';
import { partDef } from '../core/circuit-parts.js';
import { processorNodeId, starterFiles } from '../core/processor-board.js';
import { buildEsp32c3Node } from '../core/esp32c3-device-build.js';
import { esp32c3Contract } from '../core/bench-sim-esp32c3.js';
import { writeHex } from '../packages/silinx-cortexm/src/image.js';
import { clangRunner } from '../server/stm32-device-build.js';
import { image, NO_WATCHDOGS, FAST, REGS, US, MS } from './esp32c3-lib.mjs';
import { RISCV } from './esp32c3-riscv-lib.mjs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-esp32c3-debug-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const ID = processorNodeId('esp32-c3-devkitm'), FILE = `${ID}/main.c`;
const NODE = { id: ID, kind: 'mcu', board: 'esp32-c3-devkitm', lang: 'c', firmware: `${ID}/build/${ID}.hex` };
const COUNT = 0x3fc90000;
const pins = out => out.map(o => `${o.pin}@${o.t}=${o.value}`);
/** The engine of the program { hex, d (its debug information) }, its breakpoints on `lines`; `plain`: no debug information. */
function engine({ hex, d }, { lines = [], plain = false } = {}) {
  const program = { name: NODE.firmware, data: hex };
  if (!plain) Object.assign(program, { vars: d.vars, debug: d, breaks: nodeBreaks(d, lines.map(line => ({ file: FILE, line }))) });
  return engineOf(esp32c3Contract({ program }));
}
const run = (e, t) => e.run(t).outputs;
const at = e => { const h = e.takeBreak(); return h && [h.line, stackText(e.debugState().stack)]; };
const step = (e, o, t = 5 * MS) => { assert.equal(e.resume(o), null); run(e, e.now + t); return at(e); };

// an assembled program and its debug information: each `Lnn` label a line's start, each `f_name` a function's; its handler of
// interrupt 1 (the CPU's own, raised by software) at mtvec's second entry
const put = (address, value) => ` li t5, ${address}\n li t6, ${value}\n sw t6, 0(t5)\n`;
function asm(body) {
  const { entry, segments, symbols } = image(`j f_start\n .align 8\nvectors: j f_start\n j f_handler\nf_start: ${NO_WATCHDOGS}${FAST}
 li sp, 0x3fce0000\n la t0, vectors\n csrw mtvec, t0\n${put('GPIO_ENABLE_W1TS', 4)} li s0, ${COUNT}\n sw zero, 0(s0)\n${body}`);
  const names = [...symbols];
  const lines = names.filter(([n]) => /^L\d+$/.test(n)).map(([n, addr]) => ({ file: FILE, line: Number(n.slice(1)), addr }));
  const routines = names.filter(([n]) => /^f_/.test(n)).map(([n, addr]) => ({ name: n.slice(2), addr }));
  const data = [{ name: 'count', addr: COUNT, size: 4 }];
  return { hex: writeHex(segments.map(s => ({ address: s.address, bytes: s.data })), entry), symbols, d: { file: FILE, code: {}, lines, routines, data, vars: data } };
}
const HANDLER = ' f_handler:\nL40: mret\n';
// line 11 calls bump by 2 bytes, line 13 by 4, line 12 a branch of 2 bytes just before the first call's return place's like
const LOOP = asm(`f_main:
L10: li a0, 3
 j L11
 .align 2
L11: c.jal f_bump
L12: c.li a1, 0
 c.beqz a1, L13
 c.jal f_never
L13: jal f_bump
L14: lw a2, 0(s0)
 srli a2, a2, 1
 andi a2, a2, 4
 li a3, GPIO_OUT
 sw a2, 0(a3)
 j L11
f_never: ret
f_bump:
L5: lw a4, 0(s0)
 add a4, a4, a0
L6: sw a4, 0(s0)
 ret
${HANDLER}`);

test('#9232 a breakpoint: stopped before its line\'s first instruction, at an undebugged run\'s time; Over, Out, Into, Continue, Run to Cursor, Pause; calls of 2 and 4 bytes', () => {
  const e = engine(LOOP, { lines: [5] }), bump = LOOP.symbols.get('L5');
  run(e, 20 * MS);
  const hit = e.takeBreak();
  assert.deepEqual([hit.file, hit.line, hit.pc, e.takeBreak()], [FILE, 5, bump, null]);
  const plain = engine(LOOP, { plain: true }), { cpu, chip } = plain.node;
  while (cpu.pc !== bump) cpu.step(1);
  assert.equal(hit.t, chip.ps);
  const by = (l) => `main (${FILE}:${l})`;
  assert.equal(stackText(e.debugState().stack), `bump (${FILE}:5) ← ${by(11)}`);
  assert.deepEqual(step(e, { mode: 'over' }), [6, `bump (${FILE}:6) ← ${by(11)}`]);
  assert.deepEqual(step(e, { mode: 'out' }), [12, by(12)]);
  // (the branch taken over the call it stands before is no call)
  assert.deepEqual(step(e, { mode: 'into' }), [13, by(13)]);
  assert.deepEqual(step(e, { mode: 'into' }), [5, `bump (${FILE}:5) ← ${by(13)}`]);
  assert.equal(e.varValue(LOOP.d.data[0]), 3);
  assert.deepEqual(step(e, { mode: 'out' }), [14, by(14)]);
  assert.deepEqual(step(e, { mode: 'continue' }), [5, `bump (${FILE}:5) ← ${by(11)}`]);
  assert.deepEqual(step(e, { mode: 'cursor', file: FILE, line: 12 }), [12, by(12)]);
  assert.deepEqual(e.resume({ mode: 'cursor', file: FILE, line: 90 }), { error: `${FILE}: no instruction at line 90 or after it` });
  // (its SRAM's rows and its registers)
  const { memory } = e.debugState(), row = memory.find(r => r.labels.some(l => l.name === 'count'));
  assert.deepEqual([row.addr, row.bytes.slice(0, 4), row.labels], [COUNT, [9, 0, 0, 0], [{ name: 'count', at: 0 }]]);
  const g = e.registers();
  assert.deepEqual([Object.keys(g).length, g.PC, g.SP, g.A0, g.S0], [32, LOOP.symbols.get('L12'), 0x3fce0000, 3, COUNT]);
  const p = engine(LOOP);
  assert.deepEqual([p.debuggable(), p.debugging()], [true, false]);
  run(p, 2 * MS); p.pause(); run(p, 3 * MS);
  assert.ok(p.takeBreak(), 'paused');
  const none = engine(LOOP, { plain: true });
  run(none, MS);
  assert.deepEqual([none.debuggable(), none.debugging(), none.takeBreak()], [false, false, null]);
});

test('#9232 its variables and registers at each change; its pins the same watched, stopped or not', () => {
  const e = engine(LOOP), vars = [], regs = new Map(), T = 60 * US;
  e.watchVars((n, t, x) => vars.push([n, t, x]));
  e.watchRegs((n, t, x) => (regs.get(n) ?? regs.set(n, []).get(n)).push(x));
  assert.deepEqual([e.regNames().length, e.regNames().slice(0, 9).map(([n]) => n).join(' '), e.regNames().slice(-6).map(([n, w]) => `${n}:${w}`).join(' ')], [31, 'RA SP GP TP T0 T1 T2 S0 S1', 'S10:32 S11:32 T3:32 T4:32 T5:32 T6:32']);
  const out = pins(run(e, T)), want = pins(run(engine(LOOP, { plain: true }), T));
  assert.ok(want.length >= 4, want.join());
  assert.deepEqual(out, want);
  assert.deepEqual(vars.slice(0, 4).map(([n, , x]) => [n, x]), [['count', 0], ['count', 3], ['count', 6], ['count', 9]]);
  assert.ok(vars.every((v, i) => !i || v[1] > vars[i - 1][1]));
  assert.ok(regs.get('A0').includes(3) && regs.get('SP').includes(0x3fce0000));
  const s = engine(LOOP, { lines: [6] }), got = [];
  for (let k = 0; k < 10; k++) { got.push(...run(s, T)); assert.ok(s.takeBreak(), `stop ${k}`); s.resume({ mode: k % 2 && k < 9 ? 'over' : 'continue' }); }
  s.dbg.breaks.clear();
  got.push(...run(s, T));
  assert.deepEqual(pins(got), want);
});

test('#9232 an interrupt: its handler\'s first line stops, called from where it was taken; out of it, back there; a watchdog\'s reset empties the call stack, said', () => {
  // (the software interrupt FROM_CPU_0, source 50, as the CPU's interrupt 1)
  const RAISE = asm(` li t0, INTERRUPT\n li t1, 1\n sw t1, 200(t0)\n sw t1, 0x118(t0)\n li t1, 2\n sw t1, 0x104(t0)\n csrrsi zero, mstatus, 8
f_main:
L20: li a0, 1
L21: li a1, SYSTEM
 sw a0, 0x28(a1)
L22: nop
 nop
L23: j L20
f_handler:
L40: li a2, SYSTEM
 sw zero, 0x28(a2)
L41: mret
`);
  const e = engine(RAISE, { lines: [40] });
  run(e, MS);
  const [line, stack] = at(e);
  assert.equal(line, 40);
  assert.match(stack, new RegExp(`^handler \\(${FILE}:40\\) ← main \\(${FILE}:2[12]\\)$`));
  const [back, main] = step(e, { mode: 'out' });
  assert.deepEqual([[22, 23].includes(back), main], [true, `main (${FILE}:${back})`]);
  assert.equal(step(e, { mode: 'continue' })[0], 40);
  assert.deepEqual(e.messages(), []);
  // (a function that waits for ever, the super watchdog on again: the chip reset, its calls over)
  const STUCK = asm(`${put('0x600080b0', '0x8f1d312a')}${put('0x600080ac', 0)}f_main:\nL30: jal f_wait\nf_wait:\nL31: j f_wait\n${HANDLER}`), r = engine(STUCK, { lines: [30] });
  run(r, 3000 * MS);
  assert.deepEqual(at(r), [30, `main (${FILE}:30)`]);
  assert.equal(r.resume({}), null);
  run(r, 6000 * MS);
  assert.deepEqual(at(r), [30, `main (${FILE}:30)`]);
  assert.deepEqual(r.messages().map(m => m.kind), ['error']);
});

const MAIN = `#include "silinx.h"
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
    const r = await buildEsp32c3Node(NODE, nodeEsp32c3(NODE, [FILE]), async () => text, clangRunner(() => {}, { module: RISCV }));
    assert.deepEqual([r.ok, r.warnings], [true, 0], r.lines.join('\n'));
    built.set(text, r);
  }
  return built.get(text);
}

test('#9232 programDebug: its Build\'s ELF beside its .hex its lines, functions and globals, a stop on them; none with no ELF, another firmware or MicroPython', async () => {
  const { hex, elf } = await build(MAIN), d = await programDebug(NODE, [FILE], async () => elfText(elf), hex);
  assert.deepEqual([d.file, d.code], [FILE, {}]);
  assert.deepEqual(d.vars.filter(v => ['count', 'flag'].includes(v.name)).map(v => [v.name, v.size]).sort(), [['count', 4], ['flag', 1]]);
  assert.ok(d.lines.every(l => l.file === FILE && l.addr >= 0x40380000 && l.addr < 0x403d0000));
  assert.deepEqual([5, 6, 11, 12].filter(n => !d.lines.some(l => l.line === n)), []);
  const e = engine({ hex, d }, { lines: [5] });
  run(e, 20 * MS);
  assert.deepEqual(at(e), [5, `bump (${FILE}:5) ← main (${FILE}:11) ← _start`]);
  assert.deepEqual(step(e, { mode: 'out' }), [12, `main (${FILE}:12) ← _start`]);
  assert.equal(e.varValue(d.data.find(v => v.name === 'count')), 3);
  // (a crash: the start-up code's Default_Handler, called from the line that raised it)
  const text = MAIN.replace('flag ^= 1;', '__asm volatile ("unimp");'), c = await build(text), crash = engine({ hex: c.hex, d: await programDebug(NODE, [FILE], async () => elfText(c.elf), c.hex) });
  run(crash, MS); crash.pause(); run(crash, 2 * MS);
  assert.equal(at(crash)[1], `Default_Handler ← bump (${FILE}:6) ← main (${FILE}:11) ← _start`);
  assert.deepEqual(crash.messages().map(m => m.kind), ['error']);
  const other = await build(MAIN.replace('bump(3)', 'bump(5)'));
  assert.equal(await programDebug(NODE, [FILE], async () => elfText(elf), other.hex), null);
  assert.equal(await programDebug(NODE, [FILE], async () => { throw new Error('none'); }, hex), null);
  assert.equal(await programDebug({ ...NODE, lang: 'micropython' }, [FILE], async () => elfText(elf), hex), null);
});

test('#9232 every line of its C a breakpoint of its own: the starter\'s, gpio_put and sleep_ms among them', async () => {
  const text = starterFiles(NODE.board, ID, null, 'c').files[0].text, { hex, elf } = await build(text);
  const d = await programDebug(NODE, [FILE], async () => elfText(elf), hex);
  for (const [i, l] of text.split('\n').entries()) if (/^  +(stdio_init_all|printf|gpio_\w+|sleep_ms)\(/.test(l)) assert.deepEqual(nodeBreaks(d, [{ file: FILE, line: i + 1 }]).map(b => b.line), [i + 1], l);
});

test('#9232 the MCP: simulate stops at a line of its C, Step Out, Continue, its call stack; its globals and registers in the VCD; Pause', { timeout: 180000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  const { readVcd } = await import('../core/vcd.js');
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return r; };
  await call('new_project', { name: 'pc', board: NODE.board });
  const { hex, elf } = await build(MAIN), bench = path.join(P.projectDir('pc'), 'bench.circ.json');
  fs.writeFileSync(bench, systemFileText('bench.circ.json', { format: 'silinx-system', version: 2, name: 'pc', nodes: [{ ...NODE, interfaces: [] }], links: [] }, fs.readFileSync(bench, 'utf8'), { defOf: partDef }));
  // (its Build's files with no record of it, run as they are: no compiler fetched)
  for (const [f, text] of [[FILE, MAIN], [NODE.firmware, hex], [debugElfPath(ID), elfText(elf)]]) await P.writeFile('pc', f, text);
  await call('set_process_properties', { project: 'pc', simulation: { breakpoints: [{ file: FILE, line: 5 }] } });
  const r = await call('simulate', { project: 'pc', time_ns: 2e6, debug: ['out', 'continue'] });
  const said = r.content[0].text.split('\n').filter(l => /Call stack/.test(l)).map(l => l.replace(/^Simulate Bench: Call stack: /, ''));
  const inBump = `bump (${FILE}:5) ← main (${FILE}:11) ← _start.`;
  assert.deepEqual(said, [inBump, `main (${FILE}:12) ← _start.`, inBump]);
  assert.deepEqual([r.structuredContent.warnings, r.structuredContent.errors], [[], []]);
  const sigs = [...readVcd(fs.readFileSync(path.join(P.projectDir('pc'), r.structuredContent.vcd), 'utf8')).signals.keys()];
  assert.deepEqual([`pc.${ID}.vars.count`, `pc.${ID}.vars.flag`, `pc.${ID}.regs.A0`, `pc.${ID}.regs.T6`].filter(k => !sigs.includes(k)), []);
  await call('set_process_properties', { project: 'pc', simulation: { breakpoints: [] } });
  const p = await call('simulate', { project: 'pc', time_ns: 1e6, pause: true });
  assert.match(p.content[0].text, /^Simulate Bench: Call stack: .*main \(\w+\/main\.c:\d+\) ← _start\.$/m);
  assert.deepEqual([p.structuredContent.warnings, p.structuredContent.errors], [[], []]);
});

test('#10474 a loop of one instruction, for (;;) { }: Step Into and Step Over stop at its next turn, Step Out does not; a sleep is no step', () => {
  for (const j of ['j L11', 'c.j L11']) {
    const e = engine(asm(`f_main:\nL10: li a0, 3\nL11: ${j}\n${HANDLER}`), { lines: [10] }), HERE = [11, `main (${FILE}:11)`];
    run(e, 20 * MS);
    assert.equal(at(e)[0], 10);
    assert.deepEqual(step(e, { mode: 'into' }), HERE);
    for (const mode of ['into', 'over', 'into']) {
      const n = e.node.cpu.instructions;
      assert.deepEqual(step(e, { mode }), HERE, `${j}: ${mode}`);
      assert.equal(e.node.cpu.instructions, n + 1, `${j}: ${mode}: one turn`);
    }
    assert.equal(step(e, { mode: 'out' }), null);
  }
  const w = engine(asm(`f_main:\nL10: li a0, 3\nL11: wfi\nL12: j L11\n${HANDLER}`), { lines: [10] });
  run(w, 20 * MS);
  assert.equal(at(w)[0], 10);
  assert.equal(step(w, { mode: 'into' })[0], 11);
  assert.equal(step(w, { mode: 'into' }), null);
});

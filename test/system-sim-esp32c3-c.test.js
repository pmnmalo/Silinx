// An ESP32-C3's C program run on the bench (#9232, phase 4; core/bench-sim-esp32c3.js, core/bench-kinds.js, core/bench-build.js,
// core/bench-run.js, core/bench-check.js): a firmware .hex run by the scheduler on silinx-riscv, no MicroPython made for it;
// its pins at their times, its pull-up; its state saved and replayed; its firmware by its language, a file that is no
// firmware and an MQTT link refused with their reasons. Its program assembled by the tests' assembler; the one in C, its UART1 to a
// terminal, and the starter's hello on its console (UART0, `<id>.usb`) by the MCP's simulate and try_it, built by clang (test/esp32c3-riscv-lib.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { normalizeSystem, systemFileText } from '../core/bench-doc.js';
import { partDef } from '../core/circuit-parts.js';
import { systemPlan } from '../core/bench-build.js';
import { checkSystem } from '../core/bench-check.js';
import { contractProblems } from '../core/bench-contract.js';
import { nodeKind, createNode, loadKinds, ESP32_REFUSAL } from '../core/bench-kinds.js';
import { isCByChoice } from '../core/bench-plan.js';
import { programFirmware } from '../core/bench-top.js';
import { prepareSystem, systemReport, termCaption } from '../core/bench-run.js';
import { usbSerialOf } from '../core/bench-usb-serial.js';
import { runProblems } from '../core/grade-program-format.js';
import { starterFiles, processorNodeId } from '../core/processor-board.js';
import { esp32c3Contract, ESP32C3_FIDELITY } from '../core/bench-sim-esp32c3.js';
import { nodeProgramOf, compileProgram } from '../core/device-program-build.js';
import { writeHex } from '../packages/silinx-cortexm/src/image.js';
import { clangRunner } from '../server/stm32-device-build.js';
import '../server/esp32-spawn.js';
import { image, NO_WATCHDOGS, FAST, REGS, US, MS } from './esp32c3-lib.mjs';
import { RISCV } from './esp32c3-riscv-lib.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-esp32c3-c-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const FILE = 'c3/build/c3.hex';
const put = (address, value) => `li t5, ${address}\n li t6, ${value}\n sw t6, 0(t5)\n`;
// GPIO5 an output that follows GPIO9 (its pull-up on after a reset)
const FOLLOW = `${NO_WATCHDOGS}${FAST}${put(`0x${(REGS.IO_MUX_GPIO0 + 20).toString(16)}`, 0x1a00)}${put('GPIO_ENABLE_W1TS', 0x20)} li s0, GPIO_IN\n li s1, GPIO_OUT\n 1: lw t0, 0(s0)\n srli t0, t0, 4\n andi t0, t0, 0x20\n sw t0, 0(s1)\n j 1b`;
const hexOf = (text) => { const { entry, segments } = image(text); return writeHex(segments.map((s) => ({ address: s.address, bytes: s.data })), entry); };

const C3 = (extra = {}) => ({ id: 'c3', kind: 'mcu', board: 'esp32-c3-devkitm', lang: 'c', firmware: FILE, interfaces: [], ...extra });
const SYS = (nodes, links = []) => normalizeSystem({ format: 'silinx-system', name: 's', nodes, links });

test('#9232 its .hex behind the contract: its pins at 3.3 V, its fidelity said, an input followed; saved and replayed the same', () => {
  const node = esp32c3Contract({ program: { name: FILE, data: hexOf(FOLLOW) } });
  assert.deepEqual(contractProblems(node), []);
  assert.equal(node.fidelity, ESP32C3_FIDELITY);
  node.run(50 * US, []);
  assert.deepEqual([node.value('GPIO5'), nodeKind('mcu:esp32').pull(node, 'GPIO9'), nodeKind('mcu:esp32').pull(node, 'GPIO5')], [1, true, false]);
  const state = node.save(), next = [{ pin: 'GPIO9', t: 60 * US, value: 0 }];
  const a = node.run(100 * US, next).outputs;
  assert.deepEqual(a.map((o) => [o.pin, o.value]), [['GPIO5', 0]]);
  assert.ok(a[0].t > 60 * US && a[0].t < 61 * US, `${a[0].t}`);
  node.restore(state);
  assert.deepEqual(node.run(100 * US, next).outputs, a);
  assert.deepEqual(node.messages(), []);
});

test('#9232 run by the scheduler: its console empty, no warning; none of its Python files read', async () => {
  const sys = SYS([C3()]), read = [];
  assert.deepEqual(checkSystem(sys, { files: ['c3/main.c'] }), []);
  const r = await prepareSystem(sys, { firmware: async (f) => { read.push(f); return hexOf(FOLLOW); }, nodeFiles: async () => ['c3/main.py', 'c3/lib.py'] });
  assert.ok(!r.error, r.error);
  r.sim.run(MS);
  const rep = systemReport(r);
  assert.deepEqual([rep.warnings, rep.errors, rep.terminals, read], [[], [], { 'c3.usb': '' }, [FILE]]);
  assert.equal(r.sim.nodes.get('c3').node.value('GPIO5'), 1);
});

test('#9232 saved on a running bench, as its kind makes it: its inputs replayed on a new one, the same run; in MicroPython refused', async () => {
  const r = await prepareSystem(SYS([C3()]), { firmware: async () => hexOf(FOLLOW) });
  assert.ok(!r.error, r.error);
  r.sim.run(50 * US);
  const { node } = r.sim.nodes.get('c3'), next = [{ pin: 'GPIO9', t: 60 * US, value: 0 }];
  assert.equal(node.unsaved, null);
  const state = JSON.parse(JSON.stringify(node.save())), ctx = { firmware: { c3: { name: FILE, data: hexOf(FOLLOW) } } };
  const after = node.run(100 * US, next).outputs, fresh = createNode(C3(), ctx).node;
  assert.deepEqual(after.map((o) => [o.pin, o.value]), [['GPIO5', 0]]);
  fresh.restore(state);
  assert.deepEqual([fresh.value('GPIO5'), fresh.run(100 * US, next).outputs, fresh.messages()], [1, after, []]);
  assert.equal(nodeKind('mcu:esp32').saves, ESP32_REFUSAL, 'its usual engine\'s, MicroPython\'s');
  const inPython = C3({ lang: 'micropython', firmware: 'c3/main.py' });
  await loadKinds(SYS([inPython]));
  const py = createNode(inPython, { firmware: { c3: { name: 'c3/main.py', data: 'pass\n' } } }).node;
  try { assert.throws(() => py.save(), { message: ESP32_REFUSAL }); } finally { py.dispose(); }
});

test('#9232 what does not run, said: no firmware, one that is no .hex, is empty or is another chip\'s; an MQTT link in C', () => {
  assert.deepEqual(systemPlan(SYS([C3({ firmware: undefined })])).errors, ['c3: no firmware: a .hex of the project (its Build\'s)']);
  const said = (data) => { const n = esp32c3Contract({ program: { name: FILE, data } }), { outputs } = n.run(MS, []); return [n.finished, outputs, n.messages().map((m) => `${m.kind}: ${m.text}`), n.messages()]; };
  assert.deepEqual(said('hello'), ['error', [], [`error: its firmware ${FILE}: line 1: not an Intel HEX record`], []]);
  const [state, outputs, [other]] = said(writeHex([{ address: 0x08000000, bytes: new Uint8Array(8) }], 0x08000000));
  assert.deepEqual([state, outputs], ['error', []]);
  assert.match(other, /^error: its firmware c3\/build\/c3\.hex: a segment at 0x08000000–0x08000007, outside the SRAM/);
  const w = SYS([C3({ interfaces: [{ name: 'mqtt', kind: 'mqtt' }] }), { id: 'broker', kind: 'broker', interfaces: [{ name: 'mqtt', kind: 'mqtt' }] }], [{ id: 'net', kind: 'mqtt', a: 'c3.mqtt', b: 'broker.mqtt' }]);
  assert.deepEqual(systemPlan(w).errors, ['c3: its program is in C, which has no Wi-Fi in Silinx yet: its MQTT link needs its Base language to be MicroPython, in its Properties']);
});

test('#9232 its firmware by its language: C\'s a .hex, MicroPython\'s a .py; the ESP32\'s a .py alone', () => {
  const said = (extra) => checkSystem(SYS([C3(extra)]), { files: ['c3/main.py', 'c3/main.c'] }).map((d) => `${d.severity}: ${d.message}`);
  assert.deepEqual(said({ firmware: 'c3/main.py' }), ['error: c3: its program is in C, but its firmware c3/main.py is a Python program: clear its Firmware (Implement\'s Build makes its .hex from its C), or set its Base language to MicroPython, in its Properties']);
  assert.deepEqual(said({ lang: 'micropython', firmware: 'c3/main.py' }), []);
  assert.deepEqual(said({ lang: 'micropython' }), [`error: c3: its firmware ${FILE} is not a .py`]);
  assert.deepEqual([C3(), C3({ lang: 'micropython' }), C3({ board: 'esp32-devkitc' }), C3({ board: 'pico' }), C3({ board: 'pico2' }), C3({ board: 'bluepill' }), C3({ board: 'nope' }), null].map(isCByChoice), [true, false, false, true, false, false, false, false]);
  assert.deepEqual(programFirmware(C3(), 'c3/main.c'), { firmware: 'c3/build/main.hex' });
  assert.deepEqual(programFirmware(C3({ lang: 'micropython' }), 'c3/main.py'), { firmware: 'c3/main.py' });
});

// the program `files` built by the RISC-V compiler, no warning: its .hex
async function built(files) {
  const { kind, prog } = nodeProgramOf(C3(), Object.keys(files));
  const b = await compileProgram(kind, prog, { node: C3(), files: Object.keys(files), read: async (f) => files[f], log() {}, tools: { clangRiscv: async () => clangRunner(() => {}, { module: RISCV }) } });
  assert.deepEqual([b.ok, b.warnings], [true, 0], b.lines.join('\n'));
  return b.hex;
}

test('#9232 its console: UART0 on GPIO21 and GPIO20, C\'s alone, with other devices too, none where a wire uses its pins; the other boards\' as before', () => {
  const s = SYS([C3()]), u = usbSerialOf(s, s.nodes[0]);
  assert.deepEqual(u, { id: 'c3.usb', node: 'c3', uart: 'UART0', tx: 'GPIO21', rx: 'GPIO20', baud: 115200, frame: '8N1', console: true });
  assert.equal(termCaption('c3.usb', null, s), 'c3 · UART0 (USB) · 115200 8N1');
  const of = (n) => usbSerialOf({ links: [] }, C3(n))?.uart ?? null;
  assert.deepEqual([of({ lang: 'micropython' }), of({ lang: undefined }), of({ board: 'esp32-devkitc' }), of({ board: 'pico' }), of({ board: 'arduino-uno' }), of({ board: 'nucleo-f401re' })], [null, null, null, null, 'Serial', 'USART2']);
  const ids = (sys) => { const p = systemPlan(sys); assert.deepEqual(p.errors, []); return p.usb.map((x) => x.id); };
  const pair = (kind) => SYS([C3({ interfaces: [{ name: 'IO', kind: 'gpio', pins: ['GPIO20'], dir: 'in' }] }), { ...C3({ id: 'd3', firmware: 'd3/build/d3.hex' }), interfaces: [{ name: 'IO', kind: 'gpio', pins: ['GPIO5'], dir: 'out' }] }], kind ? [{ id: 'w', kind, a: 'd3.IO', b: 'c3.IO' }] : []);
  assert.deepEqual([ids(pair(null)), ids(pair('gpio'))], [['c3.usb', 'd3.usb'], ['d3.usb']]);
  // (an exercise's text read in its C; a Pico's in C has none)
  const t = { name: 't', ms: 1, expect: [{ text: 'Hello', at_ms: 1 }] }, said = (board) => runProblems(t, { board }, { languages: ['c'] }).filter((x) => /"text" needs/.test(x)).length;
  assert.deepEqual([said('esp32-c3-devkitm'), said('xiao-esp32c3'), said('pico')], [0, 1, 1]);
});

// (its USB socket is the chip's own USB, no bridge to UART0: Seeed's schematic v1.3)
test('#10123 a XIAO ESP32C3\'s C: its starter\'s LED on D10, its hello on UART0, on its pads, to a terminal cabled there, none of its own; no warning', async () => {
  const text = starterFiles('xiao-esp32c3', 'c3', null, 'c').files[0].text;
  assert.deepEqual(text.match(/^#.*$/gm), ['#include <stdio.h>', '#include "silinx.h"', '#define LED 10']);
  assert.match(text, /^\/\* main\.c: the starter program of a XIAO ESP32C3 project in C \(its ESP32-C3\)\.\n \* An LED on GPIO10 \(the board has none of its own\) .*\n \* \(GPIO21, 115200 baud: a pin, not the board's USB\)/);
  const hex = await built({ 'c3/main.c': text }), serial = { kind: 'uart', baud: 115200, frame: '8N1' };
  const xiao = (more) => C3({ board: 'xiao-esp32c3', ...more });
  const run = async (sys, terminals) => {
    assert.deepEqual(checkSystem(sys, { files: ['c3/main.c'] }), []);
    const r = await prepareSystem(sys, { firmware: async () => hex });
    assert.ok(!r.error, r.error);
    r.sim.run(250 * MS);
    const rep = systemReport(r);
    assert.deepEqual([rep.warnings, rep.errors, rep.terminals], [[], [], terminals]);
    assert.equal(r.sim.nodes.get('c3').node.value('GPIO10'), 1);
  };
  await run(SYS([xiao()]), {});
  await run(SYS([xiao({ interfaces: [{ name: 'UART0', ...serial }] }), { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', ...serial }] }], [{ id: 'cable', kind: 'uart', a: 'c3.UART0', b: 'term.serial' }]),
    { term: 'Hello from the XIAO ESP32C3\r\n' });
});

test('#9232 the starter\'s hello on its console, in Simulate Bench and in Try it (the MCP\'s simulate and try_it); no warning', async () => {
  const { handle } = await import('../server/mcp.js');
  const ok = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return r; };
  const text = starterFiles('esp32-c3-devkitm', 'c3', null, 'c').files[0].text;
  await ok('new_project', { name: 'hi', board: 'esp32-c3-devkitm' });
  const P = await import('../server/projects.js'), at = `${P.projectDir('hi')}/bench.circ.json`;
  const id = processorNodeId('esp32-c3-devkitm');
  // (its .hex with no record of a build, run as it is: no compiler fetched)
  await ok('write_file', { project: 'hi', path: `${id}/build/main.hex`, text: await built({ 'c3/main.c': text }) });
  fs.writeFileSync(at, systemFileText('bench.circ.json', SYS([C3({ id, firmware: `${id}/build/main.hex` })]), fs.readFileSync(at, 'utf8'), { defOf: partDef }));
  const hello = { [`${id}.usb`]: 'Hello from the ESP32-C3-DevKitM-1\r\n' };
  for (const [name, args] of [['simulate', { top: 'bench.circ.json' }], ['try_it', { device: id }], ['try_it', { bench: true, controls: [] }]]) {
    const r = await ok(name, { project: 'hi', time_ns: 20e6, ...args });
    assert.deepEqual([r.structuredContent.terminals, r.structuredContent.warnings, r.structuredContent.errors], [hello, [], []], `${name} ${JSON.stringify(args)}`);
    assert.ok(r.content[0].text.includes(`terminal ${id}.usb: "Hello from the ESP32-C3-DevKitM-1`), r.content[0].text);
  }
});

test('#9232 its C on the bench: UART1 on GPIO10 and GPIO9 to a terminal, a line typed back; its LED', async () => {
  const files = { 'c3/main.c': `#include "silinx.h"
int main(void) {
  gpio_init(2); gpio_set_dir(2, GPIO_OUT);
  uart_init(uart1, 115200);
  uart_set_pins(uart1, 10, 9);
  uart_puts(uart1, "ready\\n");
  for (;;) { char c = uart_getc(uart1); uart_putc(uart1, c + 1); gpio_put(2, 1); }
}
` };
  const hex = await built(files);
  const serial = { kind: 'uart', baud: 115200, frame: '8N1' };
  const sys = SYS([C3({ interfaces: [{ name: 'UART1', ...serial }] }), { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', ...serial }] }], [{ id: 'cable', kind: 'uart', a: 'c3.UART1', b: 'term.serial' }]);
  assert.deepEqual(checkSystem(sys, { files: ['c3/main.c'] }), []);
  const r = await prepareSystem(sys, { firmware: async () => hex });
  assert.ok(!r.error, r.error);
  r.sim.run(5 * MS);
  assert.equal(r.sim.nodes.get('c3').node.value('GPIO2'), 0);
  r.terminals.get('term').send([...Buffer.from('x')]);
  r.sim.run(10 * MS);
  const rep = systemReport(r);
  assert.deepEqual([rep.warnings, rep.errors, rep.terminals], [[], [], { term: 'ready\r\ny', 'c3.usb': '' }]);
  assert.equal(r.sim.nodes.get('c3').node.value('GPIO2'), 1);
});

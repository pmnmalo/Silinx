// The System example uart-zynq (#4687, part 4): a Zybo Z7's node, its PL's module (LD0-LD2 following SW0-SW2, LD3
// blinking from the 125 MHz clock) and its PS's program (the starter: hello on the USB serial port, LD4 blinking), its PS
// UART linked to a serial terminal. Its files as Silinx makes them (the XDC nodeConstraints', the program psStarter's);
// made with the MCP server, checked (no warning), simulated (no warning, the PS's program run: its hello on the terminal,
// #4689), its PL built by the Silinx toolchain with no warning (its ps/ C not
// HLS's), its PS program compiled (a stand-in arm-none-eabi-gcc) with no warning; the MCP's edit_circuit adds a PS UART on
// its bench (#6590: edit_system gone).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig, ROOT } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { withNodePins } from '../core/bench-constraints.js';
import { nodeConstraints } from '../core/bench-fpga-project.js';
import { psOfBoard, psStarter } from '../core/zynq-ps.js';
import { exampleFiles, exampleSystem } from './example-system.mjs';
import { benchLines } from './mcp-fidelity.js';

const EX = path.join(ROOT, 'examples/uart-zynq');
const BENCH = 'bench.circ.json';   // (its System its bench's, #6477)
const GCC = path.join(ROOT, 'test/fixtures/arm-gcc-stub/arm-none-eabi-gcc');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-uart-zynq-'); await writeConfig({ mode: 'silinx', paths: { 'arm-none-eabi-gcc': GCC } }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

// the design's signals at the bench's Zybo, said by check_drawing before its check's lines (#8070)
const SIG_ZYBO = 'Signals at zybo (Digilent Zybo Z7): clk at CLK (K17), led<0> at LED0 (M14), led<1> at LED1 (M15), led<2> at LED2 (G14), led<3> at LED3 (D18), sw<0> at SW0 (G15), sw<1> at SW1 (P15), sw<2> at SW2 (W13)';

test('#4687 uart-zynq\'s files as Silinx makes them: the node\'s XDC (nodeConstraints), its PS program (the starter)', () => {
  // (its Zybo's node, its pins its constraints file's)
  const n = withNodePins(exampleSystem('uart-zynq').system, exampleFiles('uart-zynq').texts).system.nodes[0];
  const ports = [{ name: 'clk', dir: 'in', width: 1, msb: null, lsb: null }, { name: 'sw', dir: 'in', width: 3, msb: 2, lsb: 0 }, { name: 'led', dir: 'out', width: 4, msb: 3, lsb: 0 }];
  assert.equal(fs.readFileSync(path.join(EX, 'zybo/leds.xdc'), 'utf8'), nodeConstraints(n, ports).text);
  assert.equal(fs.readFileSync(path.join(EX, 'zybo/ps/main.c'), 'utf8'), psStarter(psOfBoard('zybo-z7', '20'), 'Digilent Zybo Z7'));
});

test('#4687 uart-zynq made with the MCP server: checked (no warning), simulated (no warning, its PS\'s hello on the terminal), its PL built with no warning, its PS program compiled', async () => {
  const ex = await ok('list_examples', {});
  assert.equal(ex.text.split('\n').at(-6), 'uart-zynq: a multi-device example (the Digilent Zybo Z7 zybo and the terminal term on its bench), 1 file(s)');
  await ok('new_project_from_example', { name: 'uz', example: 'uart-zynq' });
  const c = await ok('check_drawing', { project: 'uz', file: BENCH });
  // (the bench a node, the link its cable)
  assert.deepEqual(benchLines(c.text), ['Bench uart_zynq: 2 devices, 1 cable',
    'node zybo: FPGA, module leds on zybo-z7-20, in VHDL; its PS\'s program zybo/ps/main.c: the Cortex-A9 at 666.7 MHz, UART1 on MIO 48 (TX) and 49 (RX), FCLK0 50 MHz',
    '  PS_UART1: UART 115200 baud 8N1, its PS\'s UART1: TX MIO 48, RX MIO 49, the board\'s USB serial port',
    'node term: Serial terminal', '  serial: UART 115200 baud 8N1', 'node bench: the bench, circuit bench.circ.json', 'link serial: UART zybo.PS_UART1 ↔ term.serial',
    'No wires: no link joins two resolved interfaces.', SIG_ZYBO, 'Process "Check Bench" of bench.circ.json completed successfully.']);
  const s = await ok('simulate', { project: 'uz', time_ns: 5e6 });
  // (its PS's program run, #4689: its hello on the terminal, 46 bytes at 115200 baud in 4 ms)
  assert.deepEqual([s.data.warnings, s.data.errors, s.data.terminals], [[], [], { term: 'Hello from the Cortex-A9 of Digilent Zybo Z7\r\n' }]);
  const b = await ok('run_process', { project: 'uz', process: 'bitstream', node: 'zybo' });
  assert.deepEqual([b.data.errors, b.data.warnings], [[], []]);
  // (the stand-in for arm-none-eabi-gcc is a script run by its #! line: not on Windows, as test/zynq-ps-compile-server.test.js's WIN)
  if (process.platform === 'win32') return;
  await P.updateProject('uz', (p) => ({ ...p, trusted: true }));
  const ps = await ok('run_process', { project: 'uz', process: 'ps', node: 'zybo' });
  assert.deepEqual([ps.data.errors, ps.data.warnings], [[], []]);
});

test('#4687 MCP: edit_circuit adds a Zynq node\'s PS UART (ps), its cable to a terminal in the same call; refused on another board', async () => {
  await ok('new_project_from_example', { name: 'ue', example: 'uart-zynq' });
  // (its Zybo's PS UART and its cable taken off, then given back: one call, the cable on the interface added before it)
  await ok('edit_circuit', { project: 'ue', path: BENCH, operations: [{ op: 'delete', id: 'serial' }, { op: 'interface', id: 'F1', remove: 'PS_UART1' }] });
  const e = await ok('edit_circuit', { project: 'ue', path: BENCH, operations: [{ op: 'interface', id: 'F1', add: { kind: 'uart', ps: true } }, { op: 'cable', a: 'zybo.PS_UART1', b: 'term.serial' }] });
  assert.deepEqual(e.text.split('\n'), ['F1 (node zybo): zybo.PS_UART1 added', 'c1: a cable from zybo.PS_UART1 to term.serial', 'Process "Check Circuit" of bench.circ.json completed successfully.']);
  const d = await ok('check_drawing', { project: 'ue', file: BENCH });
  assert.ok(d.text.split('\n').includes('  PS_UART1: UART 115200 baud 8N1, its PS\'s UART1: TX MIO 48, RX MIO 49, the board\'s USB serial port'), d.text);
  assert.deepEqual(benchLines(d.text).slice(-4), ['link c1: UART zybo.PS_UART1 ↔ term.serial', 'No wires: no link joins two resolved interfaces.', SIG_ZYBO, 'Process "Check Bench" of bench.circ.json completed successfully.']);
  const bad = await call('edit_circuit', { project: 'ue', path: BENCH, operations: [{ op: 'interface', id: 'T1', add: { kind: 'uart', ps: true } }] });
  assert.deepEqual([bad.isError, bad.text], [true, 'edit_circuit: operation 0 (interface): term: a PS UART is a Zynq board\'s FPGA node\'s (the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2, the Cora Z7) (nothing written)']);
});

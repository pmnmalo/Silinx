// The PYNQ-Z1 (#4692, core/boards-vivado.js): its pins against Digilent's PYNQ-Z1_C.xdc and Project X-Ray's database, its
// processing system the Arty Z7's (the same settings: test/zynq-ps7.test.js's reference is this board's own ps7_init), its
// OpenOCD cable openFPGALoader's plain FT2232H, the refusals that name the Zynq boards in Portuguese; the examples uart-zynq
// and regs-zynq moved to it with the MCP server: checked, simulated, their PL built, no warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { scratchEnv, writeConfig } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { rewrite } from './mcp-rewrite-helper.js';
import * as dev from '../server/devices.js';
import { BOARDS } from '../server/boards.js';
import { experimentalDevice, vivadoDevice, openFlowDevice } from '../packages/silinx-fpga/src/parts.js';
import { loadBitDbXc7 } from '../packages/silinx-fpga/src/node.js';
import { boardGenericValues } from '../core/board-generics.js';
import { psOfBoard, psStarter, zynqBoardsSaid } from '../core/zynq-ps.js';
import { psOpenocdScript } from '../core/zynq-ps-openocd.js';
import { psLoadPlan } from '../core/zynq-ps-load.js';
import { psFnProblems } from '../core/zynq-ps-map.js';
import { psElf } from '../core/zynq-ps-compile.js';
import { EXAMPLES, exampleUcf } from './examples-lib.mjs';
import { writeElf32 } from './fixtures/arm-gcc-stub/elf.mjs';

const Z1 = BOARDS.find((b) => b.id === 'pynq-z1'), pins = (name) => Z1.resources.find((r) => r.name === name).pins;
let tmp;
before(async () => { tmp = await scratchEnv('silinx-pynq-z1-'); await writeConfig({ mode: 'silinx' }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

test('#4692 the PYNQ-Z1: one device, the XC7Z020 of both flows; its pins PYNQ-Z1_C.xdc\'s, each once, an IOB of banks 34 and 35', () => {
  assert.equal(Z1.variants, undefined);
  assert.deepEqual(Z1.device, { family: 'zynq', part: 'xc7z020', package: 'clg400', speed: '-1' });
  assert.deepEqual([dev.validateDevice(Z1.device), experimentalDevice(Z1.device), vivadoDevice(Z1.device), openFlowDevice(Z1.device)], [[], true, true, true]);
  assert.deepEqual(Object.fromEntries(Z1.resources.map((r) => [r.name, r.pins.join(' ')])), {
    clk: 'H16', led: 'R14 P14 N16 M14', led4_rgb: 'N15 G17 L15', led5_rgb: 'M15 L14 G14', sw: 'M20 M19', btn: 'D19 D20 L20 L19',
    ja: 'Y18 Y19 Y16 Y17 U18 U19 W18 W19', jb: 'W14 Y14 T11 T10 V16 W16 V12 W13', ck_io: 'T14 U12 U13 V13 V15 T15 R16 U17 V17 V18 T16 R17 P18 N17' });
  assert.deepEqual([pins('clk'), Z1.resources[0].extra.period], [['H16'], '8 ns']);
  const all = Z1.resources.flatMap((r) => r.pins), db = loadBitDbXc7('xc7z020clg400-1');
  assert.equal(new Set(all).size, all.length);
  for (const p of all) assert.ok(db.pins[p] && ['34', '35'].includes(db.tileBank.get(db.pins[p][0])), p);
  assert.ok(Z1.resources.every((r) => r.verified && r.iostandard === 'LVCMOS33'));
  assert.deepEqual(boardGenericValues(dev.resolveBoard('pynq-z1')), { CLK_HZ: 125_000_000, BTN_LOW: false, SW_LOW: false, LED_LOW: false });
  assert.deepEqual([Z1.programmer.preferred, Z1.programmer.tools.openFPGALoader.board, Z1.programmer.tools.openFPGALoader.webusb], ['openFPGALoader', 'pynq_z1', 'ft2232']);
});

test('#4692 every example\'s constraints on it are the Arty Z7-20\'s: the same part, so the same builds (test/arty-z7-routed*.test.js, test/open-flow-arty-z7-server.test.js)', () => {
  const lines = (board, variant, name) => exampleUcf(name, { board, variant }).text.split('\n').filter((l) => l && !l.startsWith('#'));
  assert.deepEqual(Z1.device, dev.resolveBoard('arty-z7', { variant: '20' }).device);
  for (const name of EXAMPLES) {
    const z1 = lines('pynq-z1', undefined, name);
    assert.ok(z1.length > 0, name);
    assert.deepEqual(z1, lines('arty-z7', '20', name), name);
  }
});

test('#4692 its processing system the Arty Z7\'s; its OpenOCD script on the plain FT2232H\'s pins, the Arty Z7\'s on Digilent\'s', () => {
  // (but its DDR: no maker's figures were found for the PYNQ-Z1's, core/zynq-ps-ddr.js)
  const { ddr, ...artyPs } = psOfBoard('arty-z7');
  assert.ok(ddr);
  assert.deepEqual(psOfBoard('pynq-z1'), artyPs);
  const p = psLoadPlan({ elf: psElf(writeElf32([{ addr: 0, bytes: new Uint8Array(64) }], { entry: 0 })), ps: psOfBoard('pynq-z1') });
  const layout = (o) => psOpenocdScript(p, o).tcl.split('\n').find((l) => l.startsWith('ftdi layout_init'));
  // (openFPGALoader's ft2232: ADBUS 0x08 out 0x0b, ACBUS 0x08 out 0x0b)
  assert.deepEqual([layout({ cable: 'ft2232' }), layout({ cable: 'digilent' }), layout()], ['ftdi layout_init 0x0808 0x0b0b', 'ftdi layout_init 0x00e8 0x60eb', 'ftdi layout_init 0x00e8 0x60eb']);
});

test('#4692 its program\'s function in the PL (#9246): the board\'s processing system known by its description', () => {
  const n = { id: 'pynq', kind: 'fpga', module: 'm', board: 'pynq-z1', lang: 'vhdl', ps: 'pynq/ps/main.c', psFn: 'pynq/gcd.c' };
  assert.deepEqual(psFnProblems(n, ['pynq/gcd.c']), []);
  assert.deepEqual(psFnProblems({ ...n, board: 'basys2' }, ['pynq/gcd.c']).filter((l) => /processing system/.test(l)), ['pynq: the board basys2 has no processing system (its PL function pynq/gcd.c)']);
});

test('#4692 the Zynq boards said from their descriptions, in Portuguese too', async () => {
  assert.equal(zynqBoardsSaid(), 'the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2, the Cora Z7');
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
  const { t, lateDictionaries } = await import('../web/js/i18n.js');
  await lateDictionaries;
  assert.equal(t(`a PS program is a Zynq board's (${zynqBoardsSaid()}): this project's board is basys3`), 'um programa do PS é de uma placa Zynq (a Zybo Z7, a Arty Z7, a PYNQ-Z1, a PYNQ-Z2, a Cora Z7): a placa deste projeto é basys3');
  assert.equal(t(`term: a PS UART is a Zynq board's FPGA node's (${zynqBoardsSaid()})`), 'term: uma UART do PS é de um nó FPGA de uma placa Zynq (a Zybo Z7, a Arty Z7, a PYNQ-Z1, a PYNQ-Z2, a Cora Z7)');
});

// an example moved to the board (change_device), its program the board's (UART0; the example's is the Zybo's UART1)
const moved = async (project, example) => {
  await ok('new_project_from_example', { name: project, example });
  const r = await ok('change_device', { project, device: 'zybo', board: 'pynq-z1' });
  assert.match(r.text, /^zybo: its Digilent Zybo Z7 the Digilent PYNQ-Z1 now/);
};
const NODE = (module) => `node zybo: FPGA, module ${module} on pynq-z1, in VHDL; its PS's program zybo/ps/main.c: the Cortex-A9 at 650 MHz, UART0 on MIO 15 (TX) and 14 (RX), FCLK0 100 MHz`;
const LEDS = 'led<0> at LED0 (R14), led<1> at LED1 (P14), led<2> at LED2 (N16), led<3> at LED3 (M14)';
// (what the run's engines leave out, #5499: its PL's, its PS's)
const NOT_SIMULATED = ['zybo: not simulated: the gates\' and wires\' delays; clocks other than the main one.',
  'zybo_ps: not simulated: the ARM instructions, the caches and the DDR, interrupts, the UART\'s receiver, the PS\'s other peripherals (an access to one stops the run, said).'];

test('#4692 uart-zynq on the PYNQ-Z1: checked, simulated (its hello on the terminal), its PL built, no warning', { timeout: 600000 }, async () => {
  await moved('uz', 'uart-zynq');
  await rewrite(ok, { project: 'uz', path: 'zybo/ps/main.c', text: psStarter(psOfBoard('pynq-z1'), 'Digilent PYNQ-Z1') });
  const c = (await ok('check_drawing', { project: 'uz', file: 'bench.circ.json' })).text.split('\n');
  assert.equal(c[1], NODE('leds'));
  assert.equal(c[2], "  PS_UART1: UART 115200 baud 8N1, its PS's UART0: TX MIO 15, RX MIO 14, the board's USB serial port");
  // (its third switch, which the board lacks, on its Pmod JA)
  assert.deepEqual(c.slice(-4), [`Signals at zybo (Digilent PYNQ-Z1): clk at CLK (H16), ${LEDS}, sw<0> at SW0 (M20), sw<1> at SW1 (M19), sw<2> at JA1 (Y18)`, ...NOT_SIMULATED, 'Process "Check Bench" of bench.circ.json completed successfully.']);
  const s = await ok('simulate', { project: 'uz', time_ns: 5e6 });
  assert.deepEqual([s.data.warnings, s.data.errors, s.data.terminals], [[], [], { term: 'Hello from the Cortex-A9 of Digilent PYNQ-Z1\r\n' }]);
  const b = await ok('run_process', { project: 'uz', process: 'bitstream', node: 'zybo' });
  assert.deepEqual([b.data.errors, b.data.warnings], [[], []]);
});

test('#4692 regs-zynq on the PYNQ-Z1: checked, simulated (its program driving the PL\'s counter), its PL built as counter_zynq, no warning', { timeout: 600000 }, async () => {
  await moved('rz', 'regs-zynq');
  // (its constraints the LEDs' alone, as the example's: its other ports are the registers')
  await rewrite(ok, { project: 'rz', path: 'zybo/counter.xdc', text: ['R14', 'P14', 'N16', 'M14'].map((p, i) => `set_property -dict { PACKAGE_PIN ${p} IOSTANDARD LVCMOS33 } [get_ports {led[${i}]}]\n`).join('') });
  const text = fs.readFileSync(new URL('../examples/regs-zynq/zybo/ps/main.c', import.meta.url), 'utf8');
  const c = text.replace(/0xE0001/g, '0xE0000').replaceAll('Zybo Z7', 'PYNQ-Z1').replace('CNT_PERIOD = 12500000u;', 'CNT_PERIOD = 10u;').replace('i < 20000000u', 'i < 200u');
  await rewrite(ok, { project: 'rz', path: 'zybo/ps/main.c', text: c });
  const d = (await ok('check_drawing', { project: 'rz', file: 'bench.circ.json' })).text.split('\n');
  assert.equal(d[1], `${NODE('counter')}; its PL built as counter_zynq: the PS7, its M_AXI_GP0 on the registers of zybo/cnt_regs.regs.json, and counter`);
  assert.deepEqual(d.slice(-4), [`Signals at zybo (Digilent PYNQ-Z1): ${LEDS}`, ...NOT_SIMULATED, 'Process "Check Bench" of bench.circ.json completed successfully.']);
  const s = await ok('simulate', { project: 'rz', time_ns: 12e6 });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  const lines = s.data.terminals.term.split('\r\n'), counts = lines.filter((l) => /^count: \d+$/.test(l)).map((l) => Number(l.slice(7)));
  assert.equal(lines[0], 'The PL\'s counter, driven by the Cortex-A9 of Digilent PYNQ-Z1');
  assert.ok(counts.length >= 3 && counts.every((n, i) => !i || n > counts[i - 1]), lines.join(' | '));
  const b = await ok('run_process', { project: 'rz', process: 'bitstream', node: 'zybo' });
  assert.deepEqual([b.data.errors, b.data.warnings], [[], []]);
  assert.ok(b.text.includes("zybo: its PL's top counter_zynq (zybo/counter_zynq.vhd), written by Silinx"), b.text);
});

// The PYNQ-Z2 (#4692, core/boards-vivado.js): its pins against PYNQ's base.xdc and TUL's reference manual (the clock, the
// Raspberry Pi header's table 22) and Project X-Ray's database, its processing system and its cable the PYNQ-Z1's; every
// example's constraints the Arty Z7-20's, so the same builds; uart-zynq moved to it with the MCP server: checked,
// simulated, its PL built, no warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv, writeConfig } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { rewrite } from './mcp-rewrite-helper.js';
import * as dev from '../server/devices.js';
import { BOARDS } from '../server/boards.js';
import { loadBitDbXc7 } from '../packages/silinx-fpga/src/node.js';
import { boardGenericValues } from '../core/board-generics.js';
import { psOfBoard, psStarter } from '../core/zynq-ps.js';
import { psFnProblems } from '../core/zynq-ps-map.js';
import { BOARD_IO } from '../core/board-io-table.js';
import { EXAMPLES, exampleUcf } from './examples-lib.mjs';

const Z2 = BOARDS.find((b) => b.id === 'pynq-z2'), Z1 = BOARDS.find((b) => b.id === 'pynq-z1');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-pynq-z2-'); await writeConfig({ mode: 'silinx' }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

// TUL's table 22: the Raspberry Pi header's pins, the Zynq's pin of each (the power and ground pins left out)
const RPI = { 3: 'W18', 5: 'W19', 7: 'Y18', 11: 'U7', 13: 'V7', 15: 'U8', 19: 'V8', 21: 'V10', 23: 'W10', 27: 'Y16', 29: 'Y19', 31: 'U18', 33: 'W8', 35: 'Y8', 37: 'W9',
  8: 'V6', 10: 'Y6', 12: 'C20', 16: 'W6', 18: 'Y7', 22: 'F20', 24: 'F19', 26: 'U19', 28: 'Y17', 32: 'B20', 36: 'B19', 38: 'A20', 40: 'Y9' };

test('#4692 the PYNQ-Z2: the PYNQ-Z1\'s parts on the same pins, and the Raspberry Pi header\'s: table 22\'s, PMODA\'s eight aside; each once, an IOB of a 3.3 V bank', () => {
  assert.deepEqual([Z2.name, Z2.vendor, Z2.variants, Z2.device], ['TUL PYNQ-Z2', 'TUL', undefined, { family: 'zynq', part: 'xc7z020', package: 'clg400', speed: '-1' }]);
  assert.deepEqual(dev.validateDevice(Z2.device), []);
  assert.deepEqual(Z2.resources.slice(0, -1), Z1.resources);
  const rpi = Z2.resources.at(-1), ja = Z2.resources.find((r) => r.name === 'ja').pins;
  assert.deepEqual([rpi.name, rpi.pins.length], ['rpi_gpio', 20]);
  assert.deepEqual([...rpi.pins, ...ja].sort(), Object.values(RPI).sort());
  const all = Z2.resources.flatMap((r) => r.pins), db = loadBitDbXc7('xc7z020clg400-1');
  assert.equal(new Set(all).size, all.length);
  // (the Raspberry Pi header's in bank 13 too, which the XC7Z010 has not)
  for (const p of all) assert.ok(db.pins[p] && ['13', '34', '35'].includes(db.tileBank.get(db.pins[p][0])), p);
  assert.deepEqual([Z2.programmer.tools.openFPGALoader.board, Z2.programmer.tools.openFPGALoader.webusb], ['pynq_z2', 'ft2232']);
  assert.ok(!/Z1/.test(JSON.stringify(Z2)), 'nothing of the PYNQ-Z1 said of it');
});

test('#4692 all that enters a build is the Arty Z7-20\'s: the part, every example\'s constraints (their clock too), the generics, the processing system', () => {
  const arty = dev.resolveBoard('arty-z7', { variant: '20' });
  assert.deepEqual(Z2.device, arty.device);
  assert.deepEqual(boardGenericValues(dev.resolveBoard('pynq-z2')), boardGenericValues(arty));
  // (its DDR's delays its own: TUL's board file)
  const arty7 = psOfBoard('arty-z7');
  assert.deepEqual(psOfBoard('pynq-z2'), { ...arty7, ddr: { ...arty7.ddr, delayNs: [0.279, 0.26], dqsToClkNs: [-0.051, -0.006] } });
  assert.match(Z2.deviceNotes, /in the on-chip memory or the DDR, over JTAG; no boot image, no PYNQ Linux/);
  const lines = (board, variant, name) => exampleUcf(name, { board, variant }).text.split('\n').filter((l) => l && !l.startsWith('#'));
  for (const name of EXAMPLES) assert.deepEqual(lines('pynq-z2', undefined, name), lines('arty-z7', '20', name), name);
});

test('#4692 its program\'s function in the PL (#9246): the board\'s processing system known by its description', () => {
  const n = { id: 'pynq', kind: 'fpga', module: 'm', board: 'pynq-z2', lang: 'vhdl', ps: 'pynq/ps/main.c', psFn: 'pynq/gcd.c' };
  assert.deepEqual(psFnProblems(n, ['pynq/gcd.c']), []);
});

test('#4692 its Show inside: a point for each of its I/O, the Raspberry Pi header\'s too', () => {
  // (the table's code: a resource's name, then four characters a point, core/board-io-pins.js)
  const n = Object.fromEntries(BOARD_IO['pynq-z2'].split(' ').map((r) => { const [name, code] = r.split(':'); return [name, code.length / 4]; }));
  for (const r of Z2.resources.filter((x) => !/^j[ab]$/.test(x.name))) assert.equal(n[r.name], r.pins.length, r.name);
});

test('#4692 uart-zynq on the PYNQ-Z2: checked, simulated (its hello on the terminal), its PL built, no warning', { timeout: 600000 }, async () => {
  await ok('new_project_from_example', { name: 'uz', example: 'uart-zynq' });
  await ok('change_device', { project: 'uz', device: 'zybo', board: 'pynq-z2' });
  await rewrite(ok, { project: 'uz', path: 'zybo/ps/main.c', text: psStarter(psOfBoard('pynq-z2'), 'TUL PYNQ-Z2') });
  const c = (await ok('check_drawing', { project: 'uz', file: 'bench.circ.json' })).text.split('\n');
  assert.equal(c[1], 'node zybo: FPGA, module leds on pynq-z2, in VHDL; its PS\'s program zybo/ps/main.c: the Cortex-A9 at 650 MHz, UART0 on MIO 15 (TX) and 14 (RX), FCLK0 100 MHz');
  assert.equal(c.at(-1), 'Process "Check Bench" of bench.circ.json completed successfully.');
  const s = await ok('simulate', { project: 'uz', time_ns: 5e6 });
  assert.deepEqual([s.data.warnings, s.data.errors, s.data.terminals], [[], [], { term: 'Hello from the Cortex-A9 of TUL PYNQ-Z2\r\n' }]);
  const b = await ok('run_process', { project: 'uz', process: 'bitstream', node: 'zybo' });
  assert.deepEqual([b.data.errors, b.data.warnings], [[], []]);
});

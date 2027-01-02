// What the simulation of a bench's devices leaves out, said by the MCP server (#5499, #2674: as the console says it and
// Part Info shows it): check_drawing of the bench, simulate and try_it, one line an engine, the devices that share it
// together, its texts in their data (notSimulated); part_info, every note of every engine a device runs on.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { AVR_FIDELITY } from '../core/bench-sim-avr.js';
import { RP2040_FIDELITY, CIRCUITPYTHON_FIDELITY } from '../core/bench-sim-rp2040.js';
import { ESP32_FIDELITY } from '../core/bench-sim-esp32.js';
import { ESP32_QEMU_FIDELITY } from '../core/bench-realtime.js';
import { ESP32C3_FIDELITY } from '../core/bench-sim-esp32c3.js';
import { RP2040_C_FIDELITY } from '../core/bench-sim-rp2040-c.js';
import { PS_BOARD_FIDELITY } from '../core/bench-kinds.js';
import { PS_ARM_FIDELITY } from '../core/bench-sim-zynq-arm.js';
import { intelHex, echoProgram } from './avr-asm.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-fidelity-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function ok(name, args) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text, data: r.structuredContent };
}
const BENCH = 'bench.circ.json';
const LINE = 'uno, uno2: not simulated: SPI and TWI as a peripheral (master only); the rest of the board\'s bootloader (its registers, its stack, its uploads); the analog comparator; timer 2\'s own crystal.';
const said = (r) => r.text.split('\n').filter((l) => l.includes(': not simulated: '));

test('#5499 check_drawing, simulate and try_it of a bench say what its devices do not simulate: one line for two Arduinos, none for the terminal', async () => {
  await ok('new_project', { name: 'f', start: 'multi' });
  for (const d of ['uno', 'uno2']) await ok('write_file', { project: 'f', path: `${d}/echo.hex`, text: intelHex(echoProgram()) });
  await ok('edit_circuit', { project: 'f', path: BENCH, operations: [
    { op: 'add', type: 'arduino-uno', at: [0, 0], label: 'uno' }, { op: 'add', type: 'arduino-uno', at: [0, 60], label: 'uno2' },
    { op: 'set', id: 'A1', firmware: 'uno/echo.hex' }, { op: 'set', id: 'A2', firmware: 'uno2/echo.hex' },
    { op: 'add', type: 'terminal', at: [100, 0], label: 'pc' }, { op: 'cable', id: 'usb', a: 'uno.Serial', b: 'pc.serial' }] });
  const NOT = [{ ids: ['uno', 'uno2'], omits: AVR_FIDELITY.filter((n) => n.kind === 'omits').map((n) => n.text) }];
  const c = await ok('check_drawing', { project: 'f', file: BENCH });
  assert.deepEqual([said(c), c.data.notSimulated], [[LINE], NOT]);
  const s = await ok('simulate', { project: 'f', top: BENCH, time_ns: 5e6 });
  assert.deepEqual([said(s), s.data.notSimulated, s.data.warnings], [[LINE], NOT, []]);
  const t = await ok('try_it', { project: 'f', bench: true, time_ns: 5e6 });
  assert.deepEqual([said(t), t.data.notSimulated], [[LINE], NOT]);
});

test('#5499 part_info: a device\'s simulation notes whole, an engine at a time; none for a part that is no device', async () => {
  const uno = await ok('part_info', { type: 'arduino-uno' });
  assert.deepEqual(uno.data.simulation, [{ name: null, notes: AVR_FIDELITY }]);
  const lines = uno.text.split('\n'), at = lines.indexOf('Simulation (what Silinx models of it, and what it does not):');
  assert.deepEqual(lines.slice(at + 1, at + 4), AVR_FIDELITY.map((n) => `  ${{ models: 'Modelled', approximates: 'Approximate', omits: 'Not simulated' }[n.kind]}: ${n.text}`));
  const pico = await ok('part_info', { type: 'pico' });
  assert.deepEqual(pico.data.simulation, [{ name: 'MicroPython', notes: RP2040_FIDELITY }, { name: 'CircuitPython', notes: CIRCUITPYTHON_FIDELITY }, { name: 'C', notes: RP2040_C_FIDELITY }]);
  assert.ok(pico.text.split('\n').includes('  CircuitPython:'));
  // (#9232: an ESP32-C3's C too; the ESP32's MicroPython alone, unnamed)
  const c3 = await ok('part_info', { type: 'esp32-c3-devkitm' });
  assert.deepEqual(c3.data.simulation, [{ name: 'MicroPython', notes: ESP32_FIDELITY }, { name: 'C', notes: ESP32C3_FIDELITY }, { name: 'Its real firmware, in QEMU', notes: ESP32_QEMU_FIDELITY }]);
  assert.ok(c3.text.split('\n').includes('  C:'));
  assert.deepEqual((await ok('part_info', { type: 'esp32-s3-devkitc' })).data.simulation, [{ name: null, notes: ESP32_FIDELITY }]);
  const zybo = (await ok('part_info', { type: 'fpga-zybo-z7' })).data.simulation;
  assert.deepEqual(zybo.map((f) => f.name), ['Compiled engine', 'Event-driven engine', 'Its processing system (PS)', 'Its processing system (PS), its program compiled', 'The board']);
  assert.deepEqual(zybo[3].notes, PS_ARM_FIDELITY); // (the ARM engine's, #4690)
  // (the PYNQ-Z1's own parts, #4692)
  const pynq = await ok('part_info', { type: 'fpga-pynq-z1' });
  assert.deepEqual(pynq.data.simulation.at(-1), { name: 'The board', notes: PS_BOARD_FIDELITY['pynq-z1'] });
  assert.ok(pynq.text.split('\n').includes('    Not simulated: its HDMI ports, its microphone, its audio output, its analog inputs, Ethernet, USB host, the microSD card, the DDR memory and the QSPI flash'), pynq.text);
  // (the PYNQ-Z2's)
  const z2 = await ok('part_info', { type: 'fpga-pynq-z2' });
  assert.deepEqual(z2.data.simulation.at(-1), { name: 'The board', notes: PS_BOARD_FIDELITY['pynq-z2'] });
  assert.ok(z2.text.split('\n').includes('    Not simulated: its HDMI ports, its audio codec, its analog inputs, Ethernet, USB host, the microSD card, the DDR memory and the QSPI flash'), z2.text);
  // (the Cora Z7's: no plain LEDs, no switches, no HDMI, no QSPI flash)
  const cora = await ok('part_info', { type: 'fpga-cora-z7' });
  assert.deepEqual(cora.data.simulation.at(-1), { name: 'The board', notes: PS_BOARD_FIDELITY['cora-z7'] });
  assert.ok(cora.text.split('\n').includes('    Not simulated: its unloaded header J1, its analog inputs, Ethernet, USB host, the microSD card and the DDR memory'), cora.text);
  // (an ESP32 DevKitC's: its MicroPython here, its real firmware in QEMU, #9773)
  assert.deepEqual((await ok('part_info', { type: 'esp32-devkitc' })).data.simulation, [{ name: 'MicroPython', notes: ESP32_FIDELITY }, { name: 'Its real firmware, in QEMU', notes: ESP32_QEMU_FIDELITY }]);
  const gate = await ok('part_info', { type: '7400' });
  assert.deepEqual([gate.data.simulation, gate.text.includes('Simulation')], [undefined, false]);
});

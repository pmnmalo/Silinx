// A project's assemblies (#6314, the assembly model's phase 1, roadmap #6313; core/project-assembly.js): a circuit
// whose circuit holds boards is an assembly, its devices the nodes those boards name. Checked on every example against
// core/bench-circuit.js's own reading of a circuit's boards (circuitNodePins), and on its edge cases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { projectAssemblies } from '../core/project-assembly.js';
import { projectDeviceInfo } from '../core/project-device-info.js';
import { circuitNodePins } from '../core/bench-circuit.js';
import { normalizeCircuit } from '../core/circuit.js';
import { readBenchModel } from '../core/bench-doc.js';
import { BOARD_PARTS } from '../core/circuit-boards.js';
import { withBenchDevices } from '../core/bench-shape.js';

const examples = fs.readdirSync(new URL('../examples/', import.meta.url));
const example = name => {
  const dir = new URL(`../examples/${name}/`, import.meta.url);
  const pj = JSON.parse(fs.readFileSync(new URL('silinx.json', dir), 'utf8'));
  // (a project's paths with /, as its file tree gives them: readdirSync's are the system's, \ on Windows, #6447)
  const files = fs.readdirSync(dir, { recursive: true }).map(f => String(f).split(path.sep).join('/')).filter(f => fs.statSync(new URL(f, dir)).isFile());
  const texts = Object.fromEntries(files.filter(f => /\.(sys|circ)\.json$/.test(f)).map(f => [f, fs.readFileSync(new URL(f, dir), 'utf8')]));
  // (read with its bench, as the project is opened, #7925: what its bench holds, no type of project read)
  return { pj: withBenchDevices(pj, texts['bench.circ.json'] ?? texts['bench/bench.circ.json']), files, texts };
};

test('#6447 the examples\' paths as a project\'s file tree gives them: with /, never \\ (Windows)', () => {
  const { files, texts } = example('uart-avr');
  assert.ok(files.includes('bench/bench.circ.json') && 'bench/bench.circ.json' in texts, files.join(', '));
  assert.deepEqual(files.filter(f => f.includes('\\')), []);
});

test('#6477 #8555 a single device project\'s bench holding its board alone is its assembly (the project\'s top; before #8555, none till Add Bench); with a part more, too', () => {
  const nodes = [{ id: 'pico', kind: 'mcu', board: 'pico', files: [] }, { id: 'bench', kind: 'circuit', board: null, files: ['bench.circ.json'] }];
  const bench = (parts, wires = []) => ({ 'bench.circ.json': JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts, wires }) });
  const alone = bench([{ id: 'P1', type: 'pico', x: 0, y: 0, label: 'pico' }]);
  assert.deepEqual(projectAssemblies(nodes, alone, { board: 'pico' }), [{ node: 'bench', circuit: 'bench.circ.json', devices: ['pico'] }]);
  assert.deepEqual(projectAssemblies(nodes, alone), [{ node: 'bench', circuit: 'bench.circ.json', devices: ['pico'] }]);   // (a System's: its bench)
  const more = bench([{ id: 'P1', type: 'pico', x: 0, y: 0, label: 'pico' }, { id: 'D1', type: 'led', x: 9, y: 0 }]);
  assert.deepEqual(projectAssemblies(nodes, more, { board: 'pico' }), [{ node: 'bench', circuit: 'bench.circ.json', devices: ['pico'] }]);
});

test('#6314 every example: its assemblies, each circuit node\'s boards as core/bench-circuit.js reads them', () => {
  const seen = {};
  for (const name of examples) {
    const { pj, files, texts } = example(name);
    const { nodes, system } = projectDeviceInfo(pj, { files, texts });
    const got = projectAssemblies(nodes, texts);
    if (got.length) seen[name] = got;
    // (the reference: the System's check's boards of each circuit node, in the circuit's order)
    const sys = system ? readBenchModel(texts[system], { path: system }).system : null;   // (a bench's or a shield's, #6477)
    const want = (sys?.nodes ?? []).filter(n => n.kind === 'circuit').map(n => ({ node: n.id, circuit: n.circuit,
      devices: [...new Set(circuitNodePins(sys, n, normalizeCircuit(JSON.parse(texts[n.circuit]))).boards.map(b => b.node))] })).filter(a => a.devices.length);
    assert.deepEqual(got, want, name);
  }
  // (every processor board's shield; the Explorer 16/32's its bench; adc-pmod's FPGA alone on its bench a single device's, #7925: none)
  const shield = id => [{ node: 'bench', circuit: 'bench/bench.circ.json', devices: [id] }];
  const boards = { arduino: 'uno', esp32: 'esp32', esp32s3: 'esp32s3', esp32c3: 'esp32c3', devkitv1: 'devkitv1', xiaoc3: 'xiaoc3', xiaos3: 'xiaos3', supermini: 'supermini', nanoesp32: 'nanoesp32', d1mini: 'd1mini', nodemcu: 'nodemcu', nano33ble: 'nano33ble', pico: 'pico', microbit: 'microbit', nucleo: 'nucleo', nucleof446: 'nucleof446', bluepill: 'bluepill', blackpill: 'blackpill', g2et: 'g2et', fr2433: 'fr2433', picdem2plus: 'pic16', picdem4: 'picdem4', unor4: 'unor4', unor4wifi: 'unor4wifi' };   // (the PICDEMs', #10325; the S3's and the C3's, #6645; the XIAOs' and the ESP8266 boards', #10123; the micro:bit's, #6646; the STM32 boards', #6647; the MSP430 LaunchPads', #6648)
  const expected = {};
  // (the examples linked by protocol, on their bench, #6328: the microcontroller, then the FPGA)
  for (const [name, mcu] of [['uart-avr', 'uno'], ['spi-avr', 'uno'], ['i2c-avr', 'uno'], ['regs-avr', 'uno'], ['uart-fpga-esp32', 'esp'], ['uart-fpga-microbit', 'microbit'], ['uart-fpga-pic24', 'pic'], ['uart-fpga-pico', 'pico']]) expected[name] = [{ node: 'bench', circuit: 'bench/bench.circ.json', devices: [mcu, 'fpga'] }];
  // (the Zynq examples: the Zybo on its bench, #6477)
  for (const name of ['regs-zynq', 'irq-zynq', 'uart-zynq', 'crc-zynq']) expected[name] = [{ node: 'bench', circuit: 'bench/bench.circ.json', devices: ['zybo'] }];
  expected['uart-two-fpga'] = [{ node: 'bench', circuit: 'bench/bench.circ.json', devices: ['sender', 'receiver'] }];   // (#7431)
  // (the Explorer 16/32's examples: no shield, the board alone on its bench, #6477)
  for (const name of examples) { const m = /^(blinky|clock|lock|stopwatch|traffic)-(pic24|dspic33|pic32)$/.exec(name); if (m) expected[name] = [{ node: 'bench', circuit: 'bench/bench.circ.json', devices: [{ pic24: 'pic', dspic33: 'dspic', pic32: 'pic32' }[m[2]]] }]; }   // (the dsPIC33's too, #11044, and the PIC32's, #11103)
  for (const name of examples) { const m = /^(blinky|clock|lock|stopwatch|traffic|uart)-(arduino|esp32|esp32s3|esp32c3|devkitv1|xiaoc3|xiaos3|supermini|nanoesp32|d1mini|nodemcu|nano33ble|pico|microbit|nucleo|nucleof446|bluepill|blackpill|g2et|fr2433|picdem2plus|picdem4|unor4|unor4wifi)$/.exec(name); if (m && fs.existsSync(new URL(`../examples/${name}/bench`, import.meta.url))) expected[name] = shield(boards[m[2]]); }
  assert.deepEqual(seen, expected);
  assert.ok(Object.keys(expected).length >= 15, 'the shields\' examples found');
});

const circuit = parts => JSON.stringify({ format: 'silinx-circuit', parts, wires: [] });
const nodes = [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', files: ['uno/a.hex'] }, { id: 'fpga', kind: 'fpga', board: 'basys2', files: [] }, { id: 'term', kind: 'terminal', files: [] },
  { id: 'a', kind: 'circuit', files: ['a/a.circ.json'] }, { id: 'b', kind: 'circuit', files: ['b/b.circ.json'] }];

test('#6314 a board names its node by its label, else its id; a part that is no board, a board naming no device or a node on another board, none', () => {
  const texts = { 'a/a.circ.json': circuit([{ id: 'U1', type: 'arduino-uno', label: 'uno' }, { id: 'fpga', type: 'fpga-basys2' }, { id: 'L1', type: 'led', label: 'uno' },
    { id: 'term', type: 'arduino-nano' }, { id: 'X', type: 'arduino-nano', label: 'nobody' }, { id: 'U2', type: 'arduino-uno', label: 'uno' }, { id: 'N', type: 'arduino-nano', label: 'fpga' }]) };
  assert.deepEqual(projectAssemblies(nodes, texts), [{ node: 'a', circuit: 'a/a.circ.json', devices: ['uno', 'fpga'] }]);
});

test('#6314 a device in two circuits: the first\'s; a circuit with no board, unreadable or missing: no assembly', () => {
  const texts = { 'a/a.circ.json': circuit([{ id: 'U1', type: 'arduino-uno', label: 'uno' }]), 'b/b.circ.json': circuit([{ id: 'U1', type: 'arduino-uno', label: 'uno' }, { id: 'B', type: 'fpga-basys2', label: 'fpga' }]) };
  assert.deepEqual(projectAssemblies(nodes, texts), [{ node: 'a', circuit: 'a/a.circ.json', devices: ['uno'] }, { node: 'b', circuit: 'b/b.circ.json', devices: ['fpga'] }]);
  assert.deepEqual(projectAssemblies(nodes, { 'a/a.circ.json': circuit([{ id: 'L1', type: 'led' }]), 'b/b.circ.json': '{ not json' }), []);
  assert.deepEqual(projectAssemblies(nodes, {}), []);
  assert.deepEqual(projectAssemblies(nodes, { 'a/a.circ.json': '{"parts":"none"}', 'b/b.circ.json': 'null' }), []);
  assert.deepEqual(projectAssemblies(), []);
});

test('#6314 every board part of the circuits (core/circuit-boards.js) names a node on its board', () => {
  for (const d of BOARD_PARTS) {
    const ns = [{ id: 'dev', kind: 'mcu', board: d.board, files: [] }, { id: 'c', kind: 'circuit', files: ['c/c.circ.json'] }];
    assert.deepEqual(projectAssemblies(ns, { 'c/c.circ.json': circuit([{ id: 'B1', type: d.type, label: 'dev' }]) }), [{ node: 'c', circuit: 'c/c.circ.json', devices: ['dev'] }], d.type);
    // (a node on another board: not this part's)
    assert.deepEqual(projectAssemblies([{ ...ns[0], board: 'none' }, ns[1]], { 'c/c.circ.json': circuit([{ id: 'B1', type: d.type, label: 'dev' }]) }), [], d.type);
  }
  assert.ok(BOARD_PARTS.length >= 8);
});

test('#7547 a multi-device project\'s bench at its root holding no board yet: its assembly still (the Design pane\'s top); elsewhere, or a single device\'s, none', () => {
  const bench = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [], wires: [] });
  const nodes = [{ id: 'bench', kind: 'circuit', files: ['bench.circ.json'] }];
  assert.deepEqual(projectAssemblies(nodes, { 'bench.circ.json': bench }), [{ node: 'bench', circuit: 'bench.circ.json', devices: [] }]);
  // (a circuit elsewhere with no board, a processor board's single device bench: no assembly, as before)
  assert.deepEqual(projectAssemblies([{ id: 'leds', kind: 'circuit', files: ['leds/leds.circ.json'] }], { 'leds/leds.circ.json': bench }), []);
  assert.deepEqual(projectAssemblies(nodes, { 'bench.circ.json': bench }, { board: 'arduino-uno' }), []);
  // (unreadable: none)
  assert.deepEqual(projectAssemblies(nodes, { 'bench.circ.json': '{' }), []);
  assert.deepEqual(projectAssemblies(nodes, { 'bench.circ.json': 'null' }), []);
});

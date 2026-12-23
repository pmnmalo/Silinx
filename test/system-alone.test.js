// The nodes of a System that run (#5581, core/bench-alone.js): the System cut to them, each link to a node that does not
// run with its open end replaced (a UART's by a terminal, the others left open) and said, a circuit whose boards do not all
// run left out; the Emulation Properties' nodes in silinx.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RUN_KINDS, runnableNodes, runRefusal, runningSystem, emulateNodesOf, withEmulateNodes, runName, simulateSettingsOf, withSimulateSettings, runTimeRefusal, SIMULATE_MS, SIMULATE_MS_MAX, SEED_MAX, plusargList } from '../core/bench-alone.js';
import { readBenchModel } from '../core/bench-doc.js';
import { normalizeCircuit } from '../core/circuit.js';
import { checkSystem } from '../core/bench-check.js';
import { ROOT } from './examples-lib.mjs';
import { exampleSystemText } from './example-system.mjs';

// (its System document as it was, #6477: its bench node the System's bench, as the document marked it, #6328)
const uartAvr = () => {
  const doc = JSON.parse(exampleSystemText('uart-avr'));
  for (const n of doc.nodes) if (n.circuit === 'bench.circ.json') n.bench = true;
  return readBenchModel(JSON.stringify(doc)).system;
};
// (its bench, its UART a cable of it, #6328: the circuits a run is given)
const BENCH = { circuits: { 'bench.circ.json': normalizeCircuit(JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/uart-avr/bench/bench.circ.json'), 'utf8'))) } };

// a System of every kind of link: an FPGA, a Uno, a terminal on the Uno, a circuit between the Uno and the FPGA
const mixed = () => ({
  format: 'silinx-system', version: 2, name: 'mix',
  nodes: [
    { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/a.hex', lang: 'c', interfaces: [
      { name: 'Serial', kind: 'uart', baud: 115200, frame: '8E1' }, { name: 'outs', kind: 'gpio', pins: ['D2', 'D3'], dir: 'out' },
      { name: 'ins', kind: 'gpio', pins: ['D4'], dir: 'in' }, { name: 'SPI', kind: 'spi' }, { name: 'Wire', kind: 'i2c' }], x: 0, y: 0 },
    { id: 'fpga', kind: 'fpga', module: 'top', board: 'basys2', variant: '250', pins: {}, lang: 'vhdl', interfaces: [
      { name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 115200, frame: '8E1' }, { name: 'btns', kind: 'gpio', pins: ['b<0>', 'b<1>'], dir: 'in' },
      { name: 'led', kind: 'gpio', pins: ['l'], dir: 'out' }, { name: 'spi', kind: 'spi', sck: 'sck', mosi: 'mosi', miso: 'miso', ss: 'ss' },
      { name: 'i2c', kind: 'i2c', scl: 'scl', sda: 'sda' }], x: 0, y: 0 },
    { id: 'term', kind: 'terminal', interfaces: [{ name: 'uart', kind: 'uart', baud: 115200, frame: '8E1' }], x: 0, y: 0 },
    { id: 'board', kind: 'circuit', circuit: 'board/board.circ.json', interfaces: [], x: 0, y: 0 },
  ],
  links: [
    { id: 'ser', kind: 'uart', a: 'uno.Serial', b: 'fpga.uart' },
    { id: 'g1', kind: 'gpio', a: 'uno.outs', b: 'fpga.btns' },
    { id: 'g2', kind: 'gpio', a: 'fpga.led', b: 'uno.ins' },
    { id: 'bus', kind: 'spi', a: 'uno.SPI', b: 'fpga.spi' },
    { id: 'i2', kind: 'i2c', a: 'uno.Wire', b: 'fpga.i2c' },
  ],
});
const circuits = { 'board/board.circ.json': { parts: [{ id: 'A1', type: 'arduino-uno', label: 'uno' }, { id: 'R1', type: 'resistor' }], wires: [] } };

test('#5581 the nodes that are ticked to run: the FPGAs, the microcontrollers, the circuits and the designs, not the terminals', () => {
  assert.deepEqual(RUN_KINDS, ['fpga', 'mcu', 'circuit', 'design']);
  assert.deepEqual(runnableNodes(mixed()), ['uno', 'fpga', 'board']);
  assert.deepEqual(runnableNodes(uartAvr()), ['uno', 'fpga']);
  assert.deepEqual(runnableNodes(null), []);
});

test('#5581 every node (null): the System as it is, no warning', () => {
  const sys = uartAvr();
  const r = runningSystem(sys, null);
  assert.equal(r.system, sys);
  assert.deepEqual(r.warnings, []);
});

test('#5581 uart-avr\'s FPGA alone: its UART\'s far end the terminal serial, at the link\'s baud and frame, said; the System checks clean', () => {
  const sys = uartAvr();
  const r = runningSystem(sys, ['fpga'], BENCH);
  assert.deepEqual(r.warnings, ['link serial: uno is not run, its end fpga.uart is the terminal serial here (9600 baud, 8N1)']);
  assert.deepEqual(r.system.nodes.map(n => [n.id, n.kind]), [['fpga', 'fpga'], ['serial', 'terminal']]);
  assert.deepEqual(r.system.nodes[1].interfaces, [{ name: 'uart', kind: 'uart', baud: 9600, frame: '8N1' }]);
  assert.deepEqual(r.system.links, [{ id: 'serial', kind: 'uart', a: 'fpga.uart', b: 'serial.uart', shifter: true }]);
  // (the cut System is a System its check takes: no error, no warning (the 5 V one was the Uno's))
  const modules = { uart: ['clk', 'rx', 'btn', 'tx', 'led', 'seg', 'dp', 'an'].map(name => ({ name, dir: ['clk', 'rx', 'btn'].includes(name) ? 'in' : 'out', width: { btn: 1, led: 8, seg: 7, an: 4 }[name] ?? 1 })) };
  const constraints = { 'fpga/uart.ucf': fs.readFileSync(path.join(ROOT, 'examples/uart-avr/fpga/uart.ucf'), 'utf8') };   // (its pins, #5581)
  assert.deepEqual(checkSystem(r.system, { modules, files: ['fpga/uart.vhd'], constraints }).map(d => `${d.severity}: ${d.message}`), []);
  // (the document's own System unchanged: its bench too, #6328)
  assert.deepEqual(sys.nodes.map(n => n.id), ['uno', 'fpga', 'bench']);
});

test('#5581 uart-avr\'s Uno alone: the terminal on its Serial', () => {
  const r = runningSystem(uartAvr(), ['uno'], BENCH);
  assert.deepEqual(r.warnings, ['link serial: fpga is not run, its end uno.Serial is the terminal serial here (9600 baud, 8N1)']);
  assert.deepEqual(r.system.links, [{ id: 'serial', kind: 'uart', a: 'uno.Serial', b: 'serial.uart', shifter: true }]);
});

test('#5581 each kind of link\'s open end: a UART\'s a terminal (its id free), a GPIO input\'s said undriven, an output\'s, an SPI\'s and an I²C\'s left open; a terminal linked to a node that runs runs; a circuit whose board does not run is not run', () => {
  const sys = mixed();
  sys.links.push({ id: 't', kind: 'uart', a: 'term.uart', b: 'uno.Serial' });
  sys.nodes.push({ id: 'ser', kind: 'terminal', interfaces: [], x: 0, y: 0 });   // (the link's name taken: ser_2)
  const f = runningSystem(sys, ['fpga', 'board'], { circuits });
  assert.deepEqual(f.warnings, [
    'circuit board is not run: its board uno is not run',
    'link ser: uno is not run, its end fpga.uart is the terminal ser_2 here (115200 baud, 8E1)',
    'link g1: uno is not run, its end fpga.btns is held at 0: its inputs b<0>, b<1>',
    'link g2: uno is not run, its end fpga.led is left open',
    'link bus: uno is not run, its end fpga.spi is left open',
    'link i2: uno is not run, its end fpga.i2c is left open',
  ]);
  assert.deepEqual(f.system.nodes.map(n => n.id), ['fpga', 'ser_2']);
  const u = runningSystem(sys, ['uno', 'board'], { circuits });
  assert.deepEqual(u.warnings, [
    'link ser: fpga is not run, its end uno.Serial is the terminal ser_2 here (115200 baud, 8E1)',
    'link g1: fpga is not run, its end uno.outs is left open',
    'link g2: fpga is not run, its end uno.ins is held at 0: its input D4',
    'link bus: fpga is not run, its end uno.SPI is left open',
    'link i2: fpga is not run, its end uno.Wire is left open',
  ]);
  // (the terminal on the Uno runs with it; the circuit, its board the Uno, too)
  assert.deepEqual(u.system.nodes.map(n => n.id), ['uno', 'term', 'board', 'ser_2']);
  assert.deepEqual(u.system.links.map(l => l.id), ['ser', 't']);
  // (a circuit not read: kept)
  assert.deepEqual(runningSystem(mixed(), ['board']).system.nodes.map(n => n.id), ['board']);
});

test('#5581 refused: a node it has not, a terminal, none', () => {
  assert.deepEqual(runningSystem(uartAvr(), ['fpga', 'x']), { error: 'x: no such device to run in uart_avr (its devices: uno, fpga)' });
  assert.deepEqual(runningSystem(mixed(), ['term']), { error: 'term: no such device to run in mix (its devices: uno, fpga, board)' });
  assert.deepEqual(runningSystem(uartAvr(), []), { error: 'no device of uart_avr is chosen to run' });
  assert.equal(runRefusal(uartAvr(), null), null);
  assert.equal(runRefusal(uartAvr(), ['uno', 'fpga']), null);
});

test('#5581 the Emulation Properties\' nodes in silinx.json: kept in the document\'s order, every node the setting left out, a node removed since dropped', () => {
  const sys = uartAvr(), pj = { name: 'ua', top: '' };
  assert.equal(emulateNodesOf(pj, sys), null);
  const one = withEmulateNodes(pj, sys, ['fpga']);
  assert.deepEqual(one, { name: 'ua', top: '', system: { emulate: { nodes: ['fpga'] } } });
  assert.deepEqual(emulateNodesOf(one, sys), ['fpga']);
  // (both: the setting left out; other System settings kept)
  assert.deepEqual(withEmulateNodes({ ...one, system: { ...one.system, other: 1 } }, sys, ['fpga', 'uno']), { name: 'ua', top: '', system: { other: 1 } });
  assert.deepEqual(withEmulateNodes(one, sys, null), { name: 'ua', top: '' });
  assert.deepEqual(withEmulateNodes(pj, sys, ['x']), { error: 'x: no such device to run in uart_avr (its devices: uno, fpga)' });
  assert.deepEqual(withEmulateNodes(pj, sys, []), { error: 'no device of uart_avr is chosen to run' });
  // (a node renamed or removed since: not run; every node left: null)
  assert.deepEqual(emulateNodesOf({ system: { emulate: { nodes: ['old', 'fpga'] } } }, sys), ['fpga']);
  assert.equal(emulateNodesOf({ system: { emulate: { nodes: ['fpga', 'uno', 'old'] } } }, sys), null);
});

test('#5581 a run\'s name: Simulate Bench, Simulate Device <id> for one node (#8051: no Emulate\'s)', () => {
  assert.equal(runName('Simulate', null), 'Simulate Bench');
  assert.equal(runName('Simulate', ['fpga', 'uno']), 'Simulate Bench');
  assert.equal(runName('Simulate', ['uno']), 'Simulate Device uno');
});

test('#5581 a GPIO input held at 0, its link cut: in the engine, the Uno\'s D4 (an input with its pull-up, copied to D13) reads 0, not its pull-up\'s 1; the plan says so', async () => {
  const { prepareSystem } = await import('../core/bench-run.js');
  const { avrAssemble, intelHex } = await import('./avr-asm.mjs');
  // D13 an output; D4 an input with its pull-up; D13 = D4, again and again
  const hex = intelHex(avrAssemble(['ldi r16, 0x20', 'out 0x04, r16', 'ldi r16, 0x10', 'out 0x0B, r16', 'loop:', 'in r17, 0x09', 'ldi r18, 0', 'sbrc r17, 4', 'ldi r18, 0x20', 'out 0x05, r18', 'rjmp loop']));
  const sys = { format: 'silinx-system', version: 2, name: 'held', nodes: [
    { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/a.hex', lang: 'c', interfaces: [{ name: 'ins', kind: 'gpio', pins: ['D4'], dir: 'in' }], x: 0, y: 0 },
    { id: 'uno2', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/a.hex', lang: 'c', interfaces: [{ name: 'outs', kind: 'gpio', pins: ['D13'], dir: 'out' }], x: 0, y: 0 },
  ], links: [{ id: 'g', kind: 'gpio', a: 'uno2.outs', b: 'uno.ins' }] };
  const cut = runningSystem(sys, ['uno']);
  assert.deepEqual([cut.system.held, cut.warnings], [['uno.ins'], ['link g: uno2 is not run, its end uno.ins is held at 0: its input D4']]);
  const d13 = async (s) => {
    const r = await prepareSystem(s, { ports: {}, firmware: async () => hex, netlist: () => null });
    assert.equal(r.error, undefined, r.error);
    r.sim.watch('uno', ['D13']);
    r.sim.run(2e9);
    return { idle: r.plan.idle, d13: r.sim.nodes.get('uno').value('D13') };
  };
  assert.deepEqual(await d13(cut.system), { idle: [{ node: 'uno', pin: 'D4', value: 0, held: true }], d13: 0 });
  // (the same Uno with no link and nothing held: its pull-up's 1)
  assert.deepEqual(await d13({ ...sys, nodes: [sys.nodes[0]], links: [] }), { idle: [], d13: 1 });
});

test('#5581 the Simulation Properties in silinx.json: the nodes, the run\'s time, the stimulus file; left out at their defaults; refusals', () => {
  const sys = uartAvr(), pj = { name: 'ua' };
  assert.deepEqual(simulateSettingsOf(pj, sys), { nodes: null, ms: SIMULATE_MS, stimulus: null, breakpoints: [], triggers: [], seed: null, plusargs: '', real: [], qemu: {} });
  assert.equal(SIMULATE_MS, 100);
  const set = withSimulateSettings(pj, sys, { nodes: ['fpga'], ms: 20, stimulus: 'ua.stim.json' }, ['ua.stim.json']);
  assert.deepEqual(set, { name: 'ua', system: { simulate: { nodes: ['fpga'], ms: 20, stimulus: 'ua.stim.json' } } });
  assert.deepEqual(simulateSettingsOf(set, sys), { nodes: ['fpga'], ms: 20, stimulus: 'ua.stim.json', breakpoints: [], triggers: [], seed: null, plusargs: '', real: [], qemu: {} });
  // (the Emulation Properties kept; only what is given changed; the defaults left out)
  const both = withEmulateNodes(set, sys, ['uno']);
  assert.deepEqual(withSimulateSettings(both, sys, { ms: 100 }).system, { simulate: { nodes: ['fpga'], stimulus: 'ua.stim.json' }, emulate: { nodes: ['uno'] } });
  assert.deepEqual(withSimulateSettings(set, sys, { nodes: null, ms: SIMULATE_MS, stimulus: '' }), { name: 'ua' });
  assert.deepEqual(withSimulateSettings(set, sys, { nodes: ['uno', 'fpga'] }).system.simulate, { ms: 20, stimulus: 'ua.stim.json' });
  const no = (s, error, files = ['ua.stim.json']) => assert.deepEqual(withSimulateSettings(pj, sys, s, files), { error });
  no({ nodes: ['x'] }, 'x: no such device to run in uart_avr (its devices: uno, fpga)');
  no({ nodes: [] }, 'no device of uart_avr is chosen to run');
  no({ ms: 0 }, 'its run\'s time: more than 0 and at most 10000 ms (10 s)');
  no({ ms: 20000 }, 'its run\'s time: more than 0 and at most 10000 ms (10 s)');
  no({ stimulus: 'a.json' }, 'a.json: a stimulus file is a .stim.json');
  no({ stimulus: 'b.stim.json' }, 'b.stim.json: no such file in the project');
  // (a node removed since: not run; a time not a number: the default's)
  assert.deepEqual(simulateSettingsOf({ system: { simulate: { nodes: ['old', 'fpga'], ms: 'x' } } }, sys), { nodes: ['fpga'], ms: 100, stimulus: null, breakpoints: [], triggers: [], seed: null, plusargs: '', real: [], qemu: {} });
});

test('#6257 a System\'s run time: one check (Simulation Properties\', its dialog\'s, the MCP simulate\'s): more than 0, at most 10 s', () => {
  const why = 'its run\'s time: more than 0 and at most 10000 ms (10 s)';
  assert.equal(SIMULATE_MS_MAX, 10000);
  assert.deepEqual([0.001, 1, 100, 10000, '30'].map(runTimeRefusal), [null, null, null, null, null]);
  assert.deepEqual([0, -1, 10000.5, 20000, 'x', '', null, undefined, NaN].map(runTimeRefusal), Array(9).fill(why));
});

test('#9118 the Simulation Properties\' plusargs: kept as a command line takes them, spaces made one, read as the simulator takes them; left out when none; a word with no + refused', () => {
  const sys = { nodes: [] }, pj = { name: 'p' };
  const set = withSimulateSettings(pj, sys, { plusargs: '  +UVM_TESTNAME=my_test   +UVM_VERBOSITY=UVM_HIGH\n+V ' });
  assert.deepEqual(set, { name: 'p', system: { simulate: { plusargs: '+UVM_TESTNAME=my_test +UVM_VERBOSITY=UVM_HIGH +V' } } });
  assert.equal(simulateSettingsOf(set, sys).plusargs, '+UVM_TESTNAME=my_test +UVM_VERBOSITY=UVM_HIGH +V');
  assert.deepEqual(plusargList(simulateSettingsOf(set, sys).plusargs), ['UVM_TESTNAME=my_test', 'UVM_VERBOSITY=UVM_HIGH', 'V']);
  assert.equal(simulateSettingsOf(pj, sys).plusargs, '');
  assert.deepEqual(plusargList(''), []);
  // (the seed kept beside them; none again: left out)
  assert.deepEqual(withSimulateSettings(set, sys, { seed: 5 }).system, { simulate: { plusargs: '+UVM_TESTNAME=my_test +UVM_VERBOSITY=UVM_HIGH +V', seed: 5 } });
  for (const none of ['', '  ', null]) assert.deepEqual(withSimulateSettings(set, sys, { plusargs: none }), { name: 'p' }, String(none));
  assert.deepEqual(withSimulateSettings(pj, sys, { plusargs: '+A B' }), { error: 'plusargs: each begins with + and a name (B)' });
  assert.deepEqual(withSimulateSettings(pj, sys, { plusargs: '+ +A' }), { error: 'plusargs: each begins with + and a name (+)' });
  assert.deepEqual(withSimulateSettings(pj, sys, { plusargs: 7 }), { error: 'plusargs: a text, as a simulator\'s command line takes them (+UVM_TESTNAME=my_test +UVM_VERBOSITY=UVM_HIGH)' });
  // (silinx.json's that is no plusargs: none)
  for (const odd of ['A', 3, '+ok x']) assert.equal(simulateSettingsOf({ system: { simulate: { plusargs: odd } } }, sys).plusargs, '', String(odd));
});

test('#8695 the Simulation Properties\' seed: kept, read, left out when none; refused out of 1 to 2^32 - 1; a seed of silinx.json out of range read as none', () => {
  const sys = { nodes: [] }, pj = { name: 'p' };
  const set = withSimulateSettings(pj, sys, { seed: 4294967295 });
  assert.deepEqual(set, { name: 'p', system: { simulate: { seed: 4294967295 } } });
  assert.equal(simulateSettingsOf(set, sys).seed, 4294967295);
  assert.deepEqual(withSimulateSettings(set, sys, { seed: null }), { name: 'p' });
  assert.deepEqual(withSimulateSettings(set, sys, { breakpoints: [] }).system, { simulate: { seed: 4294967295 } });
  for (const bad of [0, -3, 2.5, 4294967296, '7', NaN]) assert.deepEqual(withSimulateSettings(pj, sys, { seed: bad }), { error: 'seed: a whole number from 1 to 4294967295 (none: the simulator\'s own)' }, String(bad));
  for (const odd of [0, 'x', 2 ** 40]) assert.equal(simulateSettingsOf({ system: { simulate: { seed: odd } } }, sys).seed, null);
  assert.equal(SEED_MAX, 2 ** 32 - 1);
});

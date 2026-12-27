// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench part's node settings set (#6433, core/bench-node.js setNodeProps): checked as a System document's node is
// (core/bench-edit.js changeNode's words), written back onto the part; the System made from the bench then has them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setNodeProps, NODE_FIELDS, editInterface, renameNode, benchRenames } from '../core/bench-node.js';
import { normalizeCircuit } from '../core/circuit.js';
import { benchModelOf } from '../core/bench-doc.js';
import { partDef } from '../core/circuit-parts.js';

const bench = () => normalizeCircuit({ name: 'bench', parts: [{ id: 'A1', type: 'pico', label: 'pico' }, { id: 'F1', type: 'fpga-zybo-z7', label: 'zybo', module: 'top' },
  { id: 'T1', type: 'terminal', label: 'term' }, { id: 'D1', type: 'led' }], wires: [] });

test('the node settings a part takes: its kind\'s, an FPGA\'s interfaces too, but a broker\'s links', () => {
  assert.deepEqual(NODE_FIELDS, { fpga: ['module', 'variant', 'speed', 'constraints', 'pins', 'capture', 'ps', 'psEngine', 'psClocks', 'psMem', 'psMap', 'psFn', 'psEmio', 'lang', 'vhdlStandard', 'verilogStandard', 'modules', 'usb', 'interfaces'], mcu: ['firmware', 'runtime', 'mcu', 'lang', 'modules', 'usb'], terminal: [], broker: [] });
});

test('a microcontroller\'s firmware and Python firmware, an FPGA\'s variant, PS program and its module removed: on the part, the System\'s', () => {
  let r = setNodeProps(bench(), 'a1', { firmware: 'pico/code.py', runtime: 'circuitpython' });
  assert.deepEqual(r.model.parts[0], { id: 'A1', type: 'pico', x: 0, y: 0, label: 'pico', firmware: 'pico/code.py', runtime: 'circuitpython' });
  assert.deepEqual([r.node.id, r.node.firmware, r.node.runtime, r.node.lang], ['pico', 'pico/code.py', 'circuitpython', 'micropython']);
  // (its default Python firmware: not written)
  r = setNodeProps(r.model, 'A1', { runtime: 'micropython' });
  assert.equal('runtime' in r.model.parts[0], false);
  r = setNodeProps(bench(), 'F1', { variant: '20', ps: 'zybo/ps/main.c', module: '' });
  assert.deepEqual(r.model.parts[1], { id: 'F1', type: 'fpga-zybo-z7', x: 0, y: 0, label: 'zybo', variant: '20', ps: 'zybo/ps/main.c', pinout: 2 });
  const sys = benchModelOf(normalizeCircuit(r.model), { defOf: partDef });
  assert.deepEqual(sys.nodes.find((n) => n.id === 'zybo'), { id: 'zybo', kind: 'fpga', module: null, board: 'zybo-z7', variant: '20', ps: 'zybo/ps/main.c', lang: 'vhdl', interfaces: [], x: 0, y: 0 });
  // (the other parts as they were)
  assert.deepEqual(r.model.parts.slice(2), bench().parts.slice(2));
});

test('refused, as the System\'s checks say it: a setting of another kind, a value out of place, a part that is no node, none there', () => {
  assert.deepEqual(setNodeProps(bench(), 'A1', { runtime: 'bogus' }), { error: "pico: the Raspberry Pi Pico's firmware is micropython or circuitpython, not bogus" });
  assert.deepEqual(setNodeProps(bench(), 'A1', { firmware: 'other/x.py' }), { error: "pico: its firmware 'other/x.py' is not in its folder pico/" });
  assert.deepEqual(setNodeProps(bench(), 'A1', { module: 'top' }), { error: "A1 (pico) has no device setting 'module' (firmware, runtime, mcu, lang, modules, usb)" });
  assert.deepEqual(setNodeProps(bench(), 'F1', { lang: 'cobol' }).error?.startsWith('zybo: '), true);
  assert.deepEqual(setNodeProps(bench(), 'T1', { module: 'x' }), { error: "T1 (term) has no device setting 'module' (none)" });
  assert.deepEqual(setNodeProps(bench(), 'D1', { module: 'x' }), { error: 'D1 (led) is no device of the bench: a board, a Terminal or an MQTT broker is' });
  assert.deepEqual(setNodeProps(bench(), 'X9', {}), { error: 'no part X9 in the circuit' });
  // (an FPGA's pins: its constraints file's, not its part's, #6700; with its constraints file named, said)
  assert.deepEqual(setNodeProps(bench(), 'F1', { pins: { tx: 'A3' } }), { error: 'F1 (zybo): its pins are in its constraints file: write them there (write_file, Edit Constraints), not on its part' });
  const named = setNodeProps(bench(), 'F1', { constraints: 'zybo/top.xdc' }).model;
  assert.deepEqual(setNodeProps(named, 'F1', { pins: { tx: 'A3' }, variant: '20' }), { error: 'F1 (zybo): its pins are in its constraints file, zybo/top.xdc: write them there (write_file, Edit Constraints), not on its part' });
});

test('an FPGA\'s interfaces set on its part, each checked as Add Interface checks it; a list refused whole', () => {
  const r = setNodeProps(bench(), 'F1', { interfaces: [{ name: 'uart', kind: 'uart', tx: 'JE1', rx: 'JE2' }, { name: 'bus', kind: 'i2c', scl: 'JE3', sda: 'JE4' }] });
  assert.deepEqual(r.model.parts[1].interfaces, [{ name: 'uart', kind: 'uart', tx: 'JE1', rx: 'JE2', baud: 9600, frame: '8N1' }, { name: 'bus', kind: 'i2c', scl: 'JE3', sda: 'JE4', hz: 100000 }]);
  assert.deepEqual(setNodeProps(bench(), 'F1', { interfaces: [{ name: 'u', kind: 'uart' }, { name: 'u', kind: 'uart' }] }), { error: "zybo: an interface named 'u' is there already" });
  assert.deepEqual(setNodeProps(bench(), 'F1', { interfaces: 'uart' }), { error: 'zybo: interfaces: a list of { name, kind, … }' });
  assert.deepEqual(setNodeProps(bench(), 'A1', { interfaces: [] }), { error: "A1 (pico) has no device setting 'interfaces' (firmware, runtime, mcu, lang, modules, usb)" });
});

// (#6675: a Zynq's PS clocks and a board's USB id, as the Circuit editor's Properties set them)
test('a Zynq\'s PS clocks and a board\'s USB id on its part: merged, removed, refused with the System\'s words', () => {
  const b = () => normalizeCircuit({ name: 'bench', parts: [{ id: 'A1', type: 'arduino-uno', label: 'uno' }, { id: 'F1', type: 'fpga-zybo-z7', label: 'zybo' }, { id: 'F2', type: 'fpga-basys2', label: 'b2' }], wires: [] });
  let r = setNodeProps(b(), 'F1', { psClocks: { fclk0: 100e6 } });
  r = setNodeProps(r.model, 'F1', { psClocks: { cpu: 333.333e6 } });
  assert.deepEqual(r.model.parts[1], { id: 'F1', type: 'fpga-zybo-z7', x: 0, y: 0, label: 'zybo', psClocks: { cpu: 333333000, fclk0: 100000000 }, pinout: 2 });
  assert.deepEqual(r.node.psClocks, { cpu: 333333000, fclk0: 100000000 });
  // (each removed: its board's again, none written)
  r = setNodeProps(r.model, 'F1', { psClocks: { fclk0: null, cpu: null } });
  assert.equal('psClocks' in r.model.parts[1], false);
  assert.deepEqual(setNodeProps(b(), 'F1', { psClocks: { fclk0: 77e6 } }), { error: "zybo: FCLK0 at 77 MHz: its IO PLL's 1000 MHz divided by two divisors of 1 to 63: the nearest it makes, 76.923 MHz or 83.333 MHz" });
  assert.deepEqual(setNodeProps(b(), 'F1', { psClocks: { cpu: 900e6 } }), { error: "zybo: the CPU at 900 MHz: its ARM PLL's 1333.333 MHz divided by 1 to 63, at most 667 MHz: the nearest it makes, 666.667 MHz" });
  assert.deepEqual(setNodeProps(b(), 'F2', { psClocks: { fclk0: 50e6 } }), { error: 'b2: its board has no processing system' });
  // a board's USB id and serial number: merged, then removed
  r = setNodeProps(b(), 'A1', { usb: { vendor: '2341', product: '0043' } });
  r = setNodeProps(r.model, 'A1', { usb: { serial: 'abc' } });
  assert.deepEqual(r.model.parts[0], { id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno', usb: { vendor: '2341', product: '0043', serial: 'abc' } });
  r = setNodeProps(r.model, 'A1', { usb: { vendor: null, product: null, serial: '' } });
  assert.equal('usb' in r.model.parts[0], false);
  assert.deepEqual(setNodeProps(b(), 'A1', { usb: { vendor: 'xyz' } }), { error: "uno: its USB vendor id 'xyz' is not 4 hexadecimal digits" });
  assert.deepEqual(setNodeProps(b(), 'A1', { usb: { product: '0043' } }), { error: 'uno: its USB product id needs its vendor id' });
  assert.equal(setNodeProps(b(), 'F2', { usb: { vendor: '0403', product: '6010' } }).model.parts[2].usb.vendor, '0403');
});

// (#6656: a board part's interfaces edited one at a time, as the System editor's side panel did)
const board = () => normalizeCircuit({ name: 'bench', parts: [{ id: 'M1', type: 'arduino-uno', label: 'uno' }, { id: 'F1', type: 'fpga-basys2', label: 'fpga', module: 'top' },
  { id: 'P1', type: 'pico-w', label: 'pw' }, { id: 'MB1', type: 'mqtt-broker', label: 'broker', links: [{ id: 'm1', a: 'pw.mqtt', b: 'broker.mqtt' }] }, { id: 'D1', type: 'led' }], wires: [],
cables: [{ id: 'serial', a: 'uno.Serial', b: 'fpga.uart' }] });
const withUart = () => editInterface(board(), 'F1', { add: { kind: 'uart', name: 'uart', tx: 'JA2', rx: 'JA3' } }).model;

test('an interface added to a board part: an FPGA\'s of each kind, a microcontroller\'s board\'s buses; its node kind\'s by default not written', () => {
  let r = editInterface(board(), 'F1', { add: { kind: 'uart', tx: 'JA2' } });
  assert.deepEqual([r.id, r.model.parts[1].interfaces], ['fpga.uart1', [{ name: 'uart1', kind: 'uart', tx: 'JA2', baud: 9600, frame: '8N1' }]]);
  for (const [kind, f] of [['gpio', { name: 'gpio1', kind: 'gpio', pins: [], dir: 'in' }], ['spi', { name: 'spi1', kind: 'spi', hz: 125000, mode: 0 }], ['i2c', { name: 'i2c1', kind: 'i2c', hz: 100000 }]]) {
    r = editInterface(r.model, 'F1', { add: { kind } });
    assert.deepEqual(r.model.parts[1].interfaces.at(-1), f);
  }
  // (an Uno's: its board's SPI and Wire, its Serial kept; the System made from the bench has them)
  r = editInterface(editInterface(board(), 'M1', { add: { kind: 'spi' } }).model, 'm1', { add: { kind: 'i2c' } });
  assert.deepEqual(r.model.parts[0].interfaces, [{ name: 'Serial', kind: 'uart', baud: 9600, frame: '8N1' }, { name: 'SPI', kind: 'spi', hz: 125000, mode: 0 }, { name: 'Wire', kind: 'i2c', hz: 100000 }]);
  assert.deepEqual(benchModelOf(r.model, { defOf: partDef }).nodes[0].interfaces.map((f) => f.name), ['Serial', 'SPI', 'Wire']);
  // (a Pico W's MQTT removed, then added again: its board's interfaces, none written)
  r = editInterface(board(), 'P1', { remove: 'mqtt' });
  assert.deepEqual(r.model.parts[2].interfaces.map((f) => f.name), ['UART0', 'UART1']);
  assert.deepEqual(r.model.parts[3].links, []);   // (its broker's link gone with it)
  r = editInterface(r.model, 'P1', { add: { kind: 'mqtt', name: 'mqtt' } });
  assert.equal('interfaces' in r.model.parts[2], false);
  // (the other parts as they were)
  assert.deepEqual(r.model.parts[4], board().parts[4]);
});

test('an interface changed: its fields, its new name in its cable\'s end; one removed: its cables gone, the last one none written', () => {
  let r = editInterface(withUart(), 'F1', { change: 'uart', fields: { baud: 115200, frame: '7E1', rx: 'JA4' } });
  assert.deepEqual(r.model.parts[1].interfaces, [{ name: 'uart', kind: 'uart', tx: 'JA2', rx: 'JA4', baud: 115200, frame: '7E1' }]);
  r = editInterface(r.model, 'F1', { change: 'uart', fields: { name: 'link' } });
  assert.deepEqual([r.id, r.model.cables], ['fpga.link', [{ id: 'serial', a: 'uno.Serial', b: 'fpga.link' }]]);
  r = editInterface(r.model, 'F1', { remove: 'link' });
  assert.deepEqual([r.model.cables, 'interfaces' in r.model.parts[1]], [[], false]);
  r = editInterface(board(), 'M1', { change: 'Serial', fields: { baud: 57600 } });
  assert.deepEqual(r.model.parts[0].interfaces, [{ name: 'Serial', kind: 'uart', baud: 57600, frame: '8N1' }]);
});

test('an interface\'s edit refused with the System editor\'s words: its fields\' checks, a board\'s UART, a part that is no node', () => {
  assert.deepEqual(editInterface(withUart(), 'F1', { change: 'uart', fields: { frame: '9X9' } }), { error: "fpga.uart: the frame is its data bits (5 to 8), its parity (N, E, O) and its stop bits (1, 2), as 8N1, not '9X9'" });
  assert.deepEqual(editInterface(withUart(), 'F1', { add: { kind: 'uart', name: 'uart' } }), { error: "fpga: an interface named 'uart' is there already" });
  assert.deepEqual(editInterface(board(), 'M1', { add: { kind: 'uart' } }), { error: "uno: a microcontroller's UARTs are its board's (Serial)" });
  assert.deepEqual(editInterface(board(), 'M1', { remove: 'Serial' }), { error: "uno.Serial: the board's UART stays (remove the device instead)" });
  assert.deepEqual(editInterface(board(), 'M1', { change: 'Serial', fields: { name: 'S' } }), { error: "uno.Serial: this interface has no field 'name' to change (baud, frame)" });
  assert.deepEqual(editInterface(board(), 'M1', { add: { kind: 'mqtt' } }), { error: "uno: an MQTT interface is a network's: a Pico W's, a Pico 2 W's or an ESP32's" });
  assert.deepEqual(editInterface(board(), 'F1', { remove: 'x' }), { error: "fpga: no interface 'x'" });
  assert.deepEqual(editInterface(board(), 'F1', {}), { error: 'fpga: an interface\'s edit is add, change or remove' });
  assert.deepEqual(editInterface(board(), 'D1', { add: { kind: 'gpio' } }), { error: 'D1 (led) is no device of the bench: a board, a Terminal or an MQTT broker is' });
  assert.deepEqual(editInterface(board(), 'X9', { add: {} }), { error: 'no part X9 in the circuit' });
});

test('the nodes renamed between the bench as saved and now (#6683): a board\'s label changed, back, undone; not a LED\'s', () => {
  const a = bench();
  const r = renameNode(a, 'A1', 'mcu');
  assert.deepEqual(r.rename, { from: 'pico', to: 'mcu' });
  assert.deepEqual(benchRenames(a, r.model), [{ from: 'pico', to: 'mcu' }]);
  // (renamed twice: from the saved one to the last)
  const r2 = renameNode(r.model, 'A1', 'avr');
  assert.deepEqual(benchRenames(a, r2.model), [{ from: 'pico', to: 'avr' }]);
  // (renamed back, or the model as saved: none)
  assert.deepEqual(benchRenames(a, renameNode(r2.model, 'A1', 'pico').model), []);
  assert.deepEqual(benchRenames(a, a), []);
  // (a part with no label: its id is its node's; a LED's label no node's)
  const b = normalizeCircuit({ parts: [{ id: 'F1', type: 'fpga-basys2' }, { id: 'D1', type: 'led' }], wires: [] });
  assert.deepEqual(benchRenames(b, { ...b, parts: b.parts.map((p) => ({ ...p, label: p.id === 'D1' ? 'led0' : 'fpga' })) }), [{ from: 'F1', to: 'fpga' }]);
  // (a part added or removed: no rename)
  assert.deepEqual(benchRenames(a, { ...a, parts: a.parts.filter((p) => p.id !== 'A1') }), []);
  assert.deepEqual(benchRenames({ parts: [] }, a), []);
  assert.deepEqual(benchRenames(null, a), []);
});

// #7426, #8610: the root's own folders (src, sim, lib, constraints, build, labs) name no device: a rename to one refused,
// in any case, said; another name taken as before
test('#7426 #8610 a device renamed src, sim, lib, constraints, build or labs: refused, said', () => {
  for (const to of ['src', 'SIM', 'lib', 'Constraints', 'build', 'Labs']) {
    assert.deepEqual(renameNode(bench(), 'A1', to), { error: `${to.toLowerCase()} is a reserved name of the project (its root's src, sim, lib, constraints, build, labs): name the device otherwise` }, to);
  }
  assert.equal(renameNode(bench(), 'A1', 'library').rename.to, 'library');
  assert.equal(renameNode(bench(), 'A1', 'builder').rename.to, 'builder');
});

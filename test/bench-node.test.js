// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench part's node settings set (#6433, core/bench-node.js setNodeProps): checked as a System document's node is
// (core/system-edit.js changeNode's words), written back onto the part; the System made from the bench then has them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setNodeProps, NODE_FIELDS } from '../core/bench-node.js';
import { normalizeCircuit } from '../core/circuit.js';
import { benchSystem } from '../core/system-doc.js';
import { partDef } from '../core/circuit-parts.js';

const bench = () => normalizeCircuit({ name: 'bench', parts: [{ id: 'A1', type: 'pico', label: 'pico' }, { id: 'F1', type: 'fpga-zybo-z7', label: 'zybo', module: 'top' },
  { id: 'T1', type: 'terminal', label: 'term' }, { id: 'D1', type: 'led' }], wires: [] });

test('the node settings a part takes: its kind\'s, an FPGA\'s interfaces too, but a broker\'s links', () => {
  assert.deepEqual(NODE_FIELDS, { fpga: ['module', 'variant', 'constraints', 'pins', 'ps', 'psClocks', 'psMap', 'lang', 'usb', 'interfaces'], mcu: ['firmware', 'runtime', 'lang', 'usb'], terminal: [], broker: [] });
});

test('a microcontroller\'s firmware and Python firmware, an FPGA\'s variant, PS program and its module removed: on the part, the System\'s', () => {
  let r = setNodeProps(bench(), 'a1', { firmware: 'pico/code.py', runtime: 'circuitpython' });
  assert.deepEqual(r.model.parts[0], { id: 'A1', type: 'pico', x: 0, y: 0, label: 'pico', firmware: 'pico/code.py', runtime: 'circuitpython' });
  assert.deepEqual([r.node.id, r.node.firmware, r.node.runtime, r.node.lang], ['pico', 'pico/code.py', 'circuitpython', 'micropython']);
  // (its default Python firmware: not written)
  r = setNodeProps(r.model, 'A1', { runtime: 'micropython' });
  assert.equal('runtime' in r.model.parts[0], false);
  r = setNodeProps(bench(), 'F1', { variant: '20', ps: 'zybo/ps/main.c', module: '' });
  assert.deepEqual(r.model.parts[1], { id: 'F1', type: 'fpga-zybo-z7', x: 0, y: 0, label: 'zybo', variant: '20', ps: 'zybo/ps/main.c' });
  const sys = benchSystem(normalizeCircuit(r.model), { defOf: partDef });
  assert.deepEqual(sys.nodes.find((n) => n.id === 'zybo'), { id: 'zybo', kind: 'fpga', module: null, board: 'zybo-z7', variant: '20', ps: 'zybo/ps/main.c', lang: 'vhdl', interfaces: [], x: 0, y: 0 });
  // (the other parts as they were)
  assert.deepEqual(r.model.parts.slice(2), bench().parts.slice(2));
});

test('refused, as the System\'s checks say it: a setting of another kind, a value out of place, a part that is no node, none there', () => {
  assert.deepEqual(setNodeProps(bench(), 'A1', { runtime: 'bogus' }), { error: "pico: the Raspberry Pi Pico's firmware is micropython or circuitpython, not bogus" });
  assert.deepEqual(setNodeProps(bench(), 'A1', { firmware: 'other/x.py' }), { error: "pico: its firmware 'other/x.py' is not in its folder pico/" });
  assert.deepEqual(setNodeProps(bench(), 'A1', { module: 'top' }), { error: "A1 (pico) has no node setting 'module' (firmware, runtime, lang, usb)" });
  assert.deepEqual(setNodeProps(bench(), 'F1', { lang: 'cobol' }).error?.startsWith('zybo: '), true);
  assert.deepEqual(setNodeProps(bench(), 'T1', { module: 'x' }), { error: "T1 (term) has no node setting 'module' (none)" });
  assert.deepEqual(setNodeProps(bench(), 'D1', { module: 'x' }), { error: 'D1 (led) is no node of the System: a board, a Terminal or an MQTT broker is' });
  assert.deepEqual(setNodeProps(bench(), 'X9', {}), { error: 'no part X9 in the circuit' });
});

test('an FPGA\'s interfaces set on its part, each checked as Add Interface checks it; a list refused whole', () => {
  const r = setNodeProps(bench(), 'F1', { interfaces: [{ name: 'uart', kind: 'uart', tx: 'JE1', rx: 'JE2' }, { name: 'bus', kind: 'i2c', scl: 'JE3', sda: 'JE4' }] });
  assert.deepEqual(r.model.parts[1].interfaces, [{ name: 'uart', kind: 'uart', tx: 'JE1', rx: 'JE2', baud: 9600, frame: '8N1' }, { name: 'bus', kind: 'i2c', scl: 'JE3', sda: 'JE4', hz: 100000 }]);
  assert.deepEqual(setNodeProps(bench(), 'F1', { interfaces: [{ name: 'u', kind: 'uart' }, { name: 'u', kind: 'uart' }] }), { error: "zybo: an interface named 'u' is there already" });
  assert.deepEqual(setNodeProps(bench(), 'F1', { interfaces: 'uart' }), { error: 'zybo: interfaces: a list of { name, kind, … }' });
  assert.deepEqual(setNodeProps(bench(), 'A1', { interfaces: [] }), { error: "A1 (pico) has no node setting 'interfaces' (firmware, runtime, lang, usb)" });
});

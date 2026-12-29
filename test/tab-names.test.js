// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What the interface calls a device's things (#11303): the open documents' tabs of one title, each with its device, or its
// folder in one device (core/tab-names.js); a circuit's messages, a device by its name, its part's id kept in their reference
// (core/circuit-check.js), another part by its id.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tabNames, tabPlaces } from '../core/tab-names.js';
import { checkCircuit } from '../core/circuit-check.js';
import { normalizeCircuit } from '../core/circuit.js';

const file = (path) => ({ id: `file:${path}`, path, title: path.split('/').pop() });

test('#11303 tabs: one title alone as it is; two devices\', the bench\'s and the Library\'s, each with its own', () => {
  assert.deepEqual(tabNames([]), []);
  assert.deepEqual(tabNames([file('u1/sketch.ino'), file('u2/main.py')]), ['sketch.ino', 'main.py']);
  assert.deepEqual(tabNames(['u1/sketch.ino', 'u2/sketch.ino'].map(file)), ['sketch.ino (u1)', 'sketch.ino (u2)']);
  assert.deepEqual(tabNames(['aa/src/gate.v', 'src/gate.v', 'lib/gate.v', 'aa/src/top.v'].map(file)), ['gate.v (aa)', 'gate.v (bench)', 'gate.v (lib)', 'top.v']);
  // (a disk that takes both cases)
  assert.deepEqual(tabNames(['aa/Gate.v', 'bb/gate.v'].map(file)), ['Gate.v (aa)', 'gate.v (bb)']);
});

test('#11303 tabs: two of one device by their folders, the third by its device', () => {
  assert.deepEqual(tabNames(['aa/src/gate.v', 'aa/old/gate.v', 'bb/src/gate.v'].map(file)), ['gate.v (aa/src)', 'gate.v (aa/old)', 'gate.v (bb)']);
});

test('#11303 tabs: a view made from a file, its file in its id; a view of no file as it is', () => {
  const view = (path) => ({ id: `fsmsch:${path}`, title: 'ctl (Schematic)' });
  assert.deepEqual(tabNames([view('aa/src/ctl.fsm.json'), view('bb/src/ctl.fsm.json')]), ['ctl (Schematic) (aa)', 'ctl (Schematic) (bb)']);
  assert.deepEqual(tabNames([{ id: 'rtl:gate', title: 'gate (RTL)' }, { id: 'pins', title: 'I/O Pin Planning' }]), ['gate (RTL)', 'I/O Pin Planning']);
});

test('#11303 tabs: whose each is, apart from its title (translated by itself); a pair ended', () => {
  const docs = ['u1/sketch.ino', 'u2/sketch.ino', 'u2/main.py'].map(file);
  assert.deepEqual(tabPlaces(docs), ['u1', 'u2', null]);
  assert.deepEqual(tabPlaces(docs.slice(1)), [null, null]);
});

const said = (parts, wires = []) => checkCircuit(normalizeCircuit({ name: 'b', parts, wires })).map((d) => [d.severity, d.message, d.ref?.id]);

test('#11303 a circuit\'s messages: a device by its name, one with none and another part by their ids', () => {
  assert.deepEqual(said([{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'f' }, { id: 'F2', type: 'fpga-basys2', x: 900, y: 0, label: 'second' }, { id: 'F3', type: 'fpga-basys2', x: 1800, y: 0 }]),
    [['warning', 'f (Digilent Basys2) joins nothing', 'F1'], ['warning', 'second (Digilent Basys2) joins nothing', 'F2'], ['warning', 'F3 (Digilent Basys2) joins nothing', 'F3']]);
  // (a switch's label is its port's: its id says which part it is)
  assert.deepEqual(said([{ id: 'S1', type: 'logic-switch', x: 0, y: 0, label: 'a' }]), [['warning', 'S1 (Logic switch) joins nothing', 'S1']]);
  assert.deepEqual(said([{ id: 'MB1', type: 'mqtt-broker', x: 0, y: 0, label: 'broker' }]), [['warning', 'broker (MQTT broker) joins nothing', 'MB1']]);
});

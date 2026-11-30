// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The bench's instruments that are a System's nodes (#6433, core/circuit-boards.js): a Terminal and an MQTT broker,
// parts of kind 'node' with no pins, their details; the Systems' (listed and added in the development build only);
// placed on a bench, each a node of its kind (core/circuit-cables.js placeBoard); a Terminal a cable's end; the System
// made from the bench (core/bench-system.js) with them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TERMINAL, MQTT_BROKER, INSTRUMENTS } from '../core/circuit-boards.js';
import { PARTS, PART_ORDER, partDef, partsList } from '../core/circuit-parts.js';
import { partInfo } from '../core/circuit-part-info.js';
import { addPart } from '../core/circuit-edit.js';
import { newCircuit, normalizeCircuit } from '../core/circuit.js';
import { placeBoard, addCable, cableRefusal, withCableLinks } from '../core/circuit-cables.js';
import { addNode, freeId } from '../core/system-edit.js';
import { newSystem } from '../core/system-doc.js';
import { benchSystem, isNodePart } from '../core/bench-system.js';
import { setBuildChannel, SYSTEMS_OFF } from '../core/build-channel.js';

const isBoard = (t) => isNodePart(partDef(t));
const bench = (parts, more = {}) => normalizeCircuit({ name: 'bench', parts, wires: [], ...more });

test('a Terminal and an MQTT broker: parts of kind node, no pins, after the boards; their details', () => {
  assert.deepEqual(INSTRUMENTS.map((d) => [d.type, d.title, d.kind, d.node, d.prefix, d.pins.length]), [['terminal', 'Terminal', 'node', 'terminal', 'T', 2], ['mqtt-broker', 'MQTT broker', 'node', 'broker', 'MB', 0]]);
  // (the Terminal's TX and RX: its UART's, as the System's wiring names them, a cable's wires landing there)
  assert.deepEqual(TERMINAL.pins.map((q) => [q.name, q.as, q.dx, q.dy]), [['TX', 'serial.tx', 0, 0], ['RX', 'serial.rx', 1, 0]]);
  assert.equal(PARTS.terminal, TERMINAL);
  assert.equal(PARTS['mqtt-broker'], MQTT_BROKER);
  assert.deepEqual(PART_ORDER.filter((t) => PARTS[t].kind === 'node'), ['terminal', 'mqtt-broker']);
  assert.ok(PART_ORDER.indexOf('terminal') > PART_ORDER.indexOf('fpga-nexys2'));
  assert.match(partInfo('terminal').about, /^A computer's serial terminal, a node of the System: a cable joins its UART/);
  assert.match(partInfo('mqtt-broker').about, /a network \(no cable\)/);
  assert.deepEqual([partInfo('terminal').pins.map((q) => q.name), partInfo('mqtt-broker').pins], [['TX', 'RX'], []]);
});

test('the instruments are the Systems\': in a release not listed nor added; in the development build added (T1, MB1)', () => {
  const m = newCircuit('c');
  setBuildChannel('release');
  try {
    assert.equal(partsList().some((x) => x.kind === 'node'), false);
    assert.deepEqual(addPart(m, { type: 'terminal', at: [0, 30] }), { error: `terminal: ${SYSTEMS_OFF}` });
  } finally { setBuildChannel('dev'); }
  assert.deepEqual(partsList().filter((x) => x.kind === 'node').map((x) => x.type), ['terminal', 'mqtt-broker']);
  const r = addPart(m, { type: 'terminal', at: [0, 30] });
  assert.deepEqual([r.id, r.model.parts.at(-1)], ['T1', { id: 'T1', type: 'terminal', x: 0, y: 30 }]);
  assert.equal(addPart(r.model, { type: 'mqtt-broker', at: [10, 30] }).id, 'MB1');
});

test('placed on a bench, a Terminal is a terminal node and a broker a broker node; placed again, nothing; a Terminal a cable\'s end', () => {
  const opts = { defOf: partDef, addNode, freeId };
  let m = bench([{ id: 'A1', type: 'arduino-uno', label: 'uno' }, { id: 'T1', type: 'terminal', x: 30 }, { id: 'MB1', type: 'mqtt-broker', x: 40, label: 'cloud' }]);
  let sys = addNode(newSystem('s'), { kind: 'mcu', board: 'arduino-uno', id: 'uno' }).system;
  const t = placeBoard(m, sys, 'T1', opts);
  assert.equal(t.id, 'term');
  assert.deepEqual(t.system.nodes.map((n) => [n.id, n.kind]), [['uno', 'mcu'], ['term', 'terminal']]);
  assert.equal(t.model.parts[1].label, 'term');
  ({ model: m, system: sys } = t);
  // (its label the node's id when free)
  const b = placeBoard(m, sys, 'MB1', opts);
  assert.deepEqual([b.id, b.system.nodes.at(-1).kind, b.system.nodes.at(-1).interfaces], ['cloud', 'broker', [{ name: 'mqtt', kind: 'mqtt' }]]);
  ({ model: m, system: sys } = b);
  assert.equal(placeBoard(m, sys, 'T1', opts), null);
  assert.equal(placeBoard(m, sys, 'MB1', opts), null);
  // (a cable from the Uno's Serial to the Terminal's UART; none to the broker, a network)
  const c = addCable(m, sys, { a: 'uno.Serial', b: 'term.serial' }, { isBoard });
  assert.deepEqual(c.model.cables, [{ id: 'c1', a: 'uno.Serial', b: 'term.serial' }]);
  assert.equal(cableRefusal(sys, m, { a: 'uno.Serial', b: 'cloud.mqtt' }, { isBoard }), 'uno.Serial is UART, cloud.mqtt is MQTT: a cable joins two interfaces of one kind');
  // (the System made from that bench: the Terminal's and the broker's nodes, the cable its link)
  const s = benchSystem(c.model, { path: 'bench/bench.circ.json', name: 's', defOf: partDef });
  assert.deepEqual(s.nodes.map((n) => `${n.id}:${n.kind}`), ['uno:mcu', 'term:terminal', 'cloud:broker', 'bench:circuit']);
  assert.deepEqual(s.links, []);
  assert.deepEqual(withCableLinks(s, { bench: c.model }, { isBoard }).links, [{ id: 'c1', kind: 'uart', a: 'uno.Serial', b: 'term.serial' }]);
});

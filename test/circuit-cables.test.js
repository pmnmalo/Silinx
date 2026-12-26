// A bench's communication cables (#6328, the assembly model's phase 3; core/circuit-cables.js): uart-fpga-esp32's System
// on a bench (its ESP32 DevKitC and its Basys2 as parts, labelled with their nodes), its UART a cable instead of a stored
// link. Its normal form; its refusals; its wires as the System's wiring resolves them, on the two boards' pins (the
// ESP32's GPIO17 and GPIO16, the Basys2's package pins of its module's rx and tx through its constraints, checked against
// the board part's own pins); the System's check with it (a link of the bench, its refusals said); deleted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalCables, cableRefusal, addCable, deleteCable, benchLinks, cableWires, setCableBend, setCableShifter } from '../core/circuit-cables.js';
import { normalizeCircuit } from '../core/circuit.js';
import { deleteItem } from '../core/circuit-edit.js';
import { partDef, partPins } from '../core/circuit-parts.js';
import { readBenchModel, benchModelOf } from '../core/bench-doc.js';
import { analyzeSystem } from '../core/bench-check.js';
import { exampleSystemText } from './example-system.mjs';

const ex = (f) => fs.readFileSync(new URL(`../examples/uart-fpga-esp32/${f}`, import.meta.url), 'utf8');
const isBoard = (t) => partDef(t)?.kind === 'board';
const CONS = { 'fpga/uart.ucf': ex('fpga/uart.ucf') };
// the System with a bench node and no stored link; the bench its two boards, a cable when given
function setup(cables = []) {
  const s = readBenchModel(exampleSystemText('uart-fpga-esp32')).system;
  // (the example's own bench left out, #6328: this one's in its place)
  const sys = { ...s, links: [], nodes: [...s.nodes.filter((n) => !n.circuit), { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', interfaces: [], x: 0, y: 300 }] };
  const m = normalizeCircuit({ name: 'bench', parts: [{ id: 'E1', type: 'esp32-devkitc', x: 0, y: 0, label: 'esp' }, { id: 'B1', type: 'fpga-basys2', x: 40, y: 0, label: 'fpga' }], wires: [], cables });
  return { sys, m };
}

test('#6328 a circuit\'s cables as written: an id and two ends each, each id once; none: no cables', () => {
  assert.deepEqual(normalCables([{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart', x: 1 }, { id: 'C1', a: 'a.b', b: 'c.d' }, { id: '2x', a: 'a.b', b: 'c.d' }, { id: 'c3', a: 'nodot', b: 'c.d' }, null]),
    [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }]);
  assert.equal('cables' in normalizeCircuit({ parts: [], wires: [] }), false);
  assert.deepEqual(normalizeCircuit({ parts: [], wires: [], cables: [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }] }).cables, [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }]);
});

test('#6328 a cable added between the two boards\' UARTs; its refusals', () => {
  const { sys, m } = setup();
  const r = addCable(m, sys, { a: 'esp.UART2', b: 'fpga.uart' }, { isBoard });
  assert.deepEqual([r.error, r.id, r.model.cables], [undefined, 'c1', [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }]]);
  const no = (e) => addCable(r.model, sys, e, { isBoard }).error;
  assert.equal(no({ a: 'esp.UART2', b: 'fpga.uart' }), 'esp.UART2 is on c1 already: an interface joins one cable or link');
  assert.equal(no({ a: 'esp.UART2', b: 'esp.UART2' }), 'a cable joins two boards: esp.UART2 and esp.UART2 are both of esp');
  assert.equal(no({ a: 'nobody.x', b: 'fpga.uart' }), 'no device \'nobody\' on the bench');
  assert.equal(no({ a: 'esp.SPI', b: 'fpga.uart' }), 'esp: no interface \'SPI\'');
  assert.equal(no({ a: 'esp', b: 'fpga.uart' }), '\'esp\' is not a cable\'s end: device.interface');
  // (a board not on the bench)
  const off = { ...r.model, parts: r.model.parts.filter((p) => p.id !== 'B1'), cables: [] };
  assert.equal(addCable(off, sys, { a: 'esp.UART2', b: 'fpga.uart' }, { isBoard }).error, 'fpga: its board is not on the bench (a board part labelled fpga)');
  // (an interface on a stored link)
  const linked = { ...sys, links: [{ id: 'serial', kind: 'uart', a: 'esp.UART2', b: 'fpga.uart' }] };
  assert.equal(cableRefusal(linked, m, { a: 'esp.UART2', b: 'fpga.uart' }, { isBoard }), 'esp.UART2 is on serial already: an interface joins one cable or link');
  assert.equal(addCable(m, sys, { a: 'esp.UART2', b: 'fpga.uart', id: 'E1' }, { isBoard }).error, 'E1: the circuit has a part, a wire, a cable or a link named so');
  // (deleted, by its own function and as any item)
  assert.deepEqual(deleteCable(r.model, 'C1').model.cables, []);
  assert.equal(deleteCable(r.model, 'c9').error, 'no cable c9 in the circuit');
  assert.equal('cables' in deleteItem(r.model, 'c1').model, false);
});

test('#6701 an MQTT link: a board\'s MQTT interface to the broker\'s, kept by the broker\'s part (no cable); its refusals; deleted as any item', () => {
  const m = normalizeCircuit({ name: 'bench', wires: [], parts: [{ id: 'RP1', type: 'pico-w', x: 0, y: 0, label: 'w' }, { id: 'RP2', type: 'pico-w', x: 0, y: 40, label: 'v' },
    { id: 'MB1', type: 'mqtt-broker', x: 60, y: 0, label: 'broker' }] });
  const isNode = (t) => ['board', 'node'].includes(partDef(t)?.kind);
  const sys = (x) => benchModelOf(x, { defOf: partDef });
  // (made, its client's end first whichever end is given first)
  const r = addCable(m, sys(m), { a: 'broker.mqtt', b: 'w.mqtt' }, { isBoard: isNode });
  assert.deepEqual([r.error, r.id, r.model.parts.find((p) => p.id === 'MB1').links, r.model.cables], [undefined, 'c1', [{ id: 'c1', a: 'w.mqtt', b: 'broker.mqtt' }], undefined]);
  assert.deepEqual(sys(r.model).links, [{ id: 'c1', kind: 'mqtt', a: 'w.mqtt', b: 'broker.mqtt' }]);
  // (the broker's interface every client's end: a second link; a client's once; two boards' refused)
  const r2 = addCable(r.model, sys(r.model), { a: 'v.mqtt', b: 'broker.mqtt', id: 'net2' }, { isBoard: isNode });
  assert.deepEqual(r2.model.parts.find((p) => p.id === 'MB1').links.map((l) => l.id), ['c1', 'net2']);
  const no = (e) => addCable(r2.model, sys(r2.model), e, { isBoard: isNode }).error;
  assert.equal(no({ a: 'w.mqtt', b: 'broker.mqtt' }), 'w.mqtt is on c1 already: an interface joins one cable or link');
  assert.equal(no({ a: 'w.mqtt', b: 'v.mqtt' }), 'w.mqtt and v.mqtt: an MQTT link joins a board\'s MQTT interface to an MQTT broker\'s');
  assert.equal(addCable(r.model, sys(r.model), { a: 'v.mqtt', b: 'broker.mqtt', id: 'C1' }, { isBoard: isNode }).error, 'C1: the circuit has a part, a wire, a cable or a link named so');
  // (deleted as any item: the broker's part's link)
  assert.deepEqual(deleteItem(r2.model, 'C1').model.parts.find((p) => p.id === 'MB1').links, [{ id: 'net2', a: 'v.mqtt', b: 'broker.mqtt' }]);
  assert.equal(deleteItem(r2.model, 'c9').error, 'no part, wire or cable c9 in the circuit');
});

test('#6328 its wires: the UART\'s TX crossed with RX, on the ESP32\'s and the Basys2\'s pins, as the System\'s wiring resolves them', () => {
  const { sys, m } = setup([{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }]);
  assert.deepEqual(benchLinks(sys, m), [{ id: 'c1', kind: 'uart', a: 'esp.UART2', b: 'fpga.uart' }]);
  const r = analyzeSystem(sys, { circuits: { 'bench.circ.json': m }, constraints: CONS });
  assert.deepEqual(r.diags.filter((d) => d.severity === 'error'), []);
  const ws = r.wires.filter((w) => w.link === 'c1');
  assert.deepEqual(ws.map((w) => [w.signal, `${w.from.node}.${w.from.pin}`, `${w.to.node}.${w.to.pin}`, w.to.loc ?? w.from.loc]), [['TX', 'esp.GPIO17', 'fpga.rx', 'J3'], ['TX', 'fpga.tx', 'esp.GPIO16', 'A3']]);
  const pinsOf = (p) => partPins(p).map((q) => ({ ...q, ...partDef(p.type).pins.find((x) => x.n === q.n) , x: q.x, y: q.y }));
  const [c] = cableWires(m, r.wires, pinsOf, isBoard);
  // (the reference: the board parts' own pins of those names and package pins)
  const pin = (id, f) => { const p = m.parts.find((x) => x.id === id), q = partDef(p.type).pins.find(f), g = partPins(p).find((x) => x.n === q.n); return { part: id, n: q.n, x: g.x, y: g.y }; };
  assert.deepEqual(c, { cable: 'c1', kind: 'uart', missing: [], warnings: [], bend: null, wires: [
    { signal: 'TX', from: pin('E1', (q) => q.name === 'GPIO17'), to: pin('B1', (q) => q.loc === 'J3') },
    { signal: 'TX', from: pin('B1', (q) => q.loc === 'A3'), to: pin('E1', (q) => q.name === 'GPIO16') }] });
});

test('#5498 a cable marked as through a level shifter: kept as written, on its link too; not marked, nothing written; refused', () => {
  const m = normalizeCircuit({ parts: [], wires: [], cables: [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart', bend: [3, -2] }] });
  const r = setCableShifter(m, 'C1', true);
  assert.deepEqual(r.model.cables, [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart', bend: [3, -2], shifter: true }]);
  assert.deepEqual(normalizeCircuit(JSON.parse(JSON.stringify(r.model))).cables, r.model.cables, 'written and read back');
  assert.deepEqual(setCableBend(r.model, 'c1', [0, 0]).model.cables, [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart', shifter: true }], 'its route moved: the mark kept');
  assert.deepEqual(setCableShifter(r.model, 'c1', false).model.cables, m.cables);
  assert.deepEqual(normalCables([{ id: 'c1', a: 'a.b', b: 'c.d', shifter: 'yes' }]), [{ id: 'c1', a: 'a.b', b: 'c.d' }]);
  assert.deepEqual(benchLinks({ nodes: [{ id: 'esp', interfaces: [{ name: 'UART2', kind: 'uart' }] }, { id: 'fpga', interfaces: [{ name: 'uart', kind: 'uart' }] }] }, r.model), [{ id: 'c1', kind: 'uart', a: 'esp.UART2', b: 'fpga.uart', shifter: true }]);
  assert.equal(setCableShifter(m, 'c2', true).error, 'no cable c2 in the circuit');
  assert.equal(setCableShifter(m, 'c1', 'yes').error, 'shifter: true (the cable goes through a level shifter) or false');
});

test('#7818 a cable\'s route moved: its bend kept as written, [0, 0] its own; refused; it follows its boards (its wires the same, its bend too)', () => {
  const { sys, m } = setup([{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }]);
  const r = setCableBend(m, 'C1', [3, -2]);
  assert.deepEqual(r.model.cables, [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart', bend: [3, -2] }]);
  assert.deepEqual(normalizeCircuit(JSON.parse(JSON.stringify(r.model))).cables, r.model.cables, 'written and read back');
  assert.deepEqual(setCableBend(r.model, 'c1', [0, 0]).model.cables, [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }], 'its own route: no bend written');
  // (refused: no such cable; not two whole numbers within ±400)
  const why = 'bend: [dx, dy], two whole numbers of grid steps (at most 400 each way), the cable\'s middle moved by';
  assert.equal(setCableBend(m, 'c9', [1, 1]).error, 'no cable c9 in the circuit');
  for (const b of [[1.5, 0], [1], [401, 0], 'x', null, [1, '2']]) assert.equal(setCableBend(m, 'c1', b).error, why, JSON.stringify(b));
  // (as written: a bend not two whole numbers, or [0, 0], dropped)
  assert.deepEqual(normalCables([{ id: 'c1', a: 'a.b', b: 'c.d', bend: [0, 0] }, { id: 'c2', a: 'a.b', b: 'c.d', bend: [1.5, 2] }, { id: 'c3', a: 'a.b', b: 'c.d', bend: [-4, 0] }]),
    [{ id: 'c1', a: 'a.b', b: 'c.d' }, { id: 'c2', a: 'a.b', b: 'c.d' }, { id: 'c3', a: 'a.b', b: 'c.d', bend: [-4, 0] }]);
  // (its boards moved: its wires on their pins where they are now, its bend the same, relative to them)
  const pinsOf = (p) => partPins(p).map((q) => ({ ...q, ...partDef(p.type).pins.find((x) => x.n === q.n), x: q.x, y: q.y }));
  const wiresOf = (mm) => cableWires(mm, analyzeSystem(sys, { circuits: { 'bench.circ.json': mm }, constraints: CONS }).wires, pinsOf, isBoard)[0];
  const moved = { ...r.model, parts: r.model.parts.map((p) => ({ ...p, x: p.x + 5, y: p.y + 7 })) };
  const [a, b] = [wiresOf(r.model), wiresOf(moved)];
  assert.deepEqual([a.bend, b.bend], [[3, -2], [3, -2]]);
  assert.deepEqual(b.wires.map((w) => [w.from.x - 5, w.from.y - 7, w.to.x - 5, w.to.y - 7]), a.wires.map((w) => [w.from.x, w.from.y, w.to.x, w.to.y]));
});

test('#6328 the System\'s check: a refused cable said as its bench\'s error, not a link', () => {
  const { sys, m } = setup([{ id: 'c1', a: 'esp.UART2', b: 'fpga.nope' }, { id: 'serial', a: 'esp.UART2', b: 'fpga.uart' }]);
  const stored = { ...sys, links: [{ id: 'serial', kind: 'gpio', a: 'x.y', b: 'z.w' }] };
  const r = analyzeSystem(stored, { circuits: { 'bench.circ.json': m }, constraints: CONS });
  const mine = r.diags.filter((d) => d.ref?.id === 'bench').map((d) => d.message);
  assert.ok(mine.includes('bench: its cable c1: fpga: no interface \'nope\''), mine.join('\n'));
  assert.ok(mine.includes('bench: its cable serial: the bench has a cable named serial'), mine.join('\n'));
  assert.equal(r.wires.filter((w) => w.link === 'c1').length, 0);
});

// Unit tests (#11303): core/part-names.js, what a message calls a part of a circuit: the circuit's check, the bench's (what stops
// its Try it) and a run's messages say one name for one fault, a device's its label's; in Portuguese too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameOf, namedNets } from '../core/part-names.js';
import { normalizeCircuit } from '../core/circuit.js';
import { checkCircuit } from '../core/circuit-check.js';
import { circuitNets, netText } from '../core/circuit-net.js';
import { createCircuitSim, runMessages } from '../core/circuit-sim.js';
import './ui/core-hooks.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const part = (id, type, label, x = 0) => ({ id, type, x, y: 0, ...(label ? { label } : {}) });

test('#11303 nameOf: a board, a chip and an instrument by their label; no label, and another part, by the id', () => {
  const m = normalizeCircuit({ name: 'b', parts: [part('F1', 'fpga-basys2', 'left'), part('F2', 'fpga-basys2', null, 900), part('A1', 'arduino-uno', 'uno', 1800), part('S1', 'logic-switch', 'a', 2700), part('MB1', 'mqtt-broker', 'broker', 2800)] });
  assert.deepEqual(m.parts.map(nameOf), ['left', 'F2', 'uno', 'S1', 'broker']);
});

test('#11303 namedNets: the nets as they are but their devices\' pins named; none to name, the same nets', () => {
  const m = normalizeCircuit({ name: 'b', parts: [part('A1', 'arduino-uno', 'uno')] }), nets = circuitNets(m), named = namedNets(m, nets);
  assert.deepEqual(named.nets.map((n) => n.pins.map(({ who, ...q }) => q)), nets.nets.map((n) => n.pins));
  assert.ok(named.nets.every((n) => n.pins.every((q) => q.part === 'A1' && q.who === 'uno')));
  assert.equal(named.pinNet, nets.pinNet);
  assert.ok(named.nets.some((n) => netText(n) === 'uno D2'));
  const alone = normalizeCircuit({ name: 'b', parts: [part('S1', 'logic-switch', 'a')] }), its = circuitNets(alone);
  assert.equal(namedNets(alone, its), its);
});

test('#11303 a run\'s short names the board as its Check does', () => {
  const m = normalizeCircuit({ name: 'b', parts: [part('A1', 'arduino-uno', 'uno'), part('S1', 'logic-switch', 'a', 900)] });
  const at = (id, name) => { const n = circuitNets(m), i = n.nets.findIndex((x) => x.pins.some((q) => q.part === id && q.name === name)); return n.nets[i].points[0].split(',').map(Number); };
  const w = normalizeCircuit({ ...m, wires: [{ id: 'w1', points: [at('A1', 'GND'), at('S1', 'out')] }] });
  const said = checkCircuit(w).map((d) => d.message).filter((x) => /^Short circuit/.test(x));
  const sim = createCircuitSim(w); sim.run(); sim.set?.('S1', 1); const r = sim.run();
  const run = runMessages(sim, r).filter((x) => /Short circuit/.test(x));
  for (const x of [...said, ...run]) assert.doesNotMatch(x, /\bA1\b/, x);
  assert.ok(run.length === 1 && /\buno\b/.test(run[0]), run.join('\n'));
});

test('#11303 the bench\'s shorts in Portuguese: what stops its run, one a run came to, a pin of a cable\'s and of the circuit\'s', () => {
  for (const [en, pt] of [
    ['bench: Short circuit: basys2 LED1 and S2 out drive one net (a short whenever they differ)', 'bench: Curto-circuito: basys2 LED1 e S2 out comandam uma rede (um curto-circuito sempre que forem diferentes)'],
    ["bench: Short circuit: fpga LED1 drives the supply's − rail", 'bench: Curto-circuito: fpga LED1 comanda a linha − da fonte'],
    ['bench: a short circuit at 2.188 µs: uno D2, uno pin 23 (5V) driven to 0 and 1 at once', 'bench: um curto-circuito aos 2.188 µs: uno D2, uno pino 23 (5V) levado a 0 e a 1 ao mesmo tempo'],
    ['Short circuit at 100 ns: fpga JB1, U1 pin 3 (1Y) driven to 0 and 1 at once', 'Curto-circuito aos 100 ns: fpga JB1, U1 pino 3 (1Y) levado a 0 e a 1 ao mesmo tempo'],
    ["bench: fpga's rx is both the link console's and the circuit's (fpga JA3)", 'bench: rx de fpga é da ligação console e também do circuito (fpga JA3)'],
  ]) assert.equal(t(en), pt);
});

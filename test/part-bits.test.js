// A part package's interactive bits and test vectors (#6394, phase 3: core/part-check-bits.js, core/part-bits.js): a
// module drawn only with a switch, a button, an LED and a display, each the library's kind (inputs driving their pins,
// lamps lit by theirs): played in Try it's engine, its bits the circuit's ports, its HDL compiled with no warnings, the
// same outputs; a chip's LED on its output; the grammar's refusals; the test vectors run on a table, a state machine and
// a module's switches, their outcome in the import's lines, its warnings and its info.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkPart, checkPartText, partFile, PartError } from '../core/part-check.js';
import { partDefOf, partPackagesOf, importPartText } from '../core/part-package.js';
import { runPartTests } from '../core/part-bits.js';
import { useProjectParts } from '../core/circuit-kicad.js';
import { setProjectParts, partDef, partPins } from '../core/circuit-parts.js';
import { partInfo } from '../core/circuit-part-info.js';
import { checkCircuit } from '../core/circuit-check.js';
import { createCircuitSim } from '../core/circuit-sim.js';
import { generateCircuit } from '../core/circuit-hdl.js';
import { circuitPorts, newCircuit, normalizeCircuit } from '../core/circuit.js';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';

const MAJ3 = fs.readFileSync(new URL('./fixtures/parts/maj3.silinx-part.json', import.meta.url), 'utf8');
const TOGGLE = fs.readFileSync(new URL('./fixtures/parts/toggle.silinx-part.json', import.meta.url), 'utf8');
const store = (files) => ({ fileTree: async () => Object.keys(files), readFile: async (_, f) => files[f], writeFile: async (_, f, t) => { files[f] = t; } });
beforeEach(() => setProjectParts([]));
const refused = (m, reason) => assert.throws(() => checkPart(m), (e) => e instanceof PartError && e.message === reason, reason);

// a module drawn only: a switch on S, a button on B, an LED from S to GND, a display on its segments' pins
const PINS = [{ n: 1, name: 'GND', dir: 'gnd' }, { n: 2, name: 'S', dir: 'out' }, { n: 3, name: 'B', dir: 'out' }, ...'ABCDEFG'.split('').map((c, i) => ({ n: 4 + i, name: `S${c}`, dir: 'in' })), { n: 11, name: 'COM', dir: 'in' }];
const BOARD = { format: 'silinx-part', version: 1, id: 'board', name: 'A play board', number: 'PB1', footprint: 'PinHeader_1x11_P2.54mm', pins: PINS, behaviour: { kind: 'drawn' },
  bits: [{ kind: 'switch', name: 'sw', pin: 'S', at: [1, -1] }, { kind: 'button', name: 'go', pin: 'B', at: [2, -1] }, { kind: 'led', name: 'on', anode: 'S', cathode: 'GND', color: 'green', at: [0, -1] },
    { kind: 'seg7', name: 'd', segments: ['SA', 'SB', 'SC', 'SD', 'SE', 'SF', 'SG'], common: 'COM', type: 'cathode', at: [5, -2] }],
  tests: [{ set: { sw: '1' }, expect: { S: '1', B: '0' } }, { set: { go: '1' }, expect: { S: '1', B: '1' } }, { set: { sw: '0', go: '0' }, expect: { S: '0', B: '0' } }] };

test('#6394 bits: written back; the library\'s lamps, inputs and sources; the grammar\'s refusals', () => {
  const p = checkPart(BOARD);
  assert.deepEqual(JSON.parse(partFile(p).text).bits, BOARD.bits);
  assert.deepEqual(checkPartText(partFile(p).text), p);
  const d = partDefOf('parts/board.silinx-part.json', p);
  assert.deepEqual(d.inputs, [{ k: 'sw', kind: 'level' }, { k: 'go', kind: 'momentary' }]);
  assert.deepEqual(d.sources, [{ pin: 2, input: 0 }, { pin: 3, input: 1 }]);
  assert.deepEqual(d.lamps, [{ name: 'on', a: 2, k: 1 }, ...'abcdefg'.split('').map((s, i) => ({ name: `d_${s}`, a: 4 + i, k: 11 }))]);
  const B = (bits) => ({ ...BOARD, bits, tests: undefined });
  refused(B([{ kind: 'buzzer', name: 'x', at: [0, 0] }]), 'bit 1 is not an object whose "kind" is one of led, seg7, switch, button, text, pot, serial');
  refused(B([{ kind: 'led', name: 'X', anode: 'S', cathode: 'GND', color: 'red', at: [0, 0] }]), 'bit 1\'s "name" is not 1 to 8 lower-case letters and digits, starting with a letter');
  refused(B([{ kind: 'led', name: 'a', anode: 'S', cathode: 'GND', color: 'pink', at: [0, 0] }]), 'bit a\'s "color" is not one of red, green, yellow, blue, white');
  refused(B([{ kind: 'led', name: 'a', anode: 'S', cathode: 'S', color: 'red', at: [0, 0] }]), 'bit a\'s anode and cathode are one pin');
  refused(B([{ kind: 'led', name: 'a', anode: 'NOPE', cathode: 'S', color: 'red', at: [0, 0] }]), 'bit a\'s anode "NOPE" is no pin\'s name');
  refused(B([{ kind: 'led', name: 'a', anode: 'S', cathode: 'GND', color: 'red', at: [0, 100] }]), 'bit a\'s "at" is not [x, y] in half steps of the grid, from -40 to 40');
  refused(B([{ kind: 'led', name: 'a', anode: 'S', cathode: 'GND', color: 'red', at: [0.3, 0] }]), 'bit a\'s "at" is not [x, y] in half steps of the grid, from -40 to 40');
  refused(B([{ kind: 'led', name: 'a', anode: 'S', cathode: 'GND', color: 'red', at: [0, 0], onclick: 'x' }]), 'bit a has "onclick", which a part may not have');
  refused(B([{ kind: 'switch', name: 'a', pin: 'SA', at: [0, 0] }]), 'bit a\'s pin SA is in, not out: a switch drives it');
  refused(B([{ kind: 'switch', name: 'a', pin: 'S', at: [0, 0] }, { kind: 'button', name: 'b', pin: 'S', at: [0, 0] }]), 'bit b\'s pin S is driven by another bit');
  refused(B([{ kind: 'switch', name: 'a', pin: 'S', at: [0, 0] }, { kind: 'switch', name: 'a', pin: 'B', at: [0, 0] }]), 'the bit a is listed twice');
  refused(B([{ kind: 'seg7', name: 'd', segments: ['SA'], common: 'COM', type: 'cathode', at: [0, 0] }]), 'bit d\'s "segments" is not the pins of its segments a to g');
  refused(B([{ kind: 'seg7', name: 'd', segments: ['SA', 'SA', 'SC', 'SD', 'SE', 'SF', 'SG'], common: 'COM', type: 'cathode', at: [0, 0] }]), 'bit d\'s segments and common are not each a pin of its own');
  refused(B(Array.from({ length: 17 }, (_, k) => ({ kind: 'led', name: `l${k}`, anode: 'S', cathode: 'GND', color: 'red', at: [0, 0] }))), '"bits" is not a list of at most 16 bits');
  // a chip's outputs are its behaviour's: no switch on them
  refused({ ...JSON.parse(MAJ3), bits: [{ kind: 'switch', name: 's', pin: 'Y', at: [0, 1] }] }, 'bit s: a switch drives its pin, a part drawn only\'s (a chip\'s outputs are its behaviour\'s)');
  // the tests' grammar
  const T = (tests) => ({ ...BOARD, tests });
  refused(T([]), '"tests" is not a list of 1 to 256 steps');
  refused(T([{ set: { S: '1' } }]), 'test step 1\'s "set" has "S", which is not one of its inputs (SA, SB, SC, SD, SE, SF, SG, COM, sw, go)');
  refused(T([{ expect: { SA: '1' } }]), 'test step 1\'s "expect" has "SA", which is not one of its outputs (S, B)');
  refused(T([{ set: { sw: 'Z' } }]), 'test step 1\'s "set"\'s sw is not "0" or "1"');
  refused(T([{ set: {}, run: 'x' }]), 'test step 1 has "run", which a part may not have');
});

const LANGS = ['vhdl', 'verilog'];
const file = (lang) => (lang === 'vhdl' ? 'dut.vhd' : 'dut.v');
const hdlDiags = (lang, code, top) => { const lib = compile([{ path: file(lang), text: code }]); const d = elaborate(lib, top); return [...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true })].map((e) => `${e.severity}: ${e.message}`); };

test('#6394 a module\'s bits in a circuit: played in Try it\'s engine, the circuit\'s ports, its HDL with no warnings; no "drawn only" warning', async () => {
  const path = 'parts/board.silinx-part.json';
  await useProjectParts(store({ [path]: partFile(checkPart(BOARD)).text }), 'p');
  const m = newCircuit('pb', 'vhdl', { breadboard: false });
  // (S wired to an LED of the library's too: the switch's pin read outside the part)
  m.parts.push({ id: 'M1', type: path, x: 0, y: 0, label: 'brd' }, { id: 'P1', type: 'supply', x: -10, y: 0 }, { id: 'D1', type: 'led', x: 1, y: 4 });
  const pin = new Map(partPins(m.parts[0]).map((q) => [q.n, [q.x, q.y]]));
  m.wires.push({ id: 'w1', points: [[-10, 1], pin.get(1)] }, { id: 'w2', points: [[-10, 1], pin.get(11)] }, { id: 'w3', points: [pin.get(3), pin.get(4)] }, { id: 'w4', points: [pin.get(4), pin.get(5)] },
    { id: 'w5', points: [pin.get(2), [1, 4]] }, { id: 'w6', points: [[2, 4], [2, 6], [-10, 6], [-10, 1]] });
  const c = normalizeCircuit(m);
  assert.deepEqual(checkCircuit(c), [], 'its bits work: no "drawn only" warning');
  const ports = circuitPorts(c);
  assert.deepEqual(ports.inputs.map((x) => x.name), ['brd_sw', 'brd_go']);
  assert.deepEqual(ports.outputs.map((x) => x.name), ['brd_on', ...'abcdefg'.split('').map((s) => `brd_d_${s}`), 'D1']);
  const sim = createCircuitSim(c);
  sim.run();
  assert.deepEqual([sim.leds().M1[0], sim.leds().M1[1]], ['off', 'off']);
  sim.set('M1', true, 0); sim.run();
  assert.equal(sim.leds().M1[0], 'on', 'the switch lights the LED');
  sim.set('M1', true, 1); sim.run();
  assert.deepEqual(sim.leds().M1.slice(1, 3), ['on', 'on'], 'the button drives the segments a and b');
  for (const lang of LANGS) assert.deepEqual(hdlDiags(lang, generateCircuit(c, lang).code, 'pb'), [], `${lang}: no warnings`);
  const info = partInfo(path);
  assert.equal(info.about, 'Drawn: its LEDs, displays, switches, buttons, texts and potentiometers work in Try it; it has no other logic.');
  assert.deepEqual(info.pkg.tests, { total: 3, failed: 0 });
});

test('#6394 test vectors: run on a table, a state machine and a module\'s switches; their outcome in the import\'s lines, the warnings and the info', async () => {
  const maj = JSON.parse(MAJ3);
  const ok = checkPart({ ...maj, tests: [{ set: { A: '1', B: '1' }, expect: { Y: '1' } }, { set: { B: '0' }, expect: { Y: '0' } }, { set: { C: '1' }, expect: { Y: '1' } }] });
  assert.deepEqual(runPartTests(ok), { total: 3, failed: [] });
  const bad = checkPart({ ...maj, tests: [{ set: { A: '1' }, expect: { Y: '1' } }, { set: { B: '1' }, expect: { Y: '0' } }] });
  assert.deepEqual(runPartTests(bad), { total: 2, failed: ['step 1: Y is 0, not 1', 'step 2: Y is 1, not 0'] });
  // a state machine's, its clock a step low then high
  const tg = JSON.parse(TOGGLE);
  const steps = [{ set: { RST: '1', CLK: '0' } }, { set: { CLK: '1' }, expect: { Q: '0' } }, { set: { RST: '0', T: '1', CLK: '0' } }, { set: { CLK: '1' }, expect: { Q: '1' } }, { set: { CLK: '0' } }, { set: { CLK: '1' }, expect: { Q: '0' } }];
  const files = {};
  const r = await importPartText(store(files), 'p', JSON.stringify({ ...tg, tests: steps }));
  assert.deepEqual(r.lines, ['parts/toggle.silinx-part.json written: TGL1, Toggle: a state machine of 2 state(s) and 2 transition(s), its delay 15 ns; its 6 test step(s) pass']);
  const r2 = await importPartText(store(files), 'p', JSON.stringify({ ...maj, tests: [{ set: { A: '1' }, expect: { Y: '1' } }] }));
  assert.deepEqual(r2.lines, ['parts/maj3.silinx-part.json written: MAJ3, Majority of three: a truth table of 3 input(s) and 1 output(s), its delay 20 ns; 1 of its 1 test step(s) fail',
    'WARNING: maj3: its test step 1: Y is 0, not 1']);
  // read with the project's parts: the warning, the info
  const k = await partPackagesOf(files);
  assert.deepEqual(k.notes, ['parts/maj3.silinx-part.json: its test step 1: Y is 0, not 1']);
  assert.deepEqual(k.defs.map((d) => d.pkg.tests), [{ total: 1, failed: 1, first: 'step 1: Y is 0, not 1' }, { total: 6, failed: 0 }]);
  // more than three steps that fail: the first three, then how many more
  const many = checkPart({ ...maj, tests: Array.from({ length: 5 }, () => ({ expect: { Y: '1' } })) });
  assert.equal(runPartTests(many).failed.length, 5);
  const r3 = await importPartText(store({}), 'p', partFile(many).text);
  assert.deepEqual(r3.warnings, ['its test step 1: Y is 0, not 1', 'its test step 2: Y is 0, not 1', 'its test step 3: Y is 0, not 1', 'its tests: 2 more step(s) fail']);
});

test('#6394 a chip\'s LED on its output: lit by its table in the engine', async () => {
  const maj = JSON.parse(MAJ3);
  const path = 'parts/maj3.silinx-part.json';
  await useProjectParts(store({ [path]: partFile(checkPart({ ...maj, bits: [{ kind: 'led', name: 'y', anode: 'Y', cathode: 'GND', color: 'yellow', at: [1, -1.5] }] })).text }), 'p');
  assert.deepEqual(partDef(path).lamps, [{ name: 'y', a: 5, k: 4 }]);
  const m = newCircuit('ml', 'vhdl', { breadboard: false });
  m.parts.push({ id: 'U1', type: path, x: 0, y: 0 }, { id: 'P1', type: 'supply', x: -10, y: -10 });
  const pin = new Map(partPins(m.parts[0]).map((q) => [q.n, [q.x, q.y]]));
  m.wires.push({ id: 'w1', points: [[-10, -10], pin.get(8)] }, { id: 'w2', points: [[-10, -9], pin.get(4)] }, { id: 'w3', points: [[-10, -10], pin.get(1), pin.get(2)] });
  const sim = createCircuitSim(normalizeCircuit(m));
  sim.run(); sim.run();
  assert.equal(sim.leds().U1, 'on', 'A and B high (C floating, a TTL input: high): its output and its LED lit');
});

test('#6503 a text display: the text of its pins\' levels, ? while one is unknown; its grammar; in a circuit, shownTexts', async () => {
  const { shownTexts } = await import('../core/part-bits.js');
  const { bitText } = await import('../core/part-text.js');
  const B = (bits) => ({ ...BOARD, bits, tests: undefined });
  const st = { kind: 'text', name: 'st', pins: ['S', 'B'], texts: { '00': 'IDLE', '10': 'ON', '11': 'BOTH' }, at: [0, -3] };
  const p = checkPart(B([{ kind: 'switch', name: 'sw', pin: 'S', at: [1, -1] }, { kind: 'button', name: 'go', pin: 'B', at: [2, -1] }, st]));
  assert.deepEqual(p.bits[2], st);
  const lv = (o) => (name) => o[name];
  assert.equal(bitText(st, lv({ S: '1', B: '0' })), 'ON');
  assert.equal(bitText(st, lv({ S: '0', B: '1' })), '', 'a combination with no text: none');
  assert.equal(bitText(st, lv({ S: 'Z', B: '0' })), '?');
  assert.equal(bitText(st, lv({ S: 'X', B: '0' })), '?');
  refused(B([{ ...st, pins: [] }]), 'bit st\'s "pins" is not a list of 1 to 3 pins\' names');
  refused(B([{ ...st, pins: ['S', 'S'] }]), 'bit st\'s pins are not each a pin of its own');
  refused(B([{ ...st, texts: {} }]), 'bit st\'s "texts" is not an object of its pins\' levels and their texts');
  refused(B([{ ...st, texts: { 1: 'x' } }]), 'bit st\'s "texts" has "1", not the levels of its 2 pin(s) (0 and 1)');
  refused(B([{ ...st, texts: { '00': 'x'.repeat(17) } }]), 'bit st\'s text for 00 is not a text of 1 to 16 characters on one line');
  refused(B([{ ...st, texts: { '00': 'a\nb' } }]), 'bit st\'s text for 00 is not a text of 1 to 16 characters on one line');
  refused(B([{ ...st, texts: { '00': 'evil\u202egnp' } }]), 'bit st\'s text for 00 is not a text of 1 to 16 characters on one line');
  refused(B([{ ...st, color: 'red' }]), 'bit st has "color", which a part may not have');
  // a name that is HTML: a text, kept as written
  assert.equal(checkPart(B([{ ...st, texts: { '00': '<b onclick=x>' } }])).bits[0].texts['00'], '<b onclick=x>');
  // in a circuit: its text follows the switch
  const path = 'parts/board.silinx-part.json';
  await useProjectParts(store({ [path]: partFile(p).text }), 'p');
  const m = newCircuit('tx', 'vhdl', { breadboard: false });
  m.parts.push({ id: 'M1', type: path, x: 0, y: 0 }, { id: 'P1', type: 'supply', x: -10, y: 0 });
  m.wires.push({ id: 'w1', points: [[-10, 1], [0, 0]] });   // (its GND, pin 1, on the supply's −)
  const c = normalizeCircuit(m), sim = createCircuitSim(c);
  sim.run();
  const shown = () => shownTexts(c.parts, partDef, (id, n) => sim.pin(id, n));
  assert.deepEqual(shown(), { 'M1.st': 'IDLE' });
  sim.set('M1', true, 0); sim.run();
  assert.deepEqual(shown(), { 'M1.st': 'ON' });
  sim.set('M1', true, 1); sim.run();
  assert.deepEqual(shown(), { 'M1.st': 'BOTH' });
});

test('#6513 a potentiometer: its grammar; solved by the analog side, its position what it senses (0 % to 100 %: its wiper from one end to the other)', async () => {
  const PINS3 = [{ n: 1, name: 'VCC', dir: 'vcc' }, { n: 2, name: 'OUT', dir: 'out' }, { n: 3, name: 'GND', dir: 'gnd' }];
  const pot = { kind: 'pot', name: 'knob', ends: ['GND', 'VCC'], wiper: 'OUT', ohms: 10000, at: [1, -2] };
  const P3 = (bits) => ({ format: 'silinx-part', version: 1, id: 'joy', name: 'A knob', number: 'KNB', footprint: 'PinHeader_1x03_P2.54mm', pins: PINS3, behaviour: { kind: 'drawn' }, bits });
  const p = checkPart(P3([pot]));
  assert.deepEqual(p.bits[0], pot);
  const d = partDefOf('parts/joy.silinx-part.json', p);
  assert.deepEqual([d.pots, d.analog, d.sense.map((x) => [x.prop, x.min, x.max, x.default])], [[{ name: 'knob', a: 3, w: 2, b: 1, ohms: 10000 }], true, [['knob', 0, 100, 50]]]);
  refused(P3([{ ...pot, ends: ['GND'] }]), 'bit knob\'s "ends" is not its two ends\' pins');
  refused(P3([{ ...pot, wiper: 'GND' }]), 'bit knob\'s ends and wiper are not each a pin of its own');
  refused(P3([{ ...pot, ohms: 5 }]), 'bit knob\'s "ohms" is not a resistance from 100 to 1000000 Ω');
  refused(P3([{ ...pot, ohms: '1e4' }]), 'bit knob\'s "ohms" is not a resistance from 100 to 1000000 Ω');
  refused(P3([{ ...pot, wiper: 'NOPE' }]), 'bit knob\'s wiper "NOPE" is no pin\'s name');
  refused({ ...JSON.parse(MAJ3), bits: [{ ...pot, ends: ['A', 'B'], wiper: 'C' }] }, 'bit knob: a pot is a part drawn only\'s (a chip\'s pins are its behaviour\'s)');
  // in a circuit: its ends on the supply, its wiper on a voltmeter
  const path = 'parts/joy.silinx-part.json';
  await useProjectParts(store({ [path]: partFile(p).text }), 'p');
  const m = newCircuit('kn', 'vhdl', { breadboard: false });
  m.parts.push({ id: 'M1', type: path, x: 0, y: 0 }, { id: 'P1', type: 'supply', x: -10, y: 0 }, { id: 'VM1', type: 'voltmeter', x: 1, y: 4 });
  m.wires.push({ id: 'w1', points: [[-10, 0], [0, 0]] }, { id: 'w2', points: [[-10, 1], [-10, 3], [2, 3], [2, 0]] }, { id: 'w3', points: [[1, 0], [1, 4]] }, { id: 'w4', points: [[2, 4], [2, 6], [-10, 6], [-10, 1]] });
  const c = normalizeCircuit(m);
  assert.deepEqual(checkCircuit(c).map((x) => x.message), [], 'no "drawn only" warning: its pot works');
  const sim = createCircuitSim(c);
  sim.run();
  const volts = () => Math.round(sim.meters().VM1 * 100) / 100;
  assert.equal(volts(), 2.5, 'at 50 %: half the supply');
  assert.equal(sim.sensed('M1', 'knob'), 50);
  sim.setSensed('M1', 'knob', 100); sim.run();
  assert.equal(volts(), 5);
  sim.setSensed('M1', 'knob', 20); sim.run();
  assert.equal(volts(), 1);
  assert.throws(() => sim.setSensed('M1', 'knob', 150), { message: 'M1\'s knob: from 0 to 100 %' });
});

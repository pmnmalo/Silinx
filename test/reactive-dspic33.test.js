// A drawing's C on the dsPIC33EP512MU810 (#11169, core/reactive-c-pic24.js): the Explorer 16/32's pins with its module, its
// registers' names, what New Source and Import Source take; then each drawing of the examples and of the edge cases, with a
// program calling it, built by Silinx's XC16 (the pinned @silinx/xc16) with no warning, as a Build builds it, and
// run on silinx-pic24's dsPIC33, its outputs tick by tick those of the same drawing built for the PIC24 and run on the PIC24,
// and its model's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './xc16-example-build.mjs';   // (the package kept in the tests' shared folder)
import { XC16_DEVICES } from '../core/xc16-compile.js';
import { openXc16Steps, runOpenXc16Steps } from '../core/xc16-open-build.js';
import { TICK_MS } from '../core/reactive-c.js';
import { assignPic24Pins, generatePic24Unit, pic24Pin } from '../core/reactive-c-pic24.js';
import { drawingC, drawingCode } from '../core/drawing-code.js';
import { importRefusal, sourceTypeRefusal } from '../core/source-types.js';
import { mcuBoard } from '../core/bench-doc.js';
import { serverXc16 } from '../server/xc16-open.js';
import { Pic24Node } from '../packages/silinx-pic24/src/index.js';
import { DspicNode } from '../packages/silinx-pic24/src/dspic/index.js';
import { DSPIC33_FCY, dspic33Main, pic24Main } from './node-main-helpers.mjs';
import { randomVectors, runModel, timerModel } from './reactive-lib.mjs';
import { reactivePrograms } from './xc16-reactive-programs.mjs';

const BOARD = 'explorer-1632-dspic33', NAME = 'Explorer 16/32 (dsPIC33EP512MU810)';
const FSM = JSON.stringify({ format: 'silinx-fsm', name: 'blink', inputs: [], outputs: [{ name: 'led', width: 1 }], states: [{ name: 'S0' }], transitions: [] });

test('#11169 the ports\' pins on the dsPIC33\'s board: the buttons, the LEDs, then its module\'s free pins; its own pins warned of, RG2 and RG3 inputs only', () => {
  const pins = (i, o, g) => assignPic24Pins(i, o, g, BOARD);
  assert.deepEqual(['ra0', 'RF7', 'RG2', 'RA8'].map((p) => pic24Pin(p, BOARD)), ['RA0', null, 'RG2', null]);   // (RF7 the PIC24's alone)
  assert.deepEqual(pins([{ name: 'go', width: 1 }, { name: 'k', width: 4 }], [{ name: 'n', width: 9 }]),
    { pins: { go: ['RD6'], k: ['RD13', 'RD7', 'RA7', 'RG0'], n: ['RA0', 'RA1', 'RA2', 'RA3', 'RA4', 'RA5', 'RA6', 'RB2', 'RB3'] }, errors: [], warnings: [] });
  // (every pin given on its own: a pin of the chip, none the board uses, none an input only)
  const all = pins([], [{ name: 'w', width: 51 }]);
  assert.deepEqual([all.errors, all.warnings, new Set(all.pins.w).size], [[], [], 51]);
  assert.deepEqual(all.pins.w.filter((p) => !mcuBoard(BOARD).pins.includes(p) || ['RD12', 'RG2', 'RG3', 'RB0', 'RB1', 'RB6', 'RB7', 'RF4', 'RF5'].includes(p)), []);
  assert.deepEqual(pins([], [{ name: 'w', width: 64 }]).errors, ['The ports need 64 more pins: the board has 54 free']);
  // (the EEPROM's CS on RD12 with this module, on RG0 with the PIC24's)
  const cs = pins([{ name: 'a', width: 2 }], [{ name: 'y', width: 1 }], { a: ['RD12', 'RG2'], y: 'RG0' });
  assert.deepEqual([cs.errors, cs.warnings], [[], [`RD12 is the EEPROM's CS on the ${NAME}: 'a' on it disturbs it`]]);
  assert.deepEqual(pins([], [{ name: 'y', width: 1 }], { y: 'RG2' }).errors, ['RG2 is an input only: \'y\' is an output']);
  assert.deepEqual(pins([], [{ name: 'y', width: 1 }], { y: 'RF7' }).errors, ['\'RF7\' is not a pin of the dsPIC33EP512MU810 (RA0 to RG15)']);
});

test('#11169 a drawing in a dsPIC33\'s device: its C on this chip\'s registers, the PIC24\'s but its ANSELx; C++ refused; its sources and imports', () => {
  const node = { id: 'dspic', kind: 'mcu', board: BOARD, lang: 'c', interfaces: [] };
  const r = drawingCode('dspic/blink.fsm.json', FSM, { nodeLang: 'c', node });
  assert.deepEqual([r.errors, r.warnings, r.target, r.pins, r.ports.map((p) => [p.name, p.volts]), r.notMade], [[], [], 'dspic/blink.c', { led: ['RA0'] }, [['led', 3.3]], undefined]);
  const pic = drawingC('dspic/blink.fsm.json', FSM, { board: 'explorer-1632' });
  assert.ok(r.text.includes('  ANSELA &= ~(1u << 0);'));
  assert.equal(r.text.replaceAll('ANSELA', 'ANSA'), pic.text);
  const cpp = drawingC('dspic/blink.fsm.json', FSM, { lang: 'cpp', board: BOARD });
  assert.deepEqual([cpp.errors, cpp.notMade], [[`dspic/blink.fsm.json: the ${NAME}'s dsPIC33EP512MU810 runs C (XC16's): its device's language is C, not C++`], true]);
  // (a port named as one of its registers: renamed, said; the PIC24 has no ANSELA)
  const m = timerModel();
  m.inputs[0].name = 'ANSELA';
  m.arms[1].body[1].cond.name = 'ANSELA';
  assert.deepEqual([generatePic24Unit(m, { board: BOARD }).warnings, generatePic24Unit(m).warnings], [['\'ANSELA\' is a word of C or of XC16\'s device header, or a name of the sketch\'s: it is ANSELA_v in the sketch'], []]);
  for (const t of ['fsm', 'asm', 'petri', 'boolean']) assert.equal(sourceTypeRefusal('dspic33', t), null, t);
  assert.ok(sourceTypeRefusal('dspic33', 'schematic'));
  assert.equal(importRefusal('dspic33', 'a.fsm.json'), null);
});

const rowOf = (m, pins, node) => m.outputs.map((o) => [...pins[o.name]].reverse().map((p) => node.device.ports.driven(p) ?? 0).join('')).join('_');
// a program built (its files, { name: text }): its .hex, no message of the tools'
async function build(board, files) {
  const xc16 = await serverXc16(), log = [], enc = new TextEncoder();
  const src = Object.fromEntries(Object.entries(files).map(([f, t]) => [`src/${f}`, enc.encode(t)]));
  const steps = openXc16Steps({ id: 'p', mcpu: XC16_DEVICES[board].mcpu, units: Object.keys(src).sort() });
  const r = await runOpenXc16Steps(xc16, steps, src, { log: (l) => log.push(l) });
  assert.equal(r.code, 0, log.join('\n'));
  assert.deepEqual(log, [], 'no warning');
  const hex = r.out['out/p.hex'];
  return typeof hex === 'string' ? hex : new TextDecoder().decode(hex);
}
// its outputs after each tick, the inputs `vectors` on their pins
function run(Node, hex, m, pins, vectors) {
  const node = new Node({ hex }), rows = [];
  vectors.forEach((v, t) => {
    for (const i of m.inputs) pins[i.name].forEach((p, b) => node.setInput(p, Number((BigInt(v[i.name]) >> BigInt(b)) & 1n)));
    node.run((t + 1.5) * TICK_MS * 1e9);
    rows.push(rowOf(m, pins, node));
  });
  assert.deepEqual(node.messages().filter((x) => x.kind !== 'info'), [], `${m.name}: the emulator said nothing`);
  return { rows, fcy: node.fcy };
}

test('#11169 each kind of drawing built by @silinx/xc16 for the dsPIC33 with no warning and run on its emulator: its outputs the PIC24\'s and the model\'s, tick by tick', { timeout: 600000 }, async () => {
  const programs = reactivePrograms();
  assert.deepEqual(programs.map((p) => p.model.name), ['traffic', 'timer', 'alarm', 'lamps', 'edge_m', 'edge_a', 'edge_p', 'edge_t', 'blink']);
  for (const [k, { model: m, unit: pic }] of programs.entries()) {
    const unit = generatePic24Unit(m, { board: BOARD }), of = [{ module: m.name, file: unit.filename }], mark = 'its test\'s harness';
    assert.deepEqual([unit.errors, unit.warnings], [undefined, []], m.name);
    const vectors = randomVectors(m.inputs, 40, 61 + k), want = runModel(m, vectors);
    const ds = run(DspicNode, await build(BOARD, { [unit.filename]: unit.code, 'main.c': dspic33Main('dspic', of, { mark }) }), m, unit.pins, vectors);
    const p24 = run(Pic24Node, await build('explorer-1632', { [pic.filename]: pic.code, 'main.c': pic24Main('pic', of, { mark }) }), m, pic.pins, vectors);
    assert.equal(Math.round(ds.fcy), DSPIC33_FCY, 'its instruction clock the one its main.c counts on');
    assert.deepEqual(ds.rows, p24.rows, `${m.name}: as on the PIC24`);
    assert.deepEqual(ds.rows, want, `${m.name}: as its model`);
    assert.ok(new Set(want).size > 1, `${m.name}: its outputs change`);
  }
});

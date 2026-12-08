// The synchronous reactive model's C on the MSP430 LaunchPads (#7842, core/reactive-c-msp430.js): each drawing's unit of
// its node's program on the device's port registers (PxDIR, PxIN read, PxOUT written; the G2553's P2.6 and P2.7 port
// pins by their P2SEL, the FR2433's buttons pulled up, its pins' settings on by LOCKLPM5), built with a node's main.c
// (Timer_A's tick) by TI's msp430-elf-gcc in WebAssembly (@silinx/msp430-gcc, the tests' copy) with no warning, and run
// on silinx-msp430: every tick of Timer_A, the inputs on its pins, its outputs on its pins the model's (core/reactive.js),
// as the PIC24's are (test/reactive-pic24.test.js). The ports' pins: the board's buttons and LEDs first, then its free
// pins; the given ones checked, the board's own warned of; a name of msp430.h renamed. An empty drawing's unit built too
// (#7839); drawingC's on the LaunchPads (#7842: no "not made yet").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { drawingToReactive } from '../core/reactive-from.js';
import { TICK_MS } from '../core/reactive-c.js';
import { assignMsp430Pins, generateMsp430Unit, msp430Pin } from '../core/reactive-c-msp430.js';
import { drawingC } from '../core/drawing-code.js';
import { listedCode, withListed } from '../core/listed-code.js';
import { nodeMsp430 } from '../core/system-plan.js';
import { buildMsp430Node } from '../core/msp430-node-build.js';
import { mcuBoard } from '../core/system-doc.js';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';
import { msp430Main, MSP430_SMCLK } from './node-main-helpers.mjs';
import { Msp430Node, parseHex } from '../packages/silinx-msp430/src/index.js';
import { EDGES, EXAMPLE_DRAWINGS, randomVectors, readJson, runModel, timerModel } from './reactive-lib.mjs';

process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
const { serverMsp430Gcc } = await import('../server/msp430-gcc.js');

const modelOf = (kind, doc) => { const r = drawingToReactive(kind, doc); assert.equal(r.errors, undefined); return r.model; };
const MODELS = () => [...EXAMPLE_DRAWINGS.map(([kind, file]) => modelOf(kind, readJson(file))), ...EDGES.map(([kind, make]) => modelOf(kind, make())), timerModel()];
const BOARDS = ['msp-exp430g2et', 'msp-exp430fr2433'];
const rowOf = (model, pins, level) => model.outputs.map((o) => [...pins[o.name]].reverse().map(level).join('')).join('_');

test('#7842 the ports\' pins on the LaunchPads: the buttons and the LEDs first, then the free pins; the given ones checked, the board\'s own warned of', () => {
  assert.deepEqual([msp430Pin('p1.0'), msp430Pin('P2_7'), msp430Pin('P1_8'), msp430Pin('P3_0'), msp430Pin('P2_3', 'msp-exp430fr2433'), msp430Pin('P3_2', 'msp-exp430fr2433'), msp430Pin('D2')],
    ['P1_0', 'P2_7', null, null, 'P2_3', 'P3_2', null], 'P2_3 the FR2433\'s S1, on no header');
  const ins = [{ name: 'go', width: 1 }, { name: 'k', width: 2 }], outs = [{ name: 'led', width: 1 }, { name: 'n', width: 3 }];
  assert.deepEqual(assignMsp430Pins(ins, outs), { pins: { go: ['P1_3'], k: ['P1_4', 'P1_5'], led: ['P1_0'], n: ['P1_6', 'P2_1', 'P2_3'] }, errors: [], warnings: [] }, 'the G2ET: S1, D1, D2, D3');
  assert.deepEqual(assignMsp430Pins(ins, outs, {}, 'msp-exp430fr2433'), { pins: { go: ['P2_3'], k: ['P2_7', 'P1_6'], led: ['P1_0'], n: ['P1_1', 'P1_7', 'P2_4'] }, errors: [], warnings: [] }, 'the FR2433: S1, S2, LED1, LED2');
  assert.deepEqual(assignMsp430Pins([{ name: 'rx', width: 1 }], [{ name: 'y', width: 2 }], { rx: 'P1.1', y: ['P1_0', 'P1_2'] }),
    { pins: { rx: ['P1_1'], y: ['P1_0', 'P1_2'] }, errors: [], warnings: ['P1_1 is the eZ-FET\'s backchannel UART\'s RXD on the MSP-EXP430G2ET: \'rx\' on it disturbs it', 'P1_2 is the eZ-FET\'s backchannel UART\'s TXD on the MSP-EXP430G2ET: \'y\' on it disturbs it'] });
  assert.deepEqual(assignMsp430Pins([{ name: 'a', width: 2 }], [{ name: 'b', width: 1 }], { a: ['P1_0'], b: 'P9_9' }, 'msp-exp430fr2433').errors, ['\'a\' is 2 bits wide: it needs 2 pins, not 1', '\'P9_9\' is not a pin of the MSP-EXP430FR2433\'s MSP430FR2433 (P1_0 to P3_2)']);
  assert.deepEqual(assignMsp430Pins([{ name: 'a', width: 1 }], [{ name: 'b', width: 1 }], { a: 'P2_0', b: 'P2_0' }).errors, ['P2_0 is given to \'a\' and to \'b\'']);
  assert.deepEqual(assignMsp430Pins([], [{ name: 'w', width: 20 }]).errors, ['The ports need 20 more pins: the board has 14 free'], 'its 16 header pins but its backchannel UART\'s');
  // (a port named as one of msp430.h's names: renamed, said; an upper-case constant of the drawing's kept)
  const m = timerModel();
  m.inputs[0].name = 'P1IN';
  m.arms[1].body[1].cond.name = 'P1IN';
  assert.deepEqual(generateMsp430Unit(m).warnings, ['\'P1IN\' is a word of C or of TI\'s msp430.h, or a name of the sketch\'s: it is P1IN_v in the sketch']);
});

test('#7842 the unit\'s init: the pins\' directions; the G2553\'s P2.6 and P2.7 port pins, the FR2433\'s buttons pulled up and its pins\' settings on', () => {
  const m = timerModel();
  const g2 = generateMsp430Unit(m, { pins: { n: ['P2_6', 'P2_7', 'P2_0'] } }).code.split('\n');
  for (const l of ['#include <msp430.h>', '  P1DIR &= ~BIT3;   // P1.3 an input', '  P1DIR |= BIT0;   // P1.0 an output', '  P2SEL &= ~BIT6;   // P2.6 a port pin, not XIN',
    '  P2SEL &= ~BIT7;   // P2.7 a port pin, not XOUT', '  P2DIR |= BIT6;   // P2.6 an output', '  go = ((P1IN >> 3) & 1);   // P1_3', '  if (led) P1OUT |= BIT0; else P1OUT &= ~BIT0;   // P1_0']) assert.ok(g2.includes(l), l);
  assert.ok(!g2.some((l) => /LOCKLPM5|REN/.test(l)), 'the G2553: no LOCKLPM5; S1 pulled up by the board');
  const fr = generateMsp430Unit(m, { board: 'msp-exp430fr2433' }).code.split('\n');
  for (const l of ['  P2DIR &= ~BIT3;   // P2.3 an input', '  P2REN |= BIT3;   // its button pulled up', '  P2OUT |= BIT3;', '  PM5CTL0 &= ~LOCKLPM5;   // the pins\' settings on']) assert.ok(fr.includes(l), l);
  assert.ok(fr.indexOf('  PM5CTL0 &= ~LOCKLPM5;   // the pins\' settings on') > fr.indexOf('  P1DIR |= BIT0;   // P1.0 an output'), 'after the pins\' settings');
  assert.ok(!generateMsp430Unit(m, { board: 'msp-exp430fr2433', pins: { go: 'P1_2' } }).code.includes('REN'), 'not a button: no pull-up');
});

let gcc;
/** The unit `g` of `m` with the node's main.c built by msp430-elf-gcc, no warning; its node on the LaunchPad `board`. */
async function nodeOf(m, g, board) {
  const b = mcuBoard(board);
  gcc ??= await serverMsp430Gcc();
  const r = await gcc.build({ files: { [g.filename]: g.code, 'main.c': msp430Main('node', [{ module: m.name, file: g.filename }], { chip: b.chip, mark: 'its test\'s harness' }) }, device: b.chip });
  assert.ok(r.ok, r.log);
  assert.deepEqual(r.log.split('\n').filter((l) => /warning|error/i.test(l)), [], `${m.name} on the ${b.name}: no error, no warning`);
  return new Msp430Node({ device: b.mcu, image: parseHex(r.hex), crystal: b.crystal });
}

for (const board of BOARDS) {
  test(`#7842 the drawings' C on the ${mcuBoard(board).name}: built by msp430-elf-gcc with no warning, run on silinx-msp430, each tick of Timer_A its outputs the model's`, { timeout: 600000 }, async () => {
    const hz = MSP430_SMCLK[mcuBoard(board).chip];
    const tick = ((hz / 1000) * TICK_MS / hz) * 1e12;   // (ps)
    const free = { 'msp-exp430g2et': 14, 'msp-exp430fr2433': 16 }[board];
    for (const [k, m] of MODELS().entries()) {
      const g = generateMsp430Unit(m, { board });
      // (the edge case's ASM chart takes 18 pins: more than a LaunchPad's headers give, said)
      if (m.name === 'edge_a') { assert.deepEqual(g.errors, [`The ports need 18 more pins: the board has ${free} free`]); continue; }
      assert.equal(g.errors, undefined, JSON.stringify(g.errors));
      assert.deepEqual(g.warnings, [], `${m.name}: no warning`);
      const node = await nodeOf(m, g, board);
      const vectors = randomVectors(m.inputs, 40, 81 + k), rows = [];
      for (let t = 0; t < vectors.length; t++) {
        for (const i of m.inputs) g.pins[i.name].forEach((p, b) => node.setInput(p, Number((BigInt(vectors[t][i.name]) >> BigInt(b)) & 1n)));
        node.run((t + 1.5) * tick);
        rows.push(rowOf(m, g.pins, (p) => node.value(p) ?? 0));
      }
      assert.deepEqual(rows, runModel(m, vectors), m.name);
      assert.ok(new Set(rows).size > 1, `${m.name}: its outputs change`);
      assert.deepEqual(node.messages().filter((x) => x.kind !== 'info'), [], `${m.name}: the emulator said nothing`);
    }
  });
}

test('#7842 #7839 an empty state diagram on an MSP430 node: its unit made (no pin, no state), built by msp430-elf-gcc with no warning; drawingC\'s target, warnings, ports', async () => {
  const empty = JSON.stringify({ kind: 'fsm', name: 'idle', lang: 'vhdl', clock: 'clk', reset: { name: 'rst', active: 'high', sync: true }, inputs: [], outputs: [], states: [], transitions: [] });
  gcc ??= await serverMsp430Gcc();
  for (const board of BOARDS) {
    const r = drawingC('lp/idle.fsm.json', empty, { board });
    assert.deepEqual([r.errors, r.warnings, r.target, r.module, r.ports, r.notMade], [[], [], 'lp/idle.c', 'idle', [], undefined]);
    assert.ok(!r.text.includes('LOCKLPM5'), 'no pin: the pins\' settings left to main()');
    const b = mcuBoard(board);
    const built = await gcc.build({ files: { 'idle.c': r.text, 'main.c': msp430Main('lp', [{ module: 'idle', file: 'idle.c' }], { chip: b.chip, mark: 'its test\'s harness' }) }, device: b.chip });
    assert.ok(built.ok, built.log);
    assert.deepEqual(built.log.split('\n').filter((l) => /warning|error/i.test(l)), [], b.name);
  }
  // (a drawing's ports at the board's 3.3 V; C++ refused, its compiler's C)
  const t = drawingC('lp/traffic.fsm.json', JSON.stringify(readJson(EXAMPLE_DRAWINGS[0][1])), { board: 'msp-exp430fr2433', pins: { req: ['P2_0'] } });
  assert.deepEqual([t.errors, t.warnings, t.target, t.pins.req], [[], [], 'lp/traffic.c', ['P2_0']]);
  assert.ok(t.ports.every((p) => p.volts === 3.3), JSON.stringify(t.ports));
  const cpp = drawingC('lp/traffic.fsm.json', JSON.stringify(readJson(EXAMPLE_DRAWINGS[0][1])), { board: 'msp-exp430g2et', lang: 'cpp' });
  assert.deepEqual([cpp.errors, cpp.notMade], [['lp/traffic.fsm.json: the MSP-EXP430G2ET\'s MSP430G2553 runs C (msp430-elf-gcc\'s): its node\'s language is C, not C++'], true]);
});

test('#7842 a Library drawing an MSP430 node lists: its C made for its pins, built with the node\'s main.c by msp430-elf-gcc (buildMsp430Node), no warning', async () => {
  gcc ??= await serverMsp430Gcc();
  const fsm = JSON.stringify(readJson(EXAMPLE_DRAWINGS[0][1]));
  for (const board of BOARDS) {
    const b = mcuBoard(board), node = { id: 'lp', kind: 'mcu', board, modules: ['traffic'], interfaces: [] };
    const main = msp430Main('lp', [{ module: 'traffic', file: 'traffic.c' }], { chip: b.chip, mark: 'its test\'s harness' });
    const listed = await listedCode(node, ['lib/traffic.fsm.json', 'lp/main.c'], async () => fsm);
    assert.deepEqual(listed.errors, []);
    const prog = nodeMsp430(node, ['lp/main.c']);
    const own = withListed('lp', prog.sources, async () => main, listed.units);
    const r = await buildMsp430Node(gcc, node, { ...prog, sources: own.sources }, own.read);
    assert.ok(r.ok, r.lines.join('\n'));
    assert.deepEqual([r.lines[0], r.warnings], [`System node lp: its program (2 C and assembly file(s) of lp/) for the ${b.mcu} (${b.name}), by ${r.lines[0].split(' by ')[1]}`, 0], b.name);
  }
});

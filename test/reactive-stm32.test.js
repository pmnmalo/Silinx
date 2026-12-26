// The synchronous reactive model's C on the STM32 boards (#7842, core/reactive-c-stm32.js): each drawing's unit of its
// node's program on the part's GPIO registers (the Nucleo-F401RE's MODER, the Blue Pill's CRL and CRH; IDR read, BSRR
// written), built with a node's main.c (SysTick's tick) by clang (@silinx/clang-arm in Node, as the browser builds it)
// with no warning, and run on silinx-cortexm: every TICK_MS of SysTick a tick, the inputs on its pins, its outputs on its
// pins the model's (core/reactive.js), as the PIC24's are (test/reactive-pic24.test.js). The ports' pins: the board's
// button and LED first, then its free pins; the given ones checked, the board's own warned of; a name of stm32.h renamed.
// An empty drawing's unit built too (#7839); drawingC's on the STM32 boards (#7842: no "not made yet").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawingToReactive } from '../core/reactive-from.js';
import { TICK_MS } from '../core/reactive-c.js';
import { assignStm32Pins, generateStm32Unit, stm32Pin } from '../core/reactive-c-stm32.js';
import { drawingC } from '../core/drawing-code.js';
import { mcuBoard } from '../core/bench-doc.js';
import { stm32Main } from './node-main-helpers.mjs';
import { buildClang, clangRun } from './stm32-lib.mjs';
import { listedCode, withListed } from '../core/listed-code.js';
import { nodeStm32 } from '../core/bench-plan.js';
import { buildStm32Node } from '../core/stm32-device-build.js';
import { Stm32Node, readElf } from '../packages/silinx-cortexm/src/index.js';
import { EDGES, EXAMPLE_DRAWINGS, randomVectors, readJson, runModel, timerModel } from './reactive-lib.mjs';

const modelOf = (kind, doc) => { const r = drawingToReactive(kind, doc); assert.equal(r.errors, undefined); return r.model; };
const MODELS = () => [...EXAMPLE_DRAWINGS.map(([kind, file]) => modelOf(kind, readJson(file))), ...EDGES.map(([kind, make]) => modelOf(kind, make())), timerModel()];
const BOARDS = ['nucleo-f401re', 'nucleo-f446re', 'bluepill', 'blackpill'];
const rowOf = (model, pins, level) => model.outputs.map((o) => [...pins[o.name]].reverse().map(level).join('')).join('_');

test('#7842 the ports\' pins on the STM32 boards: the button and the LED first, then the free pins; the given ones checked, the board\'s own warned of', () => {
  assert.deepEqual([stm32Pin('pa5'), stm32Pin('PC13'), stm32Pin('PD2'), stm32Pin('PA13'), stm32Pin('PB11'), stm32Pin('D2'), stm32Pin('PB11', 'bluepill'), stm32Pin('PD2', 'bluepill')],
    ['PA5', 'PC13', 'PD2', null, null, null, 'PB11', null], 'PA13 the SWD\'s, PB11 not on the F401RE\'s LQFP64, D2 an Arduino\'s name');
  const ins = [{ name: 'go', width: 1 }, { name: 'k', width: 2 }], outs = [{ name: 'led', width: 1 }, { name: 'n', width: 3 }];
  assert.deepEqual(assignStm32Pins(ins, outs), { pins: { go: ['PC13'], k: ['PA10', 'PB3'], led: ['PA5'], n: ['PB5', 'PB4', 'PB10'] }, errors: [], warnings: [] }, 'the Nucleo: B1, LD2, then its Arduino header');
  assert.deepEqual(assignStm32Pins(ins, outs, {}, 'bluepill'), { pins: { go: ['PA0'], k: ['PA1', 'PA2'], led: ['PC13'], n: ['PA3', 'PA4', 'PA5'] }, errors: [], warnings: [] }, 'the Blue Pill: its LED, then its pins');
  assert.deepEqual(assignStm32Pins([{ name: 'rx', width: 1 }], [{ name: 'y', width: 2 }], { rx: 'pa3', y: ['PA5', 'PA2'] }),
    { pins: { rx: ['PA3'], y: ['PA5', 'PA2'] }, errors: [], warnings: ['PA3 is the ST-Link\'s virtual COM port\'s RX (USART2) on the Nucleo-F401RE: \'rx\' on it disturbs it', 'PA2 is the ST-Link\'s virtual COM port\'s TX (USART2) on the Nucleo-F401RE: \'y\' on it disturbs it'] });
  assert.deepEqual(assignStm32Pins([{ name: 'a', width: 1 }], [], { a: 'PC14' }, 'bluepill').warnings, ['PC14 is the 32 kHz crystal\'s on the Blue Pill: \'a\' on it disturbs it']);
  assert.deepEqual(assignStm32Pins([{ name: 'a', width: 2 }], [{ name: 'b', width: 1 }], { a: ['PA0'], b: 'PZ1' }).errors, ['\'a\' is 2 bits wide: it needs 2 pins, not 1', '\'PZ1\' is not a pin of the Nucleo-F401RE\'s STM32F401RE (PA0 to PD2)']);
  assert.deepEqual(assignStm32Pins([{ name: 'a', width: 1 }], [{ name: 'b', width: 1 }], { a: 'PA0', b: 'PA0' }).errors, ['PA0 is given to \'a\' and to \'b\'']);
  const room = mcuBoard('bluepill').pins.length - 6;   // (its USART1's, its USB's and its crystal's pins given only by the user)
  assert.deepEqual(assignStm32Pins([], [{ name: 'w', width: 64 }], {}, 'bluepill').errors, [`The ports need 64 more pins: the board has ${room} free`]);
  // (a port named as one of stm32.h's names: renamed, said)
  const m = timerModel();
  m.inputs[0].name = 'RCC';
  m.arms[1].body[1].cond.name = 'RCC';
  assert.deepEqual(generateStm32Unit(m).warnings, ['\'RCC\' is a word of C or of Silinx\'s stm32.h, or a name of the sketch\'s: it is RCC_v in the sketch']);
});

test('#7842 the unit\'s init: the ports\' clocks, the pins\' modes (the F4\'s MODER, the F1\'s CRL / CRH); the Blue Pill\'s JTAG port off when one of its pins is taken', () => {
  const m = timerModel();
  const nu = generateStm32Unit(m).code.split('\n');
  for (const l of ['#include "stm32.h"', '  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN | RCC_AHB1ENR_GPIOBEN | RCC_AHB1ENR_GPIOCEN;   // the ports\' clocks',
    '  GPIOC->MODER &= ~(3UL << 26);   // PC13 an input', '  GPIOA->MODER = (GPIOA->MODER & ~(3UL << 10)) | (1UL << 10);   // PA5 an output',
    '  go = ((GPIOC->IDR >> 13) & 1);   // PC13', '  GPIOA->BSRR = (led) ? (1UL << 5) : (1UL << 21);   // PA5']) assert.ok(nu.includes(l), l);
  const bp = generateStm32Unit(m, { board: 'bluepill', pins: { go: 'PB3' } }).code.split('\n');
  for (const l of ['  RCC->APB2ENR |= RCC_APB2ENR_AFIOEN | RCC_APB2ENR_IOPAEN | RCC_APB2ENR_IOPBEN | RCC_APB2ENR_IOPCEN;   // the ports\' clocks',
    '  AFIO->MAPR = (AFIO->MAPR & ~(7UL << 24)) | AFIO_MAPR_SWJ_CFG_JTAGDISABLE;   // the JTAG port off (SWD kept): PA15, PB3, PB4 free',
    '  GPIOB->CRL = (GPIOB->CRL & ~(15UL << 12)) | (4UL << 12);   // PB3 a floating input', '  GPIOC->CRH = (GPIOC->CRH & ~(15UL << 20)) | (2UL << 20);   // PC13 a push-pull output']) assert.ok(bp.includes(l), l);
  assert.ok(!generateStm32Unit(m, { board: 'bluepill' }).code.includes('AFIO'), 'no JTAG pin: the JTAG port left as it is');
});

/** The unit `g` of `m` with the node's main.c built by clang, no warning; its node on the board `board`. */
async function nodeOf(m, g, board) {
  const b = mcuBoard(board);
  const r = await buildClang(b.chip, { [`node/${g.filename}`]: g.code, 'node/main.c': stm32Main('node', [{ module: m.name, file: g.filename }], { mark: 'its test\'s harness' }) });
  assert.deepEqual([...r.errors, ...r.warnings], [], `${m.name} on the ${b.name}: no error, no warning`);
  return new Stm32Node({ part: b.chip, hse: b.hse, image: readElf(r.elf) });
}

for (const board of BOARDS) {
  test(`#7842 the drawings' C on the ${mcuBoard(board).name}: built by clang with no warning, run on silinx-cortexm, each tick of SysTick its outputs the model's`, { timeout: 600000 }, async () => {
    const tick = TICK_MS * 1e9;   // (ps)
    for (const [k, m] of MODELS().entries()) {
      const g = generateStm32Unit(m, { board });
      assert.equal(g.errors, undefined, JSON.stringify(g.errors));
      assert.deepEqual(g.warnings, [], `${m.name}: no warning`);
      const node = await nodeOf(m, g, board);
      const vectors = randomVectors(m.inputs, 40, 71 + k), rows = [];
      for (let t = 0; t < vectors.length; t++) {
        for (const i of m.inputs) g.pins[i.name].forEach((p, b) => node.setInput(p, Number((BigInt(vectors[t][i.name]) >> BigInt(b)) & 1n)));
        node.run((t + 1.5) * tick);
        rows.push(rowOf(m, g.pins, (p) => node.value(p) ?? 0));
      }
      assert.deepEqual(rows, runModel(m, vectors), m.name);
      assert.ok(new Set(rows).size > 1, `${m.name}: its outputs change`);
      assert.deepEqual(node.messages(), [], `${m.name}: the emulator said nothing`);
    }
  });
}

test('#7842 #7839 an empty state diagram on an STM32 node: its unit made (no pin, no state), built by clang with no warning; drawingC\'s target, warnings, ports', async () => {
  const empty = JSON.stringify({ kind: 'fsm', name: 'idle', lang: 'vhdl', clock: 'clk', reset: { name: 'rst', active: 'high', sync: true }, inputs: [], outputs: [], states: [], transitions: [] });
  for (const board of BOARDS) {
    const r = drawingC('nucleo/idle.fsm.json', empty, { board });
    assert.deepEqual([r.errors, r.warnings, r.target, r.module, r.ports, r.notMade], [[], [], 'nucleo/idle.c', 'idle', [], undefined]);
    assert.ok(!r.text.includes('RCC->'), 'no pin: no clock turned on');
    const b = mcuBoard(board);
    const built = await buildClang(b.chip, { 'node/idle.c': r.text, 'node/main.c': stm32Main('node', [{ module: 'idle', file: 'idle.c' }], { mark: 'its test\'s harness' }) });
    assert.deepEqual([...built.errors, ...built.warnings], [], b.name);
  }
  // (a drawing's ports at the board's 3.3 V; C++ refused, its compilers' C)
  const t = drawingC('nucleo/traffic.fsm.json', JSON.stringify(readJson(EXAMPLE_DRAWINGS[0][1])), { board: 'nucleo-f401re', pins: { req: ['PB8'] } });
  assert.deepEqual([t.errors, t.warnings, t.target, t.pins.req], [[], [], 'nucleo/traffic.c', ['PB8']]);
  assert.ok(t.ports.every((p) => p.volts === 3.3), JSON.stringify(t.ports));
  const cpp = drawingC('nucleo/traffic.fsm.json', JSON.stringify(readJson(EXAMPLE_DRAWINGS[0][1])), { board: 'bluepill', lang: 'cpp' });
  assert.deepEqual([cpp.errors, cpp.notMade], [['nucleo/traffic.fsm.json: the Blue Pill\'s STM32F103C8 runs C (arm-none-eabi-gcc\'s or clang\'s): its device\'s language is C, not C++'], true]);
});

test('#7842 a Library drawing an STM32 node lists: its C made for its pins, built with the node\'s main.c by clang (buildStm32Node, the browser\'s build), no warning', { timeout: 300000 }, async () => {
  const fsm = JSON.stringify(readJson(EXAMPLE_DRAWINGS[0][1]));
  for (const board of BOARDS) {
    const b = mcuBoard(board), node = { id: 'st', kind: 'mcu', board, modules: ['traffic'], interfaces: [] };
    const main = stm32Main('st', [{ module: 'traffic', file: 'traffic.c' }], { mark: 'its test\'s harness' });
    const listed = await listedCode(node, ['lib/traffic.fsm.json', 'st/main.c'], async () => fsm);
    assert.deepEqual(listed.errors, []);
    const prog = nodeStm32(node, ['st/main.c']);
    const own = withListed('st', prog.sources, async () => main, listed.units);
    const r = await buildStm32Node(node, { ...prog, sources: own.sources }, own.read, clangRun);
    assert.ok(r.ok, r.lines.join('\n'));
    assert.deepEqual([r.lines[0], r.warnings], [`st: its program (2 C and assembly file(s) of st/) for the ${b.mcu} (${b.name}), by clang and lld in this browser.`, 0], b.name);
  }
});

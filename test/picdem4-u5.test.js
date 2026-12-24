// An 8-pin PIC12 or a 14-pin PIC16 on the PICDEM 4 (#10068), in its socket U5: the parts its pins reach (silinx-pic24's
// PICDEM_4.u5, figure A-7), its LEDs, its buttons and three potentiometers on the bench's run, its C built and run, the holes of J15 its pins
// are on, one none is on warned of, its pins checked, no UART; drawn in U5, U7 empty, a part it does not reach at rest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { nodeMcuBoard, normalizeSystem, benchModelOf } from '../core/bench-doc.js';
import { analyzeSystem } from '../core/bench-check.js';
import { circuitNodePins } from '../core/bench-circuit.js';
import { adcPins } from '../core/bench-analog.js';
import { memorySizes } from '../core/mcu-memory.js';
import { interfaceAdds } from '../core/bench-node.js';
import { nodePic16 } from '../core/bench-plan.js';
import { buildPic16Node } from '../core/pic16-device-build.js';
import { emulationBoards, withBoards, watchBoards, boardStates, setBoardInput } from '../core/bench-emu.js';
import { systemFromInputs } from '../core/bench-run.js';
import { systemPlan } from '../core/bench-build.js';
import { systemFidelity } from '../core/bench-kinds.js';
import { pic16Contract } from '../core/bench-sim-pic16.js';
import { contractProblems } from '../core/bench-contract.js';
import { normalizeCircuit } from '../core/circuit.js';
import { partDef } from '../core/circuit-parts.js';
import { Pic16Node, Picdem4, PICDEM_4, picdem4Of, device } from '../packages/silinx-pic24/src/pic16/index.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t: pt, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { picdem4Art } = await import('../web/js/emulator-picdem4.js');

const MS = 1e9, PIC12 = ['PIC12F675', 'PIC12F629'], PIC14 = ['PIC16F676', 'PIC16F630', 'PIC16F684'], U5 = [...PIC12, ...PIC14];
const node = (mcu, more = {}) => ({ id: 'p4', kind: 'mcu', board: 'picdem4', mcu, lang: 'c', interfaces: [], ...more });
const sysOf = (...n) => normalizeSystem({ name: 's', nodes: n, links: [] });

test('#10068 the parts a chip in U5 reaches (figure A-7), each on its pin; the 18-pin ones\' all; the same lines on the bench', () => {
  for (const c of U5) {
    assert.deepEqual(picdem4Of(c), PIC14.includes(c) ? { leds: { D9: 'RA0', D11: 'RA1', D13: 'RA2', D8: 'RC4', D10: 'RC5' }, buttons: { S2: 'RA3', S3: 'RC0' }, analog: { R33: 'RA0', R34: 'RA1', R15: 'RA2' }, crystal: false } : { leds: { D9: 'GP0', D11: 'GP1', D13: 'GP2' }, buttons: { S2: 'GP3' }, analog: { R33: 'GP0', R34: 'GP1', R15: 'GP2' }, crystal: false });
    const b = nodeMcuBoard({ board: 'picdem4', mcu: c });
    assert.deepEqual([b.lines, b.pins, Object.values(b.lines), b.uarts, b.inputOnly], [PICDEM_4.u5[c], new Pic16Node({ device: device[c] }).pins, b.pins, {}, [device[c].inputOnly]]);
  }
  const { leds, buttons, analog } = PICDEM_4;
  for (const c of ['PIC16F628A', 'PIC16F88', undefined, 'toString']) assert.deepEqual(picdem4Of(c), { leds, buttons, analog, crystal: true });
  // the model alone: what is on no pin refused by name
  const n = new Pic16Node({ device: device.PIC12F675, fosc: PICDEM_4.fosc }), board = new Picdem4(n.mcu);
  assert.deepEqual([board.leds(), n.mcu.timer1.hz ?? null], [{ D9: false, D11: false, D13: false }, null]);
  assert.throws(() => board.press('S1'), /^Error: the PICDEM 4 has no button 'S1' \(S2\)$/);
  assert.throws(() => board.setPotentiometer('R12', 0), /^Error: the PICDEM 4 has no potentiometer 'R12' \(R33, R34, R15\)$/);
});

test('#10068 its engine on the board meets the contract: its pins, its analog ones\' voltages, its three potentiometers; its notes in Portuguese', () => {
  const analog = { PIC12F675: ['~GP0', '~GP1', '~GP2', '~GP4'], PIC12F629: ['~GP0', '~GP1'], PIC16F676: ['~RA0', '~RA1', '~RA2', '~RA4', '~RC0', '~RC1', '~RC2', '~RC3'], PIC16F684: ['~RA0', '~RA1', '~RA2', '~RA4', '~RC0', '~RC1', '~RC2', '~RC3'], PIC16F630: ['~RA0', '~RA1'] };
  for (const c of U5) {
    const e = pic16Contract({ firmware: { name: 'a.hex', data: ':00000001FF\n' }, board: 'picdem4', chip: c });
    assert.deepEqual(contractProblems(e), []);
    assert.deepEqual(e.ports.map((p) => p.name), [...nodeMcuBoard(node(c)).pins, ...analog[c], '~R33', '~R34', '~R15']);
    assert.deepEqual([[...adcPins(node(c))].map((p) => `~${p}`), memorySizes(node(c)).flash.size, memorySizes(node(c)).ram.size], [analog[c], ...(c === 'PIC16F684' ? [2048, 128] : [1024, 64])]);
    const notes = systemFidelity(sysOf(node(c))).p4;
    assert.ok(notes[0].text.startsWith(`the ${c} instruction by instruction`));
    assert.equal(/A\/D converter/.test(notes.map((x) => x.text).join()), /F6(7[56]|84)$/.test(c));
    for (const x of notes) assert.notEqual(pt(x.text), x.text, x.text);
  }
});

const SHOW = `#include <xc.h>
#pragma config FOSC = INTRCIO, WDTE = OFF, MCLRE = OFF
void main(void) {
  ANSEL = 0x11; TRISIO = 0x39;             /* GP0 analog (R33), GP1 and GP2 the LEDs D11 and D13 */
  ADCON0 = 0x01;
  for (;;) {
    char i, out = 0;
    for (i = 0; i < 20; i++) ;
    ADCON0bits.GO = 1; while (ADCON0bits.GO) ;
    if (ADRESH >= 128) out = 2;
    if (GPIObits.GP3) out |= 4;
    GPIO = out;
  }
}
`;

test('#10068 its C built and run on the board: R33 read onto D11, S2 on D13; its other parts not there; no warnings', async () => {
  const n = node('PIC12F675', { firmware: 'p4/build/p4.hex' }), r = await buildPic16Node(n, nodePic16(n, ['p4/main.c']), async () => SHOW);
  assert.deepEqual([r.ok, r.errors, r.warnings], [true, 0, 0], r.lines.join('\n'));
  assert.equal(r.lines[2], 'Memory of p4 (PIC12F675, PICDEM 4):');
  const sys = sysOf(n), inputs = { plan: systemPlan(sys, {}), netlists: {}, firmware: { p4: { name: n.firmware, data: r.hex } } };
  const boards = emulationBoards(sys, inputs), { sim } = systemFromInputs(sys, withBoards(inputs, boards)), [b] = boards;
  watchBoards(sim, boards);
  assert.deepEqual(b.inputs.map((i) => [i.pin, i.kind, i.nodePin ?? null]), [['S2', 'button', 'GP3'], ['R33', 'pot', '~R33'], ['R34', 'pot', '~R34'], ['R15', 'pot', '~R15'], ['GP4', 'pin', null], ['GP5', 'pin', null]]);
  let from = 0;
  const lit = (ms) => { sim.run(from + ms * MS); const s = boardStates(sim, boards, from + (ms - 1) * MS, from + ms * MS).p4; from += ms * MS; return [Object.keys(s.leds).join(' '), Object.keys(s.leds).filter((d) => s.leds[d] > 0.9).join(' ')]; };
  setBoardInput(sim, b, 'R33', 0.7);
  assert.deepEqual(lit(4), ['D9 D11 D13', 'D11 D13']);
  setBoardInput(sim, b, 'S2', 1);
  setBoardInput(sim, b, 'R33', 0.3);
  assert.deepEqual(lit(4), ['D9 D11 D13', '']);
  setBoardInput(sim, b, 'S2', 0);
  assert.deepEqual([lit(4)[1], sim.log], ['D13', []]);
  assert.throws(() => setBoardInput(sim, b, 'S1', 1), { message: '\'S1\' is not a button nor a potentiometer of p4\'s PICDEM 4 (S2, R33, R34, R15)' });
});

test('#10068 a 14-pin one\'s C built and run on the board: S3 read on RC0 lights D8 on RC4 and D10 on RC5', async () => {
  const text = `#include <xc.h>\n#pragma config FOSC = INTRCIO, WDTE = OFF, MCLRE = OFF
void main(void) { CMCON = 7; TRISC = 0x0F; TRISA = 0x3F; #ANSEL# for (;;) PORTC = RC0 ? 0x10 : 0x20; }\n`;
  for (const mcu of PIC14) {
    const n = node(mcu, { firmware: 'p4/build/p4.hex' }), r = await buildPic16Node(n, nodePic16(n, ['p4/main.c']), async () => text.replace('#ANSEL#', mcu === 'PIC16F630' ? '' : 'ANSEL = 0;').replace(/CMCON|INTRCIO/g, (w) => (mcu === 'PIC16F684' ? { CMCON: 'CMCON0', INTRCIO: 'INTOSCIO' }[w] : w)));
    assert.deepEqual([r.ok, r.errors, r.warnings], [true, 0, 0], r.lines.join('\n'));
    const sys = sysOf(n), inputs = { plan: systemPlan(sys, {}), netlists: {}, firmware: { p4: { name: n.firmware, data: r.hex } } };
    const boards = emulationBoards(sys, inputs), { sim } = systemFromInputs(sys, withBoards(inputs, boards)), [b] = boards;
    watchBoards(sim, boards);
    assert.deepEqual(b.inputs.filter((i) => i.kind !== 'pin').map((i) => [i.pin, i.nodePin]), [['S2', 'RA3'], ['S3', 'RC0'], ['R33', '~R33'], ['R34', '~R34'], ['R15', '~R15']]);
    const lit = (from) => { sim.run((from + 2) * MS); const { leds } = boardStates(sim, boards, (from + 1) * MS, (from + 2) * MS).p4; return Object.keys(leds).filter((d) => leds[d] > 0.9); };
    assert.deepEqual(lit(0), ['D8'], mcu);
    setBoardInput(sim, b, 'S3', 1);
    assert.deepEqual([lit(2), sim.log], [['D10'], []], mcu);
  }
});

test('#10068 the PIC16F684\'s PWM on D10: its duty, 3 parts in 4; the PWM on two outputs said, in Portuguese too', async () => {
  const n = node('PIC16F684', { firmware: 'p4/build/p4.hex' }), of = (ccp) => `#include <xc.h>\n#pragma config FOSC = INTOSCIO, WDTE = OFF, MCLRE = OFF
void main(void) { CMCON0 = 7; ANSEL = 0; TRISC = 0x0F; PR2 = 99; CCPR1L = 75; CCP1CON = ${ccp}; T2CON = 0x04; for (;;) ; }\n`;
  const run = async (ccp) => {
    const r = await buildPic16Node(n, nodePic16(n, ['p4/main.c']), async () => of(ccp)), sys = sysOf(n), inputs = { plan: systemPlan(sys, {}), netlists: {}, firmware: { p4: { name: n.firmware, data: r.hex } } };
    assert.deepEqual([r.ok, r.warnings], [true, 0], r.lines.join('\n'));
    const boards = emulationBoards(sys, inputs), { sim } = systemFromInputs(sys, withBoards(inputs, boards));
    watchBoards(sim, boards);
    sim.run(3 * MS);
    return [boardStates(sim, boards, 2 * MS, 3 * MS).p4.leds.D10, sim.log];
  };
  const [duty, log] = await run('0x0C');
  assert.ok(Math.abs(duty - 0.75) < 0.02, `${duty}`);
  assert.deepEqual(log, []);
  const [off, [said]] = await run('0x8C');
  assert.equal(off, 0);
  assert.match(said.text ?? said.message ?? said, /CCP1's PWM on more than one output \(P1M 10\) is not emulated: its pins stay ports/);
});

test('#10068 the column J15: a hole its pins are on is that pin, another wired is warned of; its pins checked; no UART', () => {
  const at = (n) => { const q = partDef('picdem4').pins.find((x) => x.name === n); return [q.dx, q.dy]; };
  // (RA0 and RB4, each to an LED)
  const bench = (mcu) => normalizeCircuit({ name: 'bench', parts: [{ id: 'PD1', type: 'picdem4', label: 'p4', x: 0, y: 0, ...(mcu && { mcu }) }, { id: 'D1', type: 'led', x: 30, y: 8 }, { id: 'D2', type: 'led', x: 30, y: 4 }],
    wires: [{ id: 'w1', points: [at('RA0'), [30, 8]] }, { id: 'w2', points: [at('RB4'), [30, 4]] }] });
  const of = (mcu) => { const m = bench(mcu), sys = benchModelOf(m, { defOf: partDef }), r = circuitNodePins(sys, sys.nodes.at(-1), m); return [r.pins.map((q) => `${q.pin}=${q.nodePin}`), r.problems.map((x) => [x.severity, x.message])]; };
  const WHY = 'bench: PD1 RB4 is wired in the circuit, but no pin of p4\'s PIC12F629 is on it';
  assert.deepEqual(of('PIC12F629'), [['RA0=GP0'], [['warning', WHY]]]);
  assert.deepEqual(of('PIC16F676'), [['RA0=RA0', 'RB4=RC4'], []]);
  assert.deepEqual(of(), [['RA0=RA0', 'RB4=RB4'], []]);
  assert.equal(pt(WHY), 'bench: PD1 RB4 está ligado no circuito, mas nenhum pino do PIC12F629 de p4 lhe chega');
  // (its interfaces: no UART of its own; its pins by its names)
  const ifaces = (mcu) => benchModelOf(bench(mcu), { defOf: partDef }).nodes[0].interfaces.map((f) => f.name);
  assert.deepEqual([ifaces('PIC12F675'), ifaces('PIC16F88')], [[], ['UART']]);
  assert.deepEqual(interfaceAdds({ id: 'PD1', type: 'picdem4', mcu: 'PIC12F675' }, partDef('picdem4')).map((a) => a.kind), ['gpio']);
  const said = (f) => analyzeSystem(sysOf(node('PIC12F675', { interfaces: [f] })), { files: ['p4/main.c'] }).diags.filter((d) => d.severity === 'error').map((d) => d.message);
  assert.deepEqual(said({ name: 'g', kind: 'gpio', pins: ['GP4'], dir: 'out' }), []);
  assert.deepEqual(said({ name: 'g', kind: 'gpio', pins: ['RB4'], dir: 'out' }), ['p4.g: RB4 is not a pin of the PICDEM 4']);
  assert.deepEqual(said({ name: 'g', kind: 'gpio', pins: ['GP3'], dir: 'out' }), ['p4.g: GP3 of the PICDEM 4 is an input only']);
  assert.deepEqual(said({ name: 'UART', kind: 'uart', baud: 9600, frame: '8N1' }), ['p4: the PICDEM 4 has no UART UART (its UART: none)']);
});

test('#10068 drawn in U5, U7 empty; a part none of its pins is on at rest and said so, in Portuguese too', async () => {
  const small = picdem4Art('PIC12F675'), big = picdem4Art('PIC16F88');
  const middle = picdem4Art('PIC16F676');
  assert.deepEqual([/data-part="U5-14"/.test(middle), />PIC16F676</.test(middle)], [true, true]);
  assert.deepEqual([small, big].map((a) => [/data-part="U5-8"/.test(a), />PIC12F675</.test(a), />PIC16F88</.test(a)]), [[true, true, false], [false, false, true]]);
  class El { constructor(tag) { this.tag = tag; this.at = {}; this.kids = []; } setAttribute(k, v) { this.at[k] = v; } append(...k) { this.kids.push(...k); } prepend(...k) { this.kids.unshift(...k); } }
  const was = [globalThis.document, globalThis.Node], root = new El('g');
  globalThis.Node = El;
  globalThis.document = { createElementNS: (_, tag) => new El(tag), createTextNode: (t) => Object.assign(new El('#text'), { text: t }) };
  try {
    const { drawPicdemParts } = await import('../web/js/circuit-draw-picdem4.js');
    drawPicdemParts(root, { leds: { D9: 0, D11: 1, D13: 0 }, held: {}, analog: { R33: 0.5, R34: 0.5, R15: 0.5 } }, 'PIC12F675');
  } finally { [globalThis.document, globalThis.Node] = was; }
  const every = ((f) => f(f, root))((f, el) => [el, ...el.kids.flatMap((k) => f(f, k))]), res = (k) => [...new Set(every.filter((e) => e.at['data-input'] === k).map((e) => e.at['data-res']))].sort();
  assert.deepEqual([res('bd-btn'), res('bd-nudge')], [['S2'], ['R15', 'R33', 'R34']]);
  const tips = every.filter((e) => e.tag === 'title').map((e) => e.kids[0].text);
  for (const [en, own] of [['LED D9 (GP0)', 'LED D9 (GP0)'], ['LED D8: on no pin of the PIC12F675', 'LED D8: em nenhum pino do PIC12F675'], ['Button S1: on no pin of the PIC12F675', 'Botão S1: em nenhum pino do PIC12F675'],
    ['Potentiometer R12: on no pin of the PIC12F675', 'Potenciómetro R12: em nenhum pino do PIC12F675'], ['Potentiometer R33 (GP0): 0 to 5 V', 'Potenciómetro R33 (GP0): 0 a 5 V']]) assert.deepEqual([tips.includes(own), pt(en)], [true, own], tips.join(' | '));
});

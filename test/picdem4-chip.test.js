// The chip in the PICDEM 4's socket (#10068): a device's `mcu` in the bench's document, one of its board's (core/bench-doc.js
// nodeMcuBoard, mcuError), the board's own not written, one it does not take refused as the document is read; what follows
// it: its pins, its memory, its build and its record, the drawing's name of it, its run and its fidelity, the grading,
// which keeps the board's own. The MCP's edits of it are in test/mcp-system-pic16.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { nodeMcuBoard, mcuError, mcuBoard, readBenchModel, normalizeSystem, benchModelOf, benchPartDef } from '../core/bench-doc.js';
import { setNodeProps } from '../core/bench-node.js';
import { processorProject } from '../core/processor-board.js';
import { systemBuildPlan, buildRecord, describedNode, firmwareFirst, nodePic16 } from '../core/bench-plan.js';
import { buildPic16Node } from '../core/pic16-device-build.js';
import { analyzeSystem } from '../core/bench-check.js';
import { adcPins } from '../core/bench-analog.js';
import { systemFidelity } from '../core/bench-kinds.js';
import { memorySizes } from '../core/mcu-memory.js';
import { emulationBoards, withBoards, watchBoards, boardStates, setBoardInput } from '../core/bench-emu.js';
import { systemFromInputs } from '../core/bench-run.js';
import { systemPlan } from '../core/bench-build.js';
import { changedProcessorPart } from '../core/device-change-mcu.js';
import { projectProgram, gradedChipError } from '../core/grade-program-format.js';
import { gradeTests, summarize } from '../core/grade.js';
import { normalizeCircuit } from '../core/circuit.js';
import { copyParts, pasteParts } from '../core/circuit-edit.js';
import { copyItems } from '../core/circuit-group.js';
import { PICDEM_4 } from '../packages/silinx-pic24/src/pic16/picdem4-pins.js';
import { pic16Contract } from '../core/bench-sim-pic16.js';
import { contractProblems } from '../core/bench-contract.js';
import { CHIPS } from '../packages/silinx-pic24/src/pic16/cc/index.js';
import * as devices from '../packages/silinx-pic24/src/pic16/device.js';
import { boardFunctions } from '../core/board-functions.js';
import { boardDescription } from '../core/board-description.js';
import { BOARD_PARTS } from '../core/circuit-boards.js';
import { picdem4Hex } from './pic24-pic16-lib.mjs';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t: pt, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const MS = 1e9, PATH = 'bench.circ.json';
const node = (mcu, more = {}) => ({ id: 'p4', kind: 'mcu', board: 'picdem4', lang: 'c', interfaces: [], ...(mcu && { mcu }), ...more });
const project = processorProject({ name: 'p' }, 'picdem4');
const bench = (mcu, more = {}) => { const d = JSON.parse(project.writes[0].text); Object.assign(d.parts.find((p) => p.type === 'picdem4'), mcu ? { mcu } : {}, more); return d; };
const SOCKET = 'PIC16F628A, PIC16F627A, PIC16F648A, PIC16F88, PIC16F819, PIC16F818, PIC12F675, PIC12F629, PIC16F676, PIC16F630, PIC16F684';

test('#10068 a node\'s board with its chip: the board\'s own when none is said, its chip\'s name and UART pins; the others\' as they are', () => {
  assert.deepEqual(Object.keys(mcuBoard('picdem4').mcus), PICDEM_4.chips);
  for (const c of PICDEM_4.chips) assert.ok(CHIPS.includes(c), c);
  const of = (mcu, board = 'picdem4') => { const b = nodeMcuBoard({ board, mcu }); return [b.mcu, b.uarts.UART?.tx, b.uarts.UART?.rx]; };
  assert.deepEqual([of(), of('PIC16F648A'), of('PIC16F88')], [['PIC16F628A', 'RB2', 'RB1'], ['PIC16F648A', 'RB2', 'RB1'], ['PIC16F88', 'RB5', 'RB2']]);
  // (one it does not take, a name of every object's: the board's own; no microcontroller's board: none)
  assert.equal(nodeMcuBoard({ board: 'picdem4', mcu: 'toString' }).mcu, 'PIC16F628A');
  assert.equal(nodeMcuBoard({ board: 'picdem2plus', mcu: 'PIC16F88' }), mcuBoard('picdem2plus'));
  assert.deepEqual([nodeMcuBoard({ board: 'basys2' }), nodeMcuBoard(null)], [null, null]);
  assert.deepEqual([mcuError(node()), mcuError(node('PIC16F88')), mcuError(node('PIC16F84A')), mcuError(node('toString')), mcuError({ board: 'arduino-uno', mcu: 'PIC16F88' })],
    [null, null, `the PICDEM 4's chip is ${SOCKET}, not PIC16F84A`, `the PICDEM 4's chip is ${SOCKET}, not toString`, 'the Arduino Uno has no chip to choose (mcu PIC16F88)']);
});

test('#10068 in the document: written when it is not the board\'s own; a document of before the PIC16F628A\'s; another refused as it is read', () => {
  const read = (d) => readBenchModel(JSON.stringify(d), { path: PATH, project: 'p' }), chipOf = (d) => { const n = read(d).system.nodes[0]; return [n.mcu, nodeMcuBoard(n).mcu]; };
  assert.deepEqual([chipOf(bench()), chipOf(bench('PIC16F628A')), chipOf(bench('PIC16F88'))], [[undefined, 'PIC16F628A'], [undefined, 'PIC16F628A'], ['PIC16F88', 'PIC16F88']]);
  assert.deepEqual(read(bench('PIC16F84A')), { error: `device picdem4: the PICDEM 4's chip is ${SOCKET}, not PIC16F84A` });
  // (the same in a System's document of before)
  assert.equal(readBenchModel(JSON.stringify({ format: 'silinx-system', version: 2, name: 's', nodes: [node('X')], links: [] }), { path: 's.sys.json' }).error, `device p4: the PICDEM 4's chip is ${SOCKET}, not X`);
  // set on its part: written, then taken off with the board's own
  const m = normalizeCircuit(bench()), id = m.parts.find((p) => p.type === 'picdem4').id;
  const r = setNodeProps(m, id, { mcu: 'PIC16F88' });
  assert.equal(r.model.parts.find((p) => p.id === id).mcu, 'PIC16F88');
  assert.equal(benchModelOf(r.model, { defOf: benchPartDef }).nodes[0].mcu, 'PIC16F88');
  assert.equal('mcu' in setNodeProps(r.model, id, { mcu: 'PIC16F628A' }).model.parts.find((p) => p.id === id), false);
  // (a copy of it, by itself or in a selection, has its chip; the board's own, none)
  for (const [from, chip] of [[r.model, 'PIC16F88'], [m, undefined]]) for (const clip of [copyParts(from, id), copyItems(from, [id])]) {
    const pasted = pasteParts(from, clip), of = (i) => pasted.model.parts.find((p) => p.id === i).mcu;
    assert.deepEqual([pasted.ids.length, of(pasted.ids[0]), of(id)], [1, chip, chip]);
  }
  assert.deepEqual(setNodeProps(m, id, { mcu: 'PIC16F877A' }), { error: `picdem4: the PICDEM 4's chip is ${SOCKET}, not PIC16F877A` });
  const uno = normalizeCircuit({ name: 'bench', parts: [{ id: 'A1', type: 'arduino-uno', label: 'uno' }], wires: [] });
  assert.deepEqual(setNodeProps(uno, 'A1', { mcu: 'PIC16F88' }), { error: 'uno: the Arduino Uno has no chip to choose (mcu PIC16F88)' });
  // (its board changed: its chip was the old board's)
  assert.equal('mcu' in changedProcessorPart(r.model, id, 'picdem2plus').model.parts.find((p) => p.id === id), false);
});

test('#10068 what follows the chip: its memory, its analog pins, its fidelity, its UART\'s cable', () => {
  const sizes = (mcu) => { const s = memorySizes(node(mcu)); return [s.flash.size, s.ram.size]; };
  assert.deepEqual([undefined, 'PIC16F627A', 'PIC16F648A', 'PIC16F88'].map(sizes), [[2048, 224], [1024, 224], [4096, 256], [4096, 368]]);
  assert.deepEqual(['PIC16F627A', 'PIC16F88'].map((c) => [...adcPins(node(c))]), [['RA0', 'RA1', 'RA2', 'RA3'], ['RA0', 'RA1', 'RA2', 'RA3', 'RA4', 'RB6', 'RB7']]);
  for (const c of PICDEM_4.chips) {
    const notes = systemFidelity(normalizeSystem({ name: 's', nodes: [node(c)], links: [] })).p4;
    assert.ok(notes[0].text.startsWith(`the ${c} instruction by instruction`), notes[0].text);
  }
  assert.deepEqual(analyzeSystem(normalizeSystem({ name: 's', nodes: [node('PIC16F88')], links: [] }), { files: ['p4/main.c'] }).diags, []);
});

const SHOW = `#include <xc.h>
#pragma config FOSC = INTOSCIO, WDTE = OFF, LVP = OFF, MCLRE = OFF
#pragma config FCMEN = OFF, IESO = OFF
void main(void) {
  OSCCON = 0x60; ANSEL = 0x08; TRISA = 0xff; TRISB = 0x0f;
  ADCON1 = 0x00; ADCON0 = 0x59;            /* RA3 (R12), Fosc / 8 */
  for (;;) { char i; for (i = 0; i < 20; i++) ; ADCON0bits.GO = 1; while (ADCON0bits.GO) ; PORTB = ADRESH & 0xf0; }
}
`;
const build = (n, main) => buildPic16Node(n, nodePic16(n, ['p4/main.c']), async () => main);

test('#10068 its C built for its chip and run on the board: the PIC16F88\'s A/D converter reads R12 onto RB4 to RB7\'s LEDs; no warnings', async () => {
  const n = node('PIC16F88', { firmware: 'p4/build/p4.hex' }), r = await build(n, SHOW);
  assert.deepEqual([r.ok, r.errors, r.warnings], [true, 0, 0], r.lines.join('\n'));
  assert.equal(r.lines[0], 'p4: its program (1 C file(s) of p4/) for the PIC16F88 (PICDEM 4), by Silinx\'s PIC16 C compiler.');
  assert.equal(r.lines[2], 'Memory of p4 (PIC16F88, PICDEM 4):');
  assert.match(r.lines[3], /^ {2}Flash: \d+ of 4096 program words /);
  const sys = normalizeSystem({ name: 's', nodes: [n], links: [] }), inputs = { plan: systemPlan(sys, {}), netlists: {}, firmware: { p4: { name: n.firmware, data: r.hex } } };
  const boards = emulationBoards(sys, inputs), { sim } = systemFromInputs(sys, withBoards(inputs, boards));
  watchBoards(sim, boards);
  const lit = (from, to) => { sim.run(to); const s = boardStates(sim, boards, from, to).p4; return Object.keys(s.leds).filter((d) => s.leds[d] > 0.9 && /^D(8|10|12|14)$/.test(d)).sort().join(' '); };
  setBoardInput(sim, boards[0], 'R12', 0.7);   // (0xb3: 1011)
  lit(0, 5 * MS);
  assert.equal(lit(5 * MS, 6 * MS), 'D10 D14 D8');
  setBoardInput(sim, boards[0], 'R12', 0.3);   // (0x4c: 0100)
  lit(6 * MS, 8 * MS);
  assert.equal(lit(8 * MS, 9 * MS), 'D12');
  assert.deepEqual(sim.log, []);
  // the same C for the board's own chip: said on its line, nothing made
  const own = await build(node(), SHOW);
  assert.deepEqual([own.ok, own.hex, own.lines[1]], [false, null, 'ERROR: p4/main.c:5: there is no OSCCON here: it is not declared']);
});

test('#10068 the chip changed since the last build: out of date, both ways; a .hex made elsewhere stays, with what the run says of it', () => {
  const files = ['p4/main.c', 'p4/build/p4.hex'], hashes = { 'p4/main.c': 'a' };
  const plan = (now, was, more = { firmware: 'p4/build/p4.hex' }) => systemBuildPlan({ nodes: [node(now, more)] }, { files, records: { p4: buildRecord(node(was, more), ['p4/main.c'], hashes) }, hashes });
  const said = (p) => { const e = p.nodes[0]; return [e.state, e.reason, firmwareFirst(p).length]; };
  assert.deepEqual(said(plan('PIC16F88')), ['out of date', 'its chip changed since its last build', 1]);
  assert.deepEqual(said(plan(undefined, 'PIC16F88')), ['out of date', 'its chip changed since its last build', 1]);
  assert.deepEqual([said(plan('PIC16F88', 'PIC16F88')), said(plan()), describedNode(node()).mcu], [['up to date', null, 0], ['up to date', null, 0], undefined]);
  const given = systemBuildPlan({ nodes: [node('PIC16F627A', { firmware: 'p4/a.hex' })] }, { files: ['p4/main.c', 'p4/a.hex'], records: {} });
  assert.deepEqual([given.nodes[0].state, firmwareFirst(given)], ['given', []]);
  // (words past the PIC16F627A's 1024)
  const past = `:02090000003FB6\n:00000001FF\n`;
  const sys = normalizeSystem({ name: 's', nodes: [node('PIC16F627A', { firmware: 'p4/a.hex' })], links: [] });
  const { sim } = systemFromInputs(sys, { plan: systemPlan(sys, {}), netlists: {}, firmware: { p4: { name: 'p4/a.hex', data: past } } });
  sim.run(MS / 1000);
  assert.ok(sim.log.some((l) => l.text.includes('1 word(s) outside the PIC16F627A\'s memories ignored')), JSON.stringify(sim.log));
});

test('#10068 the grading keeps the board\'s own chip: an exercise is not made of another, a submission of another is refused, said', async () => {
  const why = 'picdem4 has a PIC16F88 in the PICDEM 4\'s socket: an exercise grades the board\'s PIC16F628A alone';
  const files = (mcu) => new Map([[PATH, JSON.stringify(bench(mcu))], ['picdem4/main.c', project.writes[1].text]]);
  assert.deepEqual(projectProgram(files('PIC16F88')), { error: why });
  assert.deepEqual([projectProgram(files()).node, projectProgram(files('PIC16F628A')).error, gradedChipError({ id: 'a', board: 'basys2' })], ['picdem4', undefined, null]);
  const ex = { silinxExercise: 1, id: 'lamp', title: 'Lamp', program: { board: 'picdem4' }, tests: [{ id: 'run', visible: true, points: 10, kind: 'run', ms: 1, expect: [{ pin: 'RB5', value: 1 }] }] };
  const graded = async (mcu) => { const f = files(mcu); const r = summarize(ex, 's', await gradeTests(ex, { name: 's', project: { ...project.project, files: [] }, files: f }, { tools: {} })); return [r.verdict, r.design.messages]; };
  assert.deepEqual(await graded('PIC16F88'), ['IE', [why]]);
  assert.deepEqual(await graded(), ['AC', []]);
});

test('#10068 its messages in Portuguese', () => {
  assert.deepEqual([`device p4: the PICDEM 4's chip is ${SOCKET}, not X`, 'uno: the Arduino Uno has no chip to choose (mcu X)', 'its chip changed since its last build', 'picdem4 has a PIC16F88 in the PICDEM 4\'s socket: an exercise grades the board\'s PIC16F628A alone'].map((x) => pt(x)),
    [`dispositivo p4: o chip da PICDEM 4 é ${SOCKET}, não X`, 'uno: a Arduino Uno não tem chip para escolher (mcu X)', 'o seu chip mudou desde a sua última construção', 'picdem4 tem um PIC16F88 no socket da PICDEM 4: um exercício avalia só o PIC16F628A da placa']);
});

test('#10068 what each pin of the chip in the socket can do, its own data sheet\'s: a PIC16F88\'s ADC, CCP1 on RB0 or RB3, its USART on RB5 and RB2, its SSP not run (DS30487D, table 1-2)', () => {
  const say = (f) => `${f.kind}${f.name ? ` ${f.name}` : ''} ${f.role}${f.run ? '' : ' (not run)'}`, io = 'gpio io';
  const of = (mcu) => boardFunctions('picdem4', nodeMcuBoard({ board: 'picdem4', mcu })), all = (mcu) => Object.fromEntries([...of(mcu).pins].map(([p, fs]) => [p, fs.map(say).join(', ')]));
  assert.deepEqual(all('PIC16F88'), { RA0: `${io}, adc AN0 in`, RA1: `${io}, adc AN1 in`, RA2: `${io}, adc AN2 in`, RA3: `${io}, adc AN3 in`, RA4: `${io}, adc AN4 in`, RA5: 'gpio in', RA6: io, RA7: io,
    RB0: `${io}, pwm CCP1 out`, RB1: `${io}, spi SPI miso (not run), i2c I2C sda (not run)`, RB2: `${io}, spi SPI mosi (not run), uart UART rx`, RB3: `${io}, pwm CCP1 out`,
    RB4: `${io}, spi SPI sck (not run), i2c I2C scl (not run)`, RB5: `${io}, spi SPI ss (not run), uart UART tx`, RB6: `${io}, adc AN5 in`, RB7: `${io}, adc AN6 in` });
  for (const mcu of ['PIC16F627A', 'PIC16F648A']) assert.deepEqual(all(mcu), all('PIC16F628A'), mcu);
  // (one in U5, its own pins alone, DS41190G, table 1-1; the PIC12F629 with no ADC)
  assert.deepEqual(all('PIC12F675'), { GP0: `${io}, adc AN0 in`, GP1: `${io}, adc AN1 in`, GP2: `${io}, adc AN2 in`, GP3: 'gpio in', GP4: `${io}, adc AN3 in`, GP5: io });
  assert.deepEqual(all('PIC12F629'), { GP0: io, GP1: io, GP2: io, GP3: 'gpio in', GP4: io, GP5: io });
  // (DS40039F, table 1-1)
  const RC = Object.fromEntries([0, 1, 2, 3].map((k) => [`RC${k}`, `${io}, adc AN${4 + k} in`]));
  assert.deepEqual(all('PIC16F676'), { RA0: `${io}, adc AN0 in`, RA1: `${io}, adc AN1 in`, RA2: `${io}, adc AN2 in`, RA3: 'gpio in', RA4: `${io}, adc AN3 in`, RA5: io, ...RC, RC4: io, RC5: io });
  assert.deepEqual([...new Set(Object.values(all('PIC16F630')))], [io, 'gpio in']);
  // (DS39598F, table 1-2: CCP1 on RB2 or RB3, no USART)
  for (const mcu of ['PIC16F819', 'PIC16F818']) assert.deepEqual(all(mcu), { RA0: `${io}, adc AN0 in`, RA1: `${io}, adc AN1 in`, RA2: `${io}, adc AN2 in`, RA3: `${io}, adc AN3 in`, RA4: `${io}, adc AN4 in`, RA5: 'gpio in', RA6: io, RA7: io,
    RB0: io, RB1: `${io}, spi SPI miso (not run), i2c I2C sda (not run)`, RB2: `${io}, pwm CCP1 out, spi SPI mosi (not run)`, RB3: `${io}, pwm CCP1 out`, RB4: `${io}, spi SPI sck (not run), i2c I2C scl (not run)`, RB5: `${io}, spi SPI ss (not run)`, RB6: io, RB7: io }, mcu);
  // (DS41202F, table 1-1: its PWM's P1B to P1D not run)
  assert.deepEqual(all('PIC16F684'), { ...all('PIC16F676'), RC2: `${io}, adc AN6 in, pwm P1D out (not run)`, RC3: `${io}, adc AN7 in, pwm P1C out (not run)`, RC4: `${io}, pwm P1B out (not run)`, RC5: `${io}, pwm CCP1 out` });
  // (every chip of the socket has a table, its source its own, its board's row its engine's)
  for (const mcu of Object.keys(mcuBoard('picdem4').mcus)) {
    const b = nodeMcuBoard({ board: 'picdem4', mcu }), c = devices[mcu];
    assert.ok(of(mcu).source.startsWith(`${mcu} data sheet`), mcu);
    assert.deepEqual([b.uarts.UART?.tx, b.uarts.UART?.rx, b.inputOnly.join()], [c.usart?.tx, c.usart?.rx, c.inputOnly], mcu);
  }
});

test('#10068 the levels of the chip in the socket, on a cable and on a circuit\'s net: a PIC16F88\'s RA0 to RA3 TTL inputs (2 V), its RA4 a full output (DS30487D, section 18.4), the PIC16F628A\'s its own', () => {
  const by = (mcu, k, v) => [...boardDescription('picdem4', { mcu }).pins.values()].filter((p) => p[k] === v).map((p) => p.id).join(' ');
  assert.deepEqual([by('PIC16F88', 'vih', 2), by('PIC16F88', 'vih', 4), by('PIC16F88', 'voh', null)],
    ['RA0 RA1 RA2 RA3 RB0 RB1 RB2 RB3 RB4 RB5 RB6 RB7', 'RA4 RA5 RA6 RA7', 'RA5']);
  for (const mcu of [undefined, 'PIC16F627A', 'PIC16F628A', 'PIC16F648A']) assert.deepEqual([by(mcu, 'vih', 4), by(mcu, 'voh', null)], ['RA0 RA1 RA2 RA3 RA4 RA5 RA6 RA7', 'RA4 RA5'], mcu);
  // (DS39598F, section 15.4)
  for (const mcu of ['PIC16F819', 'PIC16F818']) assert.deepEqual([by(mcu, 'vih', 2), by(mcu, 'vih', 4), by(mcu, 'voh', null)], ['RA0 RA1 RA2 RA3 RB0 RB1 RB2 RB3 RB4 RB5 RB6 RB7', 'RA4 RA5 RA6 RA7', 'RA5'], mcu);
  // (one in U5: its own pins' levels, DS41190G, section 12.6, GP2 its one Schmitt trigger; on the connector the lines they are on)
  for (const mcu of ['PIC12F675', 'PIC12F629']) {
    const d = boardDescription('picdem4', { mcu });
    assert.deepEqual([by(mcu, 'vih', 2), by(mcu, 'vih', 4), by(mcu, 'voh', 4.3), by(mcu, 'voh', null)], ['GP0 GP1 GP3 GP4 GP5', 'GP2', 'GP0 GP1 GP2 GP4 GP5', 'GP3'], mcu);
    assert.deepEqual(d.connectors[0].pins.filter((p) => p.pin).map((p) => `${p.name} ${p.pin}`).sort(), ['RA0 GP0', 'RA1 GP1', 'RA2 GP2', 'RA5 GP3', 'RA6 GP4', 'RA7 GP5'], mcu);
  }
  // (DS40039F, section 12.6, and DS41202F, section 15.5: RA3 on RA5's line, RC0 on RB0's)
  for (const mcu of ['PIC16F676', 'PIC16F630', 'PIC16F684']) {
    assert.deepEqual([by(mcu, 'vih', 2), by(mcu, 'vih', 4), by(mcu, 'voh', null)], ['RA0 RA1 RA3 RA4 RA5 RC0 RC1 RC2 RC3 RC4 RC5', 'RA2', 'RA3'], mcu);
    assert.deepEqual(boardDescription('picdem4', { mcu }).connectors[0].pins.filter((p) => ['RA3', 'RA5', 'RB0', 'RB6'].includes(p.name)).map((p) => `${p.name} ${p.pin}`).sort(), ['RA3 null', 'RA5 RA3', 'RB0 RC0', 'RB6 null'], mcu);
  }
  assert.deepEqual([undefined, 'PIC16F88'].map((mcu) => boardDescription('picdem4', { mcu }).clocks[0].name), ['PIC16F628A', 'PIC16F88']);
  const modules = { m: [{ name: 'x', dir: 'out', width: 1 }] }, fpga = (interfaces) => ({ id: 'a', kind: 'fpga', board: 'basys2', module: 'm', pins: { x: 'C6' }, interfaces });
  const pic = (mcu, pin) => node(mcu, { firmware: 'p4/a.hex', interfaces: [{ kind: 'gpio', name: 'g', dir: 'in', pins: [pin] }] }), said = (r) => r.diags.map((d) => [d.severity, d.message]);
  const low = 'the input may not read it high (at least 2.9 V, it needs 4 V); use a level shifter';
  const cable = (mcu, pin) => said(analyzeSystem({ nodes: [fpga([{ kind: 'gpio', name: 'g', dir: 'out', pins: ['x'] }]), pic(mcu, pin)], links: [{ id: 'w', kind: 'gpio', a: 'a.g', b: 'p4.g' }] }, { modules }));
  const warns = (pin) => [['warning', `w: a's x (pin C6), a 3.3 V output, drives p4's ${pin}, a 5 V input of the PICDEM 4: ${low}`]];
  assert.deepEqual([cable(undefined, 'RA0'), cable('PIC16F88', 'RA0'), cable('PIC16F88', 'RA4')], [warns('RA0'), [], warns('RA4')]);
  // (the PIC16F628A's RA0 to RA2 need 4 V on those lines)
  assert.deepEqual([cable('PIC12F675', 'GP0'), cable('PIC12F675', 'GP2')], [[], warns('GP2')]);
  const net = (mcu, pin, hole = pin) => {
    const type = (b) => BOARD_PARTS.find((d) => d.board === b), at = (b, y, name) => { const q = type(b).pins.find((x) => x.name === name); return [q.dx, y + q.dy]; };
    const circuit = normalizeCircuit({ name: 'bench', parts: [{ id: 'P1', type: type('basys2').type, x: 0, y: 0, label: 'a' }, { id: 'P2', type: type('picdem4').type, x: 0, y: 80, label: 'p4', ...(mcu && { mcu }) }],
      wires: [{ id: 'w', points: [at('basys2', 0, 'JB1'), at('picdem4', 80, hole)] }] });
    return said(analyzeSystem({ nodes: [fpga([]), pic(mcu, pin), { id: 'bench', kind: 'circuit', circuit: PATH, interfaces: [] }], links: [] }, { modules, circuits: { [PATH]: circuit } }));
  };
  const one = (hole) => [['warning', `bench: P1 JB1 (a's, 3.3 V) and P2 ${hole} (p4's, a 5 V input) are on one net: ${low}`]];
  assert.deepEqual([net(undefined, 'RA0'), net('PIC16F88', 'RA0'), net('PIC16F88', 'RA4')], [one('RA0'), [], one('RA4')]);
  assert.deepEqual([net('PIC12F675', 'GP0', 'RA0'), net('PIC12F675', 'GP2', 'RA2')], [[], one('RA2')]);
});

test('#10068 the PIC16F819 and PIC16F818 where the PIC16F628A goes: its lines, no UART, their C built and run on the LEDs, no warnings', async () => {
  const text = `#include <xc.h>
#pragma config FOSC = INTOSCIO, WDTE = OFF, LVP = OFF
void main(void) { OSCCON = 0x60; ADCON1 = 0x06; TRISA = 0xF0; TRISB = 0x0F; for (;;) { PORTA = RB0 ? 0x01 : 0x08; PORTB = 0x80; } }
`;
  for (const [mcu, words, ram] of [['PIC16F819', 2048, 256], ['PIC16F818', 1024, 128]]) {
    const n = { id: 'p4', kind: 'mcu', board: 'picdem4', mcu, lang: 'c', interfaces: [], firmware: 'p4/build/p4.hex' }, b = nodeMcuBoard(n), whole = mcuBoard('picdem4');
    assert.deepEqual([b.mcu, b.uarts, b.lines, b.pins, [...adcPins(n)]], [mcu, {}, undefined, whole.pins, ['RA0', 'RA1', 'RA2', 'RA3', 'RA4']]);
    assert.deepEqual([memorySizes(n).flash.size, memorySizes(n).ram.size], [words, ram]);
    const e = pic16Contract({ firmware: { name: 'a.hex', data: ':00000001FF\n' }, board: 'picdem4', chip: mcu });
    assert.deepEqual(contractProblems(e), []);
    const r = await buildPic16Node(n, nodePic16(n, ['p4/main.c']), async () => text);
    assert.deepEqual([r.ok, r.errors, r.warnings], [true, 0, 0], r.lines.join('\n'));
    const sys = normalizeSystem({ name: 's', nodes: [n], links: [] });
    for (const x of systemFidelity(sys).p4) assert.notEqual(pt(x.text), x.text, x.text);
    const inputs = { plan: systemPlan(sys, {}), netlists: {}, firmware: { p4: { name: n.firmware, data: r.hex } } }, boards = emulationBoards(sys, inputs), { sim } = systemFromInputs(sys, withBoards(inputs, boards));
    watchBoards(sim, boards);
    const lit = (ms) => { sim.run(ms * 1e9); const { leds } = boardStates(sim, boards, (ms - 1) * 1e9, ms * 1e9).p4; return Object.keys(leds).filter((d) => leds[d] > 0.9); };
    assert.deepEqual(lit(3), ['D9', 'D14'], mcu);
    setBoardInput(sim, boards[0], 'S3', 1);
    assert.deepEqual([lit(6), sim.log], [['D15', 'D14'], []], mcu);
  }
});

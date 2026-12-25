// The dsPIC33EP512MU810 on the bench (#5506, core/bench-sim-dspic33.js): the Explorer 16/32 with its module MA330025-1: its row and
// its pins the package's; its engine behind the node contract, saved and restored; its LEDs, S3 and LCD as the bench shows them;
// a UART echo through its link; a wrong firmware; the two mikroBUS limits, errors of Check Bench, each in Portuguese; its circuit's
// part, its chip's wiring and its starter; how it is built and programmed. No warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Dspic33Board, dspic33Contract, loadDspic33, DSPIC33_FIDELITY } from '../core/bench-sim-dspic33.js';
import { contractProblems } from '../core/bench-contract.js';
import { mcuBoard, normalizeSystem } from '../core/bench-doc.js';
import { pickitOf } from '../core/boards-mcu.js';
import { systemPlan } from '../core/bench-build.js';
import { systemBuildPlan, planLine } from '../core/bench-plan.js';
import { checkSystem } from '../core/bench-check.js';
import { interfaceAdds } from '../core/bench-node.js';
import { addNode } from '../core/bench-edit.js';
import { emulationBoards, withBoards, watchBoards, boardStates, setBoardInput } from '../core/bench-emu.js';
import { systemFromInputs } from '../core/bench-run.js';
import { boardFunctions } from '../core/board-functions.js';
import { PARTS } from '../core/circuit-parts.js';
import { MCU_CHIP } from '../core/board-chip-mcu.js';
import { processorProject, processorProjectText } from '../core/processor-board.js';
import { MU810_PIM_PINS, EXPLORER_1632_MU810 } from '../packages/silinx-pic24/src/explorer1632-pins.js';
import { showHex, echoHex } from './dspic33-node-lib.mjs';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const MS = 1e9, ID = 'explorer-1632-dspic33', NAME = 'Explorer 16/32 (dsPIC33EP512MU810)';
const fw = (data, name = 'dspic/a.hex') => ({ name, data });
const one = (o = {}) => normalizeSystem({ name: 's', nodes: [{ id: 'dspic', kind: 'mcu', board: ID, lang: 'c', firmware: 'dspic/a.hex', interfaces: [], ...o }], links: [] });
await loadDspic33();

test('#5506 its row: the chip\'s 83 port pins, RG2 and RG3 inputs only, its UART the USB-UART\'s, SPI on socket A alone', () => {
  const b = mcuBoard(ID), { A } = EXPLORER_1632_MU810.mikrobus;
  assert.deepEqual([b.name, b.arch, b.mcu, b.vio, b.firmwares, b.uarts, b.inputOnly], [NAME, 'dspic33', 'dsPIC33EP512MU810', 3.3, ['hex'], { UART: { tx: 'RF5', rx: 'RF4' } }, ['RG2', 'RG3']]);
  assert.deepEqual([b.spis, b.i2cs], [{ mikroBUS_A: { sck: A.SCK, mosi: A.MOSI, miso: A.MISO, ss: A.CS } }, {}]);
  // (its pins the package's: every one of its module's, each once)
  assert.equal(b.pins.length, new Set(b.pins).size);
  assert.deepEqual([...b.pins].sort(), [...new Set(Object.values(MU810_PIM_PINS))].sort());
  assert.ok(!b.pins.includes('RF7'));
  assert.deepEqual([pickitOf(b), pickitOf(mcuBoard('picdem4'))], ['the board\'s own debugger (PKOB4)', 'a PICkit on the board\'s ICD connector']);
});

test('#5506 behind the node contract: its ports at 3.3 V with AN0 to AN31, its fidelity; saved and restored, the same run', () => {
  const node = dspic33Contract({ board: ID, firmware: fw(showHex()) });
  assert.deepEqual(contractProblems(node), []);
  const b = mcuBoard(ID), pins = node.ports.filter((p) => p.kind === 'pin');
  assert.deepEqual([pins.length, node.ports.length], [b.pins.length, b.pins.length + 32]);
  assert.ok(pins.every((p) => p.volts === 3.3));
  assert.deepEqual(node.fidelity, DSPIC33_FIDELITY);
  assert.deepEqual([node.value('RD6'), node.value('RD13')], [1, 1], 'the buttons\' pull-ups');
  const ev = (at, value) => ({ pin: 'RD13', t: at, value });
  node.run(30 * MS);
  const s = node.save(), a = node.run(33 * MS, [ev(31 * MS, 0), ev(32 * MS, 1)]);
  node.restore(s);
  assert.deepEqual(node.run(33 * MS, [ev(31 * MS, 0), ev(32 * MS, 1)]), a);
  assert.deepEqual(a.outputs.map((o) => [o.pin, o.value]), [['RA2', 0], ['RA2', 1]]);
  assert.deepEqual(node.messages(), []);
});

test('#5506 a voltage from outside on an analog pin is what its converter reads', () => {
  const b = new Dspic33Board({ board: ID, firmware: fw(showHex()) }), { cpu } = b.pic;
  const w = (a, v) => cpu.wr(a, v, 0);
  b.setVolts('RB8', 1.65);   // (AN8)
  b.run(MS);
  w(0x320, 0); w(0x322, 0); w(0x324, 0x1f03); w(0x328, 8); w(0x320, 0x80e0); w(0x320, 0x80e2);
  b.run(2 * MS);
  assert.ok(Math.abs(cpu.rd(0x300, 0) - 512) <= 1, String(cpu.rd(0x300, 0)));
});

test('#5506 AN0 to AN31 on the pins the board\'s functions name, as its engine has them', () => {
  const b = new Dspic33Board({ board: ID, firmware: fw(showHex()) }), { analog } = b.pic.device, seen = [];
  for (const [pin, fs] of boardFunctions(ID).pins) for (const f of fs) if (f.kind === 'adc') { const n = Number(f.name.slice(2)); b.setVolts(pin, n / 10); seen.push(n); assert.equal(analog.get(n), n / 10, pin); }
  assert.deepEqual(seen.sort((x, y) => x - y), Array.from({ length: 32 }, (_, n) => n));
});

test('#5506 on the bench: its LCD, D4 and D5 lit, S3 held lights D3; the potentiometer and the temperature set', () => {
  const sys = one(), plan = systemPlan(sys, {}), inputs = { plan, netlists: {}, firmware: { dspic: fw(showHex()) } };
  const boards = emulationBoards(sys, inputs), { sim } = systemFromInputs(sys, withBoards(inputs, boards)), [b] = boards;
  watchBoards(sim, boards);
  assert.deepEqual(b.inputs.filter((i) => i.kind !== 'pin').map((i) => [i.pin, i.nodePin]), [['S3', 'RD6'], ['S4', 'RD13'], ['S5', 'RA7'], ['S6', 'RD7'], ['R6', undefined], ['TC1047A', undefined]]);
  sim.run(30 * MS);
  boardStates(sim, boards, 0, 30 * MS);
  setBoardInput(sim, b, 'S3', 1); setBoardInput(sim, b, 'R6', 0.2); setBoardInput(sim, b, 'TC1047A', 40);
  sim.run(35 * MS);
  let s = boardStates(sim, boards, 30 * MS, 35 * MS).dspic;
  assert.deepEqual(s.lcd, ['Silinx dsPIC33  ', 'Explorer 16/32  ']);
  assert.deepEqual(Object.keys(s.leds).filter((d) => s.leds[d] > 0.9), ['D3', 'D4', 'D5']);
  assert.deepEqual([s.held, s.analog], [{ S3: true }, { R6: 0.2, TC1047A: 40 }]);
  setBoardInput(sim, b, 'S3', 0); setBoardInput(sim, b, 'S4', 1);
  sim.run(40 * MS);
  s = boardStates(sim, boards, 35 * MS, 40 * MS).dspic;
  assert.deepEqual(Object.keys(s.leds).filter((d) => s.leds[d] > 0.1), ['D4']);
  assert.deepEqual(sim.log, []);
});

test('#5506 its UART through its link to a terminal: a program echoes', () => {
  const uart = { name: 'UART', kind: 'uart', baud: 9600, frame: '8N1' };
  const sys = normalizeSystem({ name: 's', nodes: [...one({ interfaces: [uart] }).nodes, { id: 'term', kind: 'terminal', interfaces: [{ ...uart, name: 'serial' }] }], links: [{ id: 'usb', kind: 'uart', a: 'dspic.UART', b: 'term.serial' }] });
  assert.deepEqual(checkSystem(sys, { files: ['dspic/a.hex'] }), []);
  const { sim, terminals } = systemFromInputs(sys, { plan: systemPlan(sys, {}), netlists: {}, firmware: { dspic: fw(echoHex()) } });
  const term = terminals.get('term');
  sim.run(2 * MS); term.send([...Buffer.from('Ok')]); sim.run(12 * MS);
  assert.deepEqual(term.received.map((x) => [String.fromCharCode(x.byte), x.error]), [['O', null], ['k', null]]);
  assert.deepEqual(sim.log, []);
});

test('#5506 a firmware that is no .hex: refused, by the engine and by Check Bench', () => {
  const elf = new Dspic33Board({ board: ID, firmware: fw('', 'dspic/a.elf') });
  assert.deepEqual([elf.finished, elf.messages()], ['error', [{ kind: 'error', time: 0, text: 'its firmware dspic/a.elf: dspic/a.elf is not a .hex' }]]);
  assert.deepEqual(checkSystem(one({ firmware: 'dspic/a.elf' }), { files: ['dspic/a.elf'] }).map((d) => [d.severity, d.message]), [['error', 'dspic: its firmware dspic/a.elf is not a .hex']]);
});

test('#5506 the mikroBUS limits, errors of Check Bench, in Portuguese too: no I²C on either socket, no SPI on socket B; RG2 an input only', () => {
  const said = (f) => checkSystem(one({ interfaces: [f] }), { files: ['dspic/a.hex'] }).map((d) => [d.severity, d.message]);
  const B = `dspic: the ${NAME} has no SPI bus mikroBUS_B: its MISO is on VBUS, no port of the dsPIC33EP512MU810`;
  const I = `dspic: the ${NAME} has no I²C bus I2C1: its sockets' SCL and SDA are on RG2 and RG3, inputs only on the dsPIC33EP512MU810`;
  assert.deepEqual(said({ name: 'mikroBUS_A', kind: 'spi' }), []);
  assert.deepEqual(said({ name: 'mikroBUS_B', kind: 'spi' }), [['error', B]]);
  assert.deepEqual(said({ name: 'I2C1', kind: 'i2c' }), [['error', I]]);
  assert.deepEqual(said({ name: 'SPI9', kind: 'spi' }), [['error', `dspic: the ${NAME} has no SPI bus SPI9 (its SPI: mikroBUS_A)`]]);
  assert.deepEqual(said({ name: 'o', kind: 'gpio', pins: ['RG2'], dir: 'out' }), [['error', `dspic.o: RG2 of the ${NAME} is an input only`]]);
  assert.equal(t(B), `dspic: a ${NAME} não tem barramento SPI mikroBUS_B: o seu MISO está em VBUS, que não é um porto do dsPIC33EP512MU810`);
  assert.equal(t(I), `dspic: a ${NAME} não tem barramento I²C I2C1: SCL e SDA dos seus sockets estão em RG2 e RG3, só entradas no dsPIC33EP512MU810`);
});

test('#5506 an Uno\'s 5 V output on its pins: nothing said where the data sheet marks the pin 5 V tolerant (RD13), a warning where not (RB8)', () => {
  const said = (pin) => checkSystem(normalizeSystem({ name: 'v', nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/a.hex', interfaces: [{ name: 'o', kind: 'gpio', pins: ['D2'], dir: 'out' }] },
    ...one({ interfaces: [{ name: 'i', kind: 'gpio', pins: [pin], dir: 'in' }] }).nodes], links: [{ id: 'w', kind: 'gpio', a: 'uno.o', b: 'dspic.i' }] }), { files: ['uno/a.hex', 'dspic/a.hex'] }).map((d) => [d.severity, d.message]);
  assert.deepEqual(said('RD13'), []);
  assert.deepEqual(said('RB8'), [['warning', `w: uno's D2, a 5 V output, drives dspic's RB8, a 3.3 V input of the ${NAME}: the real board may be damaged; use a level shifter or a divider`]]);
});

test('#5506 added on the bench with its UART; the interfaces it offers', () => {
  const r = addNode(normalizeSystem({ name: 'e', nodes: [], links: [] }), { kind: 'mcu', board: ID, id: 'dspic' });
  assert.deepEqual(r.system.nodes[0].interfaces, [{ name: 'UART', kind: 'uart', baud: 9600, frame: '8N1' }]);
  const kinds = interfaceAdds({ id: 'EX1', type: ID, interfaces: [] }, PARTS[ID]).map((a) => a.kind);
  assert.deepEqual([kinds.includes('spi'), kinds.includes('i2c')], [true, false]);
});

test('#5506 its pins\' functions (DS70616G, the 100-pin TQFP): an RPI pin inputs only, RA9 none; SPI2\'s, I2C2\'s and both alternate I²Cs', () => {
  const { pins } = boardFunctions(ID), of = (p) => pins.get(p).map((f) => `${f.kind} ${f.name ?? ''} ${f.role}`.replace('  ', ' '));
  assert.deepEqual([of('RA9'), of('RG2'), of('RB1')], [['gpio io'], ['gpio in'], ['gpio io', 'adc AN1 in', 'uart in', 'spi in']]);
  assert.deepEqual(of('RG7'), ['gpio io', 'uart in', 'spi in', 'spi SPI2 miso']);
  assert.deepEqual(of('RF5'), ['gpio io', 'pwm out', 'uart io', 'spi io', 'i2c I2C2 scl']);
  assert.deepEqual([of('RA2').at(-1), of('RD9').at(-1), of('RE1').at(-1)], ['i2c I2C2 scl', 'i2c I2C1 sda', 'pwm PWM1H out']);
});

test('#5506 the circuit\'s part: its headers\' holes by its own module, P25 RB0; its chip\'s wiring from a TQFP100', () => {
  const d = PARTS[ID], pic = PARTS['explorer-1632'], at = (part, n) => part.pins.find((p) => p.name === n).as;
  assert.deepEqual([d.kind, d.board, d.title, d.vio, d.pins.length], ['board', ID, NAME, 3.3, pic.pins.length]);
  assert.deepEqual([at(d, 'P25'), at(pic, 'P25'), at(d, 'P17')], ['RB0', 'RB10', 'RA0']);
  assert.deepEqual(d.pins.map((p) => [p.name, p.dx, p.dy]), pic.pins.map((p) => [p.name, p.dx, p.dy]));
  assert.deepEqual(d.pins.filter((p) => p.inputOnly).map((p) => p.as).sort(), ['RG2', 'RG3']);
  const names = MCU_CHIP[ID].names();
  assert.deepEqual([MCU_CHIP[ID].device, names.length, names[53], names[85], names[24], names[56]], ['dsPIC33EP512MU810', 100, 'VBUS', 'VDD', 'RB0', 'RG2']);
  // (every port of the board a pin of the package, once)
  assert.deepEqual(names.filter((n) => /^R[A-G]\d+$/.test(n)).sort(), [...mcuBoard(ID).pins].sort());
});

test('#5506 its starter for XC16; its C built outside Silinx, its .hex loaded by hand, said', () => {
  const r = processorProject({ name: 'p' }, ID);
  assert.match(r.writes[1].text, /an Explorer 16\/32 \(dsPIC33EP512MU810\) project, for Microchip's XC16[\s\S]*#define FCY 3685000UL[\s\S]*#pragma config FWDTEN = OFF[\s\S]*#pragma config JTAGEN = OFF[\s\S]*TRISAbits\.TRISA0 = 0;[\s\S]*LATAbits\.LATA0 \^= 1;/);
  assert.equal(processorProjectText('p', ID, null), `Single device project 'p' made for the ${NAME}: its program dspic/main.c, which blinks its LED: build it with XC16 (in MPLAB X) and give the .hex as its Firmware.`);
  const plan = (firmware, files) => systemBuildPlan(one({ firmware }), { files, exists: new Set(files) }).nodes[0];
  assert.deepEqual([plan(null, ['dspic/main.c']).state, plan(null, ['dspic/main.c']).reason], ['not buildable', 'Silinx has no C compiler for its dsPIC33EP512MU810: build its C with XC16 (in MPLAB X) and give the .hex as its Firmware']);
  const given = plan('dspic/a.hex', ['dspic/main.c', 'dspic/a.hex']);
  assert.deepEqual([given.state, given.programmer, given.pickit], ['given', 'ipe', 'the board\'s own debugger (PKOB4)']);
  // (its own debugger, not a PICkit, as the PIC24's board, #10566)
  assert.equal(planLine(given), 'dspic: given (its .hex dspic/a.hex, made outside Silinx); its image dspic/a.hex, programmed by hand, with MPLAB IPE and its PKOB4');
  assert.equal(t(planLine(given)), 'dspic: dado (o seu .hex dspic/a.hex, feito fora do Silinx); a sua imagem dspic/a.hex, programado à mão, com o MPLAB IPE e o seu PKOB4');
});

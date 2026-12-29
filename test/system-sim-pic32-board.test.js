// The PIC32MX360F512L on the bench (#5506, core/bench-sim-pic32.js): the Explorer 16/32 with its module (DS61147B): its row and its
// pins the package's; its LEDs, S3 and LCD as the bench shows them, saved and restored; a UART echo and both sockets' SPI through
// their links; its I²C, not emulated, an error of Check Bench; a wrong firmware; its circuit's part, its chip's wiring and its
// starter; how it is built and programmed. Its engine alone: test/system-sim-pic32.test.js. No warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pic32Contract, loadPic32 } from '../core/bench-sim-pic32.js';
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
import { MX360_PIM_PINS, EXPLORER_1632_MX360 } from '../packages/silinx-pic24/src/explorer1632-pins.js';
import { fw, SHOW, ECHO, SPI } from './pic24-pic32-node-lib.mjs';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const US = 1e6, MS = 1e9, ID = 'explorer-1632-pic32', NAME = 'Explorer 16/32 (PIC32MX360F512L)';
const one = (o = {}) => normalizeSystem({ name: 's', nodes: [{ id: 'pic32', kind: 'mcu', board: ID, lang: 'c', firmware: 'pic32/a.hex', interfaces: [], ...o }], links: [] });
const FILES = { files: ['pic32/a.hex'] };
await loadPic32();

test('#5506 its row: the chip\'s 85 port pins, none an input only; its UART the USB-UART\'s, an SPI bus on each socket', () => {
  const b = mcuBoard(ID), { A, B } = EXPLORER_1632_MX360.mikrobus, spi = (s) => ({ sck: s.SCK, mosi: s.MOSI, miso: s.MISO, ss: s.CS });
  assert.deepEqual([b.name, b.arch, b.mcu, b.vio, b.firmwares, b.uarts, b.inputOnly], [NAME, 'pic32', 'PIC32MX360F512L', 3.3, ['hex'], { UART: { tx: 'RF5', rx: 'RF4' } }, undefined]);
  assert.deepEqual([b.spis, b.i2cs], [{ mikroBUS_A: spi(A), mikroBUS_B: spi(B) }, {}]);
  // (its pins its module's, each once, and its engine's)
  assert.deepEqual([...b.pins].sort(), Object.values(MX360_PIM_PINS).sort());
  const { pins } = pic32Contract({ board: ID, firmware: fw(SHOW) }).engine.pic;
  assert.deepEqual([...b.pins].sort(), [...pins].sort());
  assert.equal(pickitOf(b), 'the board\'s own debugger (PKOB4)');
});

test('#5506 on the bench: its LCD, D4, D5 and D10 lit, S3 held lights D3, S4 darkens D5; the potentiometer and the temperature set', () => {
  const sys = one(), plan = systemPlan(sys, {}), inputs = { plan, netlists: {}, firmware: { pic32: fw(SHOW) } };
  const boards = emulationBoards(sys, inputs), { sim } = systemFromInputs(sys, withBoards(inputs, boards)), [b] = boards;
  watchBoards(sim, boards);
  assert.deepEqual(b.inputs.filter((i) => i.kind !== 'pin').map((i) => [i.pin, i.nodePin]), [['S3', 'RD6'], ['S4', 'RD13'], ['S5', 'RA7'], ['S6', 'RD7'], ['R6', undefined], ['TC1047A', undefined]]);
  sim.run(10 * MS);
  boardStates(sim, boards, 0, 10 * MS);
  setBoardInput(sim, b, 'S3', 1); setBoardInput(sim, b, 'R6', 0.2); setBoardInput(sim, b, 'TC1047A', 40);
  sim.run(15 * MS);
  let s = boardStates(sim, boards, 10 * MS, 15 * MS).pic32;
  assert.deepEqual(s.lcd, ['Silinx PIC32    ', 'Explorer 16/32  ']);
  assert.deepEqual(Object.keys(s.leds).filter((d) => s.leds[d] > 0.9), ['D3', 'D4', 'D5', 'D10']);   // (D10 on RA7, S5's pull-up's 1)
  assert.deepEqual([s.held, s.analog], [{ S3: true }, { R6: 0.2, TC1047A: 40 }]);
  setBoardInput(sim, b, 'S3', 0); setBoardInput(sim, b, 'S4', 1);
  sim.run(20 * MS);
  s = boardStates(sim, boards, 15 * MS, 20 * MS).pic32;
  assert.deepEqual(Object.keys(s.leds).filter((d) => s.leds[d] > 0.1), ['D4', 'D10']);
  assert.deepEqual(sim.log, []);
});

test('#5506 saved with its LCD half written and restored, the same run', () => {
  const node = pic32Contract({ board: ID, firmware: fw(SHOW) }), press = [{ pin: 'RD6', t: 9 * MS, value: 0 }], lcd = () => node.engine.explorer.lcd.lines();
  node.run(2.5 * MS);
  const s = node.save(), before = lcd(), a = node.run(10 * MS, press), after = lcd();
  assert.notDeepEqual(before, after);
  node.restore(s);
  assert.deepEqual(lcd(), before);
  assert.deepEqual([node.run(10 * MS, press), lcd(), node.messages()], [a, after, []]);
});

test('#5506 its UART through its link to a terminal: a program echoes', () => {
  const uart = { name: 'UART', kind: 'uart', baud: 9600, frame: '8N1' };
  const sys = normalizeSystem({ name: 's', nodes: [...one({ interfaces: [uart] }).nodes, { id: 'term', kind: 'terminal', interfaces: [{ ...uart, name: 'serial' }] }], links: [{ id: 'usb', kind: 'uart', a: 'pic32.UART', b: 'term.serial' }] });
  assert.deepEqual(checkSystem(sys, FILES), []);
  const { sim, terminals } = systemFromInputs(sys, { plan: systemPlan(sys, {}), netlists: {}, firmware: { pic32: fw(ECHO) } });
  const term = terminals.get('term');
  sim.run(2 * MS); term.send([...Buffer.from('Ok')]); sim.run(12 * MS);
  assert.deepEqual(term.received.map((x) => [String.fromCharCode(x.byte), x.error]), [['O', null], ['k', null]]);
  assert.deepEqual(sim.log, []);
});

test('#5506 each socket\'s SPI on its pins: a byte sent by its module, SCK, MOSI and the byte read from MISO', () => {
  for (const [bus, n] of [['mikroBUS_A', 2], ['mikroBUS_B', 1]]) {
    const node = pic32Contract({ board: ID, firmware: fw(SPI(n)) }), p = mcuBoard(ID).spis[bus];
    // (MISO at 1 from the start: 0xFF read, put on port E's LEDs' pins, RE0 to RE7)
    const { outputs } = node.run(100 * US, [{ pin: p.miso, t: 0, value: 1 }]), of = (pin) => outputs.filter((o) => o.pin === pin);
    const rises = of(p.sck).filter((o, i, all) => o.value === 1 && all[i - 1]?.value === 0).map((o) => o.t), at = (tm) => of(p.mosi).filter((o) => o.t <= tm).at(-1).value;
    assert.deepEqual([rises.length, rises.map(at).join('')], [8, '10100101'], bus);
    assert.deepEqual([Array.from({ length: 8 }, (_, i) => node.value(`RE${i}`)).join(''), node.messages()], ['11111111', []], bus);
  }
});

test('#5506 a firmware that is no .hex: refused, by the engine and by Check Bench', () => {
  const elf = pic32Contract({ board: ID, firmware: { name: 'pic32/a.elf', data: '' } });
  assert.deepEqual([elf.finished, elf.messages()], ['error', [{ kind: 'error', time: 0, text: 'its firmware pic32/a.elf: pic32/a.elf is not a .hex' }]]);
  assert.deepEqual(checkSystem(one({ firmware: 'pic32/a.elf' }), { files: ['pic32/a.elf'] }).map((d) => [d.severity, d.message]), [['error', 'pic32: its firmware pic32/a.elf is not a .hex']]);
});

test('#5506 Check Bench: both sockets\' SPI, nothing said; I²C an error that says it is not emulated, in Portuguese too', () => {
  const said = (f) => checkSystem(one({ interfaces: [f] }), FILES).map((d) => [d.severity, d.message]);
  const I = `pic32: the ${NAME} has no I²C bus I2C1: Silinx does not emulate the PIC32MX360F512L's I²C modules yet`;
  assert.deepEqual(said({ name: 'mikroBUS_A', kind: 'spi' }), []);
  assert.deepEqual(said({ name: 'mikroBUS_B', kind: 'spi' }), []);
  assert.deepEqual(said({ name: 'o', kind: 'gpio', pins: ['RG2'], dir: 'out' }), []);
  assert.deepEqual(said({ name: 'I2C1', kind: 'i2c' }), [['error', I]]);
  assert.deepEqual(said({ name: 'SPI9', kind: 'spi' }), [['error', `pic32: the ${NAME} has no SPI bus SPI9 (its SPI: mikroBUS_A, mikroBUS_B)`]]);
  assert.equal(t(I), `pic32: a ${NAME} não tem barramento I²C I2C1: o Silinx ainda não emula os módulos I²C do PIC32MX360F512L`);
});

test('#5506 an Uno\'s 5 V output on its pins: nothing said where the data sheet marks the pin 5 V tolerant (RD13), a warning where not (RB8)', () => {
  const said = (pin) => checkSystem(normalizeSystem({ name: 'v', nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/a.hex', interfaces: [{ name: 'o', kind: 'gpio', pins: ['D2'], dir: 'out' }] },
    ...one({ interfaces: [{ name: 'i', kind: 'gpio', pins: [pin], dir: 'in' }] }).nodes], links: [{ id: 'w', kind: 'gpio', a: 'uno.o', b: 'pic32.i' }] }), { files: ['uno/a.hex', 'pic32/a.hex'] }).map((d) => [d.severity, d.message]);
  assert.deepEqual(said('RD13'), []);
  assert.deepEqual(said('RB8'), [['warning', `w: uno's D2, a 5 V output, drives pic32's RB8, a 3.3 V input of the ${NAME}: the real board may be damaged; use a level shifter or a divider`]]);
});

test('#5506 added on the bench with its UART; the interfaces it offers', () => {
  const r = addNode(normalizeSystem({ name: 'e', nodes: [], links: [] }), { kind: 'mcu', board: ID, id: 'pic32' });
  assert.deepEqual(r.system.nodes[0].interfaces, [{ name: 'UART', kind: 'uart', baud: 9600, frame: '8N1' }]);
  const kinds = interfaceAdds({ id: 'EX1', type: ID, interfaces: [] }, PARTS[ID]).map((a) => a.kind);
  assert.deepEqual([kinds.includes('spi'), kinds.includes('i2c')], [true, false]);
});

test('#5506 its pins\' functions (DS61143H, table 1-1): its buses on pins of their own, its output compares and its I²C not run', () => {
  const { pins } = boardFunctions(ID), of = (p) => pins.get(p).map((f) => `${f.kind} ${f.name ?? ''} ${f.role}${f.run === false ? ' (not run)' : ''}`.replace('  ', ' '));
  assert.deepEqual([of('RA9'), of('RB2'), of('RD0')], [['gpio io'], ['gpio io', 'adc AN2 in', 'spi SPI1 ss'], ['gpio io', 'pwm OC1 out (not run)']]);
  assert.deepEqual([of('RF5'), of('RF12'), of('RG2')], [['gpio io', 'uart UART2 tx'], ['gpio io', 'uart UART2 cts'], ['gpio io', 'i2c I2C1 scl (not run)']]);
  const adc = [...pins].filter(([, fs]) => fs.some((f) => f.kind === 'adc')).map(([p]) => p);
  assert.deepEqual(adc.sort(), Array.from({ length: 16 }, (_, n) => `RB${n}`).sort());
});

test('#5506 the circuit\'s part: its headers\' holes by its own module, P54 and P55 SPI1\'s; its chip\'s wiring from a TQFP100', () => {
  const d = PARTS[ID], pic = PARTS['explorer-1632'], at = (n) => d.pins.find((p) => p.name === n).as;
  assert.deepEqual([d.kind, d.board, d.title, d.vio, d.pins.length], ['board', ID, NAME, 3.3, pic.pins.length]);
  assert.deepEqual(['P25', 'P17', 'P54', 'P55', 'P57'].map(at), ['RB0', 'RA0', 'RF7', 'RF6', 'RG2']);
  assert.deepEqual(d.pins.map((p) => [p.name, p.dx, p.dy]), pic.pins.map((p) => [p.name, p.dx, p.dy]));
  assert.deepEqual(d.pins.filter((p) => p.inputOnly), []);
  const names = MCU_CHIP[ID].names();
  assert.deepEqual([MCU_CHIP[ID].device, names.length, names[53], names[84], names[85], names[24]], ['PIC32MX360F512L', 100, 'RF7', 'VCAP', 'ENVREG', 'RB0']);
  // (each port on the package's pin that the module's pin of that number has)
  names.forEach((n, i) => assert.equal(MX360_PIM_PINS[i + 1], /^R[A-G]\d+$/.test(n) ? n : undefined, `pin ${i + 1}`));
});

test('#5506, #11103 its starter, which its Build builds; a .hex given, made outside Silinx, left as it is; programmed by hand, said', () => {
  const r = processorProject({ name: 'p' }, ID);
  assert.match(r.writes[1].text, /an Explorer 16\/32 \(PIC32MX360F512L\) project\.[\s\S]*Build it \(Implement ▸ Build\)[\s\S]*#pragma config FNOSC = FRC[\s\S]*#pragma config FWDTEN = OFF[\s\S]*DDPCONbits\.JTAGEN = 0;[\s\S]*TRISACLR = 1;[\s\S]*LATAINV = 1;[\s\S]*_CP0_GET_COUNT\(\) < HALF_SECOND/);
  const made = processorProjectText('p', ID, 'pic32/build/pic32.hex');
  assert.equal(made, `Project 'p' made for the ${NAME}: its program pic32/main.c, which blinks its LED: Implement's Build makes its firmware pic32/build/pic32.hex.`);
  assert.equal(t(made), `Projeto 'p' criado para a ${NAME}: o seu programa pic32/main.c, que faz piscar o seu LED: o Construir da Implementação faz o seu firmware pic32/build/pic32.hex.`);
  const plan = (firmware, files) => systemBuildPlan(one({ firmware }), { files, exists: new Set(files) }).nodes[0];
  const own = plan(null, ['pic32/main.c']);
  assert.deepEqual([own.state, own.build, own.image, own.programmer, own.pickit], ['not built', 'pic32', 'pic32/build/pic32.hex', 'ipe', 'the board\'s own debugger (PKOB4)']);
  assert.deepEqual([planLine(own), t(planLine(own))], ['pic32: not built (no pic32/build/pic32.hex yet); compiled by Silinx\'s mipsel-elf-gcc to pic32/build/pic32.hex, programmed by hand, with MPLAB IPE and its PKOB4',
    'pic32: não construído (ainda não há pic32/build/pic32.hex); compilado pelo mipsel-elf-gcc do Silinx para pic32/build/pic32.hex, programado à mão, com o MPLAB IPE e o seu PKOB4']);
  const given = plan('pic32/a.hex', ['pic32/main.c', 'pic32/a.hex']);
  assert.deepEqual([given.state, given.programmer, given.pickit], ['given', 'ipe', 'the board\'s own debugger (PKOB4)']);
  assert.equal(planLine(given), 'pic32: given (its .hex pic32/a.hex, made outside Silinx); its image pic32/a.hex, programmed by hand, with MPLAB IPE and its PKOB4');
  assert.equal(t(planLine(given)), 'pic32: dado (o seu .hex pic32/a.hex, feito fora do Silinx); a sua imagem pic32/a.hex, programado à mão, com o MPLAB IPE e o seu PKOB4');
});

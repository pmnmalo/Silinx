// The PICDEM 2 Plus on the bench (#5506): its thermal sensor and its serial EEPROM on the PIC16F877A's MSSP
// (core/bench-picdem-i2c.js), against the TC74's and the 24LC256's data sheets' addresses and bytes; its board in a bench's
// run (core/bench-emu-picdem.js through core/bench-emu.js): its LEDs, S1 to S3, R16, the temperature, its LCD's rows and
// its buzzer's frequency; the parts and values refused; its plan: a given .hex, its C not built by Silinx, its programming
// refused; its part's pins where its drawing has them. No warnings but those asserted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { Pic16f877a, Picdem2Plus, writeHex } from '../packages/silinx-pic24/src/pic16/index.js';
import { PicdemI2c } from '../core/bench-picdem-i2c.js';
import { emulationBoards, withBoards, watchBoards, boardStates, setBoardInput } from '../core/bench-emu.js';
import { systemFromInputs } from '../core/bench-run.js';
import { systemPlan } from '../core/bench-build.js';
import { systemBuildPlan } from '../core/bench-plan.js';
import { programRefusal } from '../core/bench-program.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { engineOf } from '../core/bench-contract.js';
import { BOARD_ART } from '../core/circuit-boards.js';
import { partDef } from '../core/circuit-parts.js';
import { processorProject, processorProjectText } from '../core/processor-board.js';
import { words, R, texts, picdemHex } from './pic24-pic16-lib.mjs';

const US = 1e6, MS = 1e9, HS = 0x3f3a, BANK1 = ['BSF', 3, 5], BANK0 = ['BCF', 3, 5];

// ---- the two devices on RC3 and RC4, the MSSP's registers written from outside (100 kHz)
function board() {
  const mcu = new Pic16f877a({ program: words([['GOTO', 0]]), config: HS, fosc: 4e6 });
  const b = { mcu, picdem: new Picdem2Plus(mcu), i2c: new PicdemI2c(mcu) };
  const done = () => { const from = mcu.cpu.cycles; while (!(mcu.get('PIR1') & 8)) { assert.ok(mcu.cpu.cycles - from < 2000, 'no end'); mcu.cpu.step(); } mcu.cpu.mem[R.PIR1] = 0; };
  const set = (reg, v) => { mcu.cpu.wr(R[reg], v); done(); };
  b.start = () => set('SSPCON2', 1);
  b.again = () => set('SSPCON2', 2);
  b.stop = () => set('SSPCON2', 4);
  // (a byte sent: whether it was acknowledged)
  b.send = (v) => { set('SSPBUF', v); return !(mcu.get('SSPCON2') & 0x40); };
  // (a byte read, acknowledged or not)
  b.read = (ack) => { set('SSPCON2', 8); const v = mcu.get('SSPBUF'); mcu.cpu.mem[R.SSPSTAT] &= ~1; set('SSPCON2', 0x10 | (ack ? 0 : 0x20)); return v; };
  b.wait = (ps) => mcu.runTo(mcu.eventTime + ps);
  mcu.cpu.wr(R.SSPADD, 9);
  mcu.cpu.wr(R.SSPCON, 0x28);
  return b;
}
/** A read of `n` bytes from the device `address` after `reg`'s bytes written. */
function readFrom(b, address, reg, n = 1) {
  b.start();
  const acks = [b.send(address << 1), ...reg.map((v) => b.send(v))];
  b.again();
  acks.push(b.send((address << 1) | 1));
  const got = Array.from({ length: n }, (_, i) => b.read(i < n - 1));
  b.stop();
  assert.ok(acks.every(Boolean), `${acks}`);
  return got;
}

test('#5506 the TC74 at 0x4D: its temperature a whole signed byte, its configuration ready; in standby the last one held; no other address answers', () => {
  const b = board();
  assert.deepEqual(readFrom(b, 0x4d, [0]), [25]);
  b.i2c.setTemperature(-5.4);
  assert.deepEqual([readFrom(b, 0x4d, [0]), readFrom(b, 0x4d, [1])], [[0xfb], [0x40]]);
  b.start();
  assert.deepEqual([b.send(0x9a), b.send(1), b.send(0x80)], [true, true, true]);
  b.stop();
  b.i2c.setTemperature(300);
  assert.equal(b.i2c.temperature, 125);
  assert.deepEqual([readFrom(b, 0x4d, [0]), readFrom(b, 0x4d, [1])], [[0xfb], [0x80]]);
  b.start();
  assert.equal(b.send(0x90), false);
  b.stop();
  assert.deepEqual(texts(b.mcu.cpu), []);
});

test('#5506 the 24LC256 at 0x50: erased at 0xFF; a write within its page of 64 bytes, not acknowledging while it is done; read in sequence', () => {
  const b = board();
  assert.deepEqual(readFrom(b, 0x50, [0, 0x3e], 2), [0xff, 0xff]);
  b.start();
  assert.ok([0xa0, 0x00, 0x3e, 0x11, 0x22, 0x33].map(b.send).every(Boolean));
  b.stop();
  // (past its page's end, from the page's start)
  assert.deepEqual([b.i2c.eeprom[0x3e], b.i2c.eeprom[0x3f], b.i2c.eeprom[0], b.i2c.eeprom[0x40]], [0x11, 0x22, 0x33, 0xff]);
  b.start();
  assert.equal(b.send(0xa0), false);
  b.stop();
  b.wait(5 * MS);
  assert.deepEqual(readFrom(b, 0x50, [0, 0x3e], 3), [0x11, 0x22, 0xff]);
  assert.deepEqual(readFrom(b, 0x50, [0, 0]), [0x33]);
  // (its address's bit 15 not used: 0x7FFF, then 0)
  assert.deepEqual(readFrom(b, 0x50, [0xff, 0xff], 2), [0xff, 0x33]);
  assert.deepEqual(texts(b.mcu.cpu), []);
});

// ---- the board in a bench's run
const fw = (lines) => writeHex({ 0: words(lines), 0x2007: [HS] });
const one = (extra = {}) => normalizeSystem({ name: 's', nodes: [{ id: 'pic16', kind: 'mcu', board: 'picdem2plus', firmware: 'pic16/a.hex', interfaces: [], ...extra }], links: [] });
function emulate(sys, hex) {
  const inputs = { plan: systemPlan(sys, {}), netlists: {}, firmware: Object.fromEntries(sys.nodes.map((n) => [n.id, { name: n.firmware, data: hex }])) };
  const boards = emulationBoards(sys, inputs), r = systemFromInputs(sys, withBoards(inputs, boards));
  watchBoards(r.sim, boards);
  let from = 0;
  const to = (t) => { r.sim.run(t); const s = boardStates(r.sim, boards, from, t).pic16; from = t; return s; };
  return { sim: r.sim, boards, to };
}
test('#5506 a PICDEM 2 Plus to emulate: its buttons, R16, the TC74 and its free pins; its LEDs\' and its buzzer\'s pins watched', () => {
  const { boards: [b] } = emulate(one(), picdemHex());
  assert.deepEqual([b.id, b.kind, b.arch, b.board.id], ['pic16', 'mcu', 'pic16', 'picdem2plus']);
  assert.deepEqual(b.inputs.filter((i) => i.kind !== 'pin').map((i) => [i.pin, i.kind, i.min, i.max]), [['S1', 'button', undefined, undefined], ['S2', 'button', undefined, undefined], ['S3', 'button', undefined, undefined], ['R16', 'pot', 0, 1], ['TC74', 'temp', -40, 125]]);
  const pins = b.inputs.filter((i) => i.kind === 'pin').map((i) => i.pin);
  assert.deepEqual([pins.length, ['RA0', 'RA4', 'RB0'].filter((p) => pins.includes(p))], [30, []]);
  assert.deepEqual([b.outputs, b.held, b.analog], [['RB0', 'RB1', 'RB2', 'RB3', 'RC2'], {}, { R16: 0.5, TC74: 25 }]);
});

test('#5506 what it shows: D3 lit, D4 following S2, D5 the potentiometer\'s half, its buzzer at 1 kHz; S1 resets; its state kept for a replay', () => {
  const { sim, boards: [b], to } = emulate(one(), picdemHex());
  to(5 * MS);
  let s = to(10 * MS);
  assert.deepEqual(s, { leds: { D2: 0, D3: 1, D4: 1, D5: 1 }, held: {}, analog: { R16: 0.5, TC74: 25 }, lcd: [' '.repeat(16), ' '.repeat(16)], buzzer: { sounding: true, hz: 1000 } });
  setBoardInput(sim, b, 'S2', 1);
  setBoardInput(sim, b, 'R16', 0.3);
  setBoardInput(sim, b, 'TC74', 31);
  to(11 * MS);
  s = to(15 * MS);
  assert.deepEqual([s.leds, s.held, s.analog], [{ D2: 0, D3: 1, D4: 0, D5: 0 }, { S2: true }, { R16: 0.3, TC74: 31 }]);
  const node = sim.nodes.get('pic16'), engine = engineOf(node);
  assert.deepEqual([engine.picdem.potentiometer, engine.i2c.temperature], [0.3, 31]);
  setBoardInput(sim, b, 'S2', 0);
  setBoardInput(sim, b, 'S1', 1);
  // (the reset: every pin an input for the program's first cycles, then on again)
  s = to(20 * MS);
  assert.ok(s.leds.D3 < 1 && s.leds.D3 > 0.98, `D3: ${s.leds.D3}`);
  assert.deepEqual(s.held, { S2: false, S1: true });
  setBoardInput(sim, b, 'S1', 0);
  assert.deepEqual(to(25 * MS).leds, { D2: 0, D3: 1, D4: 1, D5: 0 });
  assert.deepEqual(sim.log, []);
});

test('#5506 its parts and values refused; a value past its range at its end; one its pin\'s link drives no input', () => {
  const { sim, boards: [b] } = emulate(one(), picdemHex());
  assert.throws(() => setBoardInput(sim, b, 'S4', 1), { message: '\'S4\' is not a button, the potentiometer nor the temperature sensor of pic16\'s PICDEM 2 Plus (S1, S2, S3, R16, TC74)' });
  assert.throws(() => setBoardInput(sim, b, 'R16', 'x'), { message: 'R16\'s value: a number from 0 to 1' });
  setBoardInput(sim, b, 'TC74', 1000);
  assert.equal(b.analog.TC74, 125);
  const sys = normalizeSystem({ name: 'g', nodes: [
    { id: 'a', kind: 'mcu', board: 'picdem2plus', firmware: 'a/a.hex', interfaces: [{ name: 'o', kind: 'gpio', pins: ['RB1'], dir: 'out' }] },
    { id: 'pic16', kind: 'mcu', board: 'picdem2plus', firmware: 'pic16/a.hex', interfaces: [{ name: 'i', kind: 'gpio', pins: ['RA4'], dir: 'in' }] }],
  links: [{ id: 'w', kind: 'gpio', a: 'a.o', b: 'pic16.i' }] });
  assert.deepEqual(emulate(sys, picdemHex()).boards[1].inputs.filter((i) => i.kind === 'button').map((i) => i.pin), ['S1', 'S3']);
});

test('#5506 its LCD\'s rows: a program\'s text, four bits at a time', () => {
  const out = [], put = (v, rs) => out.push(['MOVLW', v], ['MOVWF', 8], ['MOVLW', rs ? 0x0a : 0x02], ['MOVWF', 5], ['MOVLW', rs ? 0x08 : 0], ['MOVWF', 5]);
  // (about 5 ms by a loop of 256 x 6 passes)
  const wait = (n) => { out.push(['MOVLW', n], ['MOVWF', 0x20]); const at = out.length; out.push(['DECFSZ', 0x21, 1], ['GOTO', at], ['DECFSZ', 0x20, 1], ['GOTO', at]); };
  out.push(BANK1, ['CLRF', 8], ['MOVLW', 0x06], ['MOVWF', 0x1f], ['MOVLW', 0x31], ['MOVWF', 5], BANK0, ['CLRF', 5]);
  wait(60);
  for (const [v, n] of [[3, 7], [3, 1], [3, 1], [2, 1]]) { put(v, false); wait(n); }
  for (const c of [0x28, 0x0c, 0x01, 0x06]) { put(c >> 4, false); put(c & 15, false); wait(3); }
  for (const c of 'PIC16') { const v = c.charCodeAt(0); put(v >> 4, true); put(v & 15, true); wait(1); }
  out.push(['GOTO', out.length]);
  const { sim, to } = emulate(one(), fw(out));
  assert.deepEqual([to(100 * MS).lcd, sim.log], [['PIC16           ', '                '], []]);
});

test('#5506 its build and its programming: its .hex given, its C not built by Silinx, said; a new project\'s C and its line', () => {
  const plan = (firmware, exists = []) => systemBuildPlan({ nodes: [{ id: 'pic16', kind: 'mcu', board: 'picdem2plus', lang: 'c', firmware }] }, { files: ['pic16/main.c', ...exists], exists: new Set(exists) }).nodes[0];
  const e = plan('pic16/a.hex', ['pic16/a.hex']);
  assert.deepEqual([e.state, e.image, e.programmer, e.build, e.reason], ['given', 'pic16/a.hex', 'ipe', null, 'its .hex pic16/a.hex, made outside Silinx']);
  assert.equal(programRefusal(e), 'Silinx does not program its board: load pic16/a.hex with MPLAB IPE, a PICkit on the board\'s ICD connector');
  const how = 'build its C with XC8 (in MPLAB X) and give the .hex as its Firmware';
  assert.deepEqual([plan(null).state, plan(null).reason], ['not buildable', `Silinx has no C compiler for its PIC16F877A: ${how}`]);
  assert.equal(programRefusal(plan('pic16/a.hex')), `it cannot be programmed: Silinx has no C compiler for its PIC16F877A and its .hex pic16/a.hex is missing: ${how}`);
  const r = processorProject({ name: 'p' }, 'picdem2plus');
  assert.deepEqual([r.node, r.firmware, r.writes.map((w) => w.path)], ['pic16', null, ['bench.circ.json', 'pic16/main.c']]);
  assert.match(r.writes[1].text, /#include <xc\.h>[\s\S]*#pragma config LVP = OFF[\s\S]*PORTBbits\.RB1 \^= 1;/);
  assert.equal(processorProjectText('p', 'picdem2plus', null), 'Single device project \'p\' made for the PICDEM 2 Plus: its program pic16/main.c, which blinks its LED: build it with XC8 (in MPLAB X) and give the .hex as its Firmware.');
});

test('#5506 its part: the headers\' 33 pins at 5 V, +5V and GND its supply, each where its drawing has its hole', async () => {
  globalThis.document ??= { createElementNS: () => ({ setAttribute() {} }) };
  const { PICDEM_ART, PICDEM_HOLES } = await import('../web/js/emulator-picdem2plus.js');
  const d = partDef('picdem2plus');
  assert.deepEqual([d.kind, d.title, d.vio, d.pins.length, d.shield], ['board', 'PICDEM 2 Plus', 5, 35, false]);
  assert.deepEqual(Object.fromEntries(d.pins.map((p) => [p.name, [p.dx, p.dy]])), PICDEM_HOLES);
  assert.ok(d.pins.slice(0, 33).every((p) => p.dir === 'board' && p.volts === 5));
  assert.deepEqual(d.pins.slice(33).map((p) => [p.name, p.dir, p.supply, p.volts]), [['5V', 'vcc', true, 5], ['GND', 'gnd', true, undefined]]);
  const { w, h, pitch, pin1 } = PICDEM_ART;
  assert.deepEqual(BOARD_ART.picdem2plus, { w, h, pitch, pin1: pin1.map((v) => Math.round(v * 100) / 100) });
});

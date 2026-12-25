// The PIC32MX360F512L behind the device contract (#5506, core/bench-sim-pic32.js, silinx-pic24/pic32's Pic32Node), its
// firmware a .hex: a pin following another, a UART echo with a terminal's frames, the time through a change of clock, a
// program that crashes and its watchdog, the time asleep; its state saved and restored, the same run however it is cut; a
// firmware not read; its pull-ups, open drains and voltages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pic32Contract, PIC32_FIDELITY } from '../core/bench-sim-pic32.js';
import { contractProblems, NodeEngine } from '../core/bench-contract.js';
import { writeHex } from '../packages/silinx-pic24/src/pic32/index.js';
import { m32, chip, bytes32, SFR, CONFIG } from './pic24-pic32-lib.mjs';

const NS = 1e3, US = 1e6, MS = 1e9, CYCLE = 125 * NS;   // (8 MHz)
const { sfrs } = chip();
// a program from its lines: ['SW', register, value] sets a peripheral's register (4 instructions, 3 with a small value),
// ['LW', r, register] reads one, ['ST', r, register] writes one; else an instruction of the tests' assembler
const at = (name) => { const a = SFR + sfrs.offsetOf(name), lo = a & 0xffff; return { hi: ((a >>> 16) + (lo >> 15)) & 0xffff, lo }; };
const code = (lines) => lines.flatMap(([op, a, b]) => {
  if (op === 'SW') { const r = at(a); return [m32('LUI', { t: 9, i: b >>> 16 }), m32('ORI', { t: 9, s: 9, i: b & 0xffff }), m32('LUI', { t: 8, i: r.hi }), m32('SW', { t: 9, s: 8, i: r.lo })]; }
  if (op === 'LW') { const r = at(b); return [m32('LUI', { t: 8, i: r.hi }), m32('LW', { t: a, s: 8, i: r.lo })]; }
  if (op === 'ST') { const r = at(b); return [m32('LUI', { t: 8, i: r.hi }), m32('SW', { t: a, s: 8, i: r.lo })]; }
  return [m32(op, a)];
});
const BACK = (words) => ['BEQ', { i: -words & 0xffff }], NOP = ['SLL', {}];
const fw = (lines, config = {}) => {
  const c = { ...CONFIG, ...config };
  return { name: 'pic/fw.hex', data: writeHex({ 0x1fc00000: bytes32(code(lines)), 0x1fc02ff0: bytes32([c.DEVCFG3, c.DEVCFG2, c.DEVCFG1, c.DEVCFG0]) }) };
};
// RD0 follows RD6: 7 instructions a turn
const FOLLOWS = [['LW', 10, 'PORTD'], ['SRL', { d: 10, t: 10, a: 6 }], ['ST', 10, 'LATD'], BACK(6), NOP];
const FOLLOW = [['SW', 'TRISDCLR', 1], ...FOLLOWS];
// UART2 at 9615 baud, each character received sent back
const ECHO = [['SW', 'U2BRG', 51], ['SW', 'U2MODE', 0x8000], ['SW', 'U2STA', 0x1400],
  ['LW', 10, 'U2STA'], ['ANDI', { t: 10, s: 10, i: 1 }], ['BEQ', { s: 10, i: -4 & 0xffff }], NOP, ['LW', 11, 'U2RXREG'], ['ST', 11, 'U2TXREG'], BACK(10), NOP];
const frame = (byte, t, bit, pin) => [0, ...Array.from({ length: 8 }, (_, i) => (byte >> i) & 1), 1].map((value, i) => ({ pin, t: t + i * bit, value }));
const of = (outputs, pin) => outputs.filter((o) => o.pin === pin);

test('#5506 the PIC32 meets the contract: its 85 pins at 3.3 V, its 16 analog ones\' voltages, its fidelity notes; a pin follows another', () => {
  const node = pic32Contract({ firmware: fw(FOLLOW) });
  assert.deepEqual(contractProblems(node), []);
  const pins = node.ports.filter((p) => !p.name.startsWith('~'));
  assert.equal(pins.length, 85);
  assert.ok(pins.every((p) => p.dir === 'inout' && p.kind === 'pin' && p.volts === 3.3));
  assert.deepEqual([pins[0].name, pins.at(-1).name], ['RA0', 'RG15']);
  assert.deepEqual(node.ports.slice(85).map((p) => [p.name, p.dir, p.kind]), Array.from({ length: 16 }, (_, n) => [`~RB${n}`, 'in', 'analog']));
  assert.deepEqual(node.fidelity, PIC32_FIDELITY);
  assert.deepEqual(PIC32_FIDELITY.map((f) => f.kind), ['models', 'approximates', 'approximates', 'approximates', 'omits', 'omits']);
  assert.equal(node.value('RD0'), null);
  const { outputs, t } = node.run(MS, [{ pin: 'RD6', t: 200 * US, value: 1 }, { pin: 'RD6', t: 500 * US, value: 0 }]);
  assert.deepEqual(outputs.map((o) => [o.pin, o.value]), [['RD0', 0], ['RD0', 1], ['RD0', 0]]);
  assert.equal(outputs[0].t, 3 * CYCLE, 'its fourth instruction');
  for (const [i, when] of [[1, 200], [2, 500]]) assert.ok(outputs[i].t >= when * US && outputs[i].t <= when * US + 14 * CYCLE, `${outputs[i].t}`);
  assert.ok(t >= MS && t <= MS + 2 * CYCLE);
  assert.deepEqual([node.value('RD6'), node.value('RD0'), node.finished, node.messages()], [0, 0, null, []]);
  assert.throws(() => node.run(2 * MS, [{ pin: 'RA8', t: MS, value: 1 }]), /'RA8' is not an input of the node/);
});

test('#5506 a terminal\'s characters at 9600 baud echoed; saved mid-character and restored, or cut in windows, the same run', () => {
  const bit = 1e12 / 9600, events = [{ pin: 'RF4', t: 0, value: 1 }, ...[...'Pic'].flatMap((c, i) => frame(c.charCodeAt(0), MS + i * 10 * bit, bit, 'RF4'))];
  const between = (a, b) => events.filter((e) => e.t >= a && e.t < b);
  const node = pic32Contract({ firmware: fw(ECHO) });
  const first = node.run(1.7 * MS, between(0, 1.7 * MS)).outputs, state = node.save();
  const rest = node.run(8 * MS, between(1.7 * MS, 8 * MS)).outputs;
  node.restore(state);
  assert.deepEqual(node.run(8 * MS, between(1.7 * MS, 8 * MS)).outputs, rest);
  const line = of([...first, ...rest], 'RF5'), level = (t) => line.filter((o) => o.t <= t).at(-1)?.value;
  // the echo read by a terminal of its own, at the middle of each bit
  let from = MS, text = '';
  for (let k = 0; k < 3; k++) {
    const start = line.find((o) => o.t >= from && o.value === 0).t;
    text += String.fromCharCode(Array.from({ length: 8 }, (_, i) => level(start + (i + 1.5) * bit) << i).reduce((a, b) => a | b));
    assert.equal(level(start + 9.5 * bit), 1);
    from = start + 9.6 * bit;
  }
  assert.equal(text, 'Pic');
  const cut = pic32Contract({ firmware: fw(ECHO) }), out = [];
  for (let t = 0; t < 8 * MS; t += 37 * US) out.push(...cut.run(Math.min(8 * MS, t + 37 * US), between(t, Math.min(8 * MS, t + 37 * US))).outputs);
  assert.deepEqual(out, [...first, ...rest]);
  assert.deepEqual([node.messages(), cut.messages()], [[], []]);
});

test('#5506 the time through a change of clock: each cycle by the clock it ran at, an input at its own time after it', () => {
  // RD1 inverted every 5 cycles, 20 times; the 8 MHz crystal's clock changed for the FRC's sixteenth, 500 kHz; then RD0 follows RD6
  const node = pic32Contract({ firmware: fw([['SW', 'TRISDCLR', 3], ['ADDIU', { t: 12, i: 20 }], ['ADDIU', { t: 13, i: 2 }],
    ['ST', 13, 'LATDINV'], ['ADDIU', { t: 12, s: 12, i: -1 & 0xffff }], ['BNE', { s: 12, i: -4 & 0xffff }], NOP,
    ['SW', 'SYSKEY', 0xaa996655], ['SW', 'SYSKEY', 0x556699aa], ['SW', 'OSCCONCLR', 0x700], ['SW', 'OSCCONSET', 0x600], ['SW', 'OSCCONSET', 1],
    ['ST', 13, 'LATDINV'], ['ST', 13, 'LATDINV'], ...FOLLOWS]) });
  const r = node.run(4 * MS, [{ pin: 'RD6', t: 3 * MS, value: 1 }]), edges = of(r.outputs, 'RD1').map((o) => o.t);
  assert.deepEqual(edges.slice(1).map((t, i) => t - edges[i]).slice(1, 20), Array(19).fill(5 * CYCLE));
  assert.equal(edges.at(-1) - edges.at(-2), 2 * 2 * US, 'two instructions at 500 kHz');
  const up = of(r.outputs, 'RD0').find((o) => o.value === 1).t;
  assert.ok(up >= 3 * MS && up <= 3 * MS + 14 * 2 * US, `${up}`);
  assert.ok(r.t >= 4 * MS && r.t <= 4 * MS + 4 * US);
  assert.deepEqual(node.messages(), []);
});

test('#5506 a program that crashes, its handler erased: said once, and its watchdog starts it again, in their times', () => {
  // RD0 at 1, then a load from an address with no memory; the watchdog on, its shortest period
  const node = pic32Contract({ firmware: fw([['SW', 'TRISDCLR', 1], ['SW', 'LATDSET', 1], ['LUI', { t: 10, i: 0xbd80 }], ['LB', { t: 10, s: 10, i: 0 }], NOP], { DEVCFG1: 0xffe04d5a }) });
  const { outputs } = node.run(3 * MS);
  const ups = of(outputs, 'RD0').filter((o) => o.value === 1).map((o) => o.t);
  assert.equal(ups.length, 3, 'at the start and after two resets');
  for (const i of [1, 2]) assert.equal(ups[i] - ups[i - 1], 1024 * US);
  const said = node.messages();
  assert.deepEqual(said.map((m) => [m.kind, m.text]), [
    ['warning', 'exception: read of the physical address 0x1D800000: no memory or device there'],
    ['warning', "exception: 0xFFFFFFFF is no instruction of the PIC32MX's"],
    ['error', 'the exception handler at 0xBFC00380 raises an exception at its first instruction: the program goes no further'],
    ['info', "the watchdog's 1.024 ms have passed: a reset"],
  ]);
  assert.ok(Math.abs(said[3].time - 1024 * US) <= 2 * CYCLE && said[0].time < 3 * US, JSON.stringify(said.map((m) => m.time)));
});

test('#5506 asleep in Sleep with nothing to come, ten seconds pass at once; the pins stay', () => {
  const node = pic32Contract({ firmware: fw([['SW', 'TRISDCLR', 1], ['SW', 'SYSKEY', 0xaa996655], ['SW', 'SYSKEY', 0x556699aa], ['SW', 'OSCCONSET', 0x10], ['WAIT', {}], ['SW', 'LATDSET', 1]]) });
  const r = node.run(1e13);
  assert.deepEqual([r.outputs.map((o) => [o.pin, o.value]), r.t, node.value('RD0'), node.messages()], [[['RD0', 0]], 1e13, 0, []]);
  assert.ok(node.engine.pic.mcu.cpu.sleeping);
});

test('#5506 a pull-up is a weak 1, an open drain\'s 0 shorts nothing; a voltage reaches the converter; the scheduler\'s node', () => {
  // CN15 is RD6's pull-up; RD1 an open drain at 0, RD2 a 1
  const node = pic32Contract({ firmware: fw([['SW', 'CNPUE', 1 << 15], ['SW', 'ODCD', 2], ['SW', 'LATD', 4], ['SW', 'TRISDCLR', 6], BACK(1), NOP]) });
  const { outputs } = node.run(10 * US, [{ pin: '~RB5', t: 5 * US, value: 1.65 }]), e = node.engine;
  assert.deepEqual(outputs.map((o) => [o.pin, o.value]), [['RD6', 1], ['RD1', 0], ['RD2', 1]]);
  assert.deepEqual(['RD6', 'RD1', 'RD2', 'RD7'].map((p) => [node.value(p), e.pulled(p), e.strong(p)]), [[1, true, null], [0, false, null], [1, false, 1], [null, false, null]]);
  assert.equal(e.pic.mcu.adc.voltage('RB5'), 1.65);
  node.run(20 * US, [{ pin: 'RD6', t: 12 * US, value: 0 }, { pin: '~RB5', t: 12 * US, value: null }]);
  assert.deepEqual([node.value('RD6'), e.pic.mcu.adc.voltage('RB5')], [0, 0]);
  const engine = new NodeEngine(pic32Contract({ firmware: fw(FOLLOW) }));
  engine.setPin('RD6', 1);
  engine.advanceTo(10 * US);
  assert.deepEqual([engine.value('RD0'), engine.now], [1, 10 * US]);
});

test('#5506 a firmware not read: the node finished at once, why said; a .hex with no program or configuration, warned', () => {
  for (const [firmware, why] of [[undefined, 'its firmware : no firmware is not a .hex'], [{ name: 'main.c', data: '' }, 'its firmware main.c: main.c is not a .hex'], [{ name: 'a.hex', data: ':00' }, null]]) {
    const node = pic32Contract({ firmware });
    assert.equal(node.finished, 'error');
    const [m, ...rest] = node.messages();
    assert.deepEqual([m.kind, rest], ['error', []]);
    if (why) assert.equal(m.text, why); else assert.match(m.text, /^its firmware a\.hex: \S/);
    assert.deepEqual(node.run(MS), { outputs: [], t: MS });
  }
  const node = pic32Contract({ firmware: { name: 'a.hex', data: writeHex({}) } });
  assert.equal(node.finished, null);
  assert.deepEqual(node.messages().map((m) => [m.kind, m.time, m.text]), [
    ['warning', 0, 'no DEVCFG0, DEVCFG1, DEVCFG2, DEVCFG3 in the .hex: the erased configuration is used there'],
    ['warning', 0, 'no program at 0x1FC00000, where the PIC32MX360F512L starts']]);
});

// The PIC16F877A behind the device contract (#5506, core/bench-sim-pic16.js, silinx-pic24/pic16's Pic16Node), its
// firmware a .hex: an LED following a button, a UART echo with a terminal's frames, the time asleep; its state saved and
// restored, the same run however it is cut; a firmware not read; its warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pic16Contract, picdemOf, PIC16_FIDELITY, PICDEM_FIDELITY } from '../core/bench-sim-pic16.js';
import { contractProblems, NodeEngine } from '../core/bench-contract.js';
import { writeHex } from '../packages/silinx-pic24/src/pic16/index.js';
import { words } from './pic24-pic16-lib.mjs';

const US = 1e6, MS = 1e9, BANK1 = ['BSF', 3, 5], BANK0 = ['BCF', 3, 5];
// HS with the watchdog off; RC (no start-up time) with it on; both with low-voltage programming off
const HS = 0x3f3a, RC_WDT = 0x3f3f;
const fw = (lines, config = HS) => ({ name: 'pic/fw.hex', data: writeHex({ 0: words(lines), ...(config === null ? {} : { 0x2007: [config] }) }) });

// RB1 follows RB0
const FOLLOW = [BANK1, ['BCF', 6, 1], BANK0, ['BTFSC', 6, 0], ['GOTO', 7], ['BCF', 6, 1], ['GOTO', 3], ['BSF', 6, 1], ['GOTO', 3]];
// the USART at 9615 baud (4 MHz), each character received sent back
const ECHO = [BANK1, ['MOVLW', 25], ['MOVWF', 0x19], ['MOVLW', 0x24], ['MOVWF', 0x18], BANK0, ['MOVLW', 0x90], ['MOVWF', 0x18],
  ['BTFSS', 0x0c, 5], ['GOTO', 8], ['MOVF', 0x1a, 0], ['MOVWF', 0x19], ['GOTO', 8]];
const frame = (byte, t, bit, pin) => [0, ...Array.from({ length: 8 }, (_, i) => (byte >> i) & 1), 1].map((value, i) => ({ pin, t: t + i * bit, value }));

test('#5506 the PIC16F877A meets the contract: 33 pins at 5 V, the voltages of its 8 analog ones, its fidelity notes; an LED follows a button', () => {
  const node = pic16Contract({ firmware: fw(FOLLOW) });
  assert.deepEqual(contractProblems(node), []);
  const pins = node.ports.filter((p) => !p.name.startsWith('~'));
  assert.equal(pins.length, 33);
  assert.ok(pins.every((p) => p.dir === 'inout' && p.kind === 'pin' && p.volts === 5));
  assert.deepEqual(node.ports.filter((p) => p.name.startsWith('~')).map((p) => [p.name, p.dir]), ['RA0', 'RA1', 'RA2', 'RA3', 'RA5', 'RE0', 'RE1', 'RE2'].map((p) => [`~${p}`, 'in']));
  assert.deepEqual([node.ports[0].name, node.ports[32].name], ['RA0', 'RE2']);
  assert.deepEqual(node.fidelity, PIC16_FIDELITY);
  assert.deepEqual(PIC16_FIDELITY.map((f) => f.kind), ['models', 'approximates', 'approximates', 'approximates', 'approximates', 'approximates', 'omits', 'omits']);
  assert.equal(node.value('RB1'), null);
  const { outputs, t } = node.run(MS, [{ pin: 'RB0', t: 200 * US, value: 1 }, { pin: 'RB0', t: 500 * US, value: 0 }]);
  assert.deepEqual(outputs.map((o) => [o.pin, o.value]), [['RB1', 0], ['RB1', 1], ['RB1', 0]]);
  assert.equal(outputs[0].t, 2 * US);
  for (const [i, at] of [[1, 200], [2, 500]]) assert.ok(outputs[i].t > at * US && outputs[i].t <= (at + 10) * US, `${outputs[i].t}`);
  assert.ok(t >= MS && t <= MS + US);
  assert.deepEqual([node.value('RB0'), node.value('RB1'), node.finished, node.messages()], [0, 0, null, []]);
});

test('#5506 a terminal\'s characters at 9600 baud echoed; saved mid-character and restored, or cut in windows, the same run', () => {
  const bit = 1e12 / 9600, events = [{ pin: 'RC7', t: 0, value: 1 }, ...[...'Pic'].flatMap((c, i) => frame(c.charCodeAt(0), MS + i * 10 * bit, bit, 'RC7'))];
  const between = (a, b) => events.filter((e) => e.t >= a && e.t < b);
  const node = pic16Contract({ firmware: fw(ECHO) });
  const first = node.run(1.7 * MS, between(0, 1.7 * MS)).outputs, state = node.save();
  const rest = node.run(8 * MS, between(1.7 * MS, 8 * MS)).outputs;
  node.restore(state);
  assert.deepEqual(node.run(8 * MS, between(1.7 * MS, 8 * MS)).outputs, rest);
  const line = [...first, ...rest].filter((o) => o.pin === 'RC6');
  // the characters read from the line's changes
  const at = (t) => line.filter((o) => o.t <= t).at(-1).value;
  let text = '', from = 0;
  for (let i = 0; i < 3; i++) {
    const start = line.find((o) => o.t >= from && o.value === 0).t, b = 104 * US;
    text += String.fromCharCode(Array.from({ length: 8 }, (_, k) => at(start + (k + 1.5) * b) << k).reduce((x, y) => x | y, 0));
    from = start + 9.5 * b;
  }
  assert.equal(text, 'Pic');
  // (the scheduler's adapter, windows of 50 us, each input at its time)
  const engine = new NodeEngine(pic16Contract({ firmware: fw(ECHO) })), outs = [];
  for (const e of events) engine.at(e.t, (n) => n.setPin(e.pin, e.value));
  for (let t = 50 * US; t <= 8 * MS; t += 50 * US) outs.push(...engine.advanceTo(t));
  assert.deepEqual(outs.filter((o) => o.pin === 'RC6').map((o) => o.value), line.map((o) => o.value));
  assert.deepEqual([node.messages(), engine.messages()], [[], []]);
});

test('#5506 the USART\'s RX held at 1 from outside (idle): the bench\'s adapter says what the program drives on it, the 1 again once let go (#9642)', () => {
  // RC7 driven 0 from 3 us, 1 from 6 us, let go from 9 us (HS: from its start, no delay)
  const e = new NodeEngine(pic16Contract({ firmware: fw([BANK1, ['BCF', 7, 7], BANK0, ['BSF', 7, 7], BANK1, ['BSF', 7, 7], ['GOTO', 6]]) }));
  e.setPin('RC7', 1);
  assert.equal(e.value('RC7'), 1);
  const seen = [];
  for (let t = US / 2; t <= 10 * US; t += US) { e.advanceTo(t); if (seen.at(-1) !== e.value('RC7')) seen.push(e.value('RC7')); }
  assert.deepEqual(seen, [1, 0, 1]);
  assert.equal(e.node.value('RC7'), 1);
  // a pull-up (RBPU 0) is weaker than what comes from outside
  const p = new NodeEngine(pic16Contract({ firmware: fw([BANK1, ['BCF', 1, 7], ['GOTO', 2]]) }));
  p.setPin('RB4', 0);
  p.advanceTo(10 * US);
  assert.deepEqual([p.value('RB4'), p.node.value('RB4'), p.node.value('RB5')], [0, 0, 1]);
  assert.deepEqual([e.messages(), p.messages()], [[], []]);
});

test('#5506 asleep, a run ends at its time, not at the watchdog\'s; an input wakes it at its own', () => {
  // (awake, its GOTO's two cycles end one past 6 ms)
  // RB1 an output, INTE; asleep; RB1 to 1 once awake
  const node = pic16Contract({ firmware: fw([BANK1, ['BCF', 6, 1], BANK0, ['BSF', 0x0b, 4], ['SLEEP'], ['BSF', 6, 1], ['GOTO', 6]], RC_WDT) });
  assert.deepEqual(node.run(MS), { outputs: [{ pin: 'RB1', t: 2 * US, value: 0 }], t: MS });
  assert.deepEqual(node.run(6 * MS, [{ pin: 'RB0', t: 5 * MS, value: 1 }]), { outputs: [{ pin: 'RB1', t: 5 * MS + US, value: 1 }], t: 6 * MS + US });
  assert.deepEqual(node.messages(), []);
});

test('#5506 a firmware not read stops the node at once, why logged; one with no configuration word is said; an unknown pin', () => {
  const elf = pic16Contract({ firmware: { name: 'pic/fw.elf', data: '' } });
  assert.deepEqual([elf.finished, elf.messages(), elf.run(MS)], ['error', [{ kind: 'error', time: 0, text: 'its firmware pic/fw.elf: pic/fw.elf is not a .hex' }], { outputs: [], t: MS }]);
  const none = pic16Contract({});
  assert.deepEqual(none.messages(), [{ kind: 'error', time: 0, text: 'its firmware : no firmware is not a .hex' }]);
  const node = pic16Contract({ firmware: fw(FOLLOW, null) });
  assert.deepEqual(node.messages(), [{ kind: 'warning', time: 0, text: 'no configuration word (0x2007) in the .hex: the erased one is used (the RC oscillator, the watchdog on, RB3 kept for low-voltage programming)' }]);
  assert.deepEqual(node.messages(), []);
  assert.throws(() => node.run(MS, [{ pin: 'RA6', t: 0, value: 1 }]), /'RA6' is not an input of the node/);
});

test('#5506 a circuit\'s voltage on an analog pin, at its own time: converted with the supply its reference; saved and restored', () => {
  // AN0 converted over and over (Fosc / 8), its two top bits on RB7 and RB6
  const p = [BANK1, ['CLRF', 6], ['CLRF', 0x1f], BANK0, ['MOVLW', 0x41], ['MOVWF', 0x1f], ['MOVLW', 7], ['MOVWF', 0x20], ['DECFSZ', 0x20, 1], ['GOTO', 8],
    ['BSF', 0x1f, 2], ['BTFSC', 0x1f, 2], ['GOTO', 11], ['MOVF', 0x1e, 0], ['MOVWF', 6], ['GOTO', 6]];
  const top = (volts, v) => {
    const node = pic16Contract({ firmware: fw(p), volts }), events = [{ pin: '~RA0', t: 0, value: v }, { pin: '~RA0', t: 500 * US, value: null }];
    node.run(400 * US, events.slice(0, 1));
    const seen = [node.value('RB7'), node.value('RB6')], state = node.save();
    node.run(MS, events.slice(1));
    assert.deepEqual([node.value('RB7'), node.value('RB6')], [0, 0], 'floating: 0 V');
    node.restore(state);
    assert.deepEqual([node.value('RB7'), node.value('RB6'), node.messages()], [...seen, []]);
    return seen;
  };
  assert.deepEqual([top(5, 2.6), top(3, 2.6), top(5, 1.3)], [[1, 0], [1, 1], [0, 1]]);
});

test('#5506 the MSSP\'s I²C on the contract\'s pins, pulled up from outside: an address\'s bits, saved in the middle and restored, the same', () => {
  // SSPADD 9 (100 kHz): a start, 0x9A, not acknowledged
  const p = [BANK1, ['MOVLW', 9], ['MOVWF', 0x13], BANK0, ['MOVLW', 0x28], ['MOVWF', 0x14], BANK1, ['BSF', 0x11, 0], BANK0, ['BTFSS', 0x0c, 3], ['GOTO', 9],
    ['MOVLW', 0x9a], ['MOVWF', 0x13], ['GOTO', 13]];
  const pulls = [{ pin: 'RC3', t: 0, value: 1 }, { pin: 'RC4', t: 0, value: 1 }], bus = (o) => o.filter((e) => /^RC[34]$/.test(e.pin));
  const whole = pic16Contract({ firmware: fw(p) }), all = bus(whole.run(MS, pulls).outputs);
  let sda = 1;
  const bits = all.flatMap((e) => { if (e.pin === 'RC4') sda = e.value ?? 1; return e.pin === 'RC3' && e.value === null ? [sda] : []; });
  assert.deepEqual([bits.slice(-9), whole.messages()], [[1, 0, 0, 1, 1, 0, 1, 0, 1], []]);
  const cut = pic16Contract({ firmware: fw(p) }), first = bus(cut.run(60 * US, pulls).outputs), state = cut.save();
  cut.run(MS, []);
  cut.restore(state);
  assert.ok(first.length > 4 && first.length < all.length);
  assert.deepEqual([...first, ...bus(cut.run(MS, []).outputs)], all);
});

test('#5506 on the PICDEM 2 Plus: its buttons\' pull-ups weak 1s of its pins, S2 pressed from outside, its LEDs; saved and restored', () => {
  const node = pic16Contract({ firmware: fw(FOLLOW), board: 'picdem2plus', fosc: 20e6, volts: 3 });
  assert.deepEqual(contractProblems(node), []);
  assert.ok(node.ports.every((p) => p.volts === 5));
  assert.deepEqual(node.fidelity, PICDEM_FIDELITY);
  assert.deepEqual(PICDEM_FIDELITY.map((f) => f.kind), ['models', 'approximates', 'approximates', 'approximates', 'approximates', 'approximates', 'omits', 'models', 'approximates', 'omits']);
  // (4 MHz: RB1 an output at 2 us, whatever fosc is asked)
  const { outputs } = node.run(100 * US);
  assert.deepEqual(outputs.slice(0, 5).map((o) => [o.pin, o.value, o.t]), [['RA4', 1, 0], ['RB0', 1, 0], ['RC3', 1, 0], ['RC4', 1, 0], ['RB1', 0, 2 * US]]);
  const e = new NodeEngine(pic16Contract({ firmware: fw(FOLLOW), board: 'picdem2plus' }));
  e.advanceTo(100 * US);
  assert.deepEqual([e.value('RB0'), e.value('RB1'), picdemOf(e).leds().D3], [1, 1, true]);
  e.setPin('RB0', 0);
  e.advanceTo(200 * US);
  assert.deepEqual([e.value('RB0'), e.value('RB1'), picdemOf(e).leds().D3], [0, 0, false]);
  const state = e.node.save();
  e.setPin('RB0', 1);
  e.advanceTo(300 * US);
  assert.equal(picdemOf(e).leds().D3, true);
  e.node.restore(state);
  assert.deepEqual([picdemOf(e).leds().D3, e.messages()], [false, []]);
  assert.equal(picdemOf(new NodeEngine(pic16Contract({ firmware: fw(FOLLOW) }))), null);
  assert.throws(() => pic16Contract({ firmware: fw(FOLLOW), board: 'explorer-1632' }), /^Error: no PIC16 board 'explorer-1632'$/);
});

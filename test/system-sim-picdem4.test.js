// The PIC16F62XA and the PICDEM 4 behind the device contract (#10068, core/bench-sim-pic16.js): the chip a choice, its pins,
// its fidelity notes; the board's LEDs, buttons, potentiometers and clocks; its state saved and restored; the exact warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pic16Contract, picdemOf, PIC16_FIDELITY } from '../core/bench-sim-pic16.js';
import { contractProblems, NodeEngine } from '../core/bench-contract.js';
import { writeHex } from '../packages/silinx-pic24/src/pic16/index.js';
import { words } from './pic24-pic16-lib.mjs';

const US = 1e6, MS = 1e9, BANK1 = ['BSF', 3, 5], BANK0 = ['BCF', 3, 5];
// INTOSC or RC (RA6 and RA7 ports, or RA6 alone), no watchdog, no low-voltage programming, RA5 an input
const INT = 0x3f10, RC = 0x3f12;
const fw = (lines, config = INT) => ({ name: 'pic/fw.hex', data: writeHex({ 0: words(lines), 0x2007: [config] }) });
// RB4 (D8) follows RB0 (S3), the comparators' outputs on RB7 and RB6 (D14, D12): C1 RA3 above RA0, C2 RA2 above RA1 (mode 100)
const SHOW = [BANK1, ['MOVLW', 0x0f], ['MOVWF', 6], BANK0, ['MOVLW', 4], ['MOVWF', 0x1f],
  ['MOVF', 0x1f, 0], ['ANDLW', 0xc0], ['MOVWF', 0x20], ['BTFSC', 6, 0], ['BSF', 0x20, 4], ['MOVF', 0x20, 0], ['MOVWF', 6], ['GOTO', 6]];
const lit = (e) => Object.entries(picdemOf(e).leds()).filter(([, on]) => on).map(([d]) => d).join(' ');

test('#10068 a PIC16F62XA alone meets the contract: 16 pins, the voltages of its 4 analog ones, its own notes; what is not there refused', () => {
  for (const chip of ['PIC16F627A', 'PIC16F628A', 'PIC16F648A']) {
    const node = pic16Contract({ firmware: fw(SHOW), chip, volts: 3 });
    assert.deepEqual(contractProblems(node), []);
    assert.deepEqual(node.ports.filter((p) => !p.name.startsWith('~')).map((p) => p.name), ['A', 'B'].flatMap((k) => [...'01234567'].map((b) => `R${k}${b}`)));
    assert.deepEqual(node.ports.filter((p) => p.name.startsWith('~')).map((p) => p.name), ['~RA0', '~RA1', '~RA2', '~RA3']);
    assert.ok(node.ports.every((p) => p.volts === 3));
    assert.match(node.fidelity[0].text, new RegExp(`^the ${chip} instruction by instruction`));
    assert.deepEqual(node.fidelity.map((f) => f.kind), ['models', 'approximates', 'approximates', 'approximates', 'approximates', 'omits', 'omits']);
    node.run(MS);
    assert.deepEqual(node.messages(), []);
  }
  assert.deepEqual(pic16Contract({ firmware: fw(SHOW), chip: 'PIC16F877A' }).fidelity, PIC16_FIDELITY);
  const f = fw(SHOW);
  assert.throws(() => pic16Contract({ firmware: f, chip: 'PIC16F84A' }), /^Error: no PIC16 'PIC16F84A'$/);
  assert.throws(() => pic16Contract({ firmware: f, chip: 'PIC16F877A', board: 'picdem4' }), /^Error: the board 'picdem4' takes no PIC16F877A \(PIC16F628A, PIC16F627A, PIC16F648A, PIC16F88, PIC16F819, PIC16F818, PIC12F675, PIC12F629, PIC16F676, PIC16F630, PIC16F684\)$/);
  assert.throws(() => pic16Contract({ firmware: f, chip: 'PIC16F628A', board: 'picdem2plus' }), /^Error: the board 'picdem2plus' takes no PIC16F628A \(PIC16F877A\)$/);
});

test('#10068 on the PICDEM 4: the PIC16F628A unless another is chosen; S3, the four potentiometers, its LEDs; saved and restored', () => {
  const node = pic16Contract({ firmware: fw(SHOW), board: 'picdem4', volts: 3 });
  assert.deepEqual(contractProblems(node), []);
  assert.match(node.fidelity[0].text, /^the PIC16F628A /);
  assert.match(pic16Contract({ firmware: fw(SHOW), board: 'picdem4', chip: 'PIC16F648A' }).fidelity[0].text, /^the PIC16F648A /);
  assert.ok(node.ports.every((p) => p.volts === 5));
  assert.deepEqual(node.ports.filter((p) => p.name.startsWith('~')).map((p) => p.name).slice(4), ['~R33', '~R34', '~R15', '~R12']);
  const e = new NodeEngine(node);
  let t = 0;
  const after = (pins) => { for (const [p, v] of Object.entries(pins)) e.setPin(p, v); e.advanceTo(t += 200 * US); return lit(e); };
  assert.equal(after({ '~R33': 0.2, '~R12': 0.8, '~R34': 0.8, '~R15': 0.2 }), 'D8 D12');
  assert.equal(after({ RB0: 0 }), 'D12', 'S3 pressed');
  assert.equal(after({ '~R15': 0.9 }), 'D12 D14');
  const state = e.node.save();
  assert.equal(after({ RB0: 1, '~R33': 1 }), 'D8 D14');
  e.node.restore(state);
  assert.deepEqual([lit(e), e.messages()], ['D12 D14', []]);
});

test('#10068 a circuit\'s voltage on a potentiometer\'s pin, then the potentiometer\'s again', () => {
  const node = pic16Contract({ firmware: fw(SHOW), board: 'picdem4' }), c1 = () => node.value('RB6');
  node.run(200 * US, [{ pin: '~R33', t: 0, value: 0.2 }, { pin: '~R12', t: 0, value: 0.5 }]);
  const seen = [c1()];
  node.run(400 * US, [{ pin: '~RA0', t: 200 * US, value: 4 }]); seen.push(c1());
  node.run(600 * US, [{ pin: '~RA0', t: 400 * US, value: null }]); seen.push(c1());
  assert.deepEqual([seen, node.messages()], [[1, 0, 1], []]);
});

test('#10068 the board\'s RC at 2 MHz whatever clock is asked for, the internal oscillator at 4 MHz; a crystal it has not said once', () => {
  // (RB1 an output at the end of the second cycle)
  const at = (config) => { const node = pic16Contract({ firmware: fw([BANK1, ['BCF', 6, 1], ['GOTO', 2]], config), board: 'picdem4', fosc: 20e6 });
    return [node.run(100 * US).outputs.find((o) => o.pin === 'RB1').t / US, node.messages().map((m) => [m.kind, m.text])]; };
  assert.deepEqual(at(RC), [4, []]);
  assert.deepEqual(at(INT), [2, []]);
  assert.deepEqual(pic16Contract({ firmware: fw(SHOW, 0x3f01), board: 'picdem4' }).messages(), [{ kind: 'warning', time: 0, text: 'the configuration word\'s oscillator is XT, which needs a crystal (Y3): the PICDEM 4 has none as it comes, and the real one would not run' }]);
});

test('#10068 a firmware not read stops it, said', () => {
  const node = pic16Contract({ firmware: { name: 'pic/fw.elf', data: '' }, board: 'picdem4' });
  assert.deepEqual([node.finished, node.messages(), node.run(MS)], ['error', [{ kind: 'error', time: 0, text: 'its firmware pic/fw.elf: pic/fw.elf is not a .hex' }], { outputs: [], t: MS }]);
});

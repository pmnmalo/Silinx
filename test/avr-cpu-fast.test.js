// The emulated ATmega328P's CPU kept in V8's fast properties (#10039): a property deleted from it (AvrSleep's tag, at each
// write to ADCSRA or EECR) made it a dictionary, each instruction about five times slower for the rest of the run. Asked of
// V8, not timed; and what the tag is for, the ADC's and the EEPROM's clock events told from the others', still done.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import v8 from 'node:v8';
import { avrAssemble } from '../core/avr-asm.js';
import { AvrNode, CYCLE_PS, loadAvr8js } from '../core/bench-sim-avr.js';

await loadAvr8js();
v8.setFlagsFromString('--allow-natives-syntax');
const isFast = new Function('o', 'return %HasFastProperties(o)');

// a conversion started (ADCSRA) and a byte written to the EEPROM (EECR), then a loop
const SRC = `
 ldi r16, 0x40
 sts ADMUX, r16
 ldi r16, 0xC7
 sts ADCSRA, r16
 ldi r16, 0x5A
 out EEDR, r16
 sbi EECR, 2
 sbi EECR, 1
loop: inc r20
 rjmp loop
`;

test('#10039 the check itself: an object a property was deleted from is not fast', () => {
  const o = { a: 1, b: 2 };
  assert.equal(isFast(o), true);
  delete o.a;
  assert.equal(isFast(o), false);
});

test('#10039 regression: the CPU\'s properties fast after writes to ADCSRA and EECR, and after a reset; their clock events told from the others\'', () => {
  const a = avrAssemble(SRC, { file: 'p.asm' });
  assert.deepEqual(a.errors ?? [], []);
  const n = new AvrNode({ board: 'arduino-uno', firmware: { program: a.words } });
  assert.equal(isFast(n.cpu), true);
  n.advanceTo(40 * CYCLE_PS);
  const owners = [];
  for (let e = n.cpu.nextClockEvent; e; e = e.next) owners.push(n.sleep.owner.get(e.callback));
  assert.deepEqual(owners.filter(Boolean).sort(), ['adc', 'eeprom']);
  assert.equal(isFast(n.cpu), true);
  // (an event of another's is not taken for theirs)
  const other = () => {};
  n.cpu.addClockEvent(other, 100);
  assert.equal(n.sleep.owner.get(other), undefined);
  n.advanceTo(1e9);
  assert.equal(n.eepromMemory.readMemory(0), 0x5a);
  n.watchdog.expired = n.cpu.cycles;
  n.reset();
  n.advanceTo(200e9);
  assert.equal(isFast(n.cpu), true);
});

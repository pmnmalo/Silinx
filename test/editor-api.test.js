// The APIs the text editor completes and explains (#6507, core/editor-api.js): the Arduino's for a sketch and an AVR's
// C++; a Python program's MicroPython's or CircuitPython's by what it imports (both when neither); every entry its
// signature and its help in English and Portuguese, each name once in its list; a class's members by a name made of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiOf, membersOf, apiEntry } from '../core/editor-api.js';

const labels = (l) => l.map((x) => x.label);

test('apiOf: the Arduino\'s for a sketch and an AVR\'s C++; Python\'s by its imports; none for another language', () => {
  const ard = apiOf('arduino');
  assert.ok(['pinMode', 'digitalWrite', 'millis', 'HIGH', 'INPUT_PULLUP', 'Serial', 'A0'].every((n) => labels(ard.globals).includes(n)));
  assert.equal(apiOf('cpp', '', 'avr'), ard);
  assert.equal(apiOf('cpp', '', 'ps'), null);
  assert.equal(apiOf('c', '', 'avr'), null);
  assert.equal(apiOf('asm-avr'), null);
  const micro = apiOf('python', 'from machine import Pin\n');
  assert.deepEqual(labels(micro.globals), ['machine', 'time', 'rp2', 'network']);
  const circuit = apiOf('python', 'import board\nimport digitalio\n');
  assert.deepEqual(labels(circuit.globals), ['board', 'digitalio', 'analogio', 'pwmio', 'busio', 'time']);
  const both = apiOf('python', 'x = 1\n');
  assert.ok(labels(both.globals).includes('machine') && labels(both.globals).includes('board'));
  // (time: MicroPython's and CircuitPython's together, each name once)
  assert.deepEqual(labels(both.members.time), ['sleep', 'sleep_ms', 'sleep_us', 'ticks_ms', 'ticks_us', 'ticks_diff', 'monotonic', 'monotonic_ns']);
});

test('every entry: its kind, its signature, its help in English and Portuguese; each name once in its list', () => {
  for (const api of [apiOf('arduino'), apiOf('python', 'import machine'), apiOf('python', 'import board')]) {
    for (const list of [api.globals, ...Object.values(api.members)]) {
      assert.equal(new Set(labels(list)).size, list.length, labels(list).join(' '));
      for (const x of list) {
        assert.ok(['function', 'constant', 'class'].includes(x.type), x.label);
        assert.ok(x.sig.includes(x.label), `${x.label}: ${x.sig}`);
        assert.ok(x.help.en.length > 5 && x.help.pt.length > 5 && x.help.en !== x.help.pt, x.label);
        assert.match(x.help.en, /\.$/, x.label);
        assert.match(x.help.pt, /\.$/, x.label);
      }
    }
  }
});

test('membersOf: a module\'s, a class\'s, a name made of a class\'s; apiEntry', () => {
  const micro = apiOf('python', 'from machine import Pin');
  assert.ok(labels(membersOf(micro, 'machine')).includes('Pin'));
  assert.ok(labels(membersOf(micro, 'Pin')).includes('PULL_UP'));
  const text = 'from machine import Pin, PWM\nled = Pin(25, Pin.OUT)\n    buzzer = machine.PWM(Pin(15))\n';
  assert.deepEqual(labels(membersOf(micro, 'led', text)).filter((n) => /^(value|toggle|irq)$/.test(n)), ['value', 'toggle', 'irq']);
  assert.ok(labels(membersOf(micro, 'buzzer', text)).includes('duty_u16'));
  assert.deepEqual(membersOf(micro, 'nothing', text), []);
  assert.deepEqual(membersOf(null, 'Pin'), []);
  const ard = apiOf('arduino');
  assert.ok(labels(membersOf(ard, 'Serial')).includes('println'));
  assert.equal(apiEntry(ard, 'pinMode').sig, 'pinMode(pin, mode)');
  assert.equal(apiEntry(ard, 'begin', 'Serial').sig, 'Serial.begin(baud)');
  assert.equal(apiEntry(micro, 'toggle', 'led', text).sig, 'pin.toggle()');
  assert.equal(apiEntry(ard, 'nothing'), null);
  assert.equal(apiEntry(null, 'pinMode'), null);
});

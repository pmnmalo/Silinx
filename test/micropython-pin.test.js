// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The behavioural MicroPython boards' Pin (#10473): one object a pin, whatever it is asked by, and its text when printed, as
// MicroPython v1.29.0's ports have them: ports/esp32, esp8266, nrf (modules/machine/pin.c) and rp2 (machine_pin.c: mp_pin_make_new
// returns machine_pin_find's entry of the port's table; machine_pin_print).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';

// (a Pico 2's warning, its firmware not read: here with no local server, test/system-sim-rp2350.test.js)
const BEHAVIOURAL = 'warning: its MicroPython behavioural: MicroPython\'s firmware for the Pico 2 not read (the Raspberry Pi Pico\'s firmware has no address here (neither the local server\'s /vendor/rp2040/ nor the site\'s assets))';
const messages = (board) => (board === 'pico2' ? [BEHAVIOURAL] : []);

before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));

/** A board's node running `py` alone: its console's lines, its messages. */
async function alone(board, py, ms = 2) {
  const sys = { format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'n', kind: 'mcu', board, lang: 'micropython', firmware: 'n/main.py', interfaces: [] }], links: [] };
  const r = await prepareSystem(sys, { firmware: async () => py });
  assert.ok(!r.error, r.error);
  runs.push(r);
  const node = r.sim.nodes.get('n');
  for (let t = 1e8; t <= ms * 1e9; t += 1e8) node.advanceTo(t);
  return [(systemReport(r).terminals['n.repl'] ?? '').split(/\r?\n/).filter(Boolean), node.messages().map((m) => `${m.kind}: ${m.text}`)];
}

// each port's board, a name of its pin 5 (null: none), a pin it has not and what it says of it, and what it prints of its pin 5:
// not set, an output, an input pulled up, one pulled down (null: the port has none)
const PORTS = [
  ['esp32-devkitc', null, '99', 'invalid pin', 'Pin(5, mode=Pin.IN)', 'Pin(5, mode=Pin.OUT)', 'Pin(5, mode=Pin.IN, pull=Pin.PULL_UP)', 'Pin(5, mode=Pin.IN, pull=Pin.PULL_DOWN)'],
  ['xiao-esp32c3', "'D3'", "'D99'", 'invalid pin', 'Pin(5, mode=Pin.IN)', 'Pin(5, mode=Pin.OUT)', 'Pin(5, mode=Pin.IN, pull=Pin.PULL_UP)', 'Pin(5, mode=Pin.IN, pull=Pin.PULL_DOWN)'],
  ['d1-mini', null, '99', 'invalid pin', 'Pin(5)', 'Pin(5)', 'Pin(5)', null],
  ['pico2', "'GP5'", "'GP99'", 'invalid pin', 'Pin(GPIO5, mode=ALT, pull=PULL_DOWN, alt=31)', 'Pin(GPIO5, mode=OUT)', 'Pin(GPIO5, mode=IN, pull=PULL_UP)', 'Pin(GPIO5, mode=IN, pull=PULL_DOWN)'],
  ['nano-33-ble', "'P5'", "'D99'", 'not a valid pin identifier', 'Pin(5, mode=IN, pull=PULL_DISABLED)', 'Pin(5, mode=OUT, pull=PULL_DISABLED)', 'Pin(5, mode=IN, pull=PULL_UP)', 'Pin(5, mode=IN, pull=PULL_DOWN)'],
];
for (const [board, name, none, said, reset, out, up, down] of PORTS) {
  test(`#10473 ${board}: Pin(5) one object, by its number, its name or itself; another pin another; its text as its port prints it`, async () => {
    const r = await alone(board, `from machine import Pin
a = Pin(5)
print(a)
print(a is Pin(5), a == Pin(5), Pin(a) is a, Pin(id=5) is a, a is Pin(4), a == Pin(4))
print(Pin(${name ?? 5}) is a, Pin(5) in [Pin(4), a], {a: 'five'}[Pin(5)])
b = Pin(5, Pin.OUT, value=1)
print(b is a, a.value(), str(a))
Pin(5)
print(a.value(), repr(a))
a.init(Pin.IN, Pin.PULL_UP)
print(b)
${down ? 'print(Pin(5, Pin.IN, Pin.PULL_DOWN))' : ''}
try:
    Pin(${none})
except ValueError as e:
    print(e)
`);
    assert.deepEqual(r, [[reset, 'True True True True False False', 'True True five', `True 1 ${out}`, `1 ${out}`, up, ...(down ? [down] : []), said], messages(board)]);
  });
}

test('#10473 a board\'s names give the pin\'s object too: Pin.board\'s, a name of its LED; an unknown name says so', async () => {
  assert.deepEqual(await alone('nano-esp32', `from machine import Pin
print(Pin('D2') is Pin(5), Pin.board.D2 is Pin(5), Pin('LED_BUILTIN') is Pin('D13'), Pin('D2') is Pin(2))
`), [['True True True False'], []]);
  assert.deepEqual(await alone('nano-33-ble', `from machine import Pin
print(Pin.board.D13 is Pin('D13'), Pin('LED_BUILTIN') is Pin('D13'))
`), [['True True'], []]);
  assert.deepEqual(await alone('pico2', `from machine import Pin
print(Pin('LED') is Pin(25), Pin(Pin('LED')) is Pin(25))
`), [['True True'], messages('pico2')]);
});

test('#10473 a class the program makes of Pin: its own arguments, an object at each call; Pin() with no pin an error', async () => {
  assert.deepEqual(await alone('esp32-devkitc', `from machine import Pin
class Led(Pin):
    def __init__(self, name, n):
        super().__init__(n, Pin.OUT)
        self.name = name
a, b = Led('red', 5), Led('green', 5)
a.on()
print(a is b, a.name, b.name, b.value(), Pin(5).value(), isinstance(a, Pin))
try:
    Pin()
except TypeError:
    print('TypeError')
`), [['False red green 1 1 True', 'TypeError'], []]);
});

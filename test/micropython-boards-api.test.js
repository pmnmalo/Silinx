// Silinx - what a simulated MicroPython board gives its program as the real one does: asyncio on the node's virtual time
// (#9743: an ESP32's, a behavioural Pico 2's; the micro:bit's firmware has none), the micro:bit's scale() (#9744), a
// documented call or module the node does not have said by its name (#9745), the ESP32's input-only pins (#9746). The
// references: MicroPython v1.29.0's extmod/asyncio and ports/esp32/machine_pin.c, micropython-microbit-v2's modmicrobit.c
// (nearbyint: a half to the even one), the times worked out by hand (a line 1 µs, a sleep its time).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';
import { MISSING_MODULES, sayMissingModule } from '../core/micropython-missing.js';

before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));

// a program run alone on a board for `ms`: its console's lines; its warnings none (a behavioural Pico 2's: why it is so), its
// errors `errors`
async function run(board, py, { ms = 40, errors = [], files = {} } = {}) {
  const r = await prepareSystem({ format: 'silinx-system', version: 2, name: 's', links: [],
    nodes: [{ id: 'n', kind: 'mcu', board, lang: 'micropython', firmware: 'n/main.py', interfaces: [] }] }, { firmware: async p => files[p] ?? py, nodeFiles: async () => ['n/main.py', ...Object.keys(files)] });
  assert.ok(!r.error, r.error);
  runs.push(r);
  r.sim.run(ms * 1e9);
  const rep = systemReport(r);
  assert.deepEqual(rep.warnings.map(w => w.replace(/ behavioural: .*/, ' behavioural')), board === 'pico2' ? ['n: its MicroPython behavioural'] : []);
  assert.deepEqual(rep.errors.map(e => e.split(' | ').at(-1)), errors);
  return rep.terminals['n.repl'].split('\n').slice(0, -1);
}
// each expression's value or its error, printed
const each = (pre, list) => `${pre}\n${list.map(l => `try:\n    print(${l})\nexcept Exception as e:\n    print(type(e).__name__, e)\n`).join('')}`;

const TASKS = `import asyncio, time
from machine import Pin
async def blink(p, ms, n):
    for i in range(n):
        p.value(1 - p.value())
        await asyncio.sleep_ms(ms)
    return ms
async def main():
    a = asyncio.create_task(blink(Pin(4, Pin.OUT), 2, 4))
    b = asyncio.create_task(blink(Pin(5, Pin.OUT), 3, 3))
    print(await a, await b, time.ticks_ms())
    print(await asyncio.gather(blink(Pin(4, Pin.OUT), 2, 2), blink(Pin(5, Pin.OUT), 3, 2)), time.ticks_ms())
    await asyncio.sleep(0.01)
    try:
        await asyncio.wait_for(blink(Pin(4, Pin.OUT), 50, 1), 0.005)
    except asyncio.TimeoutError:
        print("timeout", time.ticks_ms())
asyncio.run(main())
print("after", time.ticks_ms())
`;

test('#9743 asyncio.run, create_task, gather, sleep, sleep_ms, wait_for on the node\'s time: an ESP32\'s, a behavioural Pico 2\'s', async () => {
  // (4 × 2 ms and 3 × 3 ms at once: 9; then 2 × 3: 15; 10 more, and 5 to the timeout: 30)
  for (const board of ['esp32-devkitc', 'pico2']) assert.deepEqual(await run(board, TASKS), ['2 3 9', '[2, 3] 15', 'timeout 30', 'after 30'], board);
});

test('#9743 the tasks\' pins: each edge at its task\'s time, two runs the same', async () => {
  const edges = async () => {
    const r = await prepareSystem({ format: 'silinx-system', version: 2, name: 's', links: [], nodes: [{ id: 'n', kind: 'mcu', board: 'esp32-devkitc', lang: 'micropython', firmware: 'n/main.py', interfaces: [] }] },
      { firmware: async () => TASKS });
    assert.ok(!r.error, r.error);
    runs.push(r);
    const seen = [], n = r.sim.nodes.get('n');
    let was = [0, 0];
    for (let t = 0.5; t < 9; t += 0.5) { r.sim.run(t * 1e9); const v = [n.value('GPIO4'), n.value('GPIO5')]; if (`${v}` !== `${was}`) { seen.push([t, ...v]); was = v; } }
    return seen;
  };
  const a = await edges();
  // (GPIO4 toggled at 0, 2, 4 and 6 ms, GPIO5 at 0, 3 and 6, each some µs later: seen by the next half ms)
  assert.deepEqual(a, [[0.5, 1, 1], [2.5, 0, 1], [3.5, 0, 0], [4.5, 1, 0], [6.5, 0, 1]]);
  assert.deepEqual(await edges(), a);
});

test('#9743 Event, Lock, ThreadSafeFlag set by a Timer, cancel; uasyncio the same module', async () => {
  assert.deepEqual(await run('esp32-devkitc', `import uasyncio as asyncio, time
from machine import Timer
ev, lock, flag = asyncio.Event(), asyncio.Lock(), asyncio.ThreadSafeFlag()
async def waiter(n):
    await ev.wait()
    async with lock:
        print("in", n, time.ticks_ms())
        await asyncio.sleep_ms(2)
async def flagged():
    await flag.wait()
    print("flag", time.ticks_ms())
async def long():
    await asyncio.sleep(1)
async def main():
    t = [asyncio.create_task(waiter(i)) for i in range(3)]
    Timer(0).init(mode=Timer.ONE_SHOT, period=4, callback=lambda t: flag.set())
    f = asyncio.create_task(flagged())
    await asyncio.sleep_ms(6)
    print(ev.is_set(), lock.locked())
    ev.set()
    for x in t:
        await x
    await f
    c = asyncio.create_task(long())
    await asyncio.sleep_ms(0)
    c.cancel()
    try:
        await c
    except asyncio.CancelledError:
        print("cancelled", time.ticks_ms())
asyncio.run(main())
`), ['flag 4', 'False False', 'in 0 6', 'in 1 8', 'in 2 10', 'cancelled 12']);
});

test('#9743 a loop that only gives way takes its lines\' time; a task\'s error nobody awaits printed, the program goes on; main\'s ends it', async () => {
  const [n] = await run('esp32-devkitc', `import asyncio, time
async def main():
    n = 0
    while time.ticks_ms() < 5:
        n += 1
        await asyncio.sleep(0)
    print(n)
asyncio.run(main())
`);
  assert.ok(Number(n) > 1000 && Number(n) < 5000, n);
  const got = await run('esp32-devkitc', `import asyncio
async def bad():
    raise ValueError("x")
async def main():
    asyncio.create_task(bad())
    await asyncio.sleep_ms(1)
    print("goes on")
    await bad()
asyncio.run(main())
`, { errors: ['ValueError: x'] });
  assert.equal(got[0], 'Task exception wasn\'t retrieved');
  // (the program's own lines only, in both)
  assert.deepEqual(got.slice(2), ['Traceback (most recent call last):', '  File "main.py", line 3, in bad', 'ValueError: x', 'goes on',
    'Traceback (most recent call last):', '  File "main.py", line 9, in <module>', '  File "main.py", line 8, in main', '  File "main.py", line 3, in bad', 'ValueError: x']);
});

test('#9743 the micro:bit\'s firmware has no asyncio: an ImportError, as on the board', async () => {
  for (const m of ['asyncio', 'uasyncio']) {
    assert.deepEqual((await run('microbit-v2', `import ${m}\n`, { errors: [`ImportError: no module named '${m}'`] })).at(-1), `ImportError: no module named '${m}'`);
  }
});

test('#9744 micro:bit\'s scale(): an integer when both numbers of to are, the nearest; else a float', async () => {
  const S = (v, to) => `scale(${v}, from_=(0, 10), to=${to})`;
  assert.deepEqual(await run('microbit-v2', each('from microbit import *', [S(5, '(0, 4)'), S(5, '(0, 100)'), S(1, '(0, 25)'), S(3, '(0, 25)'), S(-1, '(0, 25)'), S(5, '(0, 4.0)'), S(5, '(0.0, 4)'),
    `display.set_pixel(${S(5, '(0, 4)')}, 2, 9)`, 'display.get_pixel(2, 2)', `[7, 8, 9][${S(5, '(0, 2)')}]`])),
  ['2', '50', '2', '8', '-2', '2.0', '2.0', 'None', '9', '8']);
});

test('#9745 a documented call that is not simulated says so by its name, on each board', async () => {
  const no = (what, board, why = 'not simulated') => `NotImplementedError ${what}: ${why} in Silinx's behavioural ${board}`;
  assert.deepEqual(await run('esp32-devkitc', each('import machine, time, asyncio\nfrom machine import *\nu = UART(2, 9600)', ['Pin(4).irq()', 'u.flush()', 'u.txdone()', 'u.deinit()', 'u.irq()', 'Timer(1).value()',
    'RTC()', 'WDT(timeout=5000)', 'machine.reset_cause()', 'machine.mem32[0x3FF44004]', 'time.localtime()', 'asyncio.StreamReader(u)'])),
  [no('Pin.irq', 'ESP32', 'no interrupts'), no('UART.flush', 'ESP32'), no('UART.txdone', 'ESP32'), no('UART.deinit', 'ESP32'), no('UART.irq', 'ESP32', 'no interrupts'), no('Timer.value', 'ESP32'),
    no('machine.RTC', 'ESP32'), no('machine.WDT', 'ESP32'), no('machine.reset_cause', 'ESP32'), no('machine.mem32', 'ESP32'), no('time.localtime', 'ESP32'), no('asyncio.StreamReader', 'ESP32')]);
  assert.deepEqual(await run('pico2', each('from machine import *', ['Pin(15).irq()', 'RTC()'])), [no('Pin.irq', 'Pico 2', 'no interrupts'), no('machine.RTC', 'Pico 2')]);
  assert.deepEqual(await run('microbit-v2', each('from microbit import *\nimport machine', ['run_every(None, s=1)', 'pin0.was_touched()', 'pin_logo.get_touches()', 'microphone.sound_level_db()', 'machine.time_pulse_us(1, 1)'])),
    ['microbit.run_every', 'was_touched', 'get_touches', 'microphone.sound_level_db', 'machine.time_pulse_us'].map(w => no(w, 'micro:bit')));
});

test('#9745 Pin.toggle and UART.readinto on the ESP32', async () => {
  assert.deepEqual(await run('esp32-devkitc', each('from machine import *\np = Pin(4, Pin.OUT)\nb = bytearray(4)', ['p.toggle()', 'p.value()', 'p.toggle()', 'p.value()', 'UART(2, 9600).readinto(b)'])), ['None', '1', 'None', '0', 'None']);
});

test('#9745 a module of the board\'s firmware that the node lacks: its ImportError says whose limit it is; a misspelt one, one caught, one of the folder\'s as before', async () => {
  const last = (m, why) => [`ImportError: no module named '${m}'`, `(${m}: ${why})`];
  const has = b => `the board has it, Silinx's behavioural ${b} does not`;
  for (const [board, m, why] of [['esp32-devkitc', 'onewire', has('ESP32')], ['esp32-devkitc', 'network', 'on a behavioural ESP32 Silinx has it with an MQTT interface only (+ MQTT)'],
    ['pico2', 'rp2', has('Pico 2')], ['microbit-v2', 'neopixel', has('micro:bit')]]) {
    assert.deepEqual((await run(board, `import ${m}\n`, { errors: [last(m, why)[1]] })).slice(-2), last(m, why), board);
  }
  assert.equal((await run('esp32-devkitc', 'import dhtt\n', { errors: ['ImportError: no module named \'dhtt\''] })).at(-1), 'ImportError: no module named \'dhtt\'');
  assert.deepEqual(await run('esp32-devkitc', 'try:\n    import dht\nexcept ImportError as e:\n    print(e)\n'), ['no module named \'dht\'']);
  assert.deepEqual(await run('esp32-devkitc', 'import neopixel\nprint(neopixel.N)\n', { files: { 'n/neopixel.py': 'N = 8\n' } }), ['8']);
  // (every module listed is one the node does lack)
  for (const [port, board] of [['esp32', 'esp32-devkitc'], ['rp2', 'pico2'], ['microbit', 'microbit-v2']]) {
    const names = MISSING_MODULES[port];
    assert.deepEqual(await run(board, names.map(m => `try:\n    import ${m}\n    print("${m}")\nexcept ImportError:\n    pass\n`).join('')), [], port);
  }
  assert.equal(sayMissingModule('ValueError: x\n', 'esp32'), 'ValueError: x\n');
  assert.equal(sayMissingModule("ImportError: no module named 'rp2'\n", 'esp32'), "ImportError: no module named 'rp2'\n");
});

test('#9746 the ESP32\'s GPIO34 to GPIO39 are input only: a mode with an output refused; the other chips have none', async () => {
  const only = 'ValueError pin can only be input';
  assert.deepEqual(await run('esp32-devkitc', each('from machine import Pin', ['Pin(34, Pin.OUT)', 'Pin(39, Pin.OPEN_DRAIN)', 'Pin(35).init(Pin.OUT)', 'Pin(34, Pin.IN).value()', 'Pin(36).value()', 'Pin(33, Pin.OUT).value()'])), [only, only, only, '0', '0', '0']);
  assert.deepEqual(await run('esp32-s3-devkitc', each('from machine import Pin', ['Pin(38, Pin.OUT).value()'])), ['0']);
  assert.deepEqual(await run('esp32-c3-devkitm', each('from machine import Pin', ['Pin(21, Pin.OUT).value()'])), ['0']);
});

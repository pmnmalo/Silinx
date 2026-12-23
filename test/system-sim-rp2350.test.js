// A System's Raspberry Pi Pico 2 node behavioural (#6644, core/bench-sim-esp32.js with the RP2 port's machine of
// core/esp32-python.js): since #7038 the node where MicroPython's firmware for the Pico 2 cannot be read (here: no local
// server to read it, as on the static site; the emulated node's tests: test/system-sim-rp2350-emu.test.js), its
// MicroPython run as an ESP32's, in a Node Worker (server/esp32-spawn.js), in lockstep with the scheduler, each run
// saying so (its one warning). Its pins GP<n> (an int, "GP<n>", "LED" its GP25), Pin.toggle(),
// a blinking LED's edges at their lines' and sleeps' times; UART(0) on its default pins GP0 and GP1 to a terminal both
// ways; ADC's channels and its temperature sensor; the RP2 port's SPI and I2C default pins; its errors as the RP2 port's;
// its fidelity notes; the System's check and plan; an ESP32's run unchanged by the board's port (its prelude).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';
import { esp32Prelude } from '../core/esp32-python.js';
import { esp32Chip } from '../core/esp32-chips.js';
import { MICROPYTHON_ARCHS } from '../core/bench-sim-esp32.js';
import { checkSystem } from '../core/bench-check.js';
import { mcuBoard, mcuType, normalizeSystem } from '../core/bench-doc.js';
import { systemBuildPlan } from '../core/bench-plan.js';
import { nodeKindOf, RP2350_REFUSAL } from '../core/bench-kinds.js';
import { RP2350_FIDELITY } from '../core/bench-sim-rp2350.js';

before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
// (each run's warning: the firmware not read, here with no local server)
const BEHAVIOURAL = 'pico2: its MicroPython behavioural: MicroPython\'s firmware for the Pico 2 not read (the Raspberry Pi Pico\'s firmware has no address here (neither the local server\'s /vendor/rp2040/ nor the site\'s assets))';   // (no firmware source here, #8560, #8581)
after(() => runs.forEach(disposeSystem));

const SYS = (links = true) => ({ format: 'silinx-system', version: 2, name: 's', nodes: [
  { id: 'pico2', kind: 'mcu', board: 'pico2', lang: 'micropython', firmware: 'pico2/main.py', interfaces: [{ name: 'UART0', kind: 'uart', baud: 9600, frame: '8N1' }] },
  ...(links ? [{ id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }] }] : [])],
links: links ? [{ id: 'serial', kind: 'uart', a: 'pico2.UART0', b: 'term.serial' }] : [] });
async function run(py, ms, { type = null, sys = SYS() } = {}) {
  const r = await prepareSystem(sys, { firmware: async () => py });
  assert.ok(!r.error, r.error);
  runs.push(r);
  r.sim.run(ms * 1e9);
  if (type) { r.terminals.get('term').send([...Buffer.from(type)]); r.sim.run(r.sim.now + 40e9); }
  return { r, rep: systemReport(r) };
}

test('#6644 the Pico 2: an RP2350 board of the Pico\'s Board Type, its pins the Pico\'s, its node MicroPython behavioural', () => {
  const b = mcuBoard('pico2');
  assert.deepEqual([b.name, b.arch, mcuType(b), b.mcu, b.clockHz, b.vio, b.pinPrefix, b.port, b.firmwares, b.langs, b.runtimes],
    ['Raspberry Pi Pico 2', 'rp2350', 'rp2040', 'RP2350', 150e6, 3.3, 'GP', 'rp2', ['py'], ['micropython'], ['micropython', 'circuitpython']]);   // (its Python firmwares the Pico's, #7038)
  assert.deepEqual(b.pins, mcuBoard('pico').pins);
  assert.deepEqual([b.uarts, b.spis, b.i2cs], [{ UART0: { tx: 'GP0', rx: 'GP1' }, UART1: { tx: 'GP4', rx: 'GP5' } },
    { SPI0: { sck: 'GP18', mosi: 'GP19', miso: 'GP16', ss: 'GP17' }, SPI1: { sck: 'GP10', mosi: 'GP11', miso: 'GP8', ss: 'GP9' } },
    { I2C0: { scl: 'GP5', sda: 'GP4' }, I2C1: { scl: 'GP7', sda: 'GP6' } }]);
  assert.deepEqual(MICROPYTHON_ARCHS, ['esp32', 'rp2350', 'nrf52', 'nrf52840']);
  const k = nodeKindOf({ kind: 'mcu', board: 'pico2' });
  // (its state saved by replay, the emulated node's; the behavioural one's refused, #7038)
  assert.deepEqual([k.id, k.repl, k.saves], ['mcu:rp2350', true, 'replay']);
  assert.equal(RP2350_REFUSAL, 'a Pico 2 node\'s state cannot be saved: its MicroPython runs in a Worker of its own (or under JSPI), its engine made once');
});

test('#6644 the prelude: an ESP32\'s as it was; a Pico 2\'s its chip\'s (core/esp32-chips.js rp2350) with the RP2 port\'s machine after the modules', () => {
  const chip = esp32Chip('rp2350');
  assert.deepEqual([chip.name, chip.core, chip.gpio, chip.adc, chip.spi, chip.i2c, chip.uart, chip.freq], ['RP2350', 'Cortex-M33', [...Array(30).keys()], [26, 27, 28, 29],
    { 0: [18, 19, 16], 1: [10, 11, 8] }, { 0: [5, 4], 1: [7, 6] }, { 0: [0, 1], 1: [4, 5] }, 150e6]);
  const esp = esp32Prelude('print(1)'), rp2 = esp32Prelude('print(1)', 'worker', [], chip, 'rp2');
  assert.equal(esp, esp32Prelude('print(1)', 'worker', [], null, 'esp32'));
  assert.ok(!esp.includes('_Rp2Pin'));
  assert.ok(rp2.startsWith('_CHIP = {"name": "RP2350", ') && rp2.includes('_m.Pin = _Rp2Pin') && rp2.includes('_module("select", poll=_SilinxPoll'));
  assert.equal(rp2.replace(/_WHO = "Pico 2"\ndef _rp2_id[\s\S]*_m\.I2C = _Rp2I2C\n.*\n    delattr\(_m, _k\)\n/, ''), esp32Prelude('print(1)', 'worker', [], chip));
});

test('#6644 a Pico 2 blinks its LED: Pin("LED") its GP25, toggle(); the edges at their lines\' and sleeps\' times; the same run twice the same', async () => {
  const BLINK = 'from machine import Pin\nimport time\nled = Pin("LED", Pin.OUT)\nfor i in range(3):\n    led.toggle()\n    time.sleep_ms(2)\n';
  const edges = async () => {
    const r = await prepareSystem(SYS(false), { firmware: async () => BLINK });
    assert.ok(!r.error, r.error);
    runs.push(r);
    const node = r.sim.nodes.get('pico2'), seen = [];
    for (let t = 1e8; t <= 10e9; t += 1e8) seen.push(...node.advanceTo(t).filter(e => e.pin === 'GP25').map(e => [e.t, e.value]));
    assert.equal(node.fidelity, RP2350_FIDELITY);
    assert.deepEqual(node.fidelity.map(f => f.kind), ['models', 'approximates', 'omits']);
    assert.match(node.fidelity[0].text, /^a Raspberry Pi Pico 2 in MicroPython, behavioural/);
    assert.match(node.fidelity[2].text, /the PIO state machines/);
    return seen;
  };
  const a = await edges();
  // (its first toggle at its 7th line's time: 7 µs; then 2 ms of sleep and the loop's lines, 1 µs each)
  assert.deepEqual(a, [[7e6, 1], [2010e6, 0], [4013e6, 1]]);
  assert.deepEqual(await edges(), a);
});

const ECHO = ['from machine import UART, Pin', 'import time', 'u = UART(0, 9600)', 'Pin("GP15", Pin.OUT).value(1)', 'u.write(b"Hi\\n")', 'print("sent", time.ticks_us())',
  'while True:', '    if u.any():', '        c = u.read(1)', '        print("got", c)', '        u.write(c.upper())', '    time.sleep_ms(1)', ''].join('\n');

test('#6644 a Pico 2 and a terminal by UART(0) on its default pins, GP0 and GP1: the program\'s bytes, the terminal\'s typed to it; its console; Pin("GP15")', async () => {
  const { r, rep } = await run(ECHO, 20, { type: 'ab' });
  assert.deepEqual([rep.warnings, rep.errors], [[BEHAVIOURAL], []]);
  assert.deepEqual(rep.terminals, { 'pico2.repl': 'sent 6\ngot b\'a\'\ngot b\'b\'\n', term: 'Hi\nAB' });
  assert.deepEqual(rep.traffic.map(t => [t.wire, t.from, t.to, String.fromCharCode(...t.bytes.map(b => b.byte))]), [['serial_pico2', 'pico2.GP0', 'term.rx', 'Hi\nAB'], ['serial_term', 'term.tx', 'pico2.GP1', 'ab']]);
  assert.equal(r.sim.nodes.get('pico2').value('GP15'), 1);
});

test('#6644 the RP2 port\'s machine: ADC\'s channels (GP26..GP29) and its temperature sensor, machine.freq(), the I2C and SPI default pins; its errors', async () => {
  const PY = ['import machine', 'from machine import Pin, ADC, I2C, SPI', 'print(ADC(0).read_u16(), ADC(Pin(27)).read_u16(), ADC(28)._pin, ADC(ADC.CORE_TEMP).read_u16())',
    'print(machine.freq(), I2C().id, I2C._PINS[0], SPI._PINS[0])', 'for bad in (lambda: Pin(30), lambda: Pin("D4"), lambda: ADC(5), lambda: Pin(2).irq()):',
    '    try:', '        bad()', '    except Exception as e:', '        print(type(e).__name__, e)', ''].join('\n');
  const { rep } = await run(PY, 5, { sys: SYS(false) });
  assert.deepEqual([rep.warnings, rep.errors], [[BEHAVIOURAL], []]);
  assert.equal(rep.terminals['pico2.repl'], ['0 0 28 14020', '150000000 0 (5, 4) (18, 19, 16)', 'ValueError invalid pin', 'ValueError unknown named pin "D4"',
    'ValueError Pin doesn\'t have ADC capabilities', 'NotImplementedError Pin.irq: no interrupts in Silinx\'s behavioural Pico 2', ''].join('\n'));
});

test('#6644 a Pico 2\'s traceback is its program\'s; the System\'s check and plan: a MicroPython program, nothing to build, programmed by its REPL', async () => {
  const { rep } = await run('x = 1\nprint(y)\n', 2, { sys: SYS(false) });
  assert.deepEqual(rep.warnings, [BEHAVIOURAL]);
  assert.deepEqual(rep.errors, ['pico2: its program: Traceback (most recent call last): |   File "main.py", line 2, in <module> | NameError: name \'y\' isn\'t defined']);
  assert.deepEqual(checkSystem(normalizeSystem(SYS()), { files: ['pico2/main.py'] }).map(d => `${d.severity}: ${d.message}`), []);
  const plan = systemBuildPlan(SYS(), { files: ['pico2/main.py'] });
  const e = plan.nodes.find(n => n.id === 'pico2');
  assert.deepEqual([e.programmer, e.sources, e.state, e.reason], ['repl', ['pico2/main.py'], 'nothing to build', 'a MicroPython program runs as it is']);
});

test('#9268 an ADC\'s pin at a circuit\'s voltage (its voltage pin): read_u16 its share of 3.3 V; null, its level\'s again', async () => {
  const r = await prepareSystem(SYS(false), { firmware: async () => 'from machine import ADC\nimport time\nprint(ADC(0).read_u16())\ntime.sleep_ms(2)\nprint(ADC(0).read_u16())\n' });
  assert.ok(!r.error, r.error);
  runs.push(r);
  const node = r.sim.nodes.get('pico2');
  node.setPin('~GP26', 0.825);
  r.sim.run(1e9);
  node.setPin('~GP26', null);
  r.sim.run(5e9);
  assert.equal(systemReport(r).terminals['pico2.repl'], `${Math.round(0.825 / 3.3 * 65535)}\n0\n`);
});

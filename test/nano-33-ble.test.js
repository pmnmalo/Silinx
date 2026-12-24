// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Arduino Nano 33 BLE Rev2 (#10124): its pins against Arduino's pinout of it (docs.arduino.cc, the board's user manual),
// written out here as P0.n and P1.n; its machine (core/esp32-python.js's nrf) call by call as MicroPython v1.29.0's nrf port has
// it (ports/nrf/modules/machine: pin.c, pwm.c, adc.c, uart.c, spi.c, i2c.c, timer.c, modmachine.c); its 5V pin not connected.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';
import { mcuBoard, mcuType } from '../core/bench-doc.js';
import { boardChip } from '../core/esp32-chips.js';
import { BOARD_PARTS, NANO33_SILK } from '../core/circuit-boards.js';
import { partInfo } from '../core/circuit-part-info.js';
import { partDef } from '../core/circuit-parts.js';
import { memorySizes, pythonMemory } from '../core/mcu-memory.js';
import { MCU_USB } from '../core/bench-usb.js';
import { partFidelity, MCU_BOARD_FIDELITY } from '../core/bench-kinds.js';
import { NRF52840_FIDELITY } from '../core/bench-sim-esp32.js';
import { adcPins } from '../core/bench-analog.js';
import { sayMissingModule } from '../core/micropython-missing.js';
import { boardsOfType, processorNodeId, starterFiles, examplesFit } from '../core/processor-board.js';
import { mcuWiring } from '../core/board-chip-mcu.js';
import { sourceRefusal } from '../core/source-guard.js';

before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));

const ID = 'nano-33-ble';
// (the pinout: each pin's port and bit; the chip's P1.n is P<32 + n>)
const PINOUT = { D2: '1.11', D3: '1.12', D4: '1.15', D5: '1.13', D6: '1.14', D7: '0.23', D8: '0.21', D9: '0.27', D10: '1.02', D11: '1.01', D12: '1.08', D13: '0.13',
  A0: '0.04', A1: '0.05', A2: '0.30', A3: '0.29', A4: '0.31', A5: '0.02', A6: '0.28', A7: '0.03', TX: '1.03', RX: '1.10' };
const num = (n) => { const [p, b] = PINOUT[n].split('.').map(Number); return 32 * p + b; };
// (the board seen from above with its USB on the right)
const TOP = ['VIN', 'GND', 'RST', '5V', 'A7', 'A6', 'A5', 'A4', 'A3', 'A2', 'A1', 'A0', 'AREF', '3V3', 'D13'];
const BOTTOM = ['TX', 'RX', 'RST', 'GND', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12'];

test('#10124 the board: an Arduino in MicroPython alone, its pins, buses and LED as its pinout', () => {
  const b = mcuBoard(ID);
  assert.deepEqual([b.name, b.arch, mcuType(b), b.port, b.mcu, b.clockHz, b.vio, b.led, b.ledOn, b.firmwares, b.network, processorNodeId(ID)],
    ['Arduino Nano 33 BLE Rev2', 'nrf52840', 'avr', 'nrf', 'nRF52840', 64e6, 3.3, 'P13', undefined, ['py'], undefined, 'nano33ble']);
  assert.deepEqual(boardsOfType('avr').map((x) => x.id), ['arduino-uno', 'arduino-nano', 'arduino-pro-mini', 'arduino-pro-mini-3v3', 'arduino-mega', 'arduino-leonardo', 'pro-micro', 'pro-micro-3v3', ID, 'uno-r4-minima', 'uno-r4-wifi']);
  assert.deepEqual([...b.pins].sort(), Object.keys(PINOUT).map((n) => `P${num(n)}`).sort());
  const P = (n) => `P${num(n)}`;
  assert.deepEqual([b.uarts, b.spis, b.i2cs], [{ UART0: { tx: P('TX'), rx: P('RX') } }, { SPI0: { sck: P('D13'), mosi: P('D11'), miso: P('D12'), ss: P('D10') } }, { I2C0: { scl: P('A5'), sda: P('A4') } }]);
  const { names, adc } = boardChip(b);
  assert.deepEqual(Object.fromEntries(Object.keys(PINOUT).map((n) => [n, names[n]])), Object.fromEntries(Object.keys(PINOUT).map((n) => [n, num(n)])));
  // (AIN0 to AIN7 of the pinout)
  assert.deepEqual(adc, ['A5', 'A7', 'A0', 'A1', 'A6', 'A3', 'A2', 'A4'].map(num));
  assert.deepEqual(adcPins({ kind: 'mcu', board: ID }), adc.map((n) => `P${n}`));
});

test('#10124 its part: a DIP-30 in the pinout\'s order, its 5V not connected; its text, memory, USB, starter, examples, notes', () => {
  const p = BOARD_PARTS.find((x) => x.type === ID), row = (dy) => p.pins.filter((q) => q.dy === dy).sort((a, b) => a.dx - b.dx).map((q) => NANO33_SILK[q.name] ?? q.name);
  assert.deepEqual([p.kind, p.title, p.vio, p.dip, p.pins.length, row(-6), row(0)], ['board', 'Arduino Nano 33 BLE Rev2', 3.3, 30, 30, TOP, BOTTOM]);
  assert.deepEqual(p.pins.filter((q) => q.dir === 'nc').map((q) => q.name), ['RST', 'AREF', 'VUSB', 'RST', 'VIN']);
  assert.deepEqual(p.pins.filter((q) => q.supply && q.volts).map((q) => [q.name, q.volts]), [['3V3', 3.3]]);
  assert.ok(p.pins.filter((q) => q.dir === 'board').every((q) => q.volts === 3.3));
  const about = partInfo(ID).about;
  assert.deepEqual(Object.keys(PINOUT).filter((n) => !about.includes(`${n} P${num(n)}`)), []);
  const n = { id: 'x', kind: 'mcu', board: ID }, m = memorySizes(n);
  assert.deepEqual([m.ram.size, m.fs.size], [256 * 1024, 64 * 1024]);
  // (its Build's memory report; past its file system, warned)
  assert.deepEqual([pythonMemory(n, [{ path: 'main.py', bytes: 1000 }]).warnings, pythonMemory(n, [{ path: 'main.py', bytes: 70000 }]).warnings.length], [[], 1]);
  assert.deepEqual(MCU_USB[ID], [{ vendor: '2341', product: '025a' }, { vendor: '2341', product: '805a' }]);
  const { firmware, files } = starterFiles(ID, 'nano33ble');
  assert.equal(firmware, 'nano33ble/main.py');
  assert.ok(files[0].text.includes("led = Pin('LED_BUILTIN', Pin.OUT)\non = False\n") && !files[0].text.includes('toggle'), files[0].text);
  assert.deepEqual([['arduino-uno', ID], ['arduino-nano', ID], [ID, 'arduino-uno'], [ID, ID]].map(([f, t]) => examplesFit(f, t)), [false, false, false, true]);
  assert.deepEqual(partFidelity(partDef(ID)), [{ name: null, notes: NRF52840_FIDELITY }, { name: 'The board', notes: MCU_BOARD_FIDELITY[ID] }]);
  assert.equal(sourceRefusal('nrf52840', 'n/n.ino'), 'n/n.ino: a .ino file is not a source of an nRF52840 (Nano 33 BLE): it takes .py, .txt and .csv');
});

const node = (interfaces = []) => ({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'n1', kind: 'mcu', board: ID, lang: 'micropython', firmware: 'n1/main.py', interfaces }], links: [] });
// the program run to `ms`: its console's lines, the pins it changed, its messages
async function run(py, ms, before = () => {}) {
  const r = await prepareSystem(node(), { firmware: async () => py });
  assert.ok(!r.error, r.error);
  runs.push(r);
  const n = r.sim.nodes.get('n1'), out = [];
  before(n);
  for (let t = 1e9; t <= ms * 1e9; t += 1e9) out.push(...await n.advanceTo(t));
  return { lines: systemReport(r).terminals['n1.repl'].split(/\r?\n/).filter(Boolean), out, messages: n.messages() };
}
const T = `import machine, time
from machine import Pin, PWM, ADC, UART, SPI, I2C, Timer
def t(what, f):
    try:
        print(what, f())
    except Exception as e:
        print(what, type(e).__name__, e)
`;

// (the pinout's pins again, by their names at U1 in Arduino's schematic V6.3 and in u-blox's NINA-B3 data sheet, table 8)
test('#10124 Show inside: its NINA-B306, its 55 pins, its headers\' wires the schematic\'s, its own parts\'', () => {
  const w = mcuWiring(partDef('nano-33-ble')), names = w.pins.map(([n]) => n);
  assert.deepEqual([w.chip, names.length, names.filter((n) => n === 'GND').length], [{ device: 'NINA-B306', package: 'module' }, 55, 6]);
  assert.equal(new Set(names.filter((n) => n !== 'GND')).size, 49);
  for (const [d, net] of Object.entries(PINOUT)) {
    const pin = Object.keys(NANO33_SILK).find((k) => NANO33_SILK[k] === d);
    assert.deepEqual(w.wires.filter((x) => x.name === pin).map((x) => x.pin), [`P${net}`], d);
  }
  assert.deepEqual(w.wires.filter((x) => !x.header).map((x) => `${x.pin} ${x.name}`).sort(), ['P0.06 RGB blue', 'P0.11 BMI270 INT1', 'P0.13 L', 'P0.14 BMI270 SDA', 'P0.14 BMM150 SDA', 'P0.15 BMI270 SCL', 'P0.15 BMM150 SCL',
    'P0.16 RGB green', 'P0.20 BMI270 INT2', 'P0.22 BMI270 VDD', 'P0.22 BMM150 VDD', 'P0.24 RGB red', 'P1.09 ON', 'RESET_N RST button', 'USB_DM USB D-', 'USB_DP USB D+', 'VBUS USB VBUS']);
});

test('#10124 its starter blinks its LED on D13; no warning', async () => {
  const r = await run(starterFiles(ID, 'n1').files[0].text, 1600);
  assert.deepEqual(r.out.filter((e) => e.pin === 'P13' && e.value !== null).map((e) => [e.value, Math.round(e.t / 1e11) / 10]).slice(-4), [[1, 0], [0, 0.5], [1, 1], [0, 1.5]]);
  assert.deepEqual(r.messages, []);
});

test('#10124 its machine: the constants, the pins\' names, the errors as the nrf port\'s; no warning', async () => {
  const r = await run(`${T}print(Pin.IN, Pin.OUT, Pin.PULL_DOWN, Pin.PULL_UP, hasattr(Pin, 'OPEN_DRAIN'), hasattr(Pin, 'toggle'))
print(Pin('D2').name(), Pin(43).pin(), Pin('P43').port(), Pin.board.A0.name(), Pin('LEDR').pin())
t('pin48', lambda: Pin(48))
t('name', lambda: Pin('GPIO2'))
t('mode', lambda: Pin(4, 7))
p = Pin('D3', Pin.IN, Pin.PULL_UP)
print(p.value())
p = Pin('D3', Pin.OUT, value=1)
p.low()
print(p.value())
p.high()
print(p.value())
t('freq', machine.freq)
t('adc8', lambda: ADC(8))
t('adcpin', lambda: ADC(Pin('D2')))
t('uart1', lambda: UART(1, 9600))
t('baud', lambda: UART(0, 300))
t('spi4', lambda: SPI(4))
t('i2c2', lambda: I2C(2, Pin('A5'), Pin('A4')))
t('timer0', lambda: Timer(0))
t('timer5', lambda: Timer(5))
t('callback', lambda: Timer(1, callback=3))
t('irq', lambda: p.irq())
t('temp', lambda: machine.Temp())
t('dac', lambda: hasattr(machine, 'DAC'))
`, 5);
  assert.deepEqual(r.lines, ['0 1 1 3 False False', 'P43 43 1 P4 24', 'pin48 ValueError not a valid pin identifier', 'name ValueError not a valid pin identifier', 'mode ValueError invalid pin mode: 7', '1', '0', '1',
    'freq NotImplementedError ', "adc8 ValueError ADC doesn't exist", 'adcpin ValueError invalid Pin for ADC', "uart1 ValueError UART doesn't exist", 'baud ValueError UART baudrate not supported', "spi4 ValueError SPI doesn't exist",
    "i2c2 ValueError I2C doesn't exist", 'timer0 ValueError Timer reserved by Bluetooth LE stack', "timer5 ValueError Timer doesn't exist", 'callback ValueError callback must be a function',
    "irq NotImplementedError Pin.irq: no interrupts in Silinx's behavioural Nano 33 BLE", "temp NotImplementedError machine.Temp: not simulated in Silinx's behavioural Nano 33 BLE", 'dac False']);
  assert.deepEqual(r.messages, []);
});

test('#10124 PWM: four at once, each its frequency, started with both, a percentage; inverted; the pins\' waveforms', async () => {
  const r = await run(`${T}t('none', lambda: PWM())
t('high', lambda: PWM('D9', freq=6000000))
a = PWM('D2')
print(a.freq(), a.duty(), a.duty_u16(), a.duty_ns())
a.freq(1000)
a.duty(25)
b = PWM('D3', freq=500, duty_u16=32768, invert=1)
c = PWM('D4', freq=250, duty_ns=1000000)
print(a.duty(), a.duty_u16(), b.duty(), c.duty(), c.duty_ns())
t('five', lambda: PWM('D5'))
a.duty(75)
time.sleep_ms(20)
c.deinit()
t('kept', lambda: PWM('D5'))
`, 40);
  // (the one refused for its frequency has its device already, as pwm.c takes it before its frequency)
  assert.deepEqual(r.lines, ['none ValueError Pin missing', 'high ValueError frequency out of range', '0 -1 -1 -1', '25 16383 50 -1 1000000', 'five ValueError all PWM devices in use', 'kept ValueError all PWM devices in use']);
  const wave = (pin) => { const e = r.out.filter((x) => x.pin === pin && x.t > 8e9), up = e.findIndex((x) => x.value === 1); return [e[up + 2].t - e[up].t, e[up + 1].t - e[up].t].map((x) => Math.round(x / 1e7) / 100); };
  assert.deepEqual([wave('P43'), wave('P44'), wave('P47')], [[1, 0.75], [2, 1], [4, 1]]);
  assert.ok(!r.out.some((x) => x.pin === 'P47' && x.value === 1 && x.t > 26e9), 'stopped by deinit()');
  assert.deepEqual(r.messages, []);
});

test('#10124 ADC: 0 to 3.3 V in 8 bits, by pin or channel; its UART(0) on TX, its rate a multiple of 400', async () => {
  const r = await run(`${T}a = ADC(Pin('A0'))
for i in range(3):
    print(a.value(), a.read_u16(), ADC(2).value())
    time.sleep_ms(10)
UART(0, 9600).write(b'U')
time.sleep_ms(5)
`, 60, (n) => {
    const volts = [0, 1.65, 3.3], step = n.advanceTo.bind(n);
    n.advanceTo = (t) => { const k = Math.floor((t - 1e9) / 10e9); if (k < 3) n.setPin('~P4', volts[k]); return step(t); };
  });
  assert.deepEqual(r.lines, ['0 0 0', '128 32896 128', '255 65535 255']);
  const tx = r.out.filter((e) => e.pin === 'P35');
  assert.ok(tx.length >= 10, String(tx.length));
  assert.deepEqual([...new Set(tx.slice(-9).map((e, i, l) => (i ? Math.round((e.t - l[i - 1].t) / 1e6) : 104)))], [104]);
  assert.deepEqual(r.messages, []);
});

test('#10124 Timer: its period in µs, run by start(), once or again, stopped and gone on', async () => {
  const r = await run(`${T}n = [0, 0]
def f(t):
    n[0] += 1
def g(t):
    n[1] += 1
a = Timer(1, period=10000, callback=f)
b = Timer(2, period=3000, mode=Timer.ONESHOT, callback=g)
time.sleep_ms(25)
print(n)
a.start()
b.start()
time.sleep_ms(25)
print(n)
a.stop()
x = a.period()
time.sleep_ms(30)
print(n, x == a.time(), 4500 < x < 5500)
a.start()
time.sleep_ms(7)
print(n)
b.start()
time.sleep_ms(4)
a.deinit()
print(n)
`, 110);
  assert.deepEqual(r.lines, ['[0, 0]', '[2, 1]', '[2, 1] True True', '[3, 1]', '[3, 2]']);
  assert.deepEqual(r.messages, []);
});

test('#10124 SPI and I2C on their pins, their rates the port\'s', async () => {
  const r = await run(`${T}s = SPI(0, baudrate=300000)
s.write(b'\\xaa')
i = I2C(0, Pin('A5'), Pin('A4'), freq=200000)
t('scan', i.scan)
`, 300);
  assert.deepEqual(r.lines, ['scan []']);
  // (SCL's falls: released, no pull-up on it, it is not driven to 1)
  const at = (pin, v) => r.out.filter((e) => e.pin === pin && e.value === v).map((e) => e.t);
  const sck = at('P13', 1), scl = at('P2', 0);
  assert.deepEqual([sck.length, Math.round((sck[1] - sck[0]) / 1e6)], [8, 2]);     // (500 kHz)
  assert.ok(scl.some((x, k) => k && Math.round((x - scl[k - 1]) / 1e6) === 4), 'no 250 kHz clock');
  assert.ok(r.out.some((e) => e.pin === 'P33' && e.value === 1) && r.out.some((e) => e.pin === 'P31' && e.value === 0));
  assert.deepEqual(r.messages, []);
});

test('#10124 a module of its firmware the node has not: said its own', () => {
  const e = (m) => `Traceback (most recent call last):\nImportError: no module named '${m}'`;
  for (const m of ['ubluepy', 'bmi270', 'imu']) assert.equal(sayMissingModule(e(m), 'nrf'), `${e(m)}\n(${m}: the board has it, Silinx's behavioural Nano 33 BLE does not)\n`);
  assert.equal(sayMissingModule(e('network'), 'nrf'), e('network'));
});

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The ESP8266 and its LOLIN D1 mini (#10123): its pins against WEMOS's pictures of the V4.0.0 and MicroPython v1.29.0's esp8266
// port (ports/esp8266, written out here, not read from the module's tables); its machine (core/esp8266-python.js) call by call
// as machine_pin.c, machine_pwm.c, esppwm.c, machine_adc.c, machine_uart.c, machine_spi.c and modmachine.c have it; the pins it
// starts by, warned of when a circuit holds one the wrong way (core/circuit-check.js), in English and in Portuguese; its chip
// under Show inside against Espressif's data sheet and WEMOS's schematic V4.0.0.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';
import { mcuBoard } from '../core/bench-doc.js';
import { boardChip, ESP32_CHIPS } from '../core/esp32-chips.js';
import { BOARD_PARTS } from '../core/circuit-boards.js';
import { partInfo } from '../core/circuit-part-info.js';
import { partDef } from '../core/circuit-parts.js';
import { memorySizes } from '../core/mcu-memory.js';
import { MCU_USB } from '../core/bench-usb.js';
import { partFidelity, MCU_BOARD_FIDELITY } from '../core/bench-kinds.js';
import { ESP32_FIDELITY, ESP8266_FIDELITY } from '../core/bench-sim-esp32.js';
import { ESP32_QEMU_FIDELITY } from '../core/bench-realtime.js';
import { adcPins } from '../core/bench-analog.js';
import { sayMissingModule } from '../core/micropython-missing.js';
import { processorNodeId, starterFiles, examplesFit } from '../core/processor-board.js';
import { checkCircuit } from '../core/circuit-check.js';
import { circuitNets } from '../core/circuit-net.js';
import { newCircuit } from '../core/circuit.js';
import { mcuWiring, mcuInsideLines } from '../core/board-chip-mcu.js';

before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));

const ID = 'd1-mini';
// (seen from above with its USB on the left: WEMOS's pictures turned; '5V' its VBUS)
const TOP = ['3V3', 'GPIO15', 'GPIO13', 'GPIO12', 'GPIO14', 'GPIO16', 'A0', 'RST'], BOTTOM = ['5V', 'GND', 'GPIO2', 'GPIO0', 'GPIO4', 'GPIO5', 'GPIO3', 'GPIO1'];

test('#10123 the board: its chip at 80 MHz, its GPIOs, A0 an input only, its LED on at 0, its buses', () => {
  const b = mcuBoard(ID);
  assert.deepEqual([b.name, b.arch, b.port, b.chip, b.mcu, b.clockHz, b.vio, b.led, b.ledOn, b.firmwares, b.network, processorNodeId(ID)], ['LOLIN D1 mini', 'esp32', 'esp8266', 'esp8266', 'ESP8266EX', 80e6, 3.3, 'GPIO2', 0, ['py'], true, 'd1mini']);
  assert.deepEqual([b.pins, b.inputOnly, b.boot], [[...[0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16].map((n) => `GPIO${n}`), 'A0'], ['A0'], { GPIO0: 1, GPIO2: 1, GPIO15: 0 }]);
  assert.deepEqual([b.uarts, b.spis, b.i2cs], [{ UART0: { tx: 'GPIO1', rx: 'GPIO3' } }, { SPI1: { sck: 'GPIO14', mosi: 'GPIO13', miso: 'GPIO12', ss: 'GPIO15' } }, { I2C0: { scl: 'GPIO5', sda: 'GPIO4' } }]);
  assert.deepEqual(boardChip(b), { ...ESP32_CHIPS.esp8266, adcFull: 3.2 });
  // (machine_pin.c's pyb_pin_obj: GPIO6, 7, 8 and 11 none, its flash's)
  assert.deepEqual(ESP32_CHIPS.esp8266.gpio, [0, 1, 2, 3, 4, 5, 9, 10, 12, 13, 14, 15, 16]);
  assert.deepEqual(adcPins({ kind: 'mcu', board: ID }), ['A0']);
});

test('#10123 its part: its two rows as WEMOS\'s pictures; its text, memory, USB, starter, examples; its own notes, not the ESP32\'s', () => {
  const p = BOARD_PARTS.find((x) => x.type === ID), row = (dy) => p.pins.filter((q) => q.dy === dy).sort((a, b) => a.dx - b.dx).map((q) => q.name);
  assert.deepEqual([p.kind, p.title, p.vio, p.pins.length, row(-9), row(0)], ['board', 'LOLIN D1 mini', 3.3, 16, TOP, BOTTOM]);
  assert.deepEqual(p.pins.filter((q) => q.dir === 'nc').map((q) => q.name), ['RST']);
  assert.match(partInfo(ID).about, /its LED on GPIO2 \(on at 0\), its analog input A0 \(up to 3\.2 V\)/);
  const m = memorySizes({ id: 'x', kind: 'mcu', board: ID });
  assert.deepEqual([m.ram.size, m.fs.size], [80 * 1024, 4 * 1024 * 1024 - 1024 * 1024 - 20480]);
  assert.deepEqual(MCU_USB[ID], [{ vendor: '1a86', product: '7523' }]);
  const { firmware, files } = starterFiles(ID, 'd1mini');
  assert.equal(firmware, 'd1mini/main.py');
  assert.ok(files[0].text.includes('its LED on GPIO2 on and off') && files[0].text.includes('led = Pin(2, Pin.OUT)\non = False\n'), files[0].text);
  assert.deepEqual([['esp32-devkitc', ID], ['xiao-esp32c3', ID], [ID, 'esp32-devkitc'], [ID, ID]].map(([f, t]) => examplesFit(f, t)), [false, false, false, true]);
  assert.deepEqual(partFidelity(partDef(ID)), [{ name: 'MicroPython', notes: ESP8266_FIDELITY }, { name: 'The board', notes: MCU_BOARD_FIDELITY[ID] }]);
  assert.deepEqual(partFidelity(partDef('esp32-devkitc')), [{ name: 'MicroPython', notes: ESP32_FIDELITY }, { name: 'Its real firmware, in QEMU', notes: ESP32_QEMU_FIDELITY }]);   // (#9773)
});

// Espressif's ESP8266EX data sheet, table 2-1: some of its 32 pins; WEMOS's schematic V4.0.0: the U1 pin of each of J2's and J3's
const QFN32 = { 1: 'VDDA', 2: 'LNA', 5: 'VDD_RTC', 7: 'CHIP_EN', 11: 'VDDPST', 17: 'VDDPST', 20: 'GPIO11', 21: 'GPIO6', 27: 'XTAL_OUT', 29: 'VDDD', 31: 'RES12K' };
const NETS = { A0: 6, GPIO16: 8, GPIO14: 9, GPIO12: 10, GPIO13: 12, GPIO15: 13, GPIO2: 14, GPIO0: 15, GPIO4: 16, GPIO5: 24, GPIO3: 25, GPIO1: 26, RST: 32 };
test('#10123 Show inside: its bare ESP8266EX, its pins the data sheet\'s, its pads\' wires the schematic\'s, its own parts\'', () => {
  const w = mcuWiring(partDef(ID)), names = { 6: 'TOUT', 32: 'EXT_RSTB' };
  assert.deepEqual([w.chip, w.pins.length], [{ device: 'ESP8266EX', package: 'QFN32' }, 32]);
  for (const [n, name] of Object.entries(QFN32)) assert.equal(w.pins[n - 1][0], name, `pin ${n}`);
  for (const [pad, n] of Object.entries(NETS)) {
    assert.equal(w.pins[n - 1][0], names[n] ?? pad, `pin ${n}`);
    assert.deepEqual(w.wires.filter((x) => x.name === pad).map((x) => x.pin), [w.pins[n - 1][0]], pad);
  }
  assert.deepEqual(w.wires.filter((x) => !x.header).map((x) => `${x.pin} ${x.name}`), ['LNA antenna', 'GPIO2 LED', 'GPIO9 FLASH HOLD', 'GPIO10 FLASH WP', 'GPIO11 FLASH CS', 'GPIO6 FLASH CLK',
    'GPIO7 FLASH DO', 'GPIO8 FLASH DI', 'GPIO3 CH340C TXD', 'GPIO1 CH340C RXD', 'XTAL_OUT XTAL2', 'XTAL_IN XTAL1', 'EXT_RSTB RST button']);
  assert.deepEqual(w.wires.filter((x) => x.dir === 'pwr').map((x) => x.pin), ['VDDA', 'VDD3P3', 'VDDPST', 'VDDD']);
  assert.match(mcuInsideLines({ parts: [{ id: 'E1', type: ID, label: 'd1mini' }] })[0], /^Inside d1mini \(LOLIN D1 mini\): ESP8266EX QFN32, its pins wired by the board: VDDA → 3V3; .*; GPIO2 → GPIO2, LED; /);
});

const node = (interfaces = []) => ({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'd1', kind: 'mcu', board: ID, lang: 'micropython', firmware: 'd1/main.py', interfaces }], links: [] });
// the program run to `ms`: its console's lines, the pins it changed, its messages, its node
async function run(py, ms, before = () => {}) {
  const r = await prepareSystem(node(), { firmware: async () => py });
  assert.ok(!r.error, r.error);
  runs.push(r);
  const n = r.sim.nodes.get('d1'), out = [];
  before(n);
  for (let t = 1e9; t <= ms * 1e9; t += 1e9) out.push(...await n.advanceTo(t));
  return { lines: systemReport(r).terminals['d1.repl'].split(/\r?\n/).filter(Boolean), out, messages: n.messages(), node: n };
}
const T = `import machine, os
from machine import Pin, PWM, ADC, UART, SPI, I2C, SoftI2C, Timer
def t(what, f):
    try:
        print(what, f())
    except Exception as e:
        print(what, type(e).__name__, e)
`;

test('#10123 its machine: the constants, the pins, the errors as the esp8266 port\'s; no warning', async () => {
  const r = await run(`${T}print(Pin.IN, Pin.OUT, Pin.OPEN_DRAIN, Pin.PULL_UP, hasattr(Pin, 'board'))
t('pin6', lambda: Pin(6))
t('d1', lambda: Pin('D1'))
t('pull16', lambda: Pin(16, Pin.IN, Pin.PULL_UP))
t('freq', machine.freq)
t('160', lambda: machine.freq(160000000))
t('freq', machine.freq)
t('240', lambda: machine.freq(240000000))
t('adc1', lambda: ADC(1))
t('adc2', lambda: ADC(2))
t('uart2', lambda: UART(2))
t('tx', lambda: UART(0, 9600, tx=Pin(4), rx=Pin(5)))
t('read1', lambda: UART(1, 9600).read())
t('spi2', lambda: SPI(2))
t('spi', lambda: SPI(1, baudrate=60000000))
t('i2c', lambda: I2C is SoftI2C)
t('pwm16', lambda: PWM(Pin(16)))
t('dupterm', lambda: os.dupterm(None, 1))
t('dac', lambda: hasattr(machine, 'DAC'))
`, 5);
  assert.deepEqual(r.lines, ['0 1 2 1 False', 'pin6 ValueError invalid pin', 'd1 ValueError invalid pin', "pull16 ValueError Pin(16) doesn't support pull", 'freq 80000000', '160 None', 'freq 160000000',
    '240 ValueError frequency can only be either 80Mhz or 160MHz', "adc1 NotImplementedError machine.ADC(1): its supply's voltage not simulated in Silinx's behavioural ESP8266", "adc2 ValueError ADC(2) doesn't exist",
    'uart2 ValueError UART(2) does not exist', 'tx ValueError invalid tx/rx', "read1 OSError UART(1) can't read", 'spi2 ValueError ', 'spi ValueError impossible baudrate', 'i2c True',
    'pwm16 ValueError PWM not supported on pin 16', 'dupterm None', 'dac False']);
  assert.deepEqual(r.messages, []);
});

test('#10123 PWM: one frequency for every pin, 500 Hz at first and 1000 at most, the duty of 1023; the pins\' waveforms', async () => {
  const r = await run(`${T}a, b = PWM(Pin(4)), PWM(Pin(5), duty=512)
print(a.freq(), a.duty(), b.duty())
a.freq(2000)
a.duty(256)
print(a.freq(), b.freq(), a.duty(), a.duty_u16(), a.duty_ns())
b.duty_u16(65535)
print(b.duty())
b.duty(512)
`, 30);
  assert.deepEqual(r.lines, ['500 0 512', '1000 1000 256 16383 250000', '1023']);
  const high = (pin) => { const e = r.out.filter((x) => x.pin === pin && x.t > 10e9), up = e.findIndex((x) => x.value === 1); return [e[up + 2].t - e[up].t, e[up + 1].t - e[up].t].map((x) => Math.round(x / 1e6)); };
  assert.deepEqual([high('GPIO4'), high('GPIO5')], [[1000, 250], [1000, 500]]);
  assert.deepEqual(r.messages, []);
});

test('#10123 its analog input A0: 0 to 3.2 V as 0 to 1024; a level with no voltage; open drain, pull-up, its UART(1)\'s TX on GPIO2', async () => {
  const py = `${T}import time
a = ADC(0)
for i in range(4):
    print(a.read(), a.read_u16())
    time.sleep_ms(10)
p = Pin(4, Pin.IN, Pin.PULL_UP)
print(p.value())
o = Pin(5, Pin.OPEN_DRAIN, value=0)
print(o.value())
UART(1, 9600).write(b'U')
`;
  const r = await run(py, 60, (n) => {
    const volts = [0, 1.6, 3.2, 3.3], step = n.advanceTo.bind(n);
    n.advanceTo = (t) => { const k = Math.floor((t - 1e9) / 10e9); if (k < 4) n.setPin('~A0', volts[k]); return step(t); };
  });
  assert.deepEqual(r.lines, ['0 0', '512 32767', '1024 65535', '1024 65535', '1', '0']);
  const tx = r.out.filter((e) => e.pin === 'GPIO2');
  assert.ok(tx.length >= 10, String(tx.length));   // (0x55's frame, 9 edges after its idle level)
  assert.ok(!r.out.some((e) => /undefined|null/.test(e.pin)));
  assert.deepEqual(r.messages, []);
  const level = await run('from machine import ADC\nimport time\ntime.sleep_ms(2)\nprint(ADC(0).read())\n', 5, (n) => n.setPin('A0', 1));
  assert.deepEqual(level.lines, ['1024']);
});

test('#10123 a module of its firmware the node has not: said its own; one of the ESP32\'s it has not: MicroPython\'s words alone', () => {
  const e = (m) => `Traceback (most recent call last):\nImportError: no module named '${m}'`;
  for (const m of ['neopixel', 'umqtt.robust', 'ssd1306']) assert.equal(sayMissingModule(e(m), 'esp8266'), `${e(m)}\n(${m}: the board has it, Silinx's behavioural ESP8266 does not)\n`);
  assert.equal(sayMissingModule(e('bluetooth'), 'esp8266'), e('bluetooth'));
});

// the board with one part on its pin `name`: the warnings of its circuit about it
const held = (part, pin, name) => {
  const m = newCircuit('c');
  const at = (d, x, y, n) => { const q = partDef(d).pins.find((k) => k.name === n || k.n === n); return [x + q.dx, y + q.dy]; };
  m.parts.push({ id: 'E1', type: ID, x: 10, y: 20, rot: 0 });
  const wires = [];
  const wire = (a, b) => wires.push({ id: `w${wires.length + 1}`, points: [a, b], color: 'red' });
  if (typeof part === 'string') wire(at(ID, 10, 20, name), at(ID, 10, 20, part));
  else {
    m.parts.push({ id: 'R9', x: 40, y: 40, rot: 0, ...part });
    wire(at(ID, 10, 20, name), at(part.type, 40, 40, pin));
    if (part.to) { wire(at(part.type, 40, 40, part.other), at(ID, 10, 20, part.to)); delete m.parts[1].to; delete m.parts[1].other; }
  }
  m.wires.push(...wires);
  return checkCircuit(m, circuitNets(m)).filter((x) => /reads it as it starts/.test(x.message)).map((x) => `${x.severity}: ${x.message}`);
};

test('#10123 the pins it starts by: held the wrong way by a rail, a pull part or a resistor warned of; the right way, or another pin, not', () => {
  const says = (n, k, v, by) => [`warning: E1's ${n} (pin ${k}) is held at ${v} by ${by}: the LOLIN D1 mini reads it as it starts, and runs its program only if it is ${1 - v}`];
  assert.deepEqual(held('GND', null, 'GPIO0'), says('GPIO0', 4, 0, 'GND'));
  assert.deepEqual(held('3V3', null, 'GPIO15'), says('GPIO15', 15, 1, "the supply's +"));
  assert.deepEqual(held({ type: 'pull-down' }, 'out', 'GPIO2'), says('GPIO2', 3, 0, 'R9'));
  assert.deepEqual(held({ type: 'pull-up' }, 'out', 'GPIO15'), says('GPIO15', 15, 1, 'R9'));
  assert.deepEqual(held({ type: 'resistor', to: 'GND', other: 2 }, 1, 'GPIO0'), says('GPIO0', 4, 0, 'R9'));
  assert.deepEqual([held({ type: 'pull-up' }, 'out', 'GPIO0'), held({ type: 'pull-down' }, 'out', 'GPIO15'), held('GND', null, 'GPIO4'), held({ type: 'button', to: 'GND', other: 2 }, 1, 'GPIO0')], [[], [], [], []]);
});

test('#10123 in Portuguese: the board\'s text and the warning of a pin it starts by, both as its circuit\'s check and Part info show them', async () => {
  // (i18n.js reads its language as it loads)
  globalThis.localStorage = { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} };
  const { t, lateDictionaries } = await import('../web/js/i18n.js');
  await lateDictionaries;
  assert.match(t(partInfo(ID).about), /^As suas duas filas de 8 pinos, .*o seu LED no GPIO2 \(aceso a 0\)/);
  const [gnd, vcc] = [held('GND', null, 'GPIO0'), held('3V3', null, 'GPIO15')].map(([w]) => t(w.replace(/^warning: /, '')));
  assert.deepEqual([gnd, vcc], ['E1: GPIO0 (pino 4) está preso a 0 por GND: a LOLIN D1 mini lê-o ao arrancar e só corre o seu programa se estiver a 1',
    'E1: GPIO15 (pino 15) está preso a 1 por + da fonte: a LOLIN D1 mini lê-o ao arrancar e só corre o seu programa se estiver a 0']);
});

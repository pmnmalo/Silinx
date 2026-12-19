// A Raspberry Pi Pico's SPI and I²C cables (#9095, core/bench-sim-rp2040-buses.js): rp2040js's SPI and I²C masters as
// their pins' waveforms, on MicroPython's and CircuitPython's own firmware, run against the spi-avr and i2c-avr examples'
// FPGA peripherals (spi_echo.vhd: each byte answered with the last one plus one; i2c_leds.vhd at 0x42: a byte written on
// its LEDs, a read its switches), the System's decoders the independent reference. The boards' buses (MicroPython's
// default pins), the check (3.3 V: no warning) and the plan's wires; machine.SPI and machine.I2C (a scan, a write, a
// read, a memory read with a repeated START, ENODEV); busio.SPI and busio.I2C; each SPI mode as the decoder reads it.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { systemFromInputs, systemReport } from '../core/bench-run.js';
import { loadRp2040 } from '../core/bench-sim-rp2040.js';
import { spiPinOf, i2cPinOf } from '../core/bench-sim-rp2040-buses.js';
import { decodeSpi } from '../core/bench-decode.js';
import { normalizeSystem, mcuBoard } from '../core/bench-doc.js';
import { systemPlan } from '../core/bench-build.js';
import { checkSystem } from '../core/bench-check.js';
import { designOf } from './compiled-diff.js';
import { netlistOf } from '../core/compiled-sim.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { ROOT } from './examples-lib.mjs';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
before(async () => { await import('../server/rp2040-firmware.js'); await loadRp2040(['micropython', 'circuitpython']); });

const SPI_SRC = fs.readFileSync(path.join(ROOT, 'examples/spi-avr/fpga/spi_echo.vhd'), 'utf8');
const SPI_PORTS = { spi_echo: [['clk', 'in', 1], ['sck', 'in', 1], ['mosi', 'in', 1], ['ss', 'in', 1], ['miso', 'out', 1], ['led', 'out', 8]].map(([name, dir, width]) => ({ name, dir, width })) };
const I2C_SRC = fs.readFileSync(path.join(ROOT, 'examples/i2c-avr/fpga/i2c_leds.vhd'), 'utf8');
const I2C_PORTS = { i2c_leds: [['clk', 'in', 1], ['scl', 'in', 1], ['sda', 'inout', 1], ['sw', 'in', 8], ['led', 'out', 8]].map(([name, dir, width]) => ({ name, dir, width })) };
const netlist = (src, mod) => netlistOf(designOf([{ path: `src/${mod}.vhd`, lang: 'vhdl', role: 'design', text: src }], mod), { run: yosysNode });
const nets = {};
const netOf = (src, mod) => (nets[mod] ??= netlist(src, mod));

const spiSys = ({ board = 'pico', runtime, mode = 0, bus = 'SPI0' } = {}) => normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [
  { id: 'fpga', kind: 'fpga', module: 'spi_echo', board: 'basys2', variant: '250', pins: { clk: 'B8', sck: 'B2', mosi: 'A3', miso: 'J3', ss: 'B5' }, interfaces: [{ name: 'bus', kind: 'spi', sck: 'sck', mosi: 'mosi', miso: 'miso', ss: 'ss', hz: 125000, mode }] },
  { id: 'pico', kind: 'mcu', board, lang: 'micropython', ...(runtime ? { runtime } : {}), firmware: runtime ? 'pico/code.py' : 'pico/main.py', interfaces: [{ name: bus, kind: 'spi', hz: 125000, mode }] }],
links: [{ id: 'spi', kind: 'spi', a: `pico.${bus}`, b: 'fpga.bus' }] });
const i2cSys = ({ board = 'pico', runtime } = {}) => normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [
  { id: 'fpga', kind: 'fpga', module: 'i2c_leds', board: 'basys2', variant: '250', pins: { clk: 'B8', scl: 'B2', sda: 'A3' }, interfaces: [{ name: 'bus', kind: 'i2c', scl: 'scl', sda: 'sda', hz: 100000 }] },
  { id: 'pico', kind: 'mcu', board, lang: 'micropython', ...(runtime ? { runtime } : {}), firmware: runtime ? 'pico/code.py' : 'pico/main.py', interfaces: [{ name: 'I2C0', kind: 'i2c', hz: 100000 }] }],
links: [{ id: 'i2c', kind: 'i2c', a: 'pico.I2C0', b: 'fpga.bus' }] });

async function run(sys, ports, net, py, ms, before = () => {}) {
  const prog = sys.nodes[1].firmware;
  const r = systemFromInputs(sys, { plan: systemPlan(sys, { ports }), netlists: { fpga: await net }, firmware: { pico: { name: prog, data: py } } });
  assert.equal(r.error, undefined);
  before(r);
  r.sim.run(ms * 1e9);
  return { r, rep: systemReport(r) };
}

test('#9095 the Pico\'s buses: MicroPython\'s default pins, each the function of its SPI or I²C; the Pico W\'s and the Pico 2\'s the same', () => {
  for (const b of ['pico', 'pico-w', 'pico2', 'pico2-w']) {
    assert.deepEqual(mcuBoard(b).spis, { SPI0: { sck: 'GP18', mosi: 'GP19', miso: 'GP16', ss: 'GP17' }, SPI1: { sck: 'GP10', mosi: 'GP11', miso: 'GP8', ss: 'GP9' } }, b);
    assert.deepEqual(mcuBoard(b).i2cs, { I2C0: { scl: 'GP5', sda: 'GP4' }, I2C1: { scl: 'GP7', sda: 'GP6' } }, b);
  }
  // (the RP2040's function table, its datasheet's 1.4.3: each listed pin its bus's, in its role)
  const gp = p => Number(p.slice(2));
  for (const [name, s] of Object.entries(mcuBoard('pico').spis)) for (const role of ['sck', 'mosi', 'miso']) assert.deepEqual(spiPinOf(gp(s[role])), { k: Number(name.at(-1)), role }, `${name} ${role}`);
  for (const [name, s] of Object.entries(mcuBoard('pico').i2cs)) for (const role of ['scl', 'sda']) assert.deepEqual(i2cPinOf(gp(s[role])), { k: Number(name.at(-1)), role }, `${name} ${role}`);
  assert.deepEqual([0, 1, 2, 3, 12, 25, 28].map(n => spiPinOf(n)), [{ k: 0, role: 'miso' }, { k: 0, role: 'csn' }, { k: 0, role: 'sck' }, { k: 0, role: 'mosi' }, { k: 1, role: 'miso' }, { k: 1, role: 'csn' }, { k: 1, role: 'miso' }]);
  assert.deepEqual([0, 3, 20, 26].map(n => i2cPinOf(n)), [{ k: 0, role: 'sda' }, { k: 1, role: 'scl' }, { k: 0, role: 'sda' }, { k: 1, role: 'sda' }]);
});

test('#9095 a Pico\'s SPI(0) in MicroPython and the spi-avr example\'s FPGA: checked (no warning: 3.3 V), its pins; 0x41 0x42 0x43 at 125 kHz, the answers 00 42 43; its LEDs the last', async () => {
  const sys = spiSys();
  assert.deepEqual(checkSystem(sys, { modules: SPI_PORTS, files: ['pico/main.py'] }), []);
  assert.deepEqual(systemPlan(sys, { ports: SPI_PORTS }).wires.map(w => [w.name, w.from, w.to]), [['spi_sck', 'pico.GP18', 'fpga.sck'], ['spi_mosi', 'pico.GP19', 'fpga.mosi'], ['spi_ss', 'pico.GP17', 'fpga.ss'], ['spi_miso', 'fpga.miso', 'pico.GP16']]);
  const py = ['from machine import Pin, SPI', 'ss = Pin(17, Pin.OUT, value=1)', 'spi = SPI(0, baudrate=125000)', 'ss.value(0)', 'print(spi.read(1, 0x41), spi.read(1, 0x42))', 'b = bytearray(1)', 'spi.write_readinto(b"C", b)', 'ss.value(1)', 'print(b)', ''].join('\n');
  const { r, rep } = await run(sys, SPI_PORTS, netOf(SPI_SRC, 'spi_echo'), py, 100);
  assert.deepEqual(rep.spi.map(s => [s.link, s.from, s.to, s.hz, s.mode, s.transfers.map(x => [x.mosi, x.miso])]), [['spi', 'pico', 'fpga', 125000, 0, [[0x41, 0x00], [0x42, 0x42], [0x43, 0x43]]]]);
  assert.equal(rep.terminals['pico.repl'], "b'\\x00' b'B'\r\nbytearray(b'C')\r\n>>> ");
  assert.equal(r.sim.nodes.get('fpga').value('led'), 0x43);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
});

test('#9095 a Pico\'s I2C(0) in MicroPython and the i2c-avr example\'s FPGA at 100 kHz: a scan, a byte written on its LEDs, the switches read, a memory read (a repeated START), ENODEV', async () => {
  const sys = i2cSys();
  assert.deepEqual(checkSystem(sys, { modules: I2C_PORTS, files: ['pico/main.py'] }), []);
  assert.deepEqual(systemPlan(sys, { ports: I2C_PORTS }).wires.map(w => [w.name, w.from, w.to]), [['i2c_scl', 'pico.GP5', 'fpga.scl'], ['i2c_sda', 'pico.GP4', 'fpga.sda'], ['i2c_sda_back', 'fpga.sda', 'pico.GP4']]);
  const py = ['from machine import I2C', 'i2c = I2C(0, freq=100000)', 'print(i2c.scan())', 'print(i2c.writeto(0x42, b"\\x07"))', 'print(i2c.readfrom(0x42, 2))', 'print(i2c.readfrom_mem(0x42, 3, 1))',
    'try:', '    i2c.writeto(0x50, b"x")', 'except OSError as e:', '    print("nack", e)', ''].join('\n');
  const { r, rep } = await run(sys, I2C_PORTS, netOf(I2C_SRC, 'i2c_leds'), py, 100, r => r.sim.nodes.get('fpga').setPin('sw', 0x5a));
  assert.equal(rep.terminals['pico.repl'], "[66]\r\n1\r\nb'ZZ'\r\nb'Z'\r\nnack [Errno 5] EIO\r\n>>> ");
  const [bus] = rep.i2c;
  // (the scan's 112 addresses, 0x08 to 0x77, each a START, its address and a STOP (MicroPython's own bit-banged probe on
  // the pins as GPIOs); then the I²C's: a write, a read of two (the last NACKed), the memory read's write and its read
  // after a repeated START, the address 0x50 no one acknowledged)
  assert.deepEqual([bus.link, bus.from, bus.to, bus.hz, bus.transfers.length], ['i2c', 'pico', 'fpga', 100000, 112 + 5]);
  assert.deepEqual(bus.transfers.slice(0, 112).map(x => [x.addr, x.ack]), [...Array(112).keys()].map(k => [k + 8, k + 8 === 0x42]));
  assert.deepEqual(bus.transfers.slice(112).map(x => [x.read ? 'R' : 'W', x.addr, x.ack, x.data.map(d => [d.byte, d.ack])]), [['W', 0x42, true, [[7, true]]], ['R', 0x42, true, [[0x5a, true], [0x5a, false]]],
    ['W', 0x42, true, [[3, true]]], ['R', 0x42, true, [[0x5a, false]]], ['W', 0x50, false, []]]);
  assert.equal(r.sim.nodes.get('fpga').value('led'), 3);
  const nobody = a => `i2c: no peripheral acknowledged the address 0x${a.toString(16).padStart(2, '0')} (${a === 0x50 ? 2 : 1} time(s))`;
  assert.deepEqual(rep.warnings, [...Array(112).keys()].map(k => k + 8).filter(a => a !== 0x42).map(nobody));
  assert.deepEqual(rep.errors, []);
});

test('#9095 a Pico\'s busio.SPI and busio.I2C in CircuitPython and the examples\' FPGAs: the same bytes as MicroPython\'s', async () => {
  const spi = ['import board, busio, digitalio', 'cs = digitalio.DigitalInOut(board.GP17)', 'cs.switch_to_output(value=True)', 'spi = busio.SPI(board.GP18, MOSI=board.GP19, MISO=board.GP16)', 'while not spi.try_lock():', '    pass',
    'spi.configure(baudrate=125000, phase=0, polarity=0)', 'b = bytearray(3)', 'cs.value = False', 'spi.write_readinto(b"ABC", b)', 'cs.value = True', 'spi.unlock()', 'print(list(b))', ''].join('\n');
  const s = await run(spiSys({ runtime: 'circuitpython' }), SPI_PORTS, netOf(SPI_SRC, 'spi_echo'), spi, 600);
  assert.deepEqual(s.rep.terminals['pico.repl'].split('\r\n').slice(0, 3), ['code.py output:', '[0, 66, 67]', '']);
  assert.deepEqual(s.rep.spi.map(x => [x.hz, x.mode, x.transfers.map(y => [y.mosi, y.miso])]), [[125000, 0, [[0x41, 0x00], [0x42, 0x42], [0x43, 0x43]]]]);
  assert.equal(s.r.sim.nodes.get('fpga').value('led'), 0x43);
  assert.deepEqual([s.rep.warnings, s.rep.errors], [[], []]);
  const i2c = ['import board, busio', 'i2c = busio.I2C(board.GP5, board.GP4, frequency=100000)', 'while not i2c.try_lock():', '    pass', 'print(i2c.scan())', 'i2c.writeto(0x42, bytes([7]))', 'b = bytearray(2)', 'i2c.readfrom_into(0x42, b)', 'print(list(b))',
    'try:', '    i2c.writeto(0x50, b"x")', 'except OSError as e:', '    print("nack", e)', ''].join('\n');
  const r = await run(i2cSys({ runtime: 'circuitpython' }), I2C_PORTS, netOf(I2C_SRC, 'i2c_leds'), i2c, 600, r => r.sim.nodes.get('fpga').setPin('sw', 0x5a));
  // (busio.I2C refuses a bus with no pull-ups: the cable's hold SCL and SDA up; its scan's probes, then a write, a read of
  // two, the address 0x50 no one acknowledged: ENODEV, as CircuitPython says it)
  assert.deepEqual(r.rep.terminals['pico.repl'].split('\r\n').slice(0, 5), ['code.py output:', '[66]', '[90, 90]', 'nack [Errno 19] No such device', '']);
  const [bus] = r.rep.i2c;
  assert.deepEqual(bus.transfers.slice(0, 112).map(x => [x.addr, x.ack]), [...Array(112).keys()].map(k => [k + 8, k + 8 === 0x42]));
  assert.deepEqual(bus.transfers.slice(112).map(x => [x.read ? 'R' : 'W', x.addr, x.ack, x.data.map(d => [d.byte, d.ack])]), [['W', 0x42, true, [[7, true]]], ['R', 0x42, true, [[0x5a, true], [0x5a, false]]], ['W', 0x50, false, []]]);
  assert.equal(r.r.sim.nodes.get('fpga').value('led'), 7);
  const nobody = a => `i2c: no peripheral acknowledged the address 0x${a.toString(16).padStart(2, '0')} (${a === 0x50 ? 2 : 1} time(s))`;
  assert.deepEqual([r.rep.warnings, r.rep.errors], [[...Array(112).keys()].map(k => k + 8).filter(a => a !== 0x42).map(nobody), []]);
});

test('#9095 a Pico\'s SPI(1) in each mode as the System\'s decoder reads it, its rate the program\'s; MISO held high read 0xff; 40 bytes at once (MicroPython\'s DMA) whole', async () => {
  const { Rp2040Node } = await import('../core/bench-sim-rp2040.js');
  for (const mode of [0, 1, 2, 3]) {
    // (SS, GP9, low once the SPI is set up: the decoder reads what it selects)
    const py = ['from machine import SPI, Pin', 'ss = Pin(9, Pin.OUT, value=1)', `spi = SPI(1, baudrate=1000000, polarity=${mode >> 1}, phase=${mode & 1})`, 'ss.value(0)', 'print(spi.read(1, 0xa5), len(spi.read(40, 0x3c)))', 'ss.value(1)', ''].join('\n');
    const n = new Rp2040Node({ program: { name: 'pico/main.py', data: py } });
    n.setPin('GP8', 1);
    const out = [];
    for (let t = 0; t <= 60e9; t += 1e9) out.push(...n.advanceTo(t));
    assert.equal(String.fromCharCode(...n.received.map(x => x.byte)), "b'\\xff' 40\r\n>>> ", `mode ${mode}`);
    const line = pin => [0, 0, ...out.filter(o => o.pin === pin).flatMap(o => [o.t, o.value])];
    const r = decodeSpi({ sck: line('GP10'), mosi: line('GP11'), ss: line('GP9') }, { mode });
    assert.deepEqual(r.transfers.map(x => x.mosi), [0xa5, ...Array(40).fill(0x3c)], `mode ${mode}`);
    assert.equal(Math.round(r.hz / 1000), 1000, `mode ${mode}`);
  }
});

test('#9095 regression: an SPI\'s frames on its pins though the program gave them back before the node\'s time reached them (CircuitPython\'s end resets its pins; a run stepped by the ms)', async () => {
  const { Rp2040Node } = await import('../core/bench-sim-rp2040.js');
  const py = ['import board, busio', 'spi = busio.SPI(board.GP18, MOSI=board.GP19)', 'while not spi.try_lock():', '    pass', 'spi.configure(baudrate=125000)', 'spi.write(b"ABC")', 'spi.unlock()', ''].join('\n');
  const n = new Rp2040Node({ runtime: 'circuitpython', program: { name: 'pico/code.py', data: py } });
  const out = [];
  for (let t = 0; t <= 400e9; t += 1e9) out.push(...n.advanceTo(t));
  const line = pin => [0, 0, ...out.filter(o => o.pin === pin).flatMap(o => [o.t, o.value ?? 0])];
  assert.deepEqual(decodeSpi({ sck: line('GP18'), mosi: line('GP19') }).transfers.map(x => x.mosi), [0x41, 0x42, 0x43]);
  assert.equal(out.filter(o => o.pin === 'GP18').at(-1).value, null, 'its pins given back: floating');
});

// A Raspberry Pi Pico 2's SPI and I²C cables on its emulated firmware (#9095, phase 2a: the RP2350's PL022 and
// DW_apb_i2c, packages/silinx-cortexm/src/rp2350-spi.js and rp2350-i2c.js, on MicroPython's and CircuitPython's own
// firmware), run against the spi-avr and i2c-avr examples' FPGA peripherals (spi_echo.vhd: each byte answered with the
// last one plus one; i2c_leds.vhd at 0x42: a byte written on its LEDs, a read its switches), the System's decoders the
// independent reference, the same as the Pico's (test/system-rp2040-buses.test.js): machine.SPI and machine.I2C (a
// scan, a write, a read, a memory read with a repeated START, EIO); busio.SPI and busio.I2C (ENODEV); SPI(1)'s modes as
// the decoder reads MOSI; a transfer of 32 bytes or more, which MicroPython and CircuitPython give the DMA
// (rp2350-dma.js, phase 2b), whole.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { systemFromInputs, systemReport } from '../core/bench-run.js';
import { loadRp2350 } from '../core/bench-sim-rp2350-emu.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { systemPlan } from '../core/bench-build.js';
import { checkSystem } from '../core/bench-check.js';
import { designOf } from './compiled-diff.js';
import { netlistOf } from '../core/compiled-sim.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { ROOT } from './examples-lib.mjs';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
before(async () => { await import('../server/rp2040-firmware.js'); await loadRp2350(['micropython', 'circuitpython']); });

const SPI_SRC = fs.readFileSync(path.join(ROOT, 'examples/spi-avr/fpga/spi_echo.vhd'), 'utf8');
const SPI_PORTS = { spi_echo: [['clk', 'in', 1], ['sck', 'in', 1], ['mosi', 'in', 1], ['ss', 'in', 1], ['miso', 'out', 1], ['led', 'out', 8]].map(([name, dir, width]) => ({ name, dir, width })) };
const I2C_SRC = fs.readFileSync(path.join(ROOT, 'examples/i2c-avr/fpga/i2c_leds.vhd'), 'utf8');
const I2C_PORTS = { i2c_leds: [['clk', 'in', 1], ['scl', 'in', 1], ['sda', 'inout', 1], ['sw', 'in', 8], ['led', 'out', 8]].map(([name, dir, width]) => ({ name, dir, width })) };
const netlist = (src, mod) => netlistOf(designOf([{ path: `src/${mod}.vhd`, lang: 'vhdl', role: 'design', text: src }], mod), { run: yosysNode });
const spiSys = ({ board = 'pico2', runtime, mode = 0, bus = 'SPI0' } = {}) => normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [
  { id: 'fpga', kind: 'fpga', module: 'spi_echo', board: 'basys2', variant: '250', pins: { clk: 'B8', sck: 'B2', mosi: 'A3', miso: 'J3', ss: 'B5' }, interfaces: [{ name: 'bus', kind: 'spi', sck: 'sck', mosi: 'mosi', miso: 'miso', ss: 'ss', hz: 125000, mode }] },
  { id: 'pico', kind: 'mcu', board, lang: 'micropython', ...(runtime ? { runtime } : {}), firmware: runtime ? 'pico/code.py' : 'pico/main.py', interfaces: [{ name: bus, kind: 'spi', hz: 125000, mode }] }],
links: [{ id: 'spi', kind: 'spi', a: `pico.${bus}`, b: 'fpga.bus' }] });
const i2cSys = ({ board = 'pico2', runtime } = {}) => normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [
  { id: 'fpga', kind: 'fpga', module: 'i2c_leds', board: 'basys2', variant: '250', pins: { clk: 'B8', scl: 'B2', sda: 'A3' }, interfaces: [{ name: 'bus', kind: 'i2c', scl: 'scl', sda: 'sda', hz: 100000 }] },
  { id: 'pico', kind: 'mcu', board, lang: 'micropython', ...(runtime ? { runtime } : {}), firmware: runtime ? 'pico/code.py' : 'pico/main.py', interfaces: [{ name: 'I2C0', kind: 'i2c', hz: 100000 }] }],
links: [{ id: 'i2c', kind: 'i2c', a: 'pico.I2C0', b: 'fpga.bus' }] });
const nets = {};
const netOf = (src, mod) => (nets[mod] ??= netlist(src, mod));

async function run(sys, ports, net, py, ms, bf = () => {}) {
  const prog = sys.nodes[1].firmware;
  const r = systemFromInputs(sys, { plan: systemPlan(sys, { ports }), netlists: { fpga: await net }, firmware: { pico: { name: prog, data: py } } });
  assert.equal(r.error, undefined);
  bf(r);
  r.sim.run(ms * 1e9);
  return { r, rep: systemReport(r) };
}

const nobody = a => `i2c: no peripheral acknowledged the address 0x${a.toString(16).padStart(2, '0')} (${a === 0x50 ? 2 : 1} time(s))`;
const scan = [...Array(112).keys()].map(k => k + 8);

test('#9095 a Pico 2\'s SPI(0) in MicroPython on its emulated firmware and the spi-avr example\'s FPGA: checked, its pins; 0x41 0x42 0x43 at 125 kHz, the answers 00 42 43', async () => {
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

test('#9095 a Pico 2\'s I2C(0) in MicroPython and the i2c-avr example\'s FPGA at 100 kHz: a scan, a write, a read, a memory read (a repeated START), EIO', async () => {
  const sys = i2cSys();
  assert.deepEqual(checkSystem(sys, { modules: I2C_PORTS, files: ['pico/main.py'] }), []);
  const py = ['from machine import I2C', 'i2c = I2C(0, freq=100000)', 'print(i2c.scan())', 'print(i2c.writeto(0x42, b"\\x07"))', 'print(i2c.readfrom(0x42, 2))', 'print(i2c.readfrom_mem(0x42, 3, 1))',
    'try:', '    i2c.writeto(0x50, b"x")', 'except OSError as e:', '    print("nack", e)', ''].join('\n');
  const { r, rep } = await run(sys, I2C_PORTS, netOf(I2C_SRC, 'i2c_leds'), py, 100, r => r.sim.nodes.get('fpga').setPin('sw', 0x5a));
  assert.equal(rep.terminals['pico.repl'], "[66]\r\n1\r\nb'ZZ'\r\nb'Z'\r\nnack [Errno 5] EIO\r\n>>> ");
  const [bus] = rep.i2c;
  // (the scan's 112 addresses, MicroPython's own bit-banged probe; then the I²C's: a write, a read of two (the last
  // NACKed), the memory read's write and its read after a repeated START, the address 0x50 no one acknowledged)
  assert.deepEqual([bus.hz, bus.transfers.length], [100000, 112 + 5]);
  assert.deepEqual(bus.transfers.slice(0, 112).map(x => [x.addr, x.ack]), scan.map(a => [a, a === 0x42]));
  assert.deepEqual(bus.transfers.slice(112).map(x => [x.read ? 'R' : 'W', x.addr, x.ack, x.data.map(d => [d.byte, d.ack])]), [['W', 0x42, true, [[7, true]]], ['R', 0x42, true, [[0x5a, true], [0x5a, false]]],
    ['W', 0x42, true, [[3, true]]], ['R', 0x42, true, [[0x5a, false]]], ['W', 0x50, false, []]]);
  assert.equal(r.sim.nodes.get('fpga').value('led'), 3);
  assert.deepEqual([rep.warnings, rep.errors], [scan.filter(a => a !== 0x42).map(nobody), []]);
});

test('#9095 a Pico 2\'s busio.SPI and busio.I2C in CircuitPython on its emulated firmware: the same bytes as MicroPython\'s; the cable\'s pull-ups found', async () => {
  const spi = ['import board, busio, digitalio', 'cs = digitalio.DigitalInOut(board.GP17)', 'cs.switch_to_output(value=True)', 'spi = busio.SPI(board.GP18, MOSI=board.GP19, MISO=board.GP16)', 'while not spi.try_lock():', '    pass',
    'spi.configure(baudrate=125000, phase=0, polarity=0)', 'b = bytearray(3)', 'cs.value = False', 'spi.write_readinto(b"ABC", b)', 'cs.value = True', 'spi.unlock()', 'print(list(b))', ''].join('\n');
  const s = await run(spiSys({ runtime: 'circuitpython' }), SPI_PORTS, netOf(SPI_SRC, 'spi_echo'), spi, 600);
  assert.deepEqual(s.rep.terminals['pico.repl'].split('\r\n').slice(0, 3), ['code.py output:', '[0, 66, 67]', '']);
  assert.deepEqual(s.rep.spi.map(x => [x.hz, x.mode, x.transfers.map(y => [y.mosi, y.miso])]), [[125000, 0, [[0x41, 0x00], [0x42, 0x42], [0x43, 0x43]]]]);
  assert.deepEqual([s.rep.warnings, s.rep.errors], [[], []]);
  const i2c = ['import board, busio', 'i2c = busio.I2C(board.GP5, board.GP4, frequency=100000)', 'while not i2c.try_lock():', '    pass', 'print(i2c.scan())', 'i2c.writeto(0x42, bytes([7]))', 'b = bytearray(2)', 'i2c.readfrom_into(0x42, b)', 'print(list(b))',
    'try:', '    i2c.writeto(0x50, b"x")', 'except OSError as e:', '    print("nack", e)', ''].join('\n');
  const r = await run(i2cSys({ runtime: 'circuitpython' }), I2C_PORTS, netOf(I2C_SRC, 'i2c_leds'), i2c, 600, r => r.sim.nodes.get('fpga').setPin('sw', 0x5a));
  assert.deepEqual(r.rep.terminals['pico.repl'].split('\r\n').slice(0, 5), ['code.py output:', '[66]', '[90, 90]', 'nack [Errno 19] No such device', '']);
  const [bus] = r.rep.i2c;
  assert.deepEqual(bus.transfers.slice(112).map(x => [x.read ? 'R' : 'W', x.addr, x.ack, x.data.map(d => [d.byte, d.ack])]), [['W', 0x42, true, [[7, true]]], ['R', 0x42, true, [[0x5a, true], [0x5a, false]]], ['W', 0x50, false, []]]);
  assert.equal(r.r.sim.nodes.get('fpga').value('led'), 7);
  assert.deepEqual([r.rep.warnings, r.rep.errors], [scan.filter(a => a !== 0x42).map(nobody), []]);
});

test('#9095 a Pico 2\'s SPI(1) in each mode as the System\'s decoder reads MOSI; 40 bytes at once, MicroPython\'s and CircuitPython\'s by DMA (phase 2b), whole', async () => {
  for (const mode of [0, 1, 2, 3]) {
    const py = ['from machine import SPI, Pin', 'ss = Pin(9, Pin.OUT, value=1)', `spi = SPI(1, baudrate=125000, polarity=${mode >> 1}, phase=${mode & 1})`, 'ss.value(0)', 'spi.write(b"\\xa5\\x3c\\x81")', 'ss.value(1)', ''].join('\n');
    const { rep } = await run(spiSys({ mode, bus: 'SPI1' }), SPI_PORTS, netOf(SPI_SRC, 'spi_echo'), py, 100);
    assert.deepEqual(rep.spi.map(s => [s.mode, s.hz, s.transfers.map(x => x.mosi)]), [[mode, 125000, [0xa5, 0x3c, 0x81]]], `mode ${mode}`);
    assert.deepEqual([rep.warnings, rep.errors], [[], []], `mode ${mode}`);
  }
  // (40 bytes at once: MicroPython's DMA, its TX and RX channels paced by SPI0's FIFOs; the FPGA's answers each the
  // last byte plus one)
  const py = ['from machine import SPI, Pin', 'ss = Pin(17, Pin.OUT, value=0)', 'spi = SPI(0, baudrate=125000)', 'spi.write(b"\\x11")', 'b = bytearray(40)', 'spi.write_readinto(bytes(range(40)), b)', 'print(list(b) == [0x12] + list(range(1, 40)))', ''].join('\n');
  const { rep } = await run(spiSys(), SPI_PORTS, netOf(SPI_SRC, 'spi_echo'), py, 100);
  assert.deepEqual(rep.spi.map(s => s.transfers.map(x => [x.mosi, x.miso])), [[[0x11, 0], ...[...Array(40).keys()].map(k => [k, k ? k : 0x12])]]);
  assert.equal(rep.terminals['pico.repl'], 'True\r\n>>> ');
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  // (CircuitPython's busio.SPI: its DMA too)
  const cp = ['import board, busio, digitalio', 'cs = digitalio.DigitalInOut(board.GP17)', 'cs.switch_to_output(value=False)', 'spi = busio.SPI(board.GP18, MOSI=board.GP19, MISO=board.GP16)', 'while not spi.try_lock():', '    pass',
    'spi.configure(baudrate=125000)', 'spi.write(b"\\x11")', 'b = bytearray(40)', 'spi.write_readinto(bytes(range(40)), b)', 'print(list(b) == [0x12] + list(range(1, 40)))', ''].join('\n');
  const c = await run(spiSys({ runtime: 'circuitpython' }), SPI_PORTS, netOf(SPI_SRC, 'spi_echo'), cp, 600);
  assert.deepEqual(c.rep.terminals['pico.repl'].split('\r\n').slice(0, 2), ['code.py output:', 'True']);
  assert.deepEqual(c.rep.spi.map(s => s.transfers.length), [41]);
  assert.deepEqual([c.rep.warnings, c.rep.errors], [[], []]);
});

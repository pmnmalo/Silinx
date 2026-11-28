// A PIC24 node's SPI and I²C links (#6074): the Explorer 16/32's PIC24, the master, as the Arduino is (#5214;
// test/system-spi.test.js, test/system-i2c.test.js), its program built by the tests' assembler (Fcy 2 MHz, the erased
// configuration words' FRC). SPI on mikroBUS A's pins (SPI1 mapped there through PPS: SCK RG6, SDO RG8, SDI RG7; SS
// RG9, the program's pin) with the spi-avr example's FPGA (examples/spi-avr/fpga/spi_echo.vhd: each byte on its LEDs,
// answered with the last one plus one); I²C on I2C1's pins (SCL RA14, SDA RA15) with the i2c-avr example's
// (examples/i2c-avr/fpga/i2c_leds.vhd: at 0x42, a byte written on its LEDs, a read answered with its switches). Each
// System checked (3.3 V at both ends: no warning), its plan's wires, its run: the bytes on the link as the decoders
// read them, the FPGA's LEDs, what the PIC24 read; no warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeSystem } from '../core/system-doc.js';
import { checkSystem } from '../core/system-check.js';
import { systemPlan } from '../core/system-build.js';
import { systemFromInputs, systemReport } from '../core/system-run.js';
import { designOf } from './compiled-diff.js';
import { netlistOf } from '../core/compiled-sim.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { hexOf } from './pic24-node-lib.mjs';
import { ROOT } from './examples-lib.mjs';
import { deviceWith } from './pic24-lib.mjs';
import { decodeSpi, decodeI2c } from '../core/system-decode.js';

const netlist = async (file, top) => netlistOf(designOf([{ path: `src/${top}.vhd`, lang: 'vhdl', role: 'design', text: fs.readFileSync(path.join(ROOT, file), 'utf8') }], top), { run: yosysNode });
const ports = (list) => list.map(([name, dir, width]) => ({ name, dir, width }));
// the PIC24's W registers (its engine's CPU, behind the node contract)
const picW = (r, n) => r.sim.nodes.get('pic').node.engine.pic.cpu.W(n);
const check = (s, files) => checkSystem(s, { modules: PORTS, files }).map((d) => `${d.severity}: ${d.message}`);
const PORTS = {
  spi_echo: ports([['clk', 'in', 1], ['sck', 'in', 1], ['mosi', 'in', 1], ['ss', 'in', 1], ['miso', 'out', 1], ['led', 'out', 8]]),
  i2c_leds: ports([['clk', 'in', 1], ['scl', 'in', 1], ['sda', 'inout', 1], ['sw', 'in', 8], ['led', 'out', 8]]),
};

// SPI1 a master at 125 kHz (Fpb 2 MHz / (2 · 8)), mode 0 (CKE), on mikroBUS A's pins; SS low, 0x41 0x42 0x43 each
// sent and its answer read (SPIRBF) into W8-W10, SS high
const send = (b, w) => [`mov #${b}, w0`, 'mov w0, 0x0400', `s${b}: btss 0x03fc, #0`, `bra s${b}`, `mov 0x0400, w${w}`];
const SPI_PROG = [
  'clr 0x06e2', 'bset 0x06de, #9', 'bclr 0x06da, #9',                    // ANSG: RG6-RG9 digital; SS (RG9) high, an output
  'mov #0x0700, w0', 'mov w0, 0x07e6', 'mov #0x0800, w0', 'mov w0, 0x07e8', // SDO1 on RP19 (RG8), SCK1OUT on RP21 (RG6)
  'mov #0x3f1a, w0', 'mov w0, 0x07b8',                                    // SDI1 on RP26 (RG7)
  'mov #7, w0', 'mov w0, 0x0404', 'mov #0x8120, w0', 'mov w0, 0x03f4',    // SPI1BRGL 7; SPIEN, CKE, MSTEN
  'bclr 0x06de, #9', ...send(0x41, 8), ...send(0x42, 9), ...send(0x43, 10), 'bset 0x06de, #9',
  'end: bra end',
];
const spiSystem = () => normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [
  { id: 'fpga', kind: 'fpga', module: 'spi_echo', board: 'basys2', variant: '250', pins: { clk: 'B8', sck: 'B2', mosi: 'A3', miso: 'J3', ss: 'B5' }, interfaces: [{ name: 'bus', kind: 'spi', sck: 'sck', mosi: 'mosi', miso: 'miso', ss: 'ss' }] },
  { id: 'pic', kind: 'mcu', board: 'explorer-1632', firmware: 'pic/spi.hex', interfaces: [{ name: 'mikroBUS_A', kind: 'spi' }] },
], links: [{ id: 'spi', kind: 'spi', a: 'pic.mikroBUS_A', b: 'fpga.bus' }] });

test('#6074 a PIC24\'s SPI link: mikroBUS A\'s pins, checked with no warning; its 0x41 0x42 0x43 at 125 kHz, the FPGA\'s answers 00 42 43, its LEDs the last', async () => {
  const sys = spiSystem();
  assert.deepEqual(check(sys, ['pic/spi.hex']), []);
  const plan = systemPlan(sys, { ports: PORTS });
  assert.deepEqual(plan.wires.map((w) => [w.name, w.from, w.to, w.line, w.hz]), [
    ['spi_sck', 'pic.RG6', 'fpga.sck', 'sck', 125000], ['spi_mosi', 'pic.RG8', 'fpga.mosi', 'mosi', 125000],
    ['spi_ss', 'pic.RG9', 'fpga.ss', 'ss', 125000], ['spi_miso', 'fpga.miso', 'pic.RG7', 'miso', 125000]]);
  const r = systemFromInputs(sys, { plan, netlists: { fpga: await netlist('examples/spi-avr/fpga/spi_echo.vhd', 'spi_echo') }, firmware: { pic: { name: 'pic/spi.hex', data: hexOf(SPI_PROG) } } });
  assert.equal(r.error, undefined);
  r.sim.run(2e9);
  const rep = systemReport(r);
  assert.deepEqual(rep.spi.map((s) => [s.link, s.from, s.to, s.hz, s.mode, s.transfers.map((x) => [x.mosi, x.miso])]), [['spi', 'pic', 'fpga', 125000, 0, [[0x41, 0x00], [0x42, 0x42], [0x43, 0x43]]]]);
  assert.equal(r.sim.nodes.get('fpga').value('led'), 0x43);
  assert.deepEqual([picW(r, 8), picW(r, 9), picW(r, 10)], [0x00, 0x42, 0x43], 'what the PIC24 read');
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
});

// I2C1 a master at 100 kHz (Fcy 2 MHz / (18 + 2)): 0x07 written to 0x42, then a byte read from it (NACKed) into W8
let n = 0;
const wait = (reg, bit) => { const l = `wait${n++}`; return [`${l}: btsc ${reg}, #${bit}`, `bra ${l}`]; };
const ev = (bit) => [`bset 0x049a, #${bit}`, ...wait('0x049a', bit)];
const tx = (b) => [`mov #${b}, w0`, 'mov w0, 0x0496', ...wait('0x049e', 14)];
const I2C_PROG = [
  'mov #18, w0', 'mov w0, 0x0498', 'mov #0x8000, w0', 'mov w0, 0x049a',  // I2C1BRG 18; I2CEN
  ...ev(0), ...tx(0x84), ...tx(0x07), ...ev(2),                            // START, 0x42 W, 0x07, STOP
  ...ev(0), ...tx(0x85), ...ev(3), 'mov 0x0494, w8',                      // START, 0x42 R, RCEN: the byte to W8
  'bset 0x049a, #5', ...ev(4), ...ev(2),                                  // ACKDT 1: NACK; STOP
  'end: bra end',
];
const i2cSystem = () => normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [
  { id: 'fpga', kind: 'fpga', module: 'i2c_leds', board: 'basys2', variant: '250', pins: { clk: 'B8', scl: 'B2', sda: 'A3' }, interfaces: [{ name: 'bus', kind: 'i2c', scl: 'scl', sda: 'sda' }] },
  { id: 'pic', kind: 'mcu', board: 'explorer-1632', firmware: 'pic/i2c.hex', interfaces: [{ name: 'I2C1', kind: 'i2c' }] },
], links: [{ id: 'i2c', kind: 'i2c', a: 'pic.I2C1', b: 'fpga.bus' }] });

test('#6074 a PIC24\'s I²C link: I2C1\'s pins, checked with no warning; 0x07 written at 100 kHz, the switches (0x5A) read back; three wires pulled up, the LEDs 0x07', async () => {
  const sys = i2cSystem();
  assert.deepEqual(check(sys, ['pic/i2c.hex']), []);
  const plan = systemPlan(sys, { ports: PORTS });
  assert.deepEqual(plan.wires.map((w) => [w.name, w.from, w.to, w.line, w.hz]), [
    ['i2c_scl', 'pic.RA14', 'fpga.scl', 'scl', 100000], ['i2c_sda', 'pic.RA15', 'fpga.sda', 'sda', 100000], ['i2c_sda_back', 'fpga.sda', 'pic.RA15', 'sda_back', 100000]]);
  const r = systemFromInputs(sys, { plan, netlists: { fpga: await netlist('examples/i2c-avr/fpga/i2c_leds.vhd', 'i2c_leds') }, firmware: { pic: { name: 'pic/i2c.hex', data: hexOf(I2C_PROG) } } });
  assert.equal(r.error, undefined);
  r.sim.nodes.get('fpga').setPin('sw', 0x5a);
  r.sim.run(2e9);
  const rep = systemReport(r);
  assert.deepEqual(rep.i2c.map((s) => [s.link, s.from, s.to, s.hz, s.transfers.map((x) => [x.read ? 'R' : 'W', x.addr, x.ack, x.data.map((d) => [d.byte, d.ack])])]),
    [['i2c', 'pic', 'fpga', 100000, [['W', 0x42, true, [[0x07, true]]], ['R', 0x42, true, [[0x5a, false]]]]]]);
  assert.equal(r.sim.nodes.get('fpga').value('led'), 0x07);
  assert.equal(picW(r, 8), 0x5a, 'what the PIC24 read');
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
});

test('#6074 a PIC24\'s SPI or I²C interface: its board\'s buses (mikroBUS_A, mikroBUS_B, I2C1), the editor\'s and edit_system\'s default the first; described', async () => {
  const { addInterface, describeSystem } = await import('../core/system-edit.js');
  const s0 = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'pic', kind: 'mcu', board: 'explorer-1632', interfaces: [] }], links: [] });
  let r = addInterface(s0, 'pic', { kind: 'spi' });
  assert.deepEqual([r.id, r.system.nodes[0].interfaces], ['pic.mikroBUS_A', [{ name: 'mikroBUS_A', kind: 'spi', hz: 125000, mode: 0 }]]);
  r = addInterface(r.system, 'pic', { kind: 'spi' });
  assert.equal(r.id, 'pic.mikroBUS_B');
  r = addInterface(r.system, 'pic', { kind: 'i2c' });
  assert.equal(r.id, 'pic.I2C1');
  assert.deepEqual(addInterface(r.system, 'pic', { kind: 'spi', name: 'SPI1' }), { error: 'pic: a microcontroller\'s SPI bus is its board\'s (mikroBUS_A, mikroBUS_B)' });
  assert.deepEqual(describeSystem(r.system).filter((l) => /SPI|I²C/.test(l)), [
    '  mikroBUS_A: SPI 125000 Hz mode 0, SCK RG6, MOSI RG8, MISO RG7, SS RG9',
    '  mikroBUS_B: SPI 125000 Hz mode 0, SCK RB0, MOSI RF8, MISO RD2, SS RB2',
    '  I2C1: I²C 100000 Hz, SCL RA14, SDA RA15']);
});

// the PIC24's SPI and I²C waveforms alone (#6074, silinx-pic24's spi.js, i2c.js): a device of the tests' (pic24-lib.mjs)
// at Fcy 16 MHz, its pins' levels read by the System's decoders (here, not in a pic24-* test: those are the package's
// alone, the release workflow's)
const FWDT_OFF = { FWDT: 0xffff9f };
const SPI1 = { CON1L: 0x03f4, STATL: 0x03fc, BUFL: 0x0400, BRGL: 0x0404 };
const I2C1 = { RCV: 0x0494, TRN: 0x0496, BRG: 0x0498, CON1: 0x049a, STAT: 0x049e };
const dev16 = (lines = ['bra $'], opts = {}) => deviceWith(lines, { config: FWDT_OFF, fcy: 16e6, ...opts });

// a pin's levels as they change, from now: [t0, level, t, level, …] (the decoders' form, core/system-decode.js)
const trace = (dev, pin) => {
  const out = [dev.mcu.time, dev.ports.level(pin) === 0 ? 0 : 1];
  dev.ports.onLevel((p, lv) => { if (p === pin && (lv === 0 ? 0 : 1) !== out.at(-1)) out.push(dev.mcu.time, lv === 0 ? 0 : 1); });
  return out;
};
// SDO1 on RP19 (RG8), SCK1OUT on RP21 (RG6), SDI1 on RP26 (RG7): mikroBUS A's pins
const PPS_SPI1 = (cpu) => { cpu.wr(0x07e6, 0x0700, 0); cpu.wr(0x07e8, 0x0800, 0); cpu.wr(0x07b8, 0x3f1a, 0); };

test('#6074 SPI1\'s waveforms on its PPS pins: SCK\'s 8 cycles, SDO\'s bits MSB first, SDI read at each sampling edge (a peripheral\'s 0x3C), in modes 0 and 3; SCK at its rest level', async () => {
  for (const [mode, con] of [[0, 0x8120], [3, 0x8060]]) {
    const { dev, mcu, cpu } = await dev16();
    PPS_SPI1(cpu);
    cpu.wr(SPI1.BRGL, 7, 0);                                  // 1 MHz: a half cycle 500 ns
    cpu.wr(SPI1.CON1L, con, 0);                               // SPIEN, MSTEN; mode 0: CKE; mode 3: CKP
    assert.deepEqual([dev.ports.driven('RG6'), dev.ports.driven('RG8')], [mode >> 1, 0], `mode ${mode}: SCK at rest, SDO low`);
    const sck = trace(dev, 'RG6'), mosi = trace(dev, 'RG8'), t0 = mcu.time, half = 500e3;
    // the peripheral: 0x3C's bits on SDI, each set as its mode does (mode 0: half a cycle before the leading edge; 3:
    // just after it)
    for (let i = 0; i < 8; i++) mcu.schedule(t0 + 2 * i * half + (mode ? half + 63e3 : 0), () => dev.ports.setInput('RG7', (0x3c >> (7 - i)) & 1));
    const miso = trace(dev, 'RG7');
    cpu.wr(SPI1.BUFL, 0xa5, 0);
    mcu.runTo(t0 + 20e6);
    assert.equal(cpu.rd(SPI1.BUFL, 0), 0x3c, `mode ${mode}: the word SDI gave`);
    assert.deepEqual(decodeSpi({ sck, mosi, miso }, { mode }).transfers.map((x) => [x.mosi, x.miso]), [[0xa5, 0x3c]], `mode ${mode}`);
    // SCK's edges every half cycle from t0, back at rest after the word
    assert.deepEqual(sck.filter((_, k) => k % 2 === 0).slice(1).map((t) => (t - t0) / half), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], `mode ${mode}`);
    assert.equal(sck.at(-1), mode >> 1);
    assert.deepEqual(cpu.log, []);
  }
});

test('#6074 SPI1 with no pin for SDI reads ones; disabled, it leaves SCK and SDO to their latches', async () => {
  const { dev, mcu, cpu } = await dev16();
  cpu.wr(0x07e6, 0x0700, 0); cpu.wr(0x07e8, 0x0800, 0);
  cpu.wr(SPI1.BRGL, 7, 0); cpu.wr(SPI1.CON1L, 0x8120, 0);
  cpu.wr(SPI1.BUFL, 0x12, 0); mcu.runTo(mcu.time + 10e6);
  assert.equal(cpu.rd(SPI1.BUFL, 0), 0xff);
  cpu.wr(SPI1.CON1L, 0, 0);
  assert.deepEqual([dev.ports.driven('RG6'), dev.ports.driven('RG8')], [null, null], 'inputs again (TRISG)');
});

// an I²C peripheral at `addr` on RA14 (SCL) and RA15 (SDA), as a link's would be: it hears the bus's levels (the
// master's and its own, wired-AND), pulls SDA low to acknowledge its address and each byte written, and gives
// `reply`'s bits on a read; the bytes it was given
function peripheral(dev, addr, reply) {
  const got = [];
  let state = 'idle', bits = [], out = [], isAddr = false, reading = false, scl = 1, sda = 1;
  const drive = (v) => dev.ports.setInput('RA15', v);
  dev.ports.onLevel((pin, lv) => {
    const l = lv === 0 ? 0 : 1;
    if (pin === 'RA15' && l !== sda) {
      sda = l;
      // (SDA changing while SCL is high: a START, a STOP)
      if (scl) { if (l === 0) { state = 'rx'; bits = []; isAddr = true; } else state = 'idle'; }
      return;
    }
    if (pin !== 'RA14' || l === scl) return;
    scl = l;
    if (l === 1) { if (state === 'rx') bits.push(dev.ports.level('RA15') === 0 ? 0 : 1); return; }
    // SCL falling: SDA's next bit
    if (state === 'rx' && bits.length === 8) {
      const b = bits.reduce((x, v) => x * 2 + v, 0);
      if (isAddr && b >> 1 !== addr) { state = 'idle'; return; }
      got.push(b);
      if (isAddr) reading = (b & 1) === 1;
      isAddr = false;
      drive(0);
      state = 'ack';
    } else if (state === 'ack') {
      drive(null);
      bits = [];
      if (reading) { out = Array.from({ length: 8 }, (_, i) => (reply >> (7 - i)) & 1); drive(out.shift() ? null : 0); state = 'tx'; } else state = 'rx';
    } else if (state === 'tx') {
      if (out.length) drive(out.shift() ? null : 0); else { drive(null); state = 'mack'; }
    } else if (state === 'mack') state = 'idle';
  });
  return got;
}

test('#6074 I2C1\'s waveforms on RA14 and RA15, open drain: start, address, byte, stop; a link\'s peripheral acknowledging on SDA and answering a read (0xC3); an address no one answers NACKed', async () => {
  const { dev, cpu } = await dev16();
  const got = peripheral(dev, 0x42, 0xc3);
  cpu.wr(I2C1.BRG, 158, 0);                 // 100 kHz
  cpu.wr(I2C1.CON1, 0x8000, 0);
  assert.deepEqual([dev.ports.driven('RA14'), dev.ports.driven('RA15'), dev.ports.level('RA14')], [null, null, null], 'released, the module\'s (no pull-up here)');
  const scl = trace(dev, 'RA14'), sda = trace(dev, 'RA15');
  const ev = (bit) => { cpu.wr(I2C1.CON1, cpu.rd(I2C1.CON1, 0) | bit, 0); while (cpu.rd(I2C1.CON1, 0) & bit) cpu.step(); };
  const send = (b) => { cpu.wr(I2C1.TRN, b, 0); while (cpu.rd(I2C1.STAT, 0) & 0x4000) cpu.step(); return cpu.rd(I2C1.STAT, 0) & 0x8000 ? 'nack' : 'ack'; };
  ev(0x01);
  assert.deepEqual([send(0x84), send(0x5a)], ['ack', 'ack']);
  ev(0x04);
  ev(0x01);
  assert.equal(send(0x85), 'ack');
  ev(0x08);
  const rcv = cpu.rd(I2C1.RCV, 0);
  cpu.wr(I2C1.CON1, 0x8020, 0); ev(0x10);   // ACKDT 1: NACK
  ev(0x04);
  ev(0x01);
  assert.equal(send(0x90), 'nack', 'no one at 0x48');
  ev(0x04);
  assert.deepEqual([rcv, got], [0xc3, [0x84, 0x5a, 0x85]]);
  const bus = decodeI2c({ scl, sda });
  assert.deepEqual(bus.transfers.map((x) => [x.addr, x.read, x.ack, x.data.map((d) => [d.byte, d.ack])]),
    [[0x42, false, true, [[0x5a, true]]], [0x42, true, true, [[0xc3, false]]], [0x48, false, false, []]]);
  assert.equal(Math.round(bus.hz / 1000), 100);
  assert.deepEqual(cpu.log, []);
  cpu.wr(I2C1.CON1, 0, 0);
  assert.deepEqual([dev.ports.driven('RA14'), dev.ports.driven('RA15')], [null, null], 'the latches\' again (inputs)');
});

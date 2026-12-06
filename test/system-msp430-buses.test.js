// The MSP430 LaunchPads' SPI and I²C links (#7360), as the PIC24's are (#6074, test/system-pic24-buses.test.js): the
// LaunchPad the master, its program C built by TI's msp430-elf-gcc in WebAssembly (MCLK and SMCLK 8 MHz), on its
// BoosterPack's pins (core/system-doc.js MCU_BOARDS: the G2ET's USCI_B0, the FR2433's eUSCI_A1 for SPI and eUSCI_B0 for
// I²C). SPI with the spi-avr example's FPGA (examples/spi-avr/fpga/spi_echo.vhd: each byte on its LEDs, answered with the
// last one plus one) at 125 kHz, mode 0 (UCCKPH 1); I²C with the i2c-avr example's (examples/i2c-avr/fpga/i2c_leds.vhd: at
// 0x42, a byte written on its LEDs, a read answered with its switches) at 100 kHz. Each System checked (3.3 V at both
// ends: no warning), its plan's wires, its run: the bytes on the link as the decoders read them, the FPGA's LEDs, what
// the MSP430 read (its RAM at 0x0300 on the G2553, 0x2300 on the FR2433); no warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeSystem } from '../core/system-doc.js';
import { checkSystem } from '../core/system-check.js';
import { systemPlan } from '../core/system-build.js';
import { systemFromInputs, systemReport } from '../core/system-run.js';
import { designOf } from './compiled-diff.js';
import { netlistOf } from '../core/compiled-sim.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { ROOT } from './examples-lib.mjs';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';

process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
const { serverMsp430Gcc } = await import('../server/msp430-gcc.js');
const gcc = await serverMsp430Gcc();

const netlist = async (file, top) => netlistOf(designOf([{ path: `src/${top}.vhd`, lang: 'vhdl', role: 'design', text: fs.readFileSync(path.join(ROOT, file), 'utf8') }], top), { run: yosysNode });
const ports = (list) => list.map(([name, dir, width]) => ({ name, dir, width }));
const PORTS = {
  spi_echo: ports([['clk', 'in', 1], ['sck', 'in', 1], ['mosi', 'in', 1], ['ss', 'in', 1], ['miso', 'out', 1], ['led', 'out', 8]]),
  i2c_leds: ports([['clk', 'in', 1], ['scl', 'in', 1], ['sda', 'inout', 1], ['sw', 'in', 8], ['led', 'out', 8]]),
};
const check = (s, files) => checkSystem(s, { modules: PORTS, files }).map((d) => `${d.severity}: ${d.message}`);
let nets;
const netlists = async () => (nets ??= {
  spi_echo: await netlist('examples/spi-avr/fpga/spi_echo.vhd', 'spi_echo'),
  i2c_leds: await netlist('examples/i2c-avr/fpga/i2c_leds.vhd', 'i2c_leds'),
});

// each LaunchPad: its device, its clock at 8 MHz, its RAM's byte the tests read, its buses' registers and pins
const BOARDS = {
  'msp-exp430g2et': {
    device: 'msp430g2553', got: 0x0300, spi: 'UCB0', i2c: 'UCB0',
    clock: 'WDTCTL = WDTPW | WDTHOLD; BCSCTL1 = CALBC1_8MHZ; DCOCTL = CALDCO_8MHZ;',
    ss: ['P2OUT', 'P2DIR', 'BIT5'],
    spiInit: 'UCB0CTL1 = UCSWRST | UCSSEL_2; UCB0CTL0 = UCCKPH | UCMSB | UCMST | UCSYNC; UCB0BR0 = 64; UCB0BR1 = 0; P1SEL |= BIT5 | BIT6 | BIT7; P1SEL2 |= BIT5 | BIT6 | BIT7; UCB0CTL1 &= ~UCSWRST;',
    xfer: 'UCB0TXBUF = b; while (!(IFG2 & UCB0RXIFG)) { } return UCB0RXBUF;',
    i2cInit: 'UCB0CTL1 = UCSWRST | UCSSEL_2; UCB0CTL0 = UCMST | UCMODE_3 | UCSYNC; UCB0BR0 = 80; UCB0BR1 = 0; UCB0I2CSA = 0x42; P1SEL |= BIT6 | BIT7; P1SEL2 |= BIT6 | BIT7; UCB0CTL1 &= ~UCSWRST;',
    regs: ['UCB0CTL1', 'IFG2 & UCB0TXIFG', 'IFG2 & UCB0RXIFG', 'UCB0TXBUF', 'UCB0RXBUF'],
  },
  'msp-exp430fr2433': {
    device: 'msp430fr2433', got: 0x2300, spi: 'UCA1', i2c: 'UCB0',
    clock: 'WDTCTL = WDTPW | WDTHOLD; CSCTL3 = SELREF__REFOCLK; CSCTL1 = DCORSEL_3; CSCTL2 = FLLD_0 | 243; PM5CTL0 &= ~LOCKLPM5;',
    ss: ['P3OUT', 'P3DIR', 'BIT1'],
    spiInit: 'UCA1CTLW0 = UCSWRST | UCSSEL__SMCLK | UCCKPH | UCMSB | UCMST | UCSYNC; UCA1BRW = 64; P2SEL0 |= BIT4 | BIT5 | BIT6; UCA1CTLW0 &= ~UCSWRST;',
    xfer: 'UCA1TXBUF = b; while (!(UCA1IFG & UCRXIFG)) { } return UCA1RXBUF;',
    i2cInit: 'UCB0CTLW0 = UCSWRST | UCSSEL__SMCLK | UCMST | UCMODE_3 | UCSYNC; UCB0BRW = 80; UCB0I2CSA = 0x42; P1SEL0 |= BIT2 | BIT3; UCB0CTLW0 &= ~UCSWRST;',
    regs: ['UCB0CTLW0', 'UCB0IFG & UCTXIFG0', 'UCB0IFG & UCRXIFG0', 'UCB0TXBUF', 'UCB0RXBUF'],
  },
};

// SPI: SS low, 0x41 0x42 0x43 each sent and its answer kept, SS high
const spiC = (b) => `#include <msp430.h>
#define GOT ((volatile unsigned char *) 0x${b.got.toString(16)})
static unsigned char xfer(unsigned char b) { ${b.xfer} }
int main(void) {
  ${b.clock}
  ${b.ss[0]} |= ${b.ss[2]}; ${b.ss[1]} |= ${b.ss[2]};
  ${b.spiInit}
  ${b.ss[0]} &= ~${b.ss[2]};
  GOT[0] = xfer(0x41); GOT[1] = xfer(0x42); GOT[2] = xfer(0x43);
  ${b.ss[0]} |= ${b.ss[2]};
  for (;;) { }
}
`;
// I²C: 0x07 written to 0x42 (UCTXSTP once it is in the shift register), then a byte read from it (UCTXSTP as soon as its
// address is acknowledged: the byte NACKed, then the STOP)
const i2cC = (b) => {
  const [ctl, tx, rx, txbuf, rxbuf] = b.regs;
  return `#include <msp430.h>
#define GOT ((volatile unsigned char *) 0x${b.got.toString(16)})
int main(void) {
  ${b.clock}
  ${b.i2cInit}
  ${ctl} |= UCTR | UCTXSTT;
  while (!(${tx})) { }
  ${txbuf} = 0x07;
  while (!(${tx})) { }
  ${ctl} |= UCTXSTP;
  while (${ctl} & UCTXSTP) { }
  ${ctl} &= ~UCTR;
  ${ctl} |= UCTXSTT;
  while (${ctl} & UCTXSTT) { }
  ${ctl} |= UCTXSTP;
  while (!(${rx})) { }
  GOT[0] = ${rxbuf};
  for (;;) { }
}
`;
};
async function hex(c, device) {
  const r = await gcc.build({ files: { 'main.c': c }, device });
  assert.equal(r.ok, true, r.log);
  assert.equal(r.log.trim().split('\n').length, 1, `no warning: ${r.log}`);
  return { name: 'lp/lp.hex', data: r.hex };
}
// the MSP430's RAM (its engine behind the node contract)
const ram = (r, a) => r.sim.nodes.get('lp').node.engine.node.cpu.bus.read8(a);

for (const [board, b] of Object.entries(BOARDS)) {
  test(`#7360 the ${board}'s SPI link (${b.spi}): its pins, checked with no warning; 0x41 0x42 0x43 at 125 kHz, the FPGA's answers 00 42 43, its LEDs the last`, async () => {
    const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [
      { id: 'fpga', kind: 'fpga', module: 'spi_echo', board: 'basys2', variant: '250', pins: { clk: 'B8', sck: 'B2', mosi: 'A3', miso: 'J3', ss: 'B5' }, interfaces: [{ name: 'bus', kind: 'spi', sck: 'sck', mosi: 'mosi', miso: 'miso', ss: 'ss' }] },
      { id: 'lp', kind: 'mcu', board, firmware: 'lp/lp.hex', interfaces: [{ name: b.spi, kind: 'spi' }] },
    ], links: [{ id: 'spi', kind: 'spi', a: `lp.${b.spi}`, b: 'fpga.bus' }] });
    assert.deepEqual(check(sys, ['lp/lp.hex']), []);
    const plan = systemPlan(sys, { ports: PORTS });
    const pins = b.spi === 'UCB0' ? ['P1_5', 'P1_7', 'P2_5', 'P1_6'] : ['P2_4', 'P2_6', 'P3_1', 'P2_5'];
    assert.deepEqual(plan.wires.map((w) => [w.name, w.from, w.to]), [
      ['spi_sck', `lp.${pins[0]}`, 'fpga.sck'], ['spi_mosi', `lp.${pins[1]}`, 'fpga.mosi'], ['spi_ss', `lp.${pins[2]}`, 'fpga.ss'], ['spi_miso', 'fpga.miso', `lp.${pins[3]}`]]);
    const r = systemFromInputs(sys, { plan, netlists: { fpga: (await netlists()).spi_echo }, firmware: { lp: await hex(spiC(b), b.device) } });
    assert.equal(r.error, undefined);
    r.sim.run(1e9);
    const rep = systemReport(r);
    assert.deepEqual(rep.spi.map((s) => [s.link, s.from, s.to, s.mode, s.transfers.map((x) => [x.mosi, x.miso])]), [['spi', 'lp', 'fpga', 0, [[0x41, 0x00], [0x42, 0x42], [0x43, 0x43]]]]);
    assert.ok(Math.abs(rep.spi[0].hz - 125000) < 200, `${rep.spi[0].hz} Hz`);
    assert.equal(r.sim.nodes.get('fpga').value('led'), 0x43);
    assert.deepEqual([ram(r, b.got), ram(r, b.got + 1), ram(r, b.got + 2)], [0x00, 0x42, 0x43], 'what the MSP430 read');
    assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  });

  test(`#7360 the ${board}'s I²C link (${b.i2c}): its pins, checked with no warning; 0x07 written at 100 kHz, the switches (0x5A) read back; the LEDs 0x07`, async () => {
    const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [
      { id: 'fpga', kind: 'fpga', module: 'i2c_leds', board: 'basys2', variant: '250', pins: { clk: 'B8', scl: 'B2', sda: 'A3' }, interfaces: [{ name: 'bus', kind: 'i2c', scl: 'scl', sda: 'sda' }] },
      { id: 'lp', kind: 'mcu', board, firmware: 'lp/lp.hex', interfaces: [{ name: b.i2c, kind: 'i2c' }] },
    ], links: [{ id: 'i2c', kind: 'i2c', a: `lp.${b.i2c}`, b: 'fpga.bus' }] });
    assert.deepEqual(check(sys, ['lp/lp.hex']), []);
    const plan = systemPlan(sys, { ports: PORTS });
    const [scl, sda] = board === 'msp-exp430g2et' ? ['P1_6', 'P1_7'] : ['P1_3', 'P1_2'];
    assert.deepEqual(plan.wires.map((w) => [w.name, w.from, w.to]), [['i2c_scl', `lp.${scl}`, 'fpga.scl'], ['i2c_sda', `lp.${sda}`, 'fpga.sda'], ['i2c_sda_back', 'fpga.sda', `lp.${sda}`]]);
    const r = systemFromInputs(sys, { plan, netlists: { fpga: (await netlists()).i2c_leds }, firmware: { lp: await hex(i2cC(b), b.device) } });
    assert.equal(r.error, undefined);
    r.sim.nodes.get('fpga').setPin('sw', 0x5a);
    r.sim.run(1e9);
    const rep = systemReport(r);
    assert.deepEqual(rep.i2c.map((s) => [s.link, s.from, s.to, s.transfers.map((x) => [x.read ? 'R' : 'W', x.addr, x.ack, x.data.map((d) => [d.byte, d.ack])])]),
      [['i2c', 'lp', 'fpga', [['W', 0x42, true, [[0x07, true]]], ['R', 0x42, true, [[0x5a, false]]]]]]);
    assert.ok(Math.abs(rep.i2c[0].hz - 100000) < 200, `${rep.i2c[0].hz} Hz`);
    assert.equal(r.sim.nodes.get('fpga').value('led'), 0x07);
    assert.equal(ram(r, b.got), 0x5a, 'what the MSP430 read');
    assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  });
}

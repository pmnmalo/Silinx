// silinx-pic24/dspic - the dsPIC33EP512MU810 assembled (#5506): the dsPIC33's core with its memory map (mu810-map.js) and the PIC24's
// peripherals (gpio.js, pps.js, timers.js, uart.js, extint.js, wdt.js) on this chip's registers and pins, the 100-pin TQFP's. The tables
// are DS70616G's: 4-25, 4-36 to 4-41 and 4-46 to 4-66, 11-2 and 11-3. A peripheral not emulated is memory, said when the program turns it on.

import { DspCPU } from './cpu.js';
import { MU810 } from './mu810-map.js';
import { readMu810Config, SOSC_HZ } from './config.js';
import { DspOscillator } from './osc.js';
import { createAdcs } from './adc.js';
import { createDspSpis } from './spi.js';
import { DspPmp } from './pmp.js';
import { NOT_EMULATED } from './mu810-rest.js';
import { parseHex } from '../hex.js';
import { Pic24Mcu } from '../mcu.js';
import { Watchdog } from '../wdt.js';
import { Ports } from '../gpio.js';
import { Pps } from '../pps.js';
import { Timers } from '../timers.js';
import { createUarts } from '../uart.js';
import { createIcOc } from '../icoc.js';
import { createI2cs } from '../i2c.js';
import { ExternalInterrupts } from '../extint.js';

const CONFIG_START = 0xf80004, CONFIG_END = 0xf80012;
const MCU = { cpu: (program, opts) => new DspCPU(program, { ...opts, chip: MU810 }), readConfig: readMu810Config, rcon: 0x0740, rconMask: 0xcbff };

// the watchdog on the LPRC (its periods in the data sheet are of 32 kHz: 1 ms to 131 s), FWDTEN 0 the software's, its window the last quarter
const WDT = { lprcHz: 32e3, periods: (f) => (f & 0x10 ? 128 : 32) * (1 << (f & 15)), mode: (f) => (f & 0x80 ? 3 : 2), closed: (f) => (f & 0x40 ? 0 : 0.75) };

// the change notification: a CNENx bit is a pin's, either edge requests the one interrupt; no flag of a pin's
const CN_IRQ = 19;
const CHANGE = {
  register(ports, p, at, pins) { ports.mcu.register(at('CNEN'), { reset: 0, mask: pins }); },
  on: () => true,
  edge(ports, p, m) { if (ports.reg(p, 'CNEN') & m) ports.mcu.cpu.raise(CN_IRQ); },
};

const PINS = { A: 0xc6ff, B: 0xffff, C: 0xf01e, D: 0xffff, E: 0x03ff, F: 0x313f, G: 0xf3cf };
// (RG2 and RG3, the USB's pins, are inputs only: no TRIS, LAT nor pull)
const OUT = { ...PINS, G: 0xf3c3 };
const PORTS = {
  name: 'dsPIC33EP512MU810', base: 0x0e00, stride: 0x10, pins: PINS, tris: OUT, pull: OUT,
  odc: { A: 0xc03f, B: 0, C: 0, D: 0xff3f, E: 0, F: 0x313f, G: 0xf003 },
  off: { TRIS: 0, PORT: 2, LAT: 4, ODC: 6, CNEN: 8, IOCPU: 0xa, IOCPD: 0xc, ANS: 0xe },
  analog: { A: 0x06c0, B: 0xffff, C: 0x601e, D: 0x00c0, E: 0x03ff, F: null, G: 0x03c0 },
  jtag: { RA0: 'TMS', RA1: 'TCK', RA4: 'TDI', RA5: 'TDO' }, change: CHANGE,
};

// RPn and RPIn: 16 for RA0, 32 for RB0… 112 for RG0, but the pins with none; RP and RPI number alike
const NO_RP = ['RA9', 'RA10', 'RC15', 'RG2', 'RG3'];
const RP = {};
for (const [k, p] of [...'ABCDEFG'].entries()) for (let b = 0; b < 16; b++) if ((PINS[p] >> b) & 1 && !NO_RP.includes(`R${p}${b}`)) RP[16 * (k + 1) + b] = `R${p}${b}`;
const two = (n, lo, hi) => ({ [lo]: [n, 0], [hi]: [n, 1] });
const INPUTS = {
  INT1: [0, 1], ...two(1, 'INT2', 'INT3'), INT4: [2, 0], ...two(3, 'T2CK', 'T3CK'), ...two(4, 'T4CK', 'T5CK'), ...two(5, 'T6CK', 'T7CK'), ...two(6, 'T8CK', 'T9CK'),
  ...two(7, 'IC1', 'IC2'), ...two(8, 'IC3', 'IC4'), ...two(9, 'IC5', 'IC6'), ...two(10, 'IC7', 'IC8'), ...two(11, 'OCFA', 'OCFB'),
  ...two(18, 'U1RX', 'U1CTS'), ...two(19, 'U2RX', 'U2CTS'), ...two(20, 'SDI1', 'SCK1IN'), SS1IN: [21, 0], SS2IN: [23, 0],
  ...two(27, 'U3RX', 'U3CTS'), ...two(28, 'U4RX', 'U4CTS'), ...two(29, 'SDI3', 'SCK3IN'), SS3IN: [30, 0], ...two(31, 'SDI4', 'SCK4IN'), SS4IN: [32, 0],
  ...two(33, 'IC9', 'IC10'), ...two(34, 'IC11', 'IC12'), ...two(35, 'IC13', 'IC14'), ...two(36, 'IC15', 'IC16'), OCFC: [37, 0],
};
const OUTPUTS = [
  null, 'U1TX', 'U1RTS', 'U2TX', 'U2RTS', 'SDO1', 'SCK1OUT', 'SS1OUT', null, null, 'SS2OUT', 'CSDO', 'CSCK', 'COFS', 'C1TX', 'C2TX',
  'OC1', 'OC2', 'OC3', 'OC4', 'OC5', 'OC6', 'OC7', 'OC8', 'C1OUT', 'C2OUT', 'C3OUT', 'U3TX', 'U3RTS', 'U4TX', 'U4RTS', 'SDO3',
  'SCK3OUT', 'SS3OUT', 'SDO4', 'SCK4OUT', 'SS4OUT', 'OC9', 'OC10', 'OC11', 'OC12', 'OC13', 'OC14', 'OC15', 'OC16', 'SYNCO1', 'SYNCO2', 'QEI1CCMP', 'QEI2CCMP', 'REFO',
];
const OUTS = {
  0: [64, 65], 1: [66, 67], 2: [68, 69], 3: [70, 71], 4: [79, 80], 5: [82, 84], 6: [85, 87], 7: [96, 97], 8: [98, 99], 9: [100, 101],
  11: [104, 108], 12: [109, 112], 13: [113, 118], 14: [120, 125], 15: [126, 127],
};
const PPS = {
  pins: RP, inputs: INPUTS, outputs: OUTPUTS, rpinr0: 0x06a0, rpor0: 0x0680, field: 0x7f, outs: OUTS,
  rpinrs: Object.fromEntries([...new Set(Object.values(INPUTS).map(([n]) => n))].map((n) => [n, 0])),
};

const pair = (lo, at, irqLo, irqHi) => ({ lo, hi: lo + 1, TMRlo: at, HLD: at + 2, TMRhi: at + 4, PRlo: at + 6, PRhi: at + 8, CONlo: at + 10, CONhi: at + 12, irqLo, irqHi });
const TIMERS = {
  t1: { TMR: 0x0100, PR: 0x0102, CON: 0x0104 },
  pairs: [pair(2, 0x0106, 7, 8), pair(4, 0x0114, 27, 28), pair(6, 0x0122, 47, 48), pair(8, 0x0130, 51, 52)],
  masks: { t1: 0xa076, even: 0xa07a, odd: 0xa072 },
  // TCS: the timer's TxCK pin, Timer1's the secondary oscillator while it is on
  source: (con, n, mcu) => (n === 1 && mcu.osc.soscOn ? SOSC_HZ : null),
  flagAtMatch: true,
  none: 'a timer\'s external clock input (TCS with TxCK): not emulated, it counts nothing',
};

const UARTS = {
  uarts: [{ n: 1, base: 0x0220, rx: 11, tx: 12, err: 65 }, { n: 2, base: 0x0230, rx: 30, tx: 31, err: 66 }, { n: 3, base: 0x0250, rx: 82, tx: 83, err: 81 }, { n: 4, base: 0x02b0, rx: 88, tx: 89, err: 87 }],
  sta: 0xece2, rxen: 0, admd: false,
};

// SYNCSEL: OC1-9, Timer1-5; the captures', the comparators', the A/D's and the pins' not emulated; an OC's 11111 its own
// period, OCxRS (DS70358 13.3.2; the data sheet: no source)
function syncOf(s, self) {
  if (s >= 1 && s <= 9) return { oc: s };
  if (s >= 0x0b && s <= 0x0f) return { timer: `T${s - 0x0a}` };
  if (s === 0x1f && self === 'oc') return { own: true };
  return s === 0 || s === 0x0a || (self === 'ic' && s >= 0x1d) ? null : undefined;
}
const ICOC = {
  oc: { base: 0x0900, irqs: [2, 6, 25, 26, 41, 42, 43, 44, 92, 124, 126, 128, 134, 136, 138, 140], con2: 0xf1ff },
  ic: { base: 0x0140, irqs: [1, 5, 37, 38, 39, 40, 22, 23, 93, 125, 127, 129, 135, 137, 139, 141] }, sync: syncOf,
};

// SPI2's own pins; the others' through the pin select. The I2C's by FPOR's ALTI2Cx (1, an erased FPOR: the standard ones, which I2C1 has not
// in this package)
const SPI2_PINS = { SCK: 'RG6', SDI: 'RG7', SDO: 'RG8' };
const i2cOf = (fpor) => ({
  units: [
    { n: 1, base: 0x0200, irq: 17, ...(fpor & 0x10 ? {} : { scl: 'RD10', sda: 'RD9' }) },
    { n: 2, base: 0x0210, irq: 50, ...(fpor & 0x20 ? { scl: 'RF5', sda: 'RF4' } : { scl: 'RA2', sda: 'RA3' }) },
  ],
  // (Fscl: the data sheet's SCL times, TCY / 2 · (BRG + 2) low and as much high; the 110 to 130 ns of DS70000195's delay not counted)
  at: { STAT: 0x8, ADD: 0xa, MSK: 0xc }, brg: 0x01ff, divider: (brg) => brg + 2,
});

// SPIn's pins: set(signal, level) now, sdi() (dspic/spi.js)
function spiPins(ports, pps, n) {
  if (n !== 2) {
    const fn = (sig) => (sig === 'SCK' ? `SCK${n}OUT` : `SDO${n}`);
    return {
      set: (sig, level) => pps.output(fn(sig), level),
      sdi: () => { const pin = pps.inputPin(`SDI${n}`); return pin ? ports.level(pin) : undefined; },
    };
  }
  return { set: (sig, level) => ports.override(SPI2_PINS[sig], `${sig}2`, level), sdi: () => ports.level(SPI2_PINS.SDI) };
}

/** An Intel HEX's words for createMu810: hex.js's parseHex to this flash's end. */
export const parseMu810Hex = (text) => parseHex(text, MU810.flashEnd);

/** The device: { mcu, cpu, osc, wdt, ports, timers, uarts (UART1-4), pps, adcs (ADC1, 2), analog (their inputs: set('AN5', volts)), ocs, ics (OC1-16, IC1-16), spis (SPI1-4), i2cs
 *  (I2C1, 2), pmp }. opts: createGb610's (program, config: the words from
 *  0xF80004, an absent one erased; primaryHz, log, fcy). */
export function createMu810({ config = new Map(), fcy, ...opts } = {}) {
  const erased = [];
  for (let a = CONFIG_START; a <= CONFIG_END; a += 2) erased.push([a, 0xffffff]);
  const mcu = new Pic24Mcu({ ...opts, config: new Map([...erased, ...config]), chip: MCU });
  if (fcy) mcu.forcedFcy = fcy;
  const osc = mcu.osc = new DspOscillator(mcu);
  const wdt = new Watchdog(mcu, WDT);
  const ports = new Ports(mcu, PORTS);
  const timers = new Timers(mcu, TIMERS);
  const uarts = createUarts(mcu, UARTS);
  const pps = new Pps(mcu, ports, osc, PPS);
  new ExternalInterrupts(mcu, ports, pps);
  const { adcs, analog, trigger } = createAdcs(mcu, ports);
  // the captures and the compares, all through PPS; the timers' matches their sync and the A/D's triggers
  const { ocs, ics, sync } = createIcOc(mcu, timers, (n, level) => pps.output(`OC${n}`, level), ICOC);
  for (const ic of ics) pps.watch(`IC${ic.n}`, (level) => ic.input(level));
  mcu.timerPeriod = (name) => { trigger(name); sync({ timer: name }); };
  const spis = createDspSpis(mcu, (n) => spiPins(ports, pps, n));
  const i2cs = createI2cs(mcu, ports, i2cOf(mcu.config.words.FPOR));
  const pmp = new DspPmp(mcu);
  for (const u of uarts) {
    // (a bit scheduled ahead dropped when its frame was, as gb610.js's)
    u.onTxBits((b, t) => { const g = u.txGen; if (t <= mcu.time) pps.output(`U${u.n}TX`, b); else mcu.schedule(t, () => { if (u.txGen === g) pps.output(`U${u.n}TX`, b); }); });
    u.rxLevel = () => pps.input(`U${u.n}RX`);
    pps.watch(`U${u.n}RX`, (level) => u.rxEdge(level));
  }
  for (const { at, mask, reset = 0, off = 0, clear = 0, name } of NOT_EMULATED) {
    mcu.register(at, { reset, write: (v) => {
      if ((v & mask) === off) return;
      mcu.cpu.say('warning', `${name}: not emulated on the dsPIC33EP512MU810, its registers are memory`, `none ${name}`);
      if (clear) mcu.set(at, v & ~clear);
    } });
  }
  mcu.powerOn();
  return { mcu, cpu: mcu.cpu, osc, wdt, ports, timers, uarts, pps, adcs, analog, ocs, ics, spis, i2cs, pmp };
}

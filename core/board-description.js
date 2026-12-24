// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// One description of each board, of any device class (#5496, docs/SPECIFICATION.md "The device classes"): its name, its class,
// its clocks and its pins, each with its I/O standard and its level, whichever table they are told in: an FPGA board's
// resources (core/devices.js BOARDS), a processor board's row (core/boards-mcu.js MCU_BOARDS). What asks a board of its pins
// asks here (the bench's check, core/bench-check.js), not the tables. Isomorphic module.
import { resolveBoard } from './devices.js';
import { boardKind, mcuBoard } from './boards-mcu.js';
import { classOf } from './device-classes.js';
import { BOARD_PARTS } from './circuit-boards.js';
import { ioVolts } from './boards.js';
import { deviceFamily } from '../packages/silinx-fpga/src/parts.js';

// Which pins of a 3.3 V processor take 5 V, by its chip, pin by pin from its data sheet: `yes` those it says do, `when` on what
// condition, `no` those it says do not ('*': every one), `source` where it says it. A pin in neither, or a chip not here (the
// RP2040, the nRF52833), is not known, and is taken as one that does not. The 5 V boards' chips (the Arduinos') are not here:
// their pins are at 5 V.
const TOLERANCE = {
  PIC24FJ1024GB610: { source: 'DS30010074H, table 11-2 (RC12 in neither row)', when: 'as a digital input',
    yes: 'RA0-5 RA14-15 RC1-3 RD0-5 RD8-15 RE0-3 RE5-8 RF0-8 RF12-13 RG0-1 RG12-15', no: 'RA6-7 RA9-10 RB0-15 RC4 RC13-15 RD6-7 RE4 RE9 RG2-3 RG6-9' },
  RP2350: { source: 'RP2350 datasheet, tables 1673, 1674 and 1680 (its ADC\'s pins do not)', when: 'while its board is powered', yes: 'GP0-25', no: 'GP26-28' },
  STM32F103C8: { source: 'DS5319 Rev 20, tables 5 (FT), 6 and 36', when: 'while its board is powered, with its internal pull-up and pull-down off',
    yes: 'PA8-15 PB2-4 PB6-15', no: 'PA0-7 PB0-1 PB5 PC13-15' },
  STM32F401RE: { source: 'DS10086 Rev 5, tables 8 (FT) and 54', when: 'not in analog mode, with its internal pull-up and pull-down off', yes: 'PA0-15 PB0-10 PB12-15 PC0-15 PD2', no: '' },
  'ESP32-WROOM-32': { source: 'ESP32 datasheet 5.3, table 5-3 (VIH up to VDD + 0.3 V)', no: '*' },
  'ESP32-C3-MINI-1': { source: 'ESP32-C3 datasheet 2.5, table 5-4 (VIH up to VDD + 0.3 V)', no: '*' },
  'ESP32-S3-WROOM-1': { source: 'ESP32-S3 datasheet 2.2, table 5-4 (VIH up to VDD + 0.3 V)', no: '*' },
  MSP430G2553: { source: 'SLAS735J, absolute maximum ratings (VCC + 0.3 V)', no: '*' },
  MSP430FR2433: { source: 'SLASE59F, absolute maximum ratings (VCC + 0.3 V)', no: '*' },
};
// (is `pin` in the list 'RA0-5 RC4'?)
const listed = (list, pin) => list === '*' || (list ?? '').split(' ').some((x) => {
  const m = /^([A-Z]+)(\d+)(?:-(\d+))?$/.exec(x), p = /^([A-Z]+)(\d+)$/.exec(pin);
  return !!m && !!p && m[1] === p[1] && Number(p[2]) >= Number(m[2]) && Number(p[2]) <= Number(m[3] ?? m[2]);
});
const tolerant = (chip, pin) => { const t = TOLERANCE[chip]; return listed(t?.yes, pin) ? true : listed(t?.no, pin) ? false : null; };

// The highs a pin gives and needs (#5498), from its chip's data sheet, by its I/O standard ('': a chip of one): `vih` the least
// voltage an input reads high, `voh` the least an output's high is (V). Not here: not known, never guessed.
const HIGHS = {
  // DS312 v4.2, tables 80 (VIH) and 81 (VOH: VCCO - 0.4 V, VCCO at its nominal)
  spartan3e: { LVTTL: { vih: 2, voh: 2.4 }, LVCMOS33: { vih: 2, voh: 2.9 }, LVCMOS25: { vih: 1.7, voh: 2.1 }, LVCMOS18: { vih: 0.8, voh: 1.4 },
    LVCMOS15: { vih: 0.8, voh: 1.1 }, LVCMOS12: { vih: 0.7, voh: 0.8 } },
  // DS40002061B, table 30-1 (VIH: 0.6 VCC from 2.4 V to 5.5 V, VCC the board's 5 V; its VOH is given at 20 mA alone: left out)
  ATmega328P: { '': { vih: 3 } },
  // DS40002211A, section 31.1 (VIH: 0.6 VCC from 2.4 V to 5.5 V; its VOH at 20 mA alone)
  ATmega2560: { '': { vih: 3 } },
  // Atmel-7766J, table 29-1 (VIH: 0.2 VCC + 0.9 V, an LVTTL level, unlike the other two's; its VOH at 10 mA alone)
  ATmega32U4: { '': { vih: 1.9 } },
};
const highs = (chip, std = '') => ({ vih: null, voh: null, ...HIGHS[chip]?.[std ?? ''] });

// a clock's frequency by its period as a resource says it ('20 ns'), or null
const hzOf = (period) => { const m = /^([\d.]+)\s*ns$/.exec(period ?? ''); return m ? Math.round(1e9 / Number(m[1])) : null; };

// the connectors of the board `id`, from its drawing (core/circuit-boards.js: each pin's `conn` and `no`)
function connectorsOf(id) {
  const by = new Map();
  for (const p of BOARD_PARTS.find((d) => d.board === id)?.pins ?? []) {
    if (!p.conn) continue;
    if (!by.has(p.conn)) by.set(p.conn, []);
    by.get(p.conn).push({ no: p.no ?? null, name: p.name, pin: p.dir === 'board' ? String(p.loc ?? p.as ?? p.name).toUpperCase() : null, supply: p.supply ? p.volts ?? 0 : null });
  }
  return [...by].map(([name, pins]) => ({ name, pmod: isPmod(pins), pins }));
}
// a Pmod's wiring, one row of 6 or two: 1–4 and 7–10 the board's pins, 5 and 11 GND, 6 and 12 at 3.3 V
const isPmod = (pins) => [6, 12].includes(pins.length) && pins.every((p) => (p.no === null ? false
  : [5, 11].includes(p.no) ? p.supply === 0 : [6, 12].includes(p.no) ? p.supply === 3.3 : p.pin !== null));

// an FPGA board's (a pin of two resources: named by the first, its standard the last's)
function fpgaBoard({ board, device, resources }) {
  const pins = new Map(), kind = deviceFamily(device);
  for (const r of resources) {
    for (const p of r.pins) {
      // (a pin's own standard, else its resource's, #9910)
      const id = String(p).toUpperCase(), std = r.pinIostandards?.[p] || r.iostandard || null;
      pins.set(id, { id, label: pins.get(id)?.label ?? (r.label || r.name), std, volts: ioVolts(std), tolerant: null, ...highs(kind, std) });
    }
  }
  return { id: board.id, name: board.name, class: classOf(kind), kind, pins, tolerance: null, connectors: connectorsOf(board.id),
    clocks: resources.filter((r) => r.group === 'Clock').map((r) => ({ name: r.name, pin: String(r.pins[0]).toUpperCase(), hz: hzOf(r.extra?.period) })) };
}

// a processor board's (its clock its chip's own: no pin of the board)
const mcu = (b) => ({ id: b.id, name: b.name, class: 'mcu', kind: boardKind(b), pins: new Map(b.pins.map((id) => [id, { id, label: null, std: null, volts: b.vio ?? null, tolerant: tolerant(b.mcu, id), ...highs(b.mcu) }])),
  tolerance: TOLERANCE[b.mcu] ? { source: TOLERANCE[b.mcu].source, when: TOLERANCE[b.mcu].when ?? null } : null,
  connectors: connectorsOf(b.id), clocks: [{ name: b.mcu, pin: null, hz: b.clockHz }] });

/**
 * The board `id`'s description (`variant`: an FPGA board's), or null for no such board: { id, name, class (core/
 * device-classes.js), kind (its FPGA's family, its microcontroller's kind), clocks: [{ name, pin (null: no pin of the board),
 * hz (null: not said) }], connectors: the named ones of its drawing [{ name, pmod (wired as a Pmod), pins: [{ no (its number
 * there; null: not said), name, pin (the board's pin; null: a supply, or not connected), supply (its volts, 0 GND; null: no
 * supply) }] }], pins: a Map by the pin's name (an FPGA's package pin in capitals, a processor board's own), each
 * { id, label (what the board has there; null: not said), std (its I/O standard, or null), volts (its level; null: not
 * known), tolerant (an input that takes 5 V: true, on the condition of `tolerance`; false; null: not known, as an FPGA's), vih
 * and voh (the least voltage it reads high, the least its own high is, V; null: not known) },
 * tolerance: { source (the data sheet that says it), when (its condition; null: none of its pins takes 5 V) }, or null }.
 */
export function boardDescription(id, { variant } = {}) {
  const b = mcuBoard(id);
  if (b) return mcu(b);
  const r = id ? resolveBoard(id, { variant }) : null;
  return r && fpgaBoard(r);
}

const said = new Map();
/** On what condition the pin `pin` of the processor board `id` takes 5 V, by its data sheet (its tip's, #5498: the check says nothing
 *  of it), or null: it does not, or it is not known. */
export function takes5V(id, pin) {
  if (!mcuBoard(id)) return null;
  if (!said.has(id)) said.set(id, boardDescription(id));
  const b = said.get(id);
  return b.pins.get(String(pin).toUpperCase())?.tolerant ? b.tolerance.when : null;
}

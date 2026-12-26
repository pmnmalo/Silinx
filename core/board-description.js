// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// One description of each board, of any device class (#5496, docs/SPECIFICATION.md "The device classes"): its name, its class,
// its clocks and its pins, each with its I/O standard and its level, whichever table they are told in: an FPGA board's
// resources (core/devices.js BOARDS), a processor board's row (core/boards-mcu.js MCU_BOARDS). What asks a board of its pins
// asks here (the bench's check, core/bench-check.js), not the tables. Isomorphic module.
import { resolveBoard } from './devices.js';
import { boardKind, mcuBoard } from './boards-mcu.js';
import { nodeMcuBoard } from './bench-doc.js';
import { classOf } from './device-classes.js';
import { BOARD_PARTS } from './circuit-boards.js';
import { ioVolts } from './boards.js';
import { spareParts } from './spare-parts.js';
import { deviceFamily } from '../packages/silinx-fpga/src/parts.js';

// Which pins of a 3.3 V processor take 5 V, by its chip, pin by pin from its data sheet: `yes` those it says do, `when` on what
// condition, `no` those it says do not ('*': every one), `source` where it says it. A pin in neither, or a chip not here (the
// RP2040, the nRF52833), is not known, and is taken as one that does not. A 5 V board's pins (the Arduinos', the PICDEM 2 Plus's) are
// at 5 V: nothing of them is said, whatever its chip has here for a board of it at 3.3 V.
const TOLERANCE = {
  PIC24FJ1024GB610: { source: 'DS30010074H, table 11-2 (RC12 in neither row)', when: 'as a digital input',
    yes: 'RA0-5 RA14-15 RC1-3 RD0-5 RD8-15 RE0-3 RE5-8 RF0-8 RF12-13 RG0-1 RG12-15', no: 'RA6-7 RA9-10 RB0-15 RC4 RC13-15 RD6-7 RE4 RE9 RG2-3 RG6-9' },
  // (its shaded pins; up to 5.5 V while VDD is 3 V or more, the condition said)
  dsPIC33EP512MU810: { source: 'DS70616G, the 100-pin TQFP\'s pin diagram and section 32\'s absolute maximum ratings', when: 'while its board is powered',
    yes: 'RA0-5 RA14-15 RD0-5 RD8-15 RF0-5 RF8 RF12-13 RG0-1 RG12-15', no: 'RA6-7 RA9-10 RB0-15 RC1-4 RC12-15 RD6-7 RE0-9 RG2-3 RG6-9' },
  // (its shaded pins; up to 5.5 V while VDD is 2.3 V or more, the condition said)
  PIC32MX360F512L: { source: 'DS61143H, the 100-pin TQFP\'s pin diagram and section 29\'s absolute maximum ratings', when: 'while its board is powered',
    yes: 'RA0-7 RA14-15 RC1-4 RD0-15 RE0-9 RF0-8 RF12-13 RG0-3 RG6-9 RG12-15', no: 'RA9-10 RB0-15 RC12-15' },
  RP2350: { source: 'RP2350 datasheet, tables 1673, 1674 and 1680 (its ADC\'s pins do not)', when: 'while its board is powered', yes: 'GP0-25', no: 'GP26-28' },
  STM32F103C8: { source: 'DS5319 Rev 20, tables 5 (FT), 6 and 36', when: 'while its board is powered, with its internal pull-up and pull-down off',
    yes: 'PA8-15 PB2-4 PB6-15', no: 'PA0-7 PB0-1 PB5 PC13-15' },
  STM32F401RE: { source: 'DS10086 Rev 5, tables 8 (FT) and 54', when: 'not in analog mode, with its internal pull-up and pull-down off', yes: 'PA0-15 PB0-10 PB12-15 PC0-15 PD2', no: '' },
  // (its PA0 and PB5 by its table 7's legend, TC a 3.3 V I/O, though its tables 11 and 14 give them an FT pin's limits: the safe side)
  STM32F411CE: { source: 'DS10314 Rev 8, tables 7, 8 (FT) and 53', when: 'not in analog mode, with its internal pull-up and pull-down off', yes: 'PA1-15 PB0-4 PB6-10 PB12-15 PC13-15', no: 'PA0 PB5' },
  // (its analog mode as the other two F4s' data sheets say it: not found in its own)
  STM32F446RE: { source: 'DS10693 Rev 11, tables 10 (FT) and 56 (the pulls); not in analog mode: as DS10086 and DS10314', when: 'not in analog mode, with its internal pull-up and pull-down off',
    yes: 'PA0-3 PA6-15 PB0-10 PB12-15 PC0-15 PD2', no: 'PA4-5' },
  'ESP32-WROOM-32': { source: 'ESP32 datasheet 5.3, table 5-3 (VIH up to VDD + 0.3 V)', no: '*' },
  'ESP32-C3-MINI-1': { source: 'ESP32-C3 datasheet 2.5, table 5-4 (VIH up to VDD + 0.3 V)', no: '*' },
  'ESP32-S3-WROOM-1': { source: 'ESP32-S3 datasheet 2.2, table 5-4 (VIH up to VDD + 0.3 V)', no: '*' },
  'ESP32-C3': { source: 'ESP32-C3 datasheet 2.5, table 5-4 (VIH up to VDD + 0.3 V)', no: '*' },
  'ESP32-S3': { source: 'ESP32-S3 datasheet 2.2, table 5-4 (VIH up to VDD + 0.3 V)', no: '*' },
  ESP8266EX: { source: 'ESP8266EX datasheet 7.1, table 5-1 (VIH up to 3.6 V)', no: '*' },
  nRF52840: { source: 'NINA-B3 data sheet R15 (the Nano\'s module), table 23 (VIH up to VCC); Arduino\'s ABX00071, section 1 (not 5 V tolerant)', no: '*' },
  ATmega328P: { source: 'DS40002061B, section 30.1, absolute maximum ratings (VCC + 0.5 V)', no: '*' },
  ATmega32U4: { source: 'Atmel-7766J, section 29.1, absolute maximum ratings (VCC + 0.5 V)', no: '*' },
  MSP430G2553: { source: 'SLAS735J, absolute maximum ratings (VCC + 0.3 V)', no: '*' },
  MSP430FR2433: { source: 'SLASE59F, absolute maximum ratings (VCC + 0.3 V)', no: '*' },
};
// (is `pin` in the list 'RA0-5 RC4'?)
const listed = (list, pin) => list === '*' || (list ?? '').split(' ').some((x) => {
  const m = /^([A-Z]+)(\d+)(?:-(\d+))?$/.exec(x), p = /^([A-Z]+)(\d+)$/.exec(pin);
  return !!m && !!p && m[1] === p[1] && Number(p[2]) >= Number(m[2]) && Number(p[2]) <= Number(m[3] ?? m[2]);
});
const toleranceOf = (b) => (b.vio < 5 ? TOLERANCE[b.mcu] ?? null : null);
const tolerant = (b, pin) => { const t = toleranceOf(b); return listed(t?.yes, pin) ? true : listed(t?.no, pin) ? false : null; };

// The highs a pin gives and needs (#5498), from its chip's data sheet, by its I/O standard ('': a chip of one): `vih` the least
// voltage an input reads high, `voh` the least an output's high is (V); `pins`: a chip whose pins differ, [the pins, theirs].
// A processor's are at its board's supply (its row's `vio`): `at` the one they are told for, or `of` it, by the data sheet's
// formula from `from` to `to`; at another, not known. Not here: not known, never guessed.
const ESP32_C3_S3 = { at: 3.3, '': { vih: 2.475, voh: 2.64 } };   // (0.75 VDD, 0.8 VDD)
const volts = (v) => Math.round(v * 1000) / 1000;
const F62XA = { at: 5, pins: [['RA4-5', { vih: 4 }], ['RA0-3 RA6-7', { vih: 4, voh: 4.3 }], ['RB0-7', { vih: 2, voh: 4.3 }]] };   // (DS40044G, below)
const F88 = { at: 5, pins: [['RA5', { vih: 4 }], ['RA4 RA6-7', { vih: 4, voh: 4.3 }], ['RA0-3 RB0-7', { vih: 2, voh: 4.3 }]] };
const F675 = { at: 5, pins: [['GP3', { vih: 2 }], ['GP2', { vih: 4, voh: 4.3 }], ['GP0-1 GP4-5', { vih: 2, voh: 4.3 }]] };
const F676 = { at: 5, pins: [['RA3', { vih: 2 }], ['RA2', { vih: 4, voh: 4.3 }], ['RA0-1 RA4-5 RC0-5', { vih: 2, voh: 4.3 }]] };
const HIGHS = {
  // DS312 v4.2, tables 80 (VIH) and 81 (VOH: VCCO - 0.4 V, VCCO at its nominal)
  spartan3e: { LVTTL: { vih: 2, voh: 2.4 }, LVCMOS33: { vih: 2, voh: 2.9 }, LVCMOS25: { vih: 1.7, voh: 2.1 }, LVCMOS18: { vih: 0.8, voh: 1.4 },
    LVCMOS15: { vih: 0.8, voh: 1.1 }, LVCMOS12: { vih: 0.7, voh: 0.8 } },
  // DS40002061B, table 30-1 (VIH: 0.6 VCC from 2.4 V to 5.5 V; its VOH is given at 20 mA at 5 V and 10 mA at 3 V alone: left out)
  ATmega328P: { from: 2.4, to: 5.5, of: (vcc) => ({ vih: volts(0.6 * vcc) }) },
  // DS40002211A, section 31.1 (VIH: 0.6 VCC from 2.4 V to 5.5 V; its VOH at the same loads alone)
  ATmega2560: { from: 2.4, to: 5.5, of: (vcc) => ({ vih: volts(0.6 * vcc) }) },
  // Atmel-7766J, table 29-1 (VIH: 0.2 VCC + 0.9 V from 2.7 V to 5.5 V, an LVTTL level, unlike the other two's; its VOH at 10 mA
  // at 5 V and 5 mA at 3 V alone)
  ATmega32U4: { from: 2.7, to: 5.5, of: (vcc) => ({ vih: volts(0.2 * vcc + 0.9) }) },
  // DS39582C, section 17.2, at 5 V (VIH: a TTL input's D040, a Schmitt trigger's D041, 0.8 VDD, RC3's and RC4's D044, 0.7 VDD;
  // VOH: D090, VDD - 0.7 V) and table 1-3 (which is which; RB0 a Schmitt trigger as its interrupt's alone); RA4's output an
  // open drain: no high of its own
  PIC16F877A: { at: 5, pins: [['RA0-3 RA5 RB0-7', { vih: 2, voh: 4.3 }], ['RA4', { vih: 4 }], ['RC3-4', { vih: 3.5, voh: 4.3 }], ['RC0-2 RC5-7 RD0-7 RE0-2', { vih: 4, voh: 4.3 }]] },
  // DS40044G, section 17.4, at 5 V (VIH: a TTL input's D040, a Schmitt trigger's D041, 0.8 VDD; VOH: D090, VDD - 0.7 V) and table
  // 3-2 (which is which; RB0, RB1 and RB3 a Schmitt trigger as the interrupt's, the USART's and CCP1's alone); RA4's output an open
  // drain, RA5 an input only: no high of their own
  PIC16F627A: F62XA, PIC16F628A: F62XA, PIC16F648A: F62XA,
  // DS30487D, section 18.4, at 5 V (the same parameters) and tables 1-2, 5-1 and 5-3 (RB0 to RB5 a Schmitt trigger as a peripheral's
  // alone); RA4 a full output, RA5 an input only
  PIC16F88: F88,
  // DS39598F, section 15.4 and tables 1-2, 5-1 and 5-3: the PIC16F88's
  PIC16F819: F88, PIC16F818: F88,
  // DS41190G, section 12.6, at 5 V (the same parameters) and table 1-1 (GP2 a Schmitt trigger, the others TTL); GP3 an input only
  PIC12F675: F675, PIC12F629: F675,
  // DS40039F, section 12.6, at 5 V (the same parameters) and table 1-1 (RA2 a Schmitt trigger, the others TTL); RA3 an input only
  PIC16F676: F676, PIC16F630: F676,
  // DS41202F, section 15.5 and table 1-1: the PIC16F676's
  PIC16F684: F676,
  // R01DS0355EJ0110 (Rev.1.10), tables 2.4 (VIH: 0.8 VCC, 0.8 AVCC0 on P000 to P015) and 2.7 (VOH: VCC - 0.8 V at 2 mA, VCC from 4 V to
  // 5.5 V), at an Uno R4's 5 V (#10124)
  RA4M1: { at: 5, '': { vih: 4, voh: 4.2 } },
  // the ESP32-C3's datasheet 2.5 and the ESP32-S3's 2.2, tables 5-4, the modules' of the DevKits too
  'ESP32-C3': ESP32_C3_S3, 'ESP32-C3-MINI-1': ESP32_C3_S3, 'ESP32-S3': ESP32_C3_S3, 'ESP32-S3-WROOM-1': ESP32_C3_S3,
  // ESP8266EX datasheet 7.1, table 5-1 (VIH: 0.75 VIO; VOH: 0.8 VIO; at 3.3 V), its GPIOs' (its board's A0 an analog input alone)
  ESP8266EX: { at: 3.3, pins: [['GPIO0-16', { vih: 2.475, voh: 2.64 }]] },
  // DS10314 Rev 8, tables 53 (VIH: 0.7 VDD) and 54 (VOH: VDD - 0.4 V at 8 mA), and DS10693 Rev 11, tables 56 and 57, the same, at
  // 3.3 V; PC13 to PC15 give 3 mA at most, under the tables' loads: no voh
  STM32F411CE: { at: 3.3, pins: [['PC13-15', { vih: 2.31 }], ['PA0-15 PB0-10 PB12-15', { vih: 2.31, voh: 2.9 }]] },
  STM32F446RE: { at: 3.3, pins: [['PC13-15', { vih: 2.31 }], ['PA0-15 PB0-10 PB12-15 PC0-12 PD2', { vih: 2.31, voh: 2.9 }]] },
  // NINA-B3 data sheet R15 (UBX-17052099), table 23 (VIH: 0.7 VCC; VOH: VCC - 0.4 V; at 3.3 V)
  nRF52840: { at: 3.3, '': { vih: 2.31, voh: 2.9 } },
};
const NONE = { vih: null, voh: null };
const fpgaHighs = (kind, std) => ({ ...NONE, ...HIGHS[kind]?.[std ?? ''] });
function mcuHighs({ mcu: chip, vio }, pin) {
  const h = HIGHS[chip];
  if (h?.of) return { ...NONE, ...(vio >= h.from && vio <= h.to ? h.of(vio) : null) };
  return { ...NONE, ...(h?.at === vio ? h?.pins?.find(([list]) => listed(list, pin))?.[1] ?? h?.[''] : null) };
}

// a clock's frequency by its period as a resource says it ('20 ns'), or null
const hzOf = (period) => { const m = /^([\d.]+)\s*ns$/.exec(period ?? ''); return m ? Math.round(1e9 / Number(m[1])) : null; };

// the connectors of the board `id`, from its drawing (core/circuit-boards.js: each pin's `conn` and `no`); `lines`: the pins the
// chip in its socket has on them (core/boards-mcu.js), a line with none of its pins not connected
function connectorsOf(id, lines) {
  const by = new Map(), onLine = (l) => (lines ? lines[l] ?? null : l);
  for (const p of BOARD_PARTS.find((d) => d.board === id)?.pins ?? []) {
    if (!p.conn) continue;
    if (!by.has(p.conn)) by.set(p.conn, []);
    by.get(p.conn).push({ no: p.no ?? null, name: p.name, pin: p.dir === 'board' ? onLine(String(p.loc ?? p.as ?? p.name).toUpperCase()) : null, supply: p.supply ? p.volts ?? 0 : null });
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
      pins.set(id, { id, label: pins.get(id)?.label ?? (r.label || r.name), std, volts: ioVolts(std), tolerant: null, ...fpgaHighs(kind, std) });
    }
  }
  // (a spare part's, #10932: after the part whose pin it is, its condition in its label)
  for (const s of spareParts(board)) for (const p of s.pins) { const x = pins.get(String(p).toUpperCase()); x.label = `${x.label}; ${s.label}`; }
  return { id: board.id, name: board.name, class: classOf(kind), kind, pins, tolerance: null, connectors: connectorsOf(board.id),
    clocks: resources.filter((r) => r.group === 'Clock').map((r) => ({ name: r.name, pin: String(r.pins[0]).toUpperCase(), hz: hzOf(r.extra?.period) })) };
}

// a processor board's (its clock its chip's own: no pin of the board)
const mcu = (b) => ({ id: b.id, name: b.name, class: 'mcu', kind: boardKind(b), pins: new Map(b.pins.map((id) => [id, { id, label: null, std: null, volts: b.vio ?? null, tolerant: tolerant(b, id), ...mcuHighs(b, id) }])),
  tolerance: toleranceOf(b) && { source: toleranceOf(b).source, when: toleranceOf(b).when ?? null },
  connectors: connectorsOf(b.id, b.lines), clocks: [{ name: b.mcu, pin: null, hz: b.clockHz }] });

/**
 * The board `id`'s description (`variant`: an FPGA board's; `mcu`: the chip in a processor board's socket, its node's, #10068), or null for no such board: { id, name, class (core/
 * device-classes.js), kind (its FPGA's family, its microcontroller's kind), clocks: [{ name, pin (null: no pin of the board),
 * hz (null: not said) }], connectors: the named ones of its drawing [{ name, pmod (wired as a Pmod), pins: [{ no (its number
 * there; null: not said), name, pin (the board's pin; null: a supply, or not connected), supply (its volts, 0 GND; null: no
 * supply) }] }], pins: a Map by the pin's name (an FPGA's package pin in capitals, a processor board's own), each
 * { id, label (what the board has there; null: not said), std (its I/O standard, or null), volts (its level; null: not
 * known), tolerant (an input that takes 5 V: true, on the condition of `tolerance`; false; null: not known, as an FPGA's), vih
 * and voh (the least voltage it reads high, the least its own high is, V; null: not known) },
 * tolerance: { source (the data sheet that says it), when (its condition; null: none of its pins takes 5 V) }, or null }.
 */
export function boardDescription(id, { variant, mcu: chip } = {}) {
  const b = nodeMcuBoard({ board: id, mcu: chip });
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

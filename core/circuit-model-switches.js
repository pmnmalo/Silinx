// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The analog switches, analog multiplexers and bus switches (#9237, docs/CIRCUITS.md): each switch of the chip a contact
// its control pins close, { a, b, on: [[pin, level], …] } (every control at its level), an ideal one: closed it joins its
// two nets, either way, with no on-resistance; open it joins nothing. An unpowered chip's are open; one whose control is
// unknown is unknown (core/circuit-sim.js). Isomorphic module.
import { dip } from './circuit-ics.js';

const NOTE = 'An ideal switch: joined while on, either way, with no on-resistance; digital use.';
/** A chip of switches: its pins [number, name, direction] ('sw' a switch's terminal) and its contacts. */
function chip(type, title, tpd, size, pins, contacts, part = `CD${type}B`) {
  const at = dip(size);
  return { type, title, kind: 'ic', family: 'cmos', chip: part, tpd, dip: size, note: NOTE, msi: true,
    pins: pins.map(([n, name, dir]) => ({ n, name, dir, ...at(n) })).sort((x, y) => x.n - y.n), contacts };
}
const bits = (k, pins) => pins.map((n, i) => [n, String((k >> i) & 1)]);   // (its select pins at k, the lsb first)

// four switches, each its control's (TI SCHS051J; the 4016 its pin-for-pin equivalent, SCHS026E)
const QUAD = [[1, 'A', 'sw'], [2, 'A′', 'sw'], [3, 'B′', 'sw'], [4, 'B', 'sw'], [5, 'CB', 'in'], [6, 'CC', 'in'], [7, 'VSS', 'gnd'], [8, 'C', 'sw'], [9, 'C′', 'sw'], [10, 'D′', 'sw'], [11, 'D', 'sw'],
  [12, 'CD', 'in'], [13, 'CA', 'in'], [14, 'VDD', 'vcc']];
const quad = [[1, 2, 13], [4, 3, 5], [8, 9, 6], [11, 10, 12]].map(([a, b, c]) => ({ a, b, on: [[c, '1']] }));
const c4016 = chip('4016', 'Quad bilateral switch', 35, 14, QUAD, quad);
const c4066 = chip('4066', 'Quad bilateral switch, low on-resistance', 35, 14, QUAD, quad);

// 8 to 1, twice 4 to 1, three times 2 to 1, none while INH is high (TI SCHS047O); VEE the analog side's, on −
const RAILS = [[6, 'INH', 'in'], [7, 'VEE', 'gnd'], [8, 'VSS', 'gnd'], [16, 'VDD', 'vcc']];
const X8 = [13, 14, 15, 12, 1, 5, 2, 4];
const c4051 = chip('4051', '8-channel analog multiplexer/demultiplexer', 450, 16, [...RAILS, [3, 'X', 'sw'], [9, 'C', 'in'], [10, 'B', 'in'], [11, 'A', 'in'], ...X8.map((n, k) => [n, `X${k}`, 'sw'])],
  X8.map((n, k) => ({ a: n, b: 3, on: [[6, '0'], ...bits(k, [11, 10, 9])] })));
const X4 = [12, 14, 15, 11], Y4 = [1, 5, 2, 4];
const c4052 = chip('4052', 'Dual 4-channel analog multiplexer/demultiplexer', 450, 16, [...RAILS, [13, 'X', 'sw'], [3, 'Y', 'sw'], [9, 'B', 'in'], [10, 'A', 'in'], ...X4.map((n, k) => [n, `X${k}`, 'sw']), ...Y4.map((n, k) => [n, `Y${k}`, 'sw'])],
  [[X4, 13], [Y4, 3]].flatMap(([ch, com]) => ch.map((n, k) => ({ a: n, b: com, on: [[6, '0'], ...bits(k, [10, 9])] }))));
const THREE = [['X', 14, [12, 13], 11], ['Y', 15, [2, 1], 10], ['Z', 4, [5, 3], 9]];
const c4053 = chip('4053', 'Triple 2-channel analog multiplexer/demultiplexer', 450, 16, [...RAILS, [11, 'A', 'in'], [10, 'B', 'in'], [9, 'C', 'in'], ...THREE.flatMap(([v, com, ch]) => [[com, v, 'sw'], ...ch.map((n, k) => [n, `${v}${k}`, 'sw'])])],
  THREE.flatMap(([, com, ch, sel]) => ch.map((n, k) => ({ a: n, b: com, on: [[6, '0'], ...bits(k, [sel])] }))));

// twice 4 to 1, each its strobe's: STX lets X to Z, STY lets Y to W (Motorola MC14529B, REV 3)
const D4 = [[[2, 3, 4, 5], 9, 1], [[14, 13, 12, 11], 10, 15]];
const c14529 = chip('14529', 'Dual 4-channel analog data selector', 140, 16, [[1, 'STX', 'in'], [15, 'STY', 'in'], [6, 'A', 'in'], [7, 'B', 'in'], [8, 'VSS', 'gnd'], [9, 'Z', 'sw'], [10, 'W', 'sw'], [16, 'VDD', 'vcc'],
  ...D4.flatMap(([ch], j) => ch.map((n, k) => [n, `${'XY'[j]}${k}`, 'sw']))],
D4.flatMap(([ch, com, st]) => ch.map((n, k) => ({ a: n, b: com, on: [[st, '1'], ...bits(k, [6, 7])] }))), 'MC14529B');

// ten switches, on while OE̅ is low (TI SCDS061D; the 74CBTD3861's and 74CBTLV3861's levels are not told apart)
const TEN = Array.from({ length: 10 }, (_, k) => k);
const c743861 = chip('743861', '10-bit bus switch', 8, 24, [[1, 'NC', 'nc'], [12, 'GND', 'gnd'], [23, 'OE̅', 'in'], [24, 'VCC', 'vcc'], ...TEN.flatMap((k) => [[2 + k, `A${k + 1}`, 'sw'], [22 - k, `B${k + 1}`, 'sw']])],
  TEN.map((k) => ({ a: 2 + k, b: 22 - k, on: [[23, '0']] })), 'SN74CBT3861');

/** The chips of logic-controlled switches (#9237), as the library lists them. */
export const SWITCH_ICS = [c4016, c4066, c4051, c4052, c4053, c14529, c743861];

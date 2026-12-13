// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A microcontroller board's own chip under the Circuit editor's Show inside (#8225, after the FPGA boards'
// core/board-chip-wiring.js; web/js/circuit-draw-mcu-chip.js draws it): its microcontroller drawn where the board's drawing
// has it, in its real package (a DIP's two rows, a QFP's four sides), and the board's fixed wiring: a wire from each of its
// pins to what the board ties it to, its headers' pins (an Uno's PD0 its D0), its LED, its reset button, its crystal, its
// USB serial chip, its supply. The wires are the board's, not the program's: none changes; a double click on the chip
// opens the program. The boards drawn so: MCU_CHIP's, by family (the Arduinos first). In the board's drawing's
// coordinates (core/circuit-boards.js BOARD_ART). Isomorphic module.
import { BOARD_ART } from './circuit-boards.js';
import { partDef } from './circuit-parts.js';
import { boardNodeId } from './system-circuit.js';
import { mcuChipPart } from './mcu-chips.js';

// (a DIP's pins over the rectangle r: 1…n/2 along its bottom edge left to right, then back along its top edge; a QFP's from
// its left side's top, counter-clockwise: its left side down, its bottom, its right side up, its top)
const dipPads = (names, r) => { const h = names.length / 2, s = r.w / (h - 1); return names.map((n, i) => [n, i < h ? [r.x + i * s, r.y + r.h] : [r.x + (names.length - 1 - i) * s, r.y], i < h ? 'bottom' : 'top']); };
const qfpPads = (names, r) => {
  const q = names.length / 4, sx = r.w / (q + 1), sy = r.h / (q + 1);
  return names.map((n, i) => { const side = Math.floor(i / q), j = (i % q) + 1;
    return [n, [[r.x, r.y + j * sy], [r.x + j * sx, r.y + r.h], [r.x + r.w, r.y + r.h - j * sy], [r.x + r.w - j * sx, r.y]][side], ['left', 'bottom', 'right', 'top'][side]]; });
};

// the ATmega328P's TQFP-32 (the Nano's), its datasheet's pins (its ADC6 and ADC7 the Nano's A6 and A7)
const ATMEGA328P_TQFP32 = ['PD3', 'PD4', 'GND', 'VCC', 'GND', 'VCC', 'PB6', 'PB7', 'PD5', 'PD6', 'PD7', 'PB0', 'PB1', 'PB2',
  'PB3', 'PB4', 'PB5', 'AVCC', 'ADC6', 'AREF', 'GND', 'ADC7', 'PC0', 'PC1', 'PC2', 'PC3', 'PC4', 'PC5', 'PC6', 'PD0', 'PD1', 'PD2'];
// (an ATmega328P's pin's Arduino pin: PD0 D0, PB0 D8, PC0 A0, ADC6 A6)
const arduinoPin = (s) => (/^PD[0-7]$/.test(s) ? `D${s[2]}` : /^PB[0-5]$/.test(s) ? `D${8 + +s[2]}` : /^PC[0-5]$/.test(s) ? `A${s[2]}` : /^ADC[67]$/.test(s) ? `A${s[3]}` : null);

/** Each microcontroller board drawn with its chip: { device, package, form ('dip' | 'qfp'), names (its pins in their
 *  order: the bare chip's, core/mcu-chips.js, where it is one), chip: its body's place { x, y, w, h }, as(pin) the board's
 *  pin a chip's pin is (a header's), to: { pin: [what else it is wired to: a header's pin's name or a points' name] },
 *  points: { name: { x, y, dir ('in' | 'out' | 'io' | 'pwr'), exit, via } } (its own parts' places), route: { header pin:
 *  { exit, via } } }. */
export const MCU_CHIP = {
  'arduino-uno': {
    device: 'ATMEGA328P', package: 'PDIP28', form: 'dip', names: () => mcuChipPart('chip:atmega328p-pdip28').pins.map((q) => q.name),
    chip: { x: 200, y: 250, w: 250, h: 46 }, as: arduinoPin,
    to: { PB5: ['L'], PD0: ['16U2 TX'], PD1: ['16U2 RX'], PB6: ['XTAL1'], PB7: ['XTAL2'], PC6: ['RESET', 'RESET button'],
      PC4: ['SDA'], PC5: ['SCL'], VCC: ['5V'], AVCC: ['5V'], AREF: ['AREF'], GND: ['GND'] },
    points: {
      // (its LED L, its USB serial chip's pins on its right edge, its reset button, its 16 MHz resonator by the chip)
      L: { x: 223.2, y: 70, dir: 'out' }, '16U2 TX': { x: 154, y: 100, dir: 'io', exit: 'bottom', via: [{ v: 183 }] },
      '16U2 RX': { x: 154, y: 112, dir: 'io', exit: 'bottom', via: [{ v: 186 }] },
      'RESET button': { x: 52, y: 25, dir: 'in', exit: 'bottom', via: [{ v: 180 }] }, XTAL1: { x: 353.8, y: 318, dir: 'in' }, XTAL2: { x: 373.1, y: 318, dir: 'in' },
    },
    // (D0…D8 of its bottom row down a channel right of it, then along lanes over it, the farthest left the innermost and
    // the lowest; A0…A5 of its top row down a channel left of it, then along lanes under it, A5 the innermost and the
    // highest; AVCC to 5V likewise)
    route: {
      ...Object.fromEntries(Array.from({ length: 9 }, (_, k) => [`D${k}`, { exit: 'bottom', via: [{ v: 455 + 1.5 * (8 - k) }, { v: 206 + 1.5 * k }] }])),
      ...Object.fromEntries(Array.from({ length: 6 }, (_, k) => [`A${k}`, { exit: 'top', via: [{ v: 186.5 + 1.5 * k }, { v: 334 - 2 * k }] }])),
      'AVCC 5V': { exit: 'top', via: [{ v: 195.5 }, { v: 338 }] },
    },
  },
  'arduino-nano': {
    device: 'ATMEGA328P', package: 'TQFP32', form: 'qfp', names: () => ATMEGA328P_TQFP32,
    chip: { x: 170, y: 62, w: 56, h: 52 }, as: arduinoPin,
    to: { PB5: ['L'], PB6: ['XTAL1'], PB7: ['XTAL2'], PC6: ['RST', 'RST button'], VCC: ['5V'], AVCC: ['5V'], AREF: ['AREF'], GND: ['GND'] },
    points: {
      // (its LED L, its reset button, its 16 MHz crystal by the chip)
      L: { x: 332, y: 56, dir: 'out' }, 'RST button': { x: 123, y: 72, dir: 'in' },
      XTAL1: { x: 160, y: 108, dir: 'in' }, XTAL2: { x: 160, y: 114, dir: 'in' },
    },
    route: {},
  },
};

/** Whether the board part `d` (its definition, core/circuit-boards.js BOARD_PARTS') is a microcontroller board drawn with
 *  its chip under Show inside. */
export const hasMcuChip = (d) => !!MCU_CHIP[d?.board] && d?.kind === 'board';

/** The board part `d`'s chip's fixed wiring: { chip: { device, package }, pins: [[name, [x, y], side]] (its pins' places), wires:
 *  [{ pin, from (its place: a supply's first pin's), side, name (a header's pin's or a part's), dir, header }] } (a pin to
 *  each of its board's pins and parts, in the chip's pins' order), or null for a board not drawn so. */
export function mcuWiring(d) {
  const c = MCU_CHIP[d?.board];
  if (!c) return null;
  const names = c.names(), pins = (c.form === 'dip' ? dipPads : qfpPads)(names, c.chip);
  const header = new Set((d.pins ?? []).map((q) => q.name)), wires = [], seen = new Set();
  for (const [pin, from, side] of pins) {
    if (seen.has(pin)) continue;
    seen.add(pin);
    const to = [c.as(pin), ...(c.to[pin] ?? [])].filter((n) => n && (header.has(n) || c.points[n]));
    for (const name of new Set(to)) wires.push({ pin, from, side, name, header: header.has(name), dir: header.has(name) ? (/^(5V|3V3|GND|VCC|AREF|VIN)$/.test(name) ? 'pwr' : 'io') : c.points[name].dir });
  }
  return { chip: { device: c.device, package: c.package }, pins, wires };
}

/** The connection point of each of the board part `d`'s wires (`w` mcuWiring's), in their order: { x, y, exit, via }, a
 *  header's pin's on its pad (the nearest of its name's: a GND's), a part's its own; its route `route`'s for that wire ('pin
 *  name'), else for its point's name, else out of the chip by its pin's side, and from a side to a point over or under the
 *  chip along a lane of its own short of it (the farther the pin from the chip's middle, the nearer the point). */
export function mcuPoints(d, w) {
  const c = MCU_CHIP[d.board], a = BOARD_ART[d.art ?? d.board], r = c.chip;
  const mid = { x: r.x + r.w / 2, y: r.y + r.h / 2 }, lanes = {};
  return w.wires.map((x) => {
    const route = c.route[`${x.pin} ${x.name}`] ?? c.route[x.name];
    const at = x.header ? (d.pins ?? []).filter((q) => q.name === x.name).map((q) => ({ x: a.pin1[0] + q.dx * a.pitch, y: a.pin1[1] + q.dy * a.pitch }))
      .sort((u, v) => Math.hypot(u.x - mid.x, u.y - mid.y) - Math.hypot(v.x - mid.x, v.y - mid.y))[0] : c.points[x.name];
    if (route || at.exit) return { ...at, ...route };
    const s = x.side, up = at.y < r.y, down = at.y > r.y + r.h;
    if ((s === 'left' || s === 'right') && (up || down)) {
      const k = `${s} ${up}`, j = (lanes[k] = (lanes[k] ?? -1) + 1);
      return { ...at, exit: s, via: [{ v: at.y + (up ? 1 : -1) * (12 + 2 * j) }] };
    }
    return { ...at, exit: s };
  });
}

/** What Show inside shows of the microcontroller boards of the circuit `m`: { part id: mcuWiring's }. */
export function mcuInsideData(m) {
  const out = {};
  for (const p of m?.parts ?? []) {
    const d = partDef(p.type);
    if (hasMcuChip(d)) out[p.id] = mcuWiring(d);
  }
  return out;
}

/** mcuInsideData's, a line each (the MCP's check_drawing, inside): `Inside uno (Arduino Uno): ATMEGA328P PDIP28, its
 *  pins wired by the board: PC6 → A… RESET, RESET button; PD0 → D0, 16U2 TX; …`. */
export function mcuInsideLines(m) {
  return Object.entries(mcuInsideData(m)).map(([id, w]) => {
    const p = m.parts.find((x) => x.id === id), by = new Map();
    for (const x of w.wires) by.set(x.pin, [...(by.get(x.pin) ?? []), x.name]);
    return `Inside ${boardNodeId(p)} (${partDef(p.type).title}): ${w.chip.device} ${w.chip.package}, its pins wired by the board: ${[...by].map(([pin, to]) => `${pin} → ${to.join(', ')}`).join('; ')}`;
  });
}

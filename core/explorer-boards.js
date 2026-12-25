// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Explorer 16/32 with each processor module (PIM) it comes with, a board of its own each (#5506): one table by the
// board's id (EXPLORERS), read instead of the PIC24's id by what draws it (its part, its chip inside, its parts' tips) and
// by what runs it (the bench's emulator), and its part's definition, the same for them all but for its module's pins. A
// new module is a row here and its board's in core/boards-mcu.js.
//
//   explorerOfBoard('explorer-1632')   // { chip, mark, pim, parts, nc }; null for another board
//
// Isomorphic module, data: no emulator loaded by it (the page draws the board at its start).
import { PIM_PINS, EXPLORER_1632, MU810_PIM_PINS, EXPLORER_1632_MU810, MX360_PIM_PINS, EXPLORER_1632_MX360 } from '../packages/silinx-pic24/src/explorer1632-pins.js';

/** The access headers' holes whose net reaches the PIM through a resistor not fitted: the board's own, whatever its module. */
export const EXPLORER_NC = new Set(['P26', 'P27', 'P73', 'P74']);

/** The Explorer 16/32s, by their boards' ids: `chip` their module's device and `mark` its name on the drawing's chip, in two
 *  lines; `pim` the device's pin on each of the module's 100; `parts` what the board connects to the device's pins (null: a
 *  line that reaches no port); `nc` the headers' holes not connected. */
export const EXPLORERS = {
  'explorer-1632': { chip: 'PIC24FJ1024GB610', mark: ['PIC24FJ', '1024GB610'], pim: PIM_PINS, parts: EXPLORER_1632, nc: EXPLORER_NC },
  'explorer-1632-dspic33': { chip: 'dsPIC33EP512MU810', mark: ['dsPIC33EP', '512MU810'], pim: MU810_PIM_PINS, parts: EXPLORER_1632_MU810, nc: EXPLORER_NC },
  'explorer-1632-pic32': { chip: 'PIC32MX360F512L', mark: ['PIC32MX', '360F512L'], pim: MX360_PIM_PINS, parts: EXPLORER_1632_MX360, nc: EXPLORER_NC },
};
/** The Explorer 16/32 of the board `id` (EXPLORERS'), or null: another board. */
export const explorerOfBoard = (id) => (Object.hasOwn(EXPLORERS, id) ? EXPLORERS[id] : null);

/** The board's model (its buttons, potentiometer, LCD: silinx-pic24's Explorer1632) of a node of the scheduler (its
 *  NodeEngine, around its contract's ContractNode), or null: the bench's emulator's (core/bench-emu-explorer.js). */
export const explorerOf = (adapter) => adapter?.node?.engine?.explorer ?? null;

// the Explorer 16/32 (#5484), seen from above: its I/O pin access headers J46 and J48 (2x25, female, the board's
// schematic, revision 6.3, sheet 2, I/O Pin Access Headers), each hole a PIM's pin (P25 the PIM's pin 25, its silkscreen's
// name) and so a device's (its module's `pim`: the PIC24's P25 is RB10), its pins 1 and 2 at the bottom, its odd pins the right
// row, J48 0.8 inch to the right of J46 (on the board about 0.75); its +3.3V, +5V and GND pins power the breadboard. Not
// connected: what the PIM leaves (MCLR P13, VDDCORE P85, ENVREG P86, X2OSC), the holes whose net reaches the PIM through a
// resistor not fitted (P26 and P27, PGC and PGD; P73 and P74, SOSCI and SOSCO; sheet 1), +9V and VDD_PIM
const J46 = [['P77', 'P76'], ['P79', 'P78'], ['P81', 'P80'], ['P83', 'P82'], ['P85', 'P84'], ['P87', 'P86'], ['P89', 'P88'], ['P91', 'P90'],
  ['P93', 'P92'], ['P95', 'P94'], ['P97', 'P96'], ['P99', 'P98'], ['P1', 'P100'], ['P3', '3V3'], ['P5', 'P4'], ['P7', 'P6'], ['P9', 'P8'],
  ['P11', 'P10'], ['P13', 'P12'], ['GND', 'P14'], ['P17', '3V3'], ['P19', 'P18'], ['P21', 'P20'], ['P23', 'P22'], ['P25', 'P24']];
const J48 = [['P26', 'P27'], ['P28', 'P29'], ['VDD_PIM', 'GND'], ['P32', 'P33'], ['P34', 'P35'], ['GND', '9V'], ['P38', 'P39'], ['P40', 'P41'],
  ['P42', 'P43'], ['P44', 'GND'], ['9V', 'P47'], ['P48', 'P49'], ['P50', 'P51'], ['P52', 'P53'], ['P54', 'P55'], ['P56', 'P57'], ['P58', 'P59'],
  ['P60', 'P61'], ['3V3', 'X2OSC'], ['5V', 'GND'], ['P66', 'P67'], ['P68', 'P69'], ['P70', 'P71'], ['P72', 'P73'], ['P74', 'GND']];

/** The part of the Explorer 16/32 `b` (its core/boards-mcu.js description), made with core/circuit-boards.js's helpers. */
export function explorerPart(b, { pin, mcuPin, mcuMore, onHeaders, power, artSize }) {
  const { pim, nc } = EXPLORERS[b.id], pins = [];
  const add = (name, dx, dy) => {
    const m = /^P(\d+)$/.exec(name), dev = m && !nc.has(name) ? pim[m[1]] : null;
    if (name === '3V3' || name === '5V' || name === 'GND') pins.push(pin(pins.length + 1, name, ...mcuPin(b, name), dx, dy, mcuMore(b, name)));
    else pins.push(pin(pins.length + 1, name, dev ? 'board' : 'nc', dx, dy, dev ? { volts: b.vio, as: dev, ...(b.inputOnly?.includes(dev) ? { inputOnly: true } : {}) } : {}));
  };
  // (each header's pins in its order: 1 its right row's bottom, 2 its left row's)
  for (const [hdr, x] of [[J46, 0], [J48, 8]]) hdr.forEach(([odd, even], r) => { add(odd, x, 0 - r); add(even, x - 1, 0 - r); });
  // (two holes of one device pin, the PIC24's RB10: the PIM's 25 and 34, joined on the PIM)
  const by = new Map();
  for (const p of pins.filter((x) => x.as)) by.set(p.as, [...(by.get(p.as) ?? []), p.n]);
  const same = [...by.values()].filter((ns) => ns.length > 1);
  // (no shield: its buttons and display are its own, core/processor-shield.js)
  return { type: b.id, title: b.name, kind: 'board', board: b.id, vio: b.vio, prefix: 'X', size: artSize(b.id),
    shield: false, pins: onHeaders(pins, [['J46', 50], ['J48', 50]]), bridges: [...power(pins), ...same] };
}

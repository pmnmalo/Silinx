// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// One description of each board, of any device class (#5496, docs/SPECIFICATION.md "The device classes"): its name, its class,
// its clocks and its pins, each with its I/O standard and its level, whichever table they are told in: an FPGA board's
// resources (core/devices.js BOARDS), a processor board's row (core/boards-mcu.js MCU_BOARDS). What asks a board of its pins
// asks here (the bench's check, core/bench-check.js), not the tables. Isomorphic module.
import { resolveBoard } from './devices.js';
import { boardKind, mcuBoard } from './boards-mcu.js';
import { classOf } from './device-classes.js';
import { deviceFamily } from '../packages/silinx-fpga/src/parts.js';

// the standards whose names do not say their voltage as a number (#9910): the Spartan-3E's LVTTL, the iCE40's SB_LVCMOS (its
// boards' banks at 3.3 V), the ECP5's SSTL135_I (the OrangeCrab's DDR3 bank)
const VOLTS = { LVTTL: 3.3, SB_LVCMOS: 3.3, SSTL135_I: 1.35 };
// an I/O standard's voltage: LVCMOS33 3.3, LVCMOS15H 1.5, Quartus's "2.5 V" and "3.3-V LVTTL"; null: none given, or not known
// (#9910: never a guess)
function ioVolts(std) {
  const m = /^LVCMOS(\d)(\d)/.exec(std ?? '') ?? /^(\d)\.(\d+)[ -]V\b/.exec(std ?? '');
  return m ? Number(`${m[1]}.${m[2]}`) : VOLTS[std] ?? null;
}

// a clock's frequency by its period as a resource says it ('20 ns'), or null
const hzOf = (period) => { const m = /^([\d.]+)\s*ns$/.exec(period ?? ''); return m ? Math.round(1e9 / Number(m[1])) : null; };

// an FPGA board's (a pin of two resources: named by the first, its standard the last's)
function fpgaBoard({ board, device, resources }) {
  const pins = new Map();
  for (const r of resources) {
    for (const p of r.pins) {
      // (a pin's own standard, else its resource's, #9910)
      const id = String(p).toUpperCase(), std = r.pinIostandards?.[p] || r.iostandard || null;
      pins.set(id, { id, label: pins.get(id)?.label ?? (r.label || r.name), std, volts: ioVolts(std) });
    }
  }
  const kind = deviceFamily(device);
  return { id: board.id, name: board.name, class: classOf(kind), kind, pins,
    clocks: resources.filter((r) => r.group === 'Clock').map((r) => ({ name: r.name, pin: String(r.pins[0]).toUpperCase(), hz: hzOf(r.extra?.period) })) };
}

// a processor board's (its clock its chip's own: no pin of the board)
const mcu = (b) => ({ id: b.id, name: b.name, class: 'mcu', kind: boardKind(b), pins: new Map(b.pins.map((id) => [id, { id, label: null, std: null, volts: b.vio ?? null }])),
  clocks: [{ name: b.mcu, pin: null, hz: b.clockHz }] });

/**
 * The board `id`'s description (`variant`: an FPGA board's), or null for no such board: { id, name, class (core/
 * device-classes.js), kind (its FPGA's family, its microcontroller's kind), clocks: [{ name, pin (null: no pin of the board),
 * hz (null: not said) }], pins: a Map by the pin's name (an FPGA's package pin in capitals, a processor board's own), each
 * { id, label (what the board has there; null: not said), std (its I/O standard, or null), volts (its level; null: not
 * known) } }.
 */
export function boardDescription(id, { variant } = {}) {
  const b = mcuBoard(id);
  if (b) return mcu(b);
  const r = id ? resolveBoard(id, { variant }) : null;
  return r && fpgaBoard(r);
}

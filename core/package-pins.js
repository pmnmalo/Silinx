// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A package's pins as Silinx knows them (#8049): the bonded user I/O of each package it ships a device description of
// (core/package-io.js, generated), else of each Spartan-3, -3E, -3A, -3AN and -3A DSP package by Xilinx's pinout tables
// (core/package-io-s3.js, generated, #8212: with its input-only pins and its global clocks' pins), else of each
// Spartan-6 package by Xilinx's package files (core/package-io-s6.js, generated, #8120: with its global clocks' pins), else of each 7-series and Zynq-7000 package by Xilinx's package files
// (core/package-io-xc7.js, generated, #8057: with its clock-capable pins), else of each Virtex-4, -5 and -6 package by
// them (core/package-io-virtex.js, generated, #8212: with its global clocks' pins), the XC4VLX15 FF676, which has none, by Xilinx's
// UG075 (core/package-io-ug075.js, generated, #11180), else of each GateMate package by Cologne
// Chip's pin lists (core/package-io-gatemate.js, generated, #8124: its pins named by function, IO_SB_A8, as its chip part
// names its balls; with its clock inputs' pins), else of each Gowin package by Apicula's chip databases
// (core/package-io-gowin.js, generated, #8057: with its global clocks' pins), else of each ECP5 package by Project
// Trellis's databases (core/package-io-ecp5.js, generated, #8057: with its primary clocks' pins), else of each MachXO2 and
// MachXO3 package by them (core/package-io-machxo.js: its configuration's pins last), else of each CrossLink-NX and
// Certus-NX package by Project Oxide's database (core/package-io-nexus.js, generated, #9212: its configuration's pins last,
// with its primary clocks' pins), else of each iCE40 package by
// nextpnr's iCE40 chip databases (core/package-io-ice40.js, generated, #8057: with its global buffers' pads), else of each
// Intel package by Intel's pin-out files (core/package-io-intel.js, generated, #8057: its pins named PIN_A8, as Quartus
// names them; its input-only pins, a Cyclone IV's dedicated clock inputs; with its clock inputs' pins), else the
// pins a board
// of that device wires (its resources': LEDs,
// switches, buttons, connectors, every family's boards, core/boards*.js), each a user I/O by its board's use; and a
// default pin for each of a top's port bits on a bare chip of such a package, when the pins it was given are another
// package's (an FPGA example made on another device with no board): a clock on the oscillator's pin of a board of that
// device (a global clock's pin), else on the package's first global clock's P pin (#8120; a Spartan-3's first GCLK P
// pin, #8212; a Virtex's first GC P pin,
// #8212; a 7-series package's first MRCC P pin, #8057; a GateMate's CLK0's, #8124; a Gowin's first GCLKT pin; an ECP5's, a MachXO's or a Nexus's first PCLKT pin; an iCE40's first GBIN pad; an Intel's first clock input's P pin), the other inputs on the
// input-only pins first, then on the I/O pins, the outputs on the I/O pins, each in the pins' natural order.
// Isomorphic module.
import { PACKAGE_IO } from './package-io.js';
import { PACKAGE_IO_S3 } from './package-io-s3.js';
import { PACKAGE_IO_S6 } from './package-io-s6.js';
import { PACKAGE_IO_XC7 } from './package-io-xc7.js';
import { PACKAGE_IO_VIRTEX } from './package-io-virtex.js';
import { PACKAGE_IO_UG075 } from './package-io-ug075.js';
import { PACKAGE_IO_GATEMATE } from './package-io-gatemate.js';
import { PACKAGE_IO_GOWIN } from './package-io-gowin.js';
import { PACKAGE_IO_ECP5 } from './package-io-ecp5.js';
import { PACKAGE_IO_MACHXO } from './package-io-machxo.js';
import { PACKAGE_IO_ICE40 } from './package-io-ice40.js';
import { PACKAGE_IO_INTEL } from './package-io-intel.js';
import { PACKAGE_IO_NEXUS } from './package-io-nexus.js';
import { BOARDS, resolveBoard } from './devices.js';

const lc = (s) => String(s ?? '').toLowerCase();
const list = (s) => (s ? s.split(' ') : []);
// a pin's natural order: its letters, then its number (A2 before A10; PIN_A8)
const key = (p) => { const m = /^(.*?)(\d+)$/.exec(p); return m ? [m[1], Number(m[2])] : [p, 0]; };
const natural = (a, b) => { const x = key(a), y = key(b); return x[0].length - y[0].length || (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0) || x[1] - y[1]; };

// the boards of the device (its part and package), each as its variant resolves it ({ board, device, resources })
function* boardsOf(device, boards = BOARDS) {
  for (const b of boards) {
    for (const v of [undefined, ...(b.variants ?? []).map((x) => x.id)]) {
      const r = resolveBoard(b.id, { variant: v, boards });
      if (r && lc(r.device?.part) === lc(device?.part) && lc(r.device?.package) === lc(device?.package)) yield r;
    }
  }
}

/** The pins Silinx knows of the device's package (`device`: { part, package }): { io: [pin], input: [pin], clock: [pin]
 *  (its global clocks', when its package file says them), from: its device description's ('description'), its package
 *  file's ('package file') or its board's (its name: the pins it wires) }, or null. `boards`: the boards it looks in
 *  (every board's device has a package file since #8212: another list tests a board's alone). */
export function packagePins(device, { boards = BOARDS } = {}) {
  const k = `${lc(device?.part)}-${lc(device?.package)}`, r = PACKAGE_IO[k], s6 = PACKAGE_IO_S3[k] ?? PACKAGE_IO_S6[k] ?? PACKAGE_IO_XC7[k] ?? PACKAGE_IO_VIRTEX[k] ?? PACKAGE_IO_UG075[k] ?? PACKAGE_IO_GATEMATE[k] ?? PACKAGE_IO_GOWIN[k] ?? PACKAGE_IO_ECP5[k] ?? PACKAGE_IO_MACHXO[k] ?? PACKAGE_IO_NEXUS[k] ?? PACKAGE_IO_ICE40[k] ?? PACKAGE_IO_INTEL[k];
  if (r) return { io: list(r.io), input: list(r.input), clock: list(s6?.clock), from: 'description' };
  if (s6) return { io: list(s6.io), input: list(s6.input), clock: list(s6.clock), from: 'package file' };
  // (a board's: its resources' pins but its clocks', an input's input only, the others both ways)
  const io = new Set(), input = new Set(), clocks = new Set();
  let from = null;
  for (const b of boardsOf(device, boards)) {
    from ??= b.board.name;
    for (const x of b.resources) for (const p of x.pins ?? []) (x.group === 'Clock' ? clocks : x.dir === 'in' ? input : io).add(String(p).toUpperCase());
  }
  // (a pin both ways on one board, input only on another: both ways; an oscillator's on any board: none)
  for (const p of io) input.delete(p);
  for (const p of clocks) { io.delete(p); input.delete(p); }
  return from && io.size + input.size ? { io: [...io].sort(natural), input: [...input].sort(natural), clock: [], from } : null;
}

/** The oscillator's pin of a board of the device `device` (its part and package; any variant's), or null: a global
 *  clock's pin. */
export function boardClockPin(device) {
  for (const r of boardsOf(device)) {
    const clk = r.resources.find((x) => x.group === 'Clock' && x.dir === 'in' && x.pins?.length);
    if (clk) return String(clk.pins[0]).toUpperCase();
  }
  return null;
}

/**
 * The default pins of a top's port bits `bits` ([{ key ('sw<0>'), dir ('in' | 'out'), clock }]) on the device `device`:
 * { locs: { key: pin }, missing: [key] (no pin for it: a clock with no board's oscillator pin nor global clock's pin
 * known, or the package's pins all taken), from (packagePins's) }, or null when Silinx knows not the device's package; `on` (a Set of pin names,
 * upper case): the pins it may take, those its chip part draws (a package drawn with fewer pins than it has).
 */
export function defaultPins(device, bits, { on = null } = {}) {
  const known = packagePins(device);
  if (!known) return null;
  const drawn = (l) => (on ? l.filter((x) => on.has(x)) : l);
  const pins = { io: drawn(known.io), input: drawn(known.input), from: known.from };
  // (a board's oscillator's pin, else the package's first global clock's)
  const clock = [boardClockPin(device), ...(known.clock ?? [])].find((p) => p && (!on || on.has(p))) ?? null, used = new Set(clock ? [clock] : []), locs = {}, missing = [];
  const take = (pool) => { const p = pool.find((x) => !used.has(x)); if (p) used.add(p); return p ?? null; };
  // (the clocks first, then the other inputs, then the outputs)
  const order = [...bits.filter((b) => b.clock), ...bits.filter((b) => !b.clock && b.dir === 'in'), ...bits.filter((b) => b.dir === 'out')];
  let clockTaken = false;
  for (const b of order) {
    const p = b.clock ? (clockTaken || !clock ? null : clock) : take(b.dir === 'in' ? [...pins.input, ...pins.io] : pins.io);
    if (b.clock && p) clockTaken = true;
    if (p) locs[b.key] = p; else missing.push(b.key);
  }
  return { locs, missing, from: pins.from };
}

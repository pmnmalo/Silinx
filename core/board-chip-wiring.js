// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A board's own chip under the Circuit editor's Show inside (#8225, web/js/circuit-draw-board-chip.js): its FPGA drawn
// where the board's drawing has it, in its real package (core/circuit-parts.js chipPart: a BGA's balls, a QFP's leads), a
// connection point on each of the board's I/O (its LEDs, switches, buttons, its display's segments and anodes, its
// clocks, its connectors' pins) and a wire from each pin a port of the design is on (its device's constraints, as I/O
// Pin Planning sets them) to the I/O it drives or reads. The wires are the constraints': read only in the Circuit editor.
// The boards drawn so: BOARD_CHIP's (the Spartan-3E boards first, core/board-chip-s3.js). In the board's drawing's coordinates (core/circuit-boards.js
// BOARD_ART). Isomorphic module.
import { BOARDS } from './boards.js';
import { chipPart, partDefOf } from './circuit-parts.js';
import { BOARD_ART } from './circuit-boards.js';
import { boardNodeId } from './bench-circuit.js';
import { S3_CHIPS } from './board-chip-s3.js';
import { S6_CHIPS } from './board-chip-s6.js';
import { ICE40_CHIPS } from './board-chip-ice40.js';
import { ECP5_CHIPS } from './board-chip-ecp5.js';
import { GOWIN_CHIPS } from './board-chip-gowin.js';
import { XC7_CHIPS } from './board-chip-xc7.js';
import { OTHER_CHIPS } from './board-chip-other.js';
import { INTEL_CHIPS } from './board-chip-intel.js';
import { mcuInsideData, mcuInsideLines } from './board-chip-mcu.js';

const up = (s) => String(s ?? '').toUpperCase();
// each board drawn with its chip, by family (each file's header says how its chip and its points are written; a chip the
// board's drawing turns, its `rot`, degrees clockwise about its centre, and `mirror`, left to right before it, #8553:
// core/board-chip-route.js turnPoint)
export const BOARD_CHIP = { ...S3_CHIPS, ...S6_CHIPS, ...ICE40_CHIPS, ...ECP5_CHIPS, ...GOWIN_CHIPS, ...XC7_CHIPS, ...OTHER_CHIPS, ...INTEL_CHIPS };

/** The board `id`'s (core/boards.js) own chip as a part's type (chip:<part>-<package>): `device` its project's ({ part,
 *  package }: a Basys2-100's XC3S100E), else the board's own; null for a board with no FPGA's. */
export function boardChipType(id, device = null) {
  const dev = device?.part && device?.package ? device : BOARDS.find((x) => x.id === id)?.device;
  return dev?.part && dev?.package && chipPart(dev.part, dev.package) ? `chip:${dev.part}-${dev.package}`.toLowerCase() : null;
}

/** The I/O of a board part `d` (its definition: core/circuit-boards.js BOARD_PARTS'): each package pin the board wires to
 *  something of its own, { loc (upper case), name, dir, res, k } a part's (a resource's pin: LED0, MCLK), or { loc, name,
 *  dir: 'inout', header: true } a connector's (its silkscreen's name, JA1); a connector's pin first (a Pmod's resource's
 *  pins are its pins), each package pin once. */
export function boardIo(d) {
  const board = BOARDS.find((b) => b.id === d?.board);
  const out = [], seen = new Set();
  for (const q of d?.pins ?? []) {
    if (!q.loc || q.onboard || seen.has(up(q.loc))) continue;
    seen.add(up(q.loc));
    out.push({ loc: up(q.loc), name: q.name, dir: 'inout', header: true });
  }
  for (const r of board?.resources ?? []) {
    (r.pins ?? []).forEach((loc, k) => {
      if (!loc || seen.has(up(loc))) return;
      seen.add(up(loc));
      out.push({ loc: up(loc), name: `${r.name.toUpperCase()}${r.pins.length > 1 ? k : ''}`, dir: r.dir ?? 'inout', res: r.name, k });
    });
  }
  return out;
}

/** What a board part `d` shows inside: its chip ({ type, device, package }: `device` its project's, else the board's), its
 *  I/O (boardIo's, each with its `port`: the design's on its pin, `sig` core/bench-signals.js partSignals' of the part, or
 *  null) and its wires, the I/O a port is on; null for a board with no FPGA. */
export function chipWiring(d, sig = null, device = null) {
  const type = boardChipType(d?.board, device);
  if (!type) return null;
  const [, part, pkg] = type.match(/^chip:(.+)-([^-]+)$/);
  const io = boardIo(d).map((x) => ({ ...x, port: sig?.[x.loc] ?? null }));
  return { chip: { type, device: up(part), package: up(pkg) }, io, wires: io.filter((x) => x.port) };
}

// (the Board Emulator's places a connection point is by: a part's kind and its resource)
const PLACED = { led: 'led', sw: 'sw', btn: 'btn', digit: 'an' };

/** The connection points of the board part `d`'s I/O (`io` chipWiring's) on its drawing, `places` the Board Emulator's:
 *  { 'res k' | header's name: { x, y, exit, via, i } }. */
export function chipPoints(d, io, places) {
  const id = d.art ?? d.board, c = BOARD_CHIP[id], a = BOARD_ART[id], out = {};
  for (const x of io) {
    if (x.header) {
      const q = d.pins.find((p) => p.name === x.name);
      if (q) out[x.name] = { x: a.pin1[0] + q.dx * a.pitch, y: a.pin1[1] + q.dy * a.pitch, exit: 'top' };
      continue;
    }
    const own = c.points[`${x.res} ${x.k}`];
    if (own) { out[`${x.res} ${x.k}`] = own; continue; }
    // (by its part's place: its kind's offset from the part's top middle, its lanes, its index among them)
    // (a part placed by its resource: the Spartan-3E Starter Kit's BTN_NORTH…, or named by its pin (the iCEBreaker's
    // LEDG_N, the UPduino's rgb_n1), else by its kind's)
    const placed = (p) => PLACED[p.kind] && (p.part ? p.part === x.res || p.part === `${x.res}${x.k}` : (p.res ?? PLACED[p.kind]) === x.res && (p.k ?? 0) === x.k);
    const q = places.find(placed), r = c.points[x.res];
    if (q && r) out[`${x.res} ${x.k}`] = { x: q.x + (r.dx ?? 0), y: q.y + (r.y ?? 0), exit: r.exit ?? 'bottom', via: typeof r.via === 'function' ? r.via(x.k) : r.via, i: x.k };
  }
  return out;
}

// (ports in their order: led<2> before led<10>)
const byPort = (a, b) => a.port.localeCompare(b.port, 'en', { numeric: true });

/** What Show inside shows of the boards of the circuit `m` drawn with their chip (BOARD_CHIP's): { part id: chipWiring's }, a
 *  microcontroller board's its fixed wiring (core/board-chip-mcu.js mcuWiring's);
 *  `sig` partSignals' (core/bench-signals.js), by part id; `sys` the System the bench is (its nodes' devices: the chip's
 *  part). */
export function insideData(m, sig, sys = null) {
  const out = {};
  for (const p of m?.parts ?? []) {
    const d = partDefOf(p);
    if (d?.kind !== 'board' || !BOARD_CHIP[d.art ?? d.board]) continue;
    const w = chipWiring(d, sig?.[p.id] ?? null, (sys?.nodes ?? []).find((n) => n.id === boardNodeId(p))?.device);
    if (w) out[p.id] = w;
  }
  return { ...out, ...mcuInsideData(m) };
}

/** insideData's, a line each (the MCP's check_drawing, inside): `Inside fpga (Digilent Basys2): XC3S250E CP132, its pins
 *  wired to the board's I/O: B8 → MCLK (clk), …; 35 of the board's I/O with no port`. */
export function insideLines(m, sig, sys = null) {
  const mcu = mcuInsideData(m);
  return [...Object.entries(insideData(m, sig, sys)).filter(([id]) => !mcu[id]).map(([id, w]) => {
    const p = m.parts.find((x) => x.id === id), wires = [...w.wires].sort(byPort);
    const head = `Inside ${boardNodeId(p)} (${partDefOf(p).title}): ${w.chip.device} ${w.chip.package}`;
    return wires.length ? `${head}, its pins wired to the board's I/O: ${wires.map((x) => `${x.loc} → ${x.name} (${x.port})`).join(', ')}; ${w.io.length - wires.length} of the board's I/O with no port`
      : `${head}, no pin wired: no port on the board's I/O (its constraints)`;
  }), ...mcuInsideLines(m)];
}

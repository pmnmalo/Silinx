// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A board's own chip under the Circuit editor's Show inside (#8225, web/js/circuit-draw-board-chip.js): its FPGA drawn
// where the board's drawing has it, in its real package (core/circuit-parts.js chipPart: a BGA's balls, a QFP's leads), a
// connection point on each of the board's I/O (its LEDs, switches, buttons, its display's segments and anodes, its
// clocks, its connectors' pins) and a wire from each pin a port of the design is on (its device's constraints, as I/O
// Pin Planning sets them) to the I/O it drives or reads. The wires are the constraints': read only in the Circuit editor.
// The boards drawn so: BOARD_CHIP's (the Basys2 first). In the board's drawing's coordinates (core/circuit-boards.js
// BOARD_ART). Isomorphic module.
import { BOARDS } from './boards.js';
import { chipPart, partDefOf } from './circuit-parts.js';
import { boardNodeId } from './system-circuit.js';

const up = (s) => String(s ?? '').toUpperCase();
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// each board drawn with its chip: the chip's place over its drawing's own (x, y its top left, w, h), and the connection
// points of the I/O its drawing's parts do not place (web/js/circuit-draw-board-chip.js places an LED's, a switch's, a
// button's and a digit's anode by the emulator's places): { 'res k': { x, y, exit, via } }, exit the chip's side a wire
// leaves by (else the side toward the point), via the lanes it runs along on its way ([{ v, d }]: a coordinate, x and y
// in turn, the first across its exit's way; d each next wire's step, toward the chip)
export const BOARD_CHIP = {
  basys2: {
    chip: { x: 398, y: 220, w: 58, h: 58 }, ref: 'IC3',
    points: {
      // (the display's segment lines CA…CG and DP on its left edge, reached from above its names; its anodes on its digits'
      // tops, from a lane over the display; the buttons from the channel left of the display, under its anodes' names)
      ...Object.fromEntries(range(8, (i) => [i < 7 ? `seg ${i}` : 'dp 0', { x: 589, y: 381 + i * 8, exit: 'right', via: [{ v: 344 - 3 * i }, { v: 588 - 3 * i }] }])),
      an: { y: -2, exit: 'right', via: [{ v: 350, d: 4 }] },
      btn: { y: 2, exit: 'bottom', via: [{ v: 560, d: -3.5 }, { v: 458, d: 3 }] },
      led: { dx: -12, y: 5 }, sw: { dx: 17, y: 4 },
      'mclk 0': { x: 448, y: 129, exit: 'top' }, 'uclk 0': { x: 620, y: 302 },
      // (the VGA connector J2's pins on its left edge, the PS/2 connector J1's on its right one)
      ...Object.fromEntries(['vga_red 0', 'vga_red 1', 'vga_red 2', 'vga_green 0', 'vga_green 1', 'vga_green 2', 'vga_blue 0', 'vga_blue 1', 'vga_hsync 0', 'vga_vsync 0'].map((k, i) => [k, { x: 726, y: 160 + i * 13 }])),
      'ps2_clk 0': { x: 54, y: 135 }, 'ps2_data 0': { x: 54, y: 147 },
    },
  },
};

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
    if (!q.loc || seen.has(up(q.loc))) continue;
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

// (ports in their order: led<2> before led<10>)
const byPort = (a, b) => a.port.localeCompare(b.port, 'en', { numeric: true });

/** What Show inside shows of the boards of the circuit `m` drawn with their chip (BOARD_CHIP's): { part id: chipWiring's };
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
  return out;
}

/** insideData's, a line each (the MCP's check_drawing, inside): `Inside fpga (Digilent Basys2): XC3S250E CP132, its pins
 *  wired to the board's I/O: B8 → MCLK (clk), …; 35 of the board's I/O with no port`. */
export function insideLines(m, sig, sys = null) {
  return Object.entries(insideData(m, sig, sys)).map(([id, w]) => {
    const p = m.parts.find((x) => x.id === id), wires = [...w.wires].sort(byPort);
    const head = `Inside ${boardNodeId(p)} (${partDefOf(p).title}): ${w.chip.device} ${w.chip.package}`;
    return wires.length ? `${head}, its pins wired to the board's I/O: ${wires.map((x) => `${x.loc} → ${x.name} (${x.port})`).join(', ')}; ${w.io.length - wires.length} of the board's I/O with no port`
      : `${head}, no pin wired: no port on the board's I/O (its constraints)`;
  });
}

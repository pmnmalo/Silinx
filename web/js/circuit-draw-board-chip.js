// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A board's own chip under the Circuit editor's Show inside (#8225, core/board-chip-wiring.js): over its drawing's chip,
// its FPGA in its real package (its balls or leads; those a port is on lit), a connection point on each of the board's
// I/O (an LED's, a switch's, a button's and a digit's anode by the Board Emulator's places, the others' BOARD_CHIP's, a
// connector's pins its pads), filled where a port of the design is, hollow where none is, and a wire from each pin a port
// is on to its point (core/board-chip-route.js), an input's, an output's or a connector's colour; each with its tip (its
// port, its pin, its I/O). Read only: no wire is the circuit's; a double click on the chip opens I/O Pin Planning
// (web/js/circuit-part-menu.js). A chip the drawing turns, turned as much (#8553). In the board's drawing's coordinates
// (web/js/circuit-draw-board.js draws it).
import { sv } from './dom.js';
import { BOARD_ART } from '/core/circuit-boards.js';
import { BOARD_CHIP, chipWiring } from '/core/board-chip-wiring.js';
import { chipPads, routeWires, turnPoint, turnedBox } from '/core/board-chip-route.js';

// (the Board Emulator's places a connection point is by: a part's kind and its resource)
const PLACED = { led: 'led', sw: 'sw', btn: 'btn', digit: 'an' };

/** Whether the board part `d` is drawn with its chip under Show inside. */
export const hasBoardChip = (d) => !!BOARD_CHIP[d?.art ?? d?.board];

/** The connection points of the board part `d`'s I/O (`io` chipWiring's) on its drawing, `places` the Board Emulator's:
 *  { 'res k' | header's name: { x, y, exit, via, i } }. */
function chipPoints(d, io, places) {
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

/** The chip of the board part `d` (`board` core/boards.js's, `places` its Board Emulator's places) drawn into its drawing's
 *  group `art`: its body, its pins, its I/O's connection points and its wires; `sig` the design's signals at its package
 *  pins (partSignals'), `device` its project's ({ part, package }). */
export function drawBoardChip(art, d, places, sig = null, device = null) {
  const c = BOARD_CHIP[d.art ?? d.board], w = chipWiring(d, sig, device);
  const pads = w && chipPads(w.chip.type, c.chip);
  if (!pads) return;
  const r = c.chip, at = chipPoints(d, w.io, places), key = (x) => (x.header ? x.name : `${x.res} ${x.k}`);
  // (a chip the drawing turns, #8553: its body turned and mirrored as it is, its pins turned with it (chipPads), its
  // marking above the box it covers, its wires out of that box's sides)
  const box = turnedBox(r), cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const turn = [r.rot ? `rotate(${r.rot} ${cx} ${cy})` : '', r.mirror ? `translate(${2 * cx} 0) scale(-1 1)` : ''].filter(Boolean).join(' ');
  const g = sv('g', { class: 'circ-board-chip', 'data-chip': w.chip.type, ...(r.rot ? { 'data-rot': r.rot } : {}), ...(r.mirror ? { 'data-mirror': 'true' } : {}) });
  // (its body over the drawing's, its marking above it, its pin 1's dot)
  g.append(sv('rect', { x: r.x - 1, y: r.y - 1, width: r.w + 2, height: r.h + 2, rx: 2, class: 'circ-board-chip-body', ...(turn ? { transform: turn } : {}) }),
    sv('text', { x: box.x + box.w / 2, y: box.y - 3, 'text-anchor': 'middle', class: 'circ-board-chip-name' }, `${w.chip.device} ${w.chip.package}${c.ref ? ` (${c.ref})` : ''}`),
    sv('title', {}, `${w.chip.device} ${w.chip.package}`));
  const wired = w.wires.filter((x) => at[key(x)] && pads.pins.has(x.loc));
  const paths = routeWires(box, wired.map((x) => ({ from: pads.pins.get(x.loc), to: at[key(x)] })));
  wired.forEach((x, n) => g.append(sv('polyline', { points: paths[n].map(([px, py]) => `${+px.toFixed(2)},${+py.toFixed(2)}`).join(' '), class: `circ-chip-wire circ-chip-${x.dir === 'in' ? 'in' : x.dir === 'out' ? 'out' : 'io'}`, 'data-pin': x.loc, 'data-io': x.name },
    sv('title', {}, `${x.port}: ${x.loc} → ${x.name}`))));
  // (its pins over the wires: a ball's or a lead's, lit where a port is)
  const used = new Set(wired.map((x) => x.loc)), rad = Math.max(0.6, pads.pitch * 0.32);
  for (const [name, [x, y]] of pads.pins) g.append(sv('circle', { cx: +x.toFixed(2), cy: +y.toFixed(2), r: +rad.toFixed(2), class: `circ-board-chip-pin${used.has(name) ? ' used' : ''}` }, sv('title', {}, name)));
  const [dx, dy] = turnPoint(r, [r.x + 1.5, r.y + 1.5]);
  g.append(sv('circle', { cx: +dx.toFixed(2), cy: +dy.toFixed(2), r: 0.8, class: 'circ-board-chip-dot' }));
  for (const x of w.io) {
    const p = at[key(x)];
    if (!p) continue;
    g.append(sv('circle', { cx: p.x, cy: p.y, r: 2.6, class: `circ-chip-point${x.port ? ' used' : ''}`, 'data-io': x.name }, sv('title', {}, `${x.name} (${x.loc})${x.port ? ` — ${x.port}` : ''}`)));
  }
  art.append(g);
}

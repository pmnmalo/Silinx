// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A microcontroller board's own chip under the Circuit editor's Show inside (#8225, core/board-chip-mcu.js): over its
// drawing's chip, its microcontroller in its real package (a DIP's two rows, a QFP's four sides), a connection point on each
// of its headers' pins and parts it is wired to, and the board's fixed wiring, a wire from each pin to each of them
// (core/board-chip-route.js), a header pin's green, the supply's red, an LED's orange, an input's cyan; each with its tip
// (`PB5 → D13`). Read only: no wire is the circuit's; a double click on the chip opens the program
// (web/js/circuit-part-menu.js). In the board's drawing's coordinates (web/js/circuit-draw-board.js draws it).
import { sv } from './dom.js';
import { MCU_CHIP, MCU_LANES, mcuWiring, mcuPoints } from '/core/board-chip-mcu.js';
import { routeWires, turnPoint, turnedBox } from '/core/board-chip-route.js';

/** The chip of the microcontroller board part `d` drawn into its drawing's group `art`: its body, its pins, its wiring's
 *  connection points and its wires. */
export function drawMcuChip(art, d) {
  const w = mcuWiring(d);
  if (!w) return;
  const r = MCU_CHIP[d.board].chip, box = turnedBox(r), cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const at = mcuPoints(d, w);
  const g = sv('g', { class: 'circ-board-chip', 'data-chip': `${w.chip.device} ${w.chip.package}`, 'data-mcu': 'true' });
  // (its body over the drawing's, its marking above it, its pin 1's dot)
  g.append(sv('rect', { x: r.x - 1, y: r.y - 1, width: r.w + 2, height: r.h + 2, rx: 2, class: 'circ-board-chip-body', ...(r.rot ? { transform: `rotate(${r.rot} ${cx} ${cy})` } : {}) }),
    sv('text', { x: cx, y: box.y - 3, 'text-anchor': 'middle', class: 'circ-board-chip-name' }, `${w.chip.device} ${w.chip.package}`),
    sv('title', {}, `${w.chip.device} ${w.chip.package}`));
  const paths = routeWires(box, w.wires.map((x, n) => ({ from: x.from, to: at[n] })), MCU_LANES);
  w.wires.forEach((x, n) => g.append(sv('polyline', { points: paths[n].map(([px, py]) => `${+px.toFixed(2)},${+py.toFixed(2)}`).join(' '), class: `circ-chip-wire circ-chip-${x.dir}`, 'data-pin': x.pin, 'data-io': x.name },
    sv('title', {}, `${x.pin} → ${x.name}`))));
  // (its pins over the wires, those the board wires lit)
  const used = new Set(w.wires.map((x) => x.from));
  for (const [name, xy] of w.pins) g.append(sv('circle', { cx: +xy[0].toFixed(2), cy: +xy[1].toFixed(2), r: 1.6, class: `circ-board-chip-pin${used.has(xy) ? ' used' : ''}` }, sv('title', {}, name)));
  // (its pin 1's dot inside the body by it)
  const [, p1] = w.pins[0], [p1x, p1y] = turnPoint({ ...r, rot: -(r.rot ?? 0) }, p1), dot = turnPoint(r, [p1x + Math.sign(cx - p1x) * 4, p1y + Math.sign(cy - p1y) * 4]);
  g.append(sv('circle', { cx: dot[0], cy: dot[1], r: 1.2, class: 'circ-board-chip-dot' }));
  // (a connection point on each header pin and part it is wired to, once)
  const points = new Map(w.wires.map((x, n) => [x.name, at[n]]));
  for (const [name, p] of points) g.append(sv('circle', { cx: p.x, cy: p.y, r: 2.6, class: 'circ-chip-point used', 'data-io': name }, sv('title', {}, name)));
  art.append(g);
}


// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The BBC micro:bit v2's front drawn as it is (#6646's phase 2, #5636), from the micro:bit's assembly drawing (Avnet's
// "Assembly drawing Microbit", 1.48, the micro:bit Foundation's hardware pages): 51.60 × 42.00 mm at 8 pixels a
// millimetre. Its black PCB with its light grey flashes at the top left and its A and B triangles; the gold touch logo
// at the top, the microphone's hole and LED to the right of it, the USB socket's holes above it; the 5 × 5 red LEDs, 4 mm
// apart (columns 17.80 to 33.80 mm, rows 14.00 to 30.00 mm); buttons A and B (6 mm, at 5.86 and 45.74 mm, 21.04 mm
// down), a small hole outside each; the edge connector: its five rings (0, 1, 2, 3V, GND; 4 mm holes at 4.21, 14.37,
// 25.80, 37.23 and 47.39 mm, 35.14 mm down), its strips 1.27 mm apart between them, the notches under the rings. Its
// colours are the theme's variables (--mb-…, web/css/system-editor.css). The Board Emulator draws it alone; the Circuit
// editor's part plugs it into an edge connector's breakout, its pins a row 0.1 inch apart under it (core/circuit-boards.js
// BOARD_ART, MICROBIT_EDGE's order).
import { svgText } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS } from '/core/circuit-boards.js';

const K = 8;   // (pixels a millimetre)
const C = Object.fromEntries(['pcb', 'silk', 'gold', 'metal', 'cap', 'led', 'hole', 'breakout', 'pin'].map(k => [k, `var(--mb-${k})`]));
const W = 51.6 * K, H = 42 * K;
const RINGS = { P0: 4.21, P1: 14.37, P2: 25.8, '3V': 37.23, GND: 47.39 };
const RING_Y = 35.14;
// the strips between the rings, left to right (the micro:bit Foundation's edge connector's table), 1.27 mm apart, each
// group in the middle between its two rings; P3 and a GND strip alone at the ends
const GROUPS = [['P4', 'P5', 'P6', 'P7'], ['P8', 'P9', 'P10', 'P11', 'P12'], ['P13', 'P14', 'P15', 'P16', '3V'], ['3V', 'P19', 'P20', 'GND']];
const RX = Object.values(RINGS);
const STRIPS = [['P3', 1.0], ...GROUPS.flatMap((g, i) => g.map((p, k) => [p, (RX[i] + RX[i + 1]) / 2 + (k - (g.length - 1) / 2) * 1.27])), ['GND', 50.6]];
const mm = v => +(v * K).toFixed(2);
const rect = (x, y, w, h, fill, rx = 0) => `<rect x="${mm(x)}" y="${mm(y)}" width="${mm(w)}" height="${mm(h)}" rx="${mm(rx)}" fill="${fill}"/>`;
const circle = (x, y, r, fill) => `<circle cx="${mm(x)}" cy="${mm(y)}" r="${mm(r)}" fill="${fill}"/>`;
const poly = (pts, fill) => `<polygon points="${pts.map(([x, y]) => `${mm(x)},${mm(y)}`).join(' ')}" fill="${fill}"/>`;

/** The LED (x, y) of the display's (0 to 4 each): its centre in pixels. */
export const microbitLedAt = (x, y) => ({ x: mm(17.8 + 4 * x), y: mm(14 + 4 * y) });
/** Buttons A and B: [name, pin, centre x, centre y] in pixels. */
export const MICROBIT_BUTTONS = [['A', 'P5', mm(5.86), mm(21.04)], ['B', 'P11', mm(45.74), mm(21.04)]];
/** The touch logo's centre and size in pixels. */
export const MICROBIT_LOGO = { x: mm(25.8), y: mm(7.95), w: mm(8.6), h: mm(4.9) };
/** A pin's place on the edge connector, in pixels: its ring's middle, else its strip's (the first of its name). */
export function microbitPinAt(pin) {
  if (RINGS[pin] != null) return { x: mm(RINGS[pin]), y: mm(RING_Y) };
  const s = STRIPS.find(([p]) => p === pin);
  return s ? { x: mm(s[1]), y: mm(39.6) } : null;
}

// the board's outline: rounded at the top (2.3 mm), at the bottom (1.2 mm), notched under each ring (3 mm wide, 0.6 mm
// deep: a crocodile clip's grip)
function mbOutline() {
  const r = 2.3, rb = 1.2, d = [`M0 ${mm(r)}`, `A${mm(r)} ${mm(r)} 0 0 1 ${mm(r)} 0`, `H${mm(51.6 - r)}`, `A${mm(r)} ${mm(r)} 0 0 1 ${W} ${mm(r)}`, `V${mm(42 - rb)}`, `A${mm(rb)} ${mm(rb)} 0 0 1 ${mm(51.6 - rb)} ${H}`];
  for (const x of [...RX].reverse()) d.push(`H${mm(x + 1.5)}`, `A${mm(1.5)} ${mm(0.6)} 0 0 0 ${mm(x - 1.5)} ${H}`);
  d.push(`H${mm(rb)}`, `A${mm(rb)} ${mm(rb)} 0 0 1 0 ${mm(42 - rb)}`, 'Z');
  const mbPath = d.join(' ');
  return `<path d="${mbPath}" fill="${C.pcb}"/>`;
}

/** The board's front: { art (an SVG's body), W, H }; `breakout`: plugged into an edge connector's breakout, its pins a row
 *  0.1 inch apart under it (the Circuit editor's part; H then the breakout's). */
export function microbitArt({ breakout = false } = {}) {
  // its light grey flashes at the top left, its A and B triangles with their letters
  const mbFlashes = poly([[0, 11.4], [0, 2.3], [2.3, 0], [11.5, 0]], C.silk) + poly([[11.7, 0], [17.65, 0], [11.7, 6.0]], C.silk) + poly([[17.8, 0], [20.4, 0], [17.8, 2.6]], C.silk);
  const labels = poly([[2.7, 29.0], [5.9, 29.0], [5.9, 25.8]], C.silk) + svgText(mm(5.0), mm(28.6), 'A', { size: 14, fill: C.pcb })
    + poly([[45.7, 13.3], [49.1, 13.3], [45.7, 16.5]], C.silk) + svgText(mm(46.6), mm(15.2), 'B', { size: 14, fill: C.pcb });
  // the touch logo (the micro:bit's face, gold), the USB socket's holes, the microphone's hole and its LED
  const L = MICROBIT_LOGO;
  const mbLogo = `<rect x="${L.x - L.w / 2}" y="${L.y - L.h / 2}" width="${L.w}" height="${L.h}" rx="${L.h / 2}" fill="none" stroke="${C.gold}" stroke-width="${mm(0.9)}"/>`
    + circle(24.1, 7.95, 0.75, C.gold) + circle(27.5, 7.95, 0.75, C.gold);
  const holes = rect(22.0, 1.0, 0.6, 1.2, C.hole, 0.3) + rect(29.2, 1.0, 0.6, 1.2, C.hole, 0.3) + circle(23.5, 4.2, 0.35, C.hole) + circle(28.4, 4.2, 0.35, C.hole)
    + circle(33.9, 10.2, 0.25, C.hole) + rect(34.6, 9.8, 0.9, 0.8, C.led, 0.1);
  // the display's LEDs (their bodies; lit by the emulator), the buttons (metal, a black cap), a hole outside each
  const mbLeds = Array.from({ length: 25 }, (_, i) => { const { x, y } = microbitLedAt(i % 5, Math.floor(i / 5)); return `<rect x="${x - mm(0.45)}" y="${y - mm(0.85)}" width="${mm(0.9)}" height="${mm(1.7)}" fill="${C.led}"/>`; }).join('');
  const mbButtons = MICROBIT_BUTTONS.map(([, , x, y]) => `<rect x="${x - mm(3)}" y="${y - mm(3)}" width="${mm(6)}" height="${mm(6)}" rx="${mm(0.4)}" fill="${C.metal}"/>`
    + `<circle cx="${x}" cy="${y}" r="${mm(1.75)}" fill="${C.cap}"/>`).join('') + circle(1.54, 21.04, 0.5, C.hole) + circle(50.06, 21.04, 0.5, C.hole);
  // the edge connector: the rings' pads down to the edge, their holes, their names above; the strips
  const mbRings = Object.entries(RINGS).map(([p, x]) => rect(x - 3, RING_Y, 6, 42 - RING_Y, C.gold) + circle(x, RING_Y, 3, C.gold) + circle(x, RING_Y, 2, C.hole)
    + svgText(mm(x), mm(31.9), p.replace(/^P/, ''), { size: 10, fill: C.silk })).join('');
  const mbStrips = STRIPS.map(([, x]) => rect(x - 0.4, 36.6, 0.8, 5.4, C.gold)).join('');
  const board = `<g clip-path="url(#mb-outline)">${mbOutline()}${mbFlashes}${labels}${mbLogo}${holes}${mbLeds}${mbButtons}${mbStrips}${mbRings}</g>`;
  const clip = `<defs><clipPath id="mb-outline">${mbOutline()}</clipPath></defs>`;
  if (!breakout) return { art: clip + board, W, H };
  // the breakout: its edge connector's socket under the board, its pins 0.1 inch apart (the part's)
  const a = BOARD_ART['microbit-v2'], part = BOARD_PARTS.find(p => p.type === 'microbit-v2');
  const pins = part.pins.map(q => { const x = a.pin1[0] + q.dx * a.pitch; return `<rect x="${x - 4}" y="${a.pin1[1] - 4}" width="8" height="8" fill="${C.pin}"/>`
    + svgText(q.name === 'GND' ? x + 4 : x, a.pin1[1] - 9, q.name.replace(/^P/, ''), { size: 7, fill: C.silk, anchor: q.name === 'GND' ? 'end' : 'middle' }); }).join('');
  const sock = `<rect x="0" y="${H - mm(2)}" width="${W}" height="${a.h - H + mm(2)}" rx="4" fill="${C.breakout}"/>`;
  return { art: clip + sock + board + pins, W, H: a.h };
}

// Silinx - Board Emulator: the Terasic boards' drawing helpers (#6755: the DE10-Lite, the DE0-CV and the DE0-Nano,
// emulator-de10-lite.js, emulator-de0-cv.js, emulator-de0-nano.js): their headers, pads, seven-segment displays,
// connectors and mounting holes, and their parts' look (the emulator's widgets).
import { svgText as text } from './emulator-pcb.js';

// the colours they share: the white silkscreen, the gold pads, the black plastic, the connectors' metal, the displays'
// grey faces and their dark segments
export const TC = { silk: '#f2f5f7', gold: '#d2b45a', hole: '#2b2410', black: '#141414', metal: '#c3c7cd', metalEdge: '#6b7079', dark: '#4b4f55',
  face: '#8e9195', white: '#ecebe6' };

/** Square gold pads, `s` pixels, at each of `xys` (a header's pins seen from above). */
const pads = (xys, s) => xys.map(([x, y]) => `<rect x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" fill="${TC.gold}"/>`).join('');
/** Holes not fitted (a ring and its hole), radius `r`, at each of `xys`. */
export const rings = (xys, r) => xys.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${TC.gold}"/><circle cx="${x}" cy="${y}" r="${r * 0.5}" fill="${TC.hole}"/>`).join('');
/** A header's black plastic round its pins `xys`, `m` pitches `p` beyond them (`ends` more at its ends along `long`: a
 *  box header's shroud), its pads over it. */
export function hdr(xys, p, { m = 0.55, ends = 0, long = 'x' } = {}) {
  const xs = xys.map((q) => q[0]), ys = xys.map((q) => q[1]);
  const ex = long === 'x' ? ends : 0, ey = long === 'y' ? ends : 0;
  const x0 = Math.min(...xs) - (m + ex) * p, y0 = Math.min(...ys) - (m + ey) * p;
  return `<rect x="${x0}" y="${y0}" width="${Math.max(...xs) + (m + ex) * p - x0}" height="${Math.max(...ys) + (m + ey) * p - y0}" rx="2" fill="${TC.black}" stroke="#000"/>`
    + pads(xys, p * 0.42);
}
/** A 7-segment digit's face alone, the emulator's digit over it (the boards' HEX digits, #6762). */
export const face7 = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="${TC.face}" stroke="#5f6266"/>`;
/** A USB connector's metal seen from above, x, y its top left corner, its opening on the board's `side` edge. */
export const usbB = (x, y, w, h, side = 'left') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${TC.metal}" stroke="${TC.metalEdge}"/>`
  + (side === 'left' ? `<rect x="${x}" y="${y + h * 0.25}" width="${w * 0.45}" height="${h * 0.5}" rx="2" fill="${TC.dark}"/>`
    : `<rect x="${x + w * 0.25}" y="${y}" width="${w * 0.5}" height="${h * 0.45}" rx="2" fill="${TC.dark}"/>`);
/** A mounting hole: its gold ring, its hole. */
export const mount = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${TC.gold}"/><circle cx="${x}" cy="${y}" r="${r * 0.62}" fill="#0d0d0d"/>`;
/** A tact switch's square body, s pixels (its cap the emulator's button), and its four legs. */
export const tsw = (x, y, s) => `<rect x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" rx="2" fill="${TC.black}" stroke="#000"/>`
  + [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => `<rect x="${x + a * (s / 2 + 2) - 3}" y="${y + b * s * 0.3 - 2}" width="6" height="4" fill="${TC.metal}"/>`).join('');
/** A name of the silkscreen, white: text at x, y (`o` text's options). */
export const silk = (x, y, t, o = {}) => text(x, y, t, { size: 8, fill: TC.silk, ...o });

// the parts' look on these boards: the small SMD LEDs, the black tact switches' round caps, the ports (smaller where
// they are close together, upright where closer)
export const TERASIC_CSS = `
.tsc-led { width: 12px; height: 8px; border-radius: 1px; }
.tsc-btn { width: 30px; height: 30px; border-radius: 50%; background: radial-gradient(#3a3a3a, #0c0c0c); border: 1px solid #000; cursor: pointer; user-select: none; }
.tsc-btn.on { background: radial-gradient(#d33, #700); }
.tsc-vport .emu-port { writing-mode: vertical-rl; }
.tsc-port .emu-port { font-size: 8px; max-width: 40px; }
`;

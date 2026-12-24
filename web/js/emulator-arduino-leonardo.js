// Silinx - the Arduino Leonardo (#10121): Silinx's own drawing of it, as the Uno's and the Nano's (web/js/emulator-arduino.js, its
// arduinoArt gives this one too), 180 px an inch, its digital headers at the top: its outline, its holes and its parts where
// Arduino's picture of the board has them (docs.arduino.cc/hardware/leonardo, read on 2026-12-23, turned half a turn), its ICSP
// header's pins and its LEDs' order Arduino's pinout's (A000057, the same page); 1 px in, for the edge's stroke.
import { svgText, ic, mountingHoles } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS } from '/core/circuit-boards.js';

const OUTLINE = 'M7 1 H461 Q467 1 467 7 V91.8 L485 109.8 V342 L467 360 V371 Q467 377 461 377 H7 Q1 377 1 371 V7 Q1 1 7 1 Z';
const HOLES = [[99, 360], [108, 18], [468, 324], [468, 126]];
// its headers, [first column, first row, columns, rows] on the grid (its power header's first pin not connected; the ICSP last)
const HEADERS = [[0, 0, 10, 1], [11, 0, 8, 1], [4, 19, 8, 1], [13, 19, 6, 1], [18, 8, 2, 3]];

/** The Leonardo's drawing in the colours `C`: arduinoArt's { art, W, H, at(pin), l, on }. */
export function leonardoArt(board, C) {
  const a = BOARD_ART[board.id], part = BOARD_PARTS.find(p => p.type === board.id), P = a.pitch;
  const xy = (dx, dy) => ({ x: a.pin1[0] + dx * P, y: a.pin1[1] + dy * P });
  const at = (name) => { const q = part.pins.find(p => p.name === name); return xy(q.dx, q.dy); };
  const strip = ([x0, y0, nx, ny]) => {
    const s = xy(x0, y0);
    let out = `<rect x="${s.x - 9}" y="${s.y - 9}" width="${nx * P}" height="${ny * P}" rx="2" fill="${C.black}"/>`;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out += `<rect x="${s.x + i * P - 3}" y="${s.y + j * P - 3}" width="6" height="6" fill="${C.metalEdge}"/>`;
    return out;
  };
  // (each pin's name beside it, toward the board's middle, turned along its header; the ICSP header's rows on its left, both
  // pins of a row)
  const labels = part.pins.map(q => {
    const { x, y } = xy(q.dx, q.dy);
    if (q.dy % 19) return q.dx === 18 ? svgText(x - 12, y + 3, `${q.name} ${part.pins.find(p => p.dx === 19 && p.dy === q.dy).name}`, { size: 7, fill: C.silk, anchor: 'end' }) : '';
    return svgText(x + 3, q.dy ? y - 14 : y + 14, q.name, { size: 8, fill: C.silk, anchor: q.dy ? 'start' : 'end', rotate: true });
  }).join('');
  const led = (y, name) => `<rect x="22" y="${y - 4}" width="19" height="8" rx="1" fill="${C.metal}"/>` + svgText(46, y + 3, name, { size: 9, fill: C.silk, anchor: 'start' });
  const small = ([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="${C.dark}"/>`;
  const l = { x: 31, y: 234 }, on = { x: 31, y: 261 };
  const art = `<path d="${OUTLINE}" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>` + mountingHoles(HOLES, 11.3, 14)
    + HEADERS.map(strip).join('')
    // (its micro USB socket and its power jack on the left edge, its reset button in the corner, its fuse, its regulator, the
    // supply's diode and two capacitors, its two small chips, the ATmega32U4, its crystal)
    + `<rect x="0" y="80" width="27" height="54" rx="3" fill="${C.metal}" stroke="${C.metalEdge}"/><rect x="0" y="287" width="82" height="71" rx="4" fill="${C.dark}"/>`
    + `<rect x="9" y="7" width="66" height="42" rx="2" fill="${C.metal}"/><circle cx="42" cy="28" r="11" fill="${C.dark}"/>`
    + `<rect x="66" y="55" width="52" height="22" rx="2" fill="${C.metal}"/>` + small([82, 55, 16, 22])
    + [[111, 232, 28, 47], [144, 306, 18, 34], [120, 313, 18, 20], [167, 313, 18, 20], [137, 123, 23, 23], [169, 246, 13, 22], [207, 237, 7, 21]].map(small).join('')
    + `<rect x="335" y="162" width="22" height="26" rx="2" fill="${C.metal}" stroke="${C.metalEdge}"/>`
    + ic(298, 225, 71, 71, [board.mcu, `${board.clockHz / 1e6} MHz`], 9)
    + svgText(459, 151, 'ICSP', { size: 7, fill: C.silk })
    + svgText(270, 110, 'LEONARDO', { size: 26, fill: C.silk })
    + svgText(xy(7.5, 19).x, 312, 'POWER', { size: 8, fill: C.silk }) + svgText(xy(15.5, 19).x, 312, 'ANALOG IN', { size: 8, fill: C.silk })
    + led(180, 'RX') + led(207, 'TX') + led(l.y, 'L') + led(on.y, 'ON') + labels;
  return { art, W: a.w, H: a.h, at, l, on };
}

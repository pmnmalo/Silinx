// Silinx - the Arduino Mega 2560 (#10121): Silinx's own drawing of it, as the Uno's and the Nano's (web/js/emulator-arduino.js, its
// arduinoArt gives this one too), 180 px an inch, its digital headers at the top: its parts where Arduino's picture of the
// board has them (docs.arduino.cc/hardware/mega-2560), its outline and its six holes of 3.2 mm Arduino's shape in the forum's
// dimensions drawing (forum.arduino.cc/t/1281401: 101.6 x 53.34 mm, the holes at (550, 100), (600, 2000), (2600, 300),
// (2600, 1400), (3550, 2000), (3800, 100) mil from its bottom left corner, the right edge out from 3900 to 4000 mil
// between 50 and 1600 mil up, its corners cut at 45°), read on 2026-12-23; 1 px in, for the edge's stroke.
import { svgText, ic, mountingHoles } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS } from '/core/circuit-boards.js';

const OUTLINE = 'M1 1 H683.6 L701 18.4 V90.4 L719 108.4 V350.6 L701 368.6 V377 H1 Z';
const HOLES = [[99, 360], [108, 18], [468, 324], [468, 126], [639, 18], [684, 360]];
// its headers, [first, last, row] on the grid (its power header's first pin not connected), and its double header's columns
const HEADERS = [[0, 9, 0], [11, 18, 0], [20, 27, 0], [4, 11, 19], [13, 20, 19], [22, 29, 19]];
const DOUBLE = { x: 30, rows: 18 };

/** The Mega 2560's drawing in the colours `C`: arduinoArt's { art, W, H, at(pin), l, on }. */
export function megaArt(board, C) {
  const a = BOARD_ART[board.id], part = BOARD_PARTS.find(p => p.type === board.id), P = a.pitch;
  const xy = (dx, dy) => ({ x: a.pin1[0] + dx * P, y: a.pin1[1] + dy * P });
  const at = (name) => { const q = part.pins.find(p => p.name === name); return xy(q.dx, q.dy); };
  const strip = (x0, y0, nx, ny) => {
    const s = xy(x0, y0);
    let out = `<rect x="${s.x - 9}" y="${s.y - 9}" width="${nx * P}" height="${ny * P}" rx="2" fill="${C.black}"/>`;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out += `<rect x="${s.x + i * P - 3}" y="${s.y + j * P - 3}" width="6" height="6" fill="${C.metalEdge}"/>`;
    return out;
  };
  // (each pin's name beside it, toward the board's middle, turned along its header; the double header's numbers on both sides
  // of it, as its silkscreen)
  const labels = part.pins.map(q => {
    const { x, y } = xy(q.dx, q.dy), c = q.dx - DOUBLE.x;
    if (c >= 0) return svgText(c ? x + 10 : x - 11, y + 3, q.name.replace(/^D/, ''), { size: 7, fill: C.silk, anchor: c ? 'start' : 'end' });
    return svgText(x + 3, q.dy ? y - 14 : y + 14, q.name, { size: 8, fill: C.silk, anchor: q.dy ? 'start' : 'end', rotate: true });
  }).join('');
  const led = (x, y) => `<rect x="${x - 9}" y="${y - 4}" width="18" height="8" rx="1" fill="${C.metal}"/>`;
  const l = { x: 198, y: 79 }, on = { x: 540, y: 117 };
  const art = `<path d="${OUTLINE}" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>` + mountingHoles(HOLES, 11.3, 14)
    + HEADERS.map(([x0, x1, dy]) => strip(x0, dy, x1 - x0 + 1, 1)).join('') + strip(DOUBLE.x, 0, 2, DOUBLE.rows)
    // (its USB-B socket and its power jack on the left edge, its reset button in the corner, its USB chip and its crystal, the
    // supply's two capacitors, the ATmega2560, the ICSP headers, its TX and RX LEDs under L)
    + `<rect x="0" y="66" width="66" height="84" rx="3" fill="${C.metal}" stroke="${C.metalEdge}"/><rect x="0" y="292" width="81" height="62" rx="4" fill="${C.dark}"/>`
    + `<rect x="16" y="7" width="42" height="41" rx="2" fill="${C.metal}"/><circle cx="37" cy="27" r="11" fill="${C.dark}"/>`
    + ic(120, 112, 36, 36, ['16U2'], 6) + `<rect x="90" y="178" width="80" height="31" rx="15" fill="${C.metal}" stroke="${C.metalEdge}"/>`
    + [130, 180].map((x) => `<circle cx="${x}" cy="314" r="22" fill="${C.metal}" stroke="${C.metalEdge}"/>`).join('')
    + ic(309, 127, 101, 100, [board.mcu, `${board.clockHz / 1e6} MHz`])
    + `<rect x="443" y="152" width="36" height="55" rx="2" fill="${C.black}"/>` + svgText(461, 219, 'ICSP', { size: 7, fill: C.silk })
    + `<rect x="102" y="32" width="55" height="36" rx="2" fill="${C.black}"/>`
    + led(l.x, l.y) + led(on.x, on.y) + [['TX', 118], ['RX', 135]].map(([s, y]) => led(198, y) + svgText(180, y + 4, s, { size: 9, fill: C.silk })).join('')
    + svgText(570, 200, 'MEGA', { size: 30, fill: C.silk }) + svgText(570, 224, '2560', { size: 18, fill: C.silk })
    + svgText(xy(7.5, 19).x, 312, 'POWER', { size: 8, fill: C.silk }) + svgText(xy(21, 19).x, 312, 'ANALOG IN', { size: 8, fill: C.silk })
    + svgText(xy(23.5, 0).x, 58, 'COMMUNICATION', { size: 8, fill: C.silk })
    + svgText(l.x - 18, l.y + 4, 'L', { size: 9, fill: C.silk }) + svgText(on.x - 20, on.y + 4, 'ON', { size: 9, fill: C.silk })
    + labels;
  return { art, W: a.w, H: a.h, at, l, on };
}

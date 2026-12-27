// Silinx - the Raspberry Pi Pico, Pico W, Pico 2 and Pico 2 W drawn (#5898, #6644, #7038): the boards as they are (docs/UI-GUIDELINES.md, #5636), seen
// from above and turned on their side, the micro-USB socket on the left: the green PCB (51 x 21 mm), its 40 castellated
// pads along its long edges (pins 1–20 along the bottom, 21–40 back along the top, each with its name beside it, a corner's
// past its mounting hole, a W's over the wireless module's shield dark, #10736), the
// micro-USB socket, the LED by it at the pins 1 and 2, the BOOTSEL button, the flash between it and the RP2040 (a Pico 2's
// RP2350) in the middle, the crystal past the chip, the regulator and its inductor by the pins 36 to 39, the three SWD pads at
// the right end; a Pico W's (and a Pico 2 W's) wireless module (its shield can) past the chip, its SWD pads between them,
// its antenna at the right end: each where Raspberry Pi's photos of the four boards have it (its documentation's pico-1s.png
// and pico-2s.png), a part under a pin's name moved clear of it. Its pins are where the circuit's part has them
// (core/circuit-boards.js: BOARD_ART, the part's pins), and this drawing is the circuit editor's (web/js/circuit-draw-board.js).
// The bench's Try it lights the Pico's (and the Pico 2's) LED by GP25 on it; a Pico W's (and a Pico 2 W's) LED is its
// wireless chip's, not shown (#8515; the System Emulator's own drawing of it, picoLayout, #5909, gone with #8372 phase 6).
import { svgText, ic, mountingHoles } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS } from '/core/circuit-boards.js';

// the board's own colours: its green solder mask, its gold pads, its silver parts, its white silkscreen
const C = { pcb: '#1e7a3e', edge: '#0f4d24', pad: '#d4b25a', hole: '#0f3d1f', metal: '#c7ccd0', metalEdge: '#868c91', silk: '#f4f6f2', button: '#f2f2ee', led: '#7bd88f', can: '#3a3d40' };

// its four mounting holes (#6275, #5636): 2.1 mm, 47 mm apart along its length and 11.4 mm across, 2 mm from its ends
// and 4.8 mm from its long edges (Raspberry Pi's Pico and Pico 2 datasheets' drawings), 240 px an inch
const PICO_HOLES = [[18.9, 45.4], [463.1, 45.4], [18.9, 152.6], [463.1, 152.6]];
// a Pico W's (and a Pico 2 W's) wireless module's shield
const SHIELD = { x: 306, y: 42, w: 99, h: 114 };

/** The board's drawing (`id` pico, pico-w, pico2 or pico2-w): { art (an SVG's body), W, H, at(pin) its place, l its LED's
 *  place }. */
export function picoArt(id = 'pico') {
  const a = BOARD_ART[id], part = BOARD_PARTS.find(p => p.type === id);
  const w = id === 'pico-w' || id === 'pico2-w', two = id === 'pico2' || id === 'pico2-w';
  const W = a.w, H = a.h, xy = (dx, dy) => ({ x: a.pin1[0] + dx * a.pitch, y: a.pin1[1] + dy * a.pitch });
  const at = (name) => { const q = part.pins.find(p => p.name === name); return xy(q.dx, q.dy); };
  // the castellated pads: a half hole on the edge, its gold pad around it; each pin's name toward the board's middle
  const pads = part.pins.map(q => {
    const { x, y } = xy(q.dx, q.dy), top = q.dy < 0;
    return `<rect x="${x - 8}" y="${top ? 1 : y - 13}" width="16" height="${top ? y + 12 : H - y + 12}" rx="3" fill="${C.pad}"/>`
      + `<circle cx="${x}" cy="${top ? 1 : H - 1}" r="5" fill="${C.hole}"/>`;
  }).join('');
  const labels = part.pins.map(q => {
    const { x, y } = xy(q.dx, q.dy), top = q.dy < 0;
    if (q.dx === 0 || q.dx === 19) return svgText(x, top ? 67 : 137, q.name, { size: 7, fill: C.silk });
    const on = w && x > SHIELD.x && x < SHIELD.x + SHIELD.w, d = on ? 31 : 22;
    return svgText(x + 3, top ? y + d : y - d, q.name, { size: 7, fill: on ? C.can : C.silk, anchor: top ? 'end' : 'start', rotate: true });
  }).join('');
  // the micro-USB socket on the left edge, the BOOTSEL button and the LED by it
  const usb = `<rect x="0" y="72" width="44" height="54" rx="3" fill="${C.metal}" stroke="${C.metalEdge}" stroke-width="2"/><rect x="8" y="88" width="10" height="22" rx="2" fill="${C.metalEdge}"/>`;
  const l = { x: 42, y: 134 };
  const bootsel = `<rect x="87" y="111" width="50" height="30" rx="4" fill="${C.metal}"/><ellipse cx="112" cy="126" rx="17" ry="11" fill="${C.button}" stroke="${C.metalEdge}"/>`
    + svgText(83, 124, 'BOOTSEL', { size: 7, fill: C.silk, rotate: true });
  const led = `<rect x="${l.x - 7}" y="${l.y - 5}" width="14" height="10" rx="2" fill="${C.led}" opacity="0.5"/>` + svgText(l.x + 10, l.y + 3, 'LED', { size: 7, fill: C.silk });
  // the RP2040 (a Pico 2's RP2350), its flash, its crystal and its regulator (a Pico 2's buck-boost and its inductor)
  const chips = ic(w ? 189 : 212, 66, 66, 66, [two ? 'RP2350' : 'RP2-B2'], 9) + ic(w ? 142 : 163, 114, w ? 24 : 34, 28, [two ? '25Q32' : '25Q16'], w ? 5 : 6)
    + `<rect x="${w ? 273 : 314}" y="106" width="24" height="30" rx="3" fill="${C.metal}" stroke="${C.metalEdge}"/>`
    + ic(88, 78, 29, 28, ['RT6'], 6) + `<rect x="90" y="52" width="24" height="24" rx="3" fill="${C.can}"/>`;
  // a Pico's SWD pads at its right end; a Pico W's wireless module and antenna there, its SWD pads by the RP2040
  const swd = (x0, y0) => [0, 1, 2].map(i => `<circle cx="${x0}" cy="${y0 + i * 22}" r="7" fill="${C.pad}"/><circle cx="${x0}" cy="${y0 + i * 22}" r="3" fill="${C.hole}"/>`).join('');
  const end = w
    ? `<rect x="${SHIELD.x}" y="${SHIELD.y}" width="${SHIELD.w}" height="${SHIELD.h}" rx="4" fill="${C.metal}" stroke="${C.metalEdge}" stroke-width="2"/>` + svgText(355, 104, 'CYW43439', { size: 9, fill: C.can })
      + `<path d="M440 50v98M448 58v82" fill="none" stroke="${C.pad}" stroke-width="4"/>` + swd(288, 48)
    : swd(452, 77) + svgText(428, 99, 'DEBUG', { size: 7, fill: C.silk, rotate: true });
  const art = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="8" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>`
    + pads + usb + bootsel + led + chips + end + mountingHoles(PICO_HOLES, 9.9, 12)
    + svgText(w ? 188 : 384, w ? 62 : 74, w ? (two ? 'Raspberry Pi Pico 2 W' : 'Raspberry Pi Pico W') : two ? 'Raspberry Pi Pico 2' : 'Raspberry Pi Pico', { size: w ? 7 : 10, fill: C.silk })
    + labels;
  return { art, W, H, at, l };
}


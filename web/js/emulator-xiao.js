// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Seeed Studio XIAO ESP32C3 and ESP32S3 (#10123) drawn as they are (#5636), seen from above, the USB-C socket on the left,
// from Seeed's pinout pictures (wiki.seeedstudio.com/XIAO_ESP32C3_Getting_Started, xiao_esp32s3_getting_started). The C3: its black PCB, 21 x 17.8 mm, its 14 pads with their
// half holes on its edges, the shield over its ESP32-C3 with its marking, the charge LED by the socket (CH), and at its other
// end the BOOT (B) and RESET (R) buttons and the antenna's connector between them. Its pads' names (D0…D10) are printed
// under the real board: here beside the pads, on the shield where it reaches them. Its pads are where the circuit's part has its pins (core/circuit-boards.js:
// BOARD_ART, XIAO_SILK). The S3: the same outline, its RESET (R) and BOOT (B) buttons beside the socket, a LED by each (the
// charge LED by R, its own, `l`, by B), at its other end the antenna's connector and the expansion connector. Loaded when a XIAO is first drawn (web/js/circuit-draw-board.js).
import { svgText } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS, XIAO_SILK } from '/core/circuit-boards.js';
import { ESP32_COLOURS as C } from './emulator-esp32.js';

// each board's places on its drawing (pixels, 0.1 inch 24): where its PCB starts (its socket past its end), its shield
// ([x, y, w, h]) and its marking's lines, its socket, its charge LED (named or not), its buttons ([x, y, name, w, h, the
// name's place]), its antenna's connector; its own LED, its expansion connector
const LOOK = {
  'xiao-esp32c3': { pcb: 16.5, shield: [79.5, 25, 100.5, 119.5], marking: ['seeed studio', 'XIAO-ESP32-C3'], usb: [0, 42, 69, 86], charge: [20, 30],
    buttons: [[201, 127, 'B'], [201, 42, 'R']], antenna: [201, 85] },
  'xiao-esp32s3': { pcb: 16.5, shield: [80, 24.5, 103, 119], marking: ['seeed studio', 'Model: XIAO-ESP32-S3'], usb: [0, 41, 72, 86], charge: [50, 134],
    buttons: [[33, 133.5, 'R', 17, 12, [27, 158]], [33, 34.5, 'B', 17, 12, [27, 10]]], antenna: [199, 127], led: [53, 34], expansion: [191, 30, 17, 69] },
};

/** The board `id`'s drawing: { art (an SVG's body), W, H, at(pin) its place }. */
export function xiaoArt(id) {
  const a = BOARD_ART[id], part = BOARD_PARTS.find((p) => p.type === id), L = LOOK[id], W = a.w, H = a.h;
  const xy = (q) => ({ x: a.pin1[0] + q.dx * a.pitch, y: a.pin1[1] + q.dy * a.pitch });
  const at = (name) => xy(part.pins.find((p) => p.name === name));
  // (a pad: its gold to the board's edge, its half hole there, its hole on the pin's place)
  const pads = part.pins.map((q, i) => {
    const { x, y } = xy(q), top = q.dy < 0, edge = top ? 1 : H - 1;
    return `<path d="M${x - 7} ${edge}V${y}a7 7 0 0 ${top ? 0 : 1} 14 0V${edge}Z" fill="${C.gold}"/><rect x="${x - 4}" y="${y - 4}" width="8" height="8" rx="4" fill="${C.metalEdge}"/>`
      + `<circle cx="${x}" cy="${edge}" r="3" fill="${C.black}"/>`;
  }).join('');
  const [sx, sy, sw, sh] = L.shield, mid = sy + sh / 2;
  // (a pad's name beside it: over the shield, dark, where the shield comes up to the pads)
  const names = part.pins.map((q, i) => {
    const { x, y } = xy(q), over = x > sx && x < sx + sw;
    return svgText(x, q.dy < 0 ? y + (over ? 21 : 15) : y - (over ? 15 : 9), XIAO_SILK[i], { size: 7, fill: over ? C.black : C.silk });
  }).join('');
  const shield = `<rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="3" fill="${C.metal}" stroke="${C.metalEdge}" stroke-width="2"/>`
    + L.marking.map((t, i) => svgText(sx + 24 + i * 18, mid, t, { size: i ? 8 : 13, fill: C.black, rotate: true })).join('');
  const [ux, uy, uw, uh] = L.usb;
  const usb = `<rect x="${ux + 1}" y="${uy}" width="${uw - 1}" height="${uh}" rx="4" fill="${C.metal}" stroke="${C.metalEdge}"/><path d="M${ux + 20} ${uy + 20}v${uh - 40}" stroke="${C.metalEdge}" stroke-width="3"/>`;
  const buttons = L.buttons.map(([x, y, t, w = 26, h = 28, name = [x, y > H / 2 ? y + 26 : y - 19]]) => `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="2" fill="${C.metal}"/><circle cx="${x}" cy="${y}" r="${w / 4 + 0.5}" fill="${C.black}"/>`
    + svgText(name[0] + 5, name[1], t, { size: 9, fill: C.silk, rotate: true })).join('');
  const [cx, cy] = L.charge, [nx, ny] = L.antenna;
  const art = `<rect x="${L.pcb + 1}" y="1" width="${W - L.pcb - 2}" height="${H - 2}" rx="18" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>`
    + pads + usb + shield + buttons + names
    + `<rect x="${cx}" y="${cy - 4}" width="6" height="8" fill="${C.silk}"/>` + (L.led ? '' : svgText(cx + 14, cy + 2, 'CH', { size: 8, fill: C.silk, rotate: true }))
    + `<rect x="${nx - 12}" y="${ny - 12}" width="24" height="24" rx="2" fill="${C.metal}"/><circle cx="${nx}" cy="${ny}" r="9" fill="${C.gold}"/><circle cx="${nx}" cy="${ny}" r="3" fill="${C.metalEdge}"/>`
    + (L.led ? `<rect x="${L.led[0] - 3}" y="${L.led[1] - 4}" width="6" height="8" fill="${C.silk}"/>` : '')
    + (L.expansion ? `<rect x="${L.expansion[0]}" y="${L.expansion[1]}" width="${L.expansion[2]}" height="${L.expansion[3]}" rx="1" fill="${C.black}" stroke="${C.gold}" stroke-width="2" stroke-dasharray="1.5 2"/>` : '');
  return { art, W, H, at, ...(L.led ? { l: { x: L.led[0], y: L.led[1] } } : {}) };
}

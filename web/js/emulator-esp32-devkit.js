// Silinx - the System Emulator's ESP32-C3-DevKitM-1 and ESP32-S3-DevKitC-1 (#6645): Espressif's boards drawn as they are
// (#5636), seen from above as the DevKitC (web/js/emulator-esp32.js), their module's antenna on the left: their
// PCB (black, as the DevKitC's), their module (the ESP32-C3-MINI-1, the ESP32-S3-WROOM-1: its shield, its antenna's trace), their USB sockets on
// the right edge (the C3's micro-USB, its USB-UART's; the S3's two, USB-UART's and the chip's own USB), their BOOT and
// RST buttons, their USB-UART chip and regulator, their RGB LED (a WS2812 MicroPython's neopixel drives, not a pin's
// level: drawn, not lit), their red power LED, and their two headers, J1 along the bottom edge and J3 along the top,
// each pin's silkscreen name beside it (a GPIO's number; TX, RX; 3V3, 5V, G, RST). Their headers are where the circuit's
// part has its pins (core/circuit-boards.js: BOARD_ART, ESP32_DEVKIT_HEADERS), and their drawing (esp32DevkitArt) is
// the circuit editor's too; the System Emulator shows each GPIO's level on it (esp32Layout).
import { svgText, ic } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS, ESP32_DEVKIT_HEADERS } from '/core/circuit-boards.js';
// (each module reads the other's names inside its functions only)
import { ESP32_COLOURS } from './emulator-esp32.js';

// (their RGB LED's white package)
const LED = '#f4f4f0';
// each pin's silkscreen name: a GPIO's number, but its UART0's TX and RX (each chip's own: GPIO21 and GPIO20 are the C3's,
// two numbered GPIOs on the S3, #10734) and GND's G
const SILK = {
  'esp32-c3-devkitm': { GPIO21: 'TX', GPIO20: 'RX', GND: 'G' },
  'esp32-s3-devkitc': { GPIO43: 'TX', GPIO44: 'RX', GND: 'G' },
};
// each board's parts on its drawing (pixels, 0.1 inch 24; Espressif's dimension drawings and annotated photos): where its PCB starts (its
// module's antenna past its end) and ends, its module ([x, y, w, h], its antenna's end on the left, its marking), its USB sockets
// (at its end: the C3's one, the S3's UART and USB), its buttons (by them), its USB-UART chip, its regulator, its RGB LED
// (the C3's on GPIO8, the S3's on GPIO38), its power LED, its name
const LOOK = {
  'esp32-c3-devkitm': { pcb: [42, 409], module: [1, 58, 157, 125], marking: 'ESP32-C3-MINI-1', antenna: 40, usb: [[348, 82, 62, 72, 'USB']], buttons: [[368, 38, 'RST'], [368, 176, 'BOOT']],
    uart: [260, 112, 50, 50, 'USB-UART'], ldo: [187, 106, 54, 44], rgb: [199, 58, 'RGB@IO8'], on: { x: 318, y: 188 }, name: [232, 182, 'ESP32-C3-DevKitM-1'] },
  'esp32-s3-devkitc': { pcb: [61, 654], module: [2, 35, 241, 170], marking: 'ESP32-S3-WROOM-1', antenna: 56, usb: [[596, 28, 66, 62, 'USB'], [596, 150, 66, 62, 'UART']], buttons: [[509, 65, 'RST'], [509, 155, 'BOOT']],
    uart: [439, 88, 50, 50, 'USB-UART'], ldo: [280, 98, 60, 52], rgb: [383, 166, 'RGB@IO38'], on: { x: 322, y: 63 }, name: [454, 182, 'ESP32-S3-DevKitC-1'] },
};

/** The board `id`'s drawing: { art (an SVG's body), W, H, at(pin) its place, on its power LED's place }. */
export function esp32DevkitArt(id) {
  // (the DevKitC's colours, theirs too)
  const C = { ...ESP32_COLOURS, led: LED };
  const a = BOARD_ART[id], part = BOARD_PARTS.find(p => p.type === id), { j1, j3, apart } = ESP32_DEVKIT_HEADERS[id], L = LOOK[id];
  const W = a.w, H = a.h, xy = (dx, dy) => ({ x: a.pin1[0] + dx * a.pitch, y: a.pin1[1] + dy * a.pitch });
  const at = (name) => { const q = part.pins.find(p => p.name === name); return xy(q.dx, q.dy); };
  // the headers: a black strip each, its pins' square pads; each name turned along the board, toward its middle
  const strips = [[0, j1.length], [-apart, j3.length]].map(([dy, n]) => { const s = xy(0, dy); return `<rect x="${s.x - 11}" y="${s.y - 11}" width="${(n - 1) * a.pitch + 22}" height="22" rx="2" fill="${C.black}"/>`; }).join('');
  const pads = part.pins.map(q => { const { x, y } = xy(q.dx, q.dy); return `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" fill="${C.metalEdge}"/>`; }).join('');
  const labels = part.pins.map(q => {
    const { x, y } = xy(q.dx, q.dy), top = q.dy < 0;
    return svgText(x + 3, top ? y + 16 : y - 16, SILK[id][q.name] ?? q.name.replace(/^GPIO/, ''), { size: 8, fill: C.silk, anchor: top ? 'end' : 'start', rotate: true });
  }).join('');
  // the module: its antenna's end on the PCB's edge (its trace, a meander), its shield with its marking
  const [mx, my, mw, mh] = L.module, sx = mx + L.antenna + 4;
  const ant = Array.from({ length: Math.floor(L.antenna / 8) }, (_, i) => `${i ? 'L' : 'M'}${mx + 6 + i * 7} ${i % 2 ? my + mh - 12 : my + 12}L${mx + 6 + i * 7} ${i % 2 ? my + 12 : my + mh - 12}`).join('');
  const module = `<rect x="${mx}" y="${my}" width="${mw}" height="${mh}" rx="3" fill="${C.module}"/><path d="${ant}" fill="none" stroke="${C.gold}" stroke-width="3"/>`
    + `<rect x="${sx}" y="${my + 6}" width="${mx + mw - sx - 6}" height="${mh - 12}" rx="4" fill="${C.metal}" stroke="${C.metalEdge}" stroke-width="2"/>`
    + svgText((sx + mx + mw - 6) / 2, my + mh / 2 - 4, L.marking, { size: 11, fill: C.metalEdge }) + svgText((sx + mx + mw - 6) / 2, my + mh / 2 + 14, 'ESPRESSIF', { size: 9, fill: C.metalEdge, weight: 'normal' });
  const usb = L.usb.map(([x, y, w, h, t]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${C.metal}" stroke="${C.metalEdge}"/>` + svgText(x - 4, y + h / 2 + 3, t, { size: 7, fill: C.silk, anchor: 'end' })).join('');
  const buttons = L.buttons.map(([x, y, t]) => `<rect x="${x}" y="${y}" width="30" height="24" rx="2" fill="${C.metal}"/><circle cx="${x + 15}" cy="${y + 12}" r="6" fill="${C.black}"/>`
    + svgText(x + 15, y < H / 2 ? y + 35 : y - 5, t, { size: 8, fill: C.silk })).join('');
  const [rx, ry, rt] = L.rgb, { on } = L;
  const rgb = `<rect x="${rx - 10}" y="${ry - 10}" width="20" height="20" rx="2" fill="${C.led}" stroke="${C.metalEdge}"/><circle cx="${rx}" cy="${ry}" r="6" fill="${C.metal}"/>` + svgText(rx, ry + 22, rt, { size: 7, fill: C.silk });
  const art = `<rect x="${L.pcb[0] + 1}" y="1" width="${L.pcb[1] - L.pcb[0] - 2}" height="${H - 2}" rx="6" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>`
    + module + strips + pads + usb + buttons + rgb
    + ic(...L.uart.slice(0, 4), [L.uart[4]], 7) + ic(...L.ldo, ['LDO'], 7)
    + svgText(L.name[0], L.name[1], L.name[2], { size: 10, fill: C.silk })
    + svgText(on.x + 10, on.y + 3, 'ON', { size: 8, fill: C.silk, anchor: 'start' })
    + labels;
  return { art, W, H, at, on };
}

// Silinx - the MSP430 LaunchPads drawn (#6648, phase 4b): as they are (docs/UI-GUIDELINES.md, #5636), seen from above, by
// TI's photographs and schematics (SLAU772, SLAU739). Both red, their eZ-FET debug probe at the top (its micro-USB socket,
// its MSP430F5528, its reset button) above the dashed line through J101, the isolation jumper block (GND, 5V, 3V3, RXD, TXD,
// SBWTDIO, SBWTCK), their BoosterPack headers J1 (left) and J2 (right), their silkscreen names toward the board's edges, J3's 5V
// and GND by J1's top, their supply headers under J1 and J2 (the G2ET's J5 and J4, the FR2433's J6 and J5: drawn, not pins to
// wire; #10735). The MSP-EXP430G2ET (2.29 x 2.98 inch): its MSP430G2553 in its DIP-20 socket in the middle, S1 on its left edge
// (P1.3), the 32 kHz crystal, at the bottom D1 green (P1.0) and its jumper J6, the RGB D3 and J8 (P2.1, P2.3, P2.5), D2
// red (P1.6) and J7. The MSP-EXP430FR2433 (2.39 x 3.17 inch): its MSP430FR2433 (4 x 4 mm), S1 (P2.3) on its left edge and
// S2 (P2.7) on its right, the 32 kHz crystal, at the bottom LED1 red (P1.0), the supercapacitor's place, its header J4 (Use, Charge), LED2 green
// (P1.1). Their pins are where the circuit's part has them (core/circuit-boards.js: BOARD_ART, the part's pins); this
// drawing is the circuit editor's (web/js/circuit-draw-board.js; the System Emulator's own drawing of it, msp430Layout,
// gone with #8372 phase 6).
import { svgText, ic } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS } from '/core/circuit-boards.js';

const GOLD = '#d4b25a', METAL = '#c7ccd0', METAL_EDGE = '#868c91';
const C = { pcb: '#b3202a', edge: '#7c1219', silk: '#f6f2ee', mask: '#c22b34', dash: '#f3d9d9' };
const LED = { red: '#e04a3a', green: '#4fd06a', blue: '#4a74e0', rgb: '#e8e8e8' };

// a pin's place on the drawing, from its part's pins
function placer(id) {
  const a = BOARD_ART[id], part = BOARD_PARTS.find(p => p.type === id);
  const xy = (q) => ({ x: a.pin1[0] + q.dx * a.pitch, y: a.pin1[1] + q.dy * a.pitch });
  return { a, part, xy, at: (name) => xy(part.pins.find(p => p.name === name && p.dir === 'board') ?? part.pins.find(p => p.name === name)) };
}

// a male header pin seen from above: its black base, its gold square post
const malePin = (x, y) => `<rect x="${x - 8}" y="${y - 8}" width="16" height="16" fill="#1c1c1c"/><rect x="${x - 3}" y="${y - 3}" width="6" height="6" fill="${GOLD}"/>`;
const smd = (x, y, colour) => `<rect x="${x - 6}" y="${y - 4}" width="12" height="8" rx="1" fill="${LED[colour]}" opacity="0.55"/>`;
// a jumper on two pins, black, upright or across
const jumper = (x, y, across = false) => (across ? `<rect x="${x - 9}" y="${y - 8}" width="38" height="16" rx="2" fill="#1c1c1c" stroke="#444"/>` : `<rect x="${x - 8}" y="${y - 9}" width="16" height="38" rx="2" fill="#1c1c1c" stroke="#444"/>`);
// a side-mounted push button at the board's edge: its white body, its plunger out of the edge
const sideButton = (x, y, left) => `<rect x="${left ? x : x - 22}" y="${y - 12}" width="22" height="24" rx="2" fill="#efefe9" stroke="#9b9b95"/><rect x="${left ? x - 5 : x}" y="${y - 6}" width="5" height="12" fill="#2a2a2a"/>`;
const topButton = (x, y) => `<rect x="${x - 15}" y="${y - 7}" width="30" height="14" rx="2" fill="#efefe9" stroke="#9b9b95"/><rect x="${x - 5}" y="${y - 10}" width="10" height="5" fill="#2a2a2a"/>`;

// the eZ-FET's part (above J101's dashed line): its USB socket at `usb`, its MSP430 at `chip`, its reset button at `reset`;
// J101 its seven jumpers from `j101` (x, y), across it
function ezFet({ W, usb, chip, reset, j101, line }) {
  const names = ['GND', '5V', '3V3', 'RXD<<', 'TXD>>', 'SBWTDIO', 'SBWTCK'];
  const pins = names.map((n, i) => malePin(j101[0] + i * 18, j101[1]) + malePin(j101[0] + i * 18, j101[1] + 18)
    + `<rect x="${j101[0] + i * 18 - 8}" y="${j101[1] - 9}" width="16" height="36" rx="2" fill="#1c1c1c" stroke="#444"/>`
    + svgText(j101[0] + i * 18 + 3, j101[1] + 30, n, { size: 6, fill: C.silk, anchor: 'end', rotate: true })).join('');
  return `<rect x="${usb[0]}" y="0" width="34" height="24" rx="3" fill="${METAL}" stroke="${METAL_EDGE}" stroke-width="2"/><rect x="${usb[0] + 9}" y="6" width="16" height="7" rx="2" fill="${METAL_EDGE}"/>`
    + ic(chip[0], chip[1], 46, 46, ['F5528', 'eZ-FET'], 6) + topButton(reset[0], reset[1]) + svgText(reset[0], reset[1] + 20, 'Reset', { size: 6, fill: C.silk })
    + `<path d="M6 ${line}H${W - 6}" stroke="${C.dash}" stroke-width="2" stroke-dasharray="8 6"/>`
    + pins + svgText(j101[0] - 12, line - 6, 'J101', { size: 7, fill: C.silk, anchor: 'end' })
    + svgText(W - 10, line - 6, 'eZ-FET Debug Probe', { size: 7, fill: C.silk, anchor: 'end', weight: 'normal' });
}

// J1, J2 and J3's pins with their silkscreen names (J1's on its left, J2's and J3's on their right)
function headers(part, xy) {
  return part.pins.map(q => {
    const { x, y } = xy(q), right = q.dx >= 18, j3 = q.n > 20;
    const silk = q.name.replace('_', '.');   // (the silkscreen's P1.0: the part's pin P1_0)
    return malePin(x, y) + (j3 ? svgText(x + 13, y + 3, silk, { size: 6, fill: C.silk, anchor: 'start' })
      : svgText(right ? x + 12 : x - 12, y + 3, silk, { size: 7, fill: C.silk, anchor: right ? 'start' : 'end' }));
  }).join('') + svgText(xy({ dx: 0, dy: 0 }).x, xy({ dx: 0, dy: 0 }).y - 14, 'J1', { size: 7, fill: C.silk }) + svgText(xy({ dx: 18, dy: 0 }).x, xy({ dx: 18, dy: 0 }).y - 14, 'J2', { size: 7, fill: C.silk });
}

// the two 3-pin supply headers `left` and `right` under J1 and J2, on their grid from the row 11: GND, GND, then 5V or 3V3, their
// names toward the board's middle (not the part's pins)
function supplyHeaders(xy, left, right) {
  return [[0, left, '5V', 13, 'start'], [18, right, '3V3', -13, 'end']].map(([dx, name, last, d, anchor]) => ['GND', 'GND', last].map((n, i) => {
    const { x, y } = xy({ dx, dy: 11 + i });
    return malePin(x, y) + svgText(x + d, y + 3, n, { size: 6, fill: C.silk, anchor });
  }).join('') + svgText(xy({ dx, dy: 11 }).x, xy({ dx, dy: 11 }).y - 12, name, { size: 6, fill: C.silk })).join('');
}

/** The MSP-EXP430G2ET's drawing: { art, W, H, at(pin), leds: { name: place }, buttons: { name: place } }. */
function g2etArt() {
  const { a, part, xy, at } = placer('msp-exp430g2et'), W = a.w, H = a.h;
  const fet = ezFet({ W, usb: [70, 0], chip: [286, 104], reset: [345, 14], j101: [92, 214], line: 223 });
  // (the DIP-20 socket and its MSP430G2553, pin 1 at the top left)
  const socket = `<rect x="166" y="276" width="62" height="172" rx="3" fill="#141414" stroke="#3a3a3a"/>`
    + Array.from({ length: 10 }, (_, i) => `<circle cx="174" cy="${286 + i * 17}" r="3" fill="${METAL}"/><circle cx="220" cy="${286 + i * 17}" r="3" fill="${METAL}"/>`).join('')
    + `<rect x="181" y="281" width="32" height="162" rx="2" fill="#1c1c1c"/>` + svgText(197, 362, 'MSP430G2553', { size: 7, fill: '#bbb', rotate: true, weight: 'normal' });
  const crystal = `<rect x="258" y="310" width="16" height="30" rx="7" fill="${METAL}" stroke="${METAL_EDGE}"/>` + svgText(266, 352, 'Y1', { size: 6, fill: C.silk });
  const leds = { D1: { x: 104, y: 513 }, 'D3 red': { x: 256, y: 496 }, 'D3 green': { x: 256, y: 496 }, 'D3 blue': { x: 256, y: 496 }, D2: { x: 308, y: 515 } };
  const bottom = jumper(104, 466) + svgText(104, 452, 'P1.0', { size: 6, fill: C.silk }) + smd(104, 513, 'green') + svgText(104, 528, 'D1', { size: 6, fill: C.silk })
    + [0, 1, 2].map(i => jumper(196, 470 + i * 16, true)).join('') + svgText(176, 474, 'P2.3', { size: 5, fill: C.silk, anchor: 'end' })
    + svgText(176, 490, 'P2.1', { size: 5, fill: C.silk, anchor: 'end' }) + svgText(176, 506, 'P2.5', { size: 5, fill: C.silk, anchor: 'end' }) + svgText(213, 530, 'J8', { size: 6, fill: C.silk })
    + `<rect x="249" y="489" width="14" height="14" rx="2" fill="${LED.rgb}" stroke="#aaa"/>` + svgText(256, 518, 'D3', { size: 6, fill: C.silk })
    + jumper(294, 466) + svgText(294, 452, 'P1.6', { size: 6, fill: C.silk }) + smd(308, 515, 'red') + svgText(320, 528, 'D2', { size: 6, fill: C.silk });
  const s1 = { x: 12, y: 215 };
  const art = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="8" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>`
    + fet + headers(part, xy) + supplyHeaders(xy, 'J5', 'J4') + socket + crystal + bottom + sideButton(0, s1.y, true) + svgText(30, s1.y + 3, 'P1.3', { size: 7, fill: C.silk, anchor: 'start' })
    + svgText(388, 140, 'MSP-EXP430G2ET', { size: 9, fill: C.silk, rotate: true });
  return { art, W, H, at, leds, buttons: { S1: s1 } };
}

/** The MSP-EXP430FR2433's drawing: { art, W, H, at(pin), leds, buttons }. */
function fr2433Art() {
  const { a, part, xy, at } = placer('msp-exp430fr2433'), W = a.w, H = a.h;
  const fet = ezFet({ W, usb: [64, 0], chip: [178, 60], reset: [336, 14], j101: [84, 188], line: 197 });
  const mcu = ic(196, 344, 36, 36, ['FR2433'], 6) + svgText(214, 334, 'MSP430FR2433', { size: 6, fill: C.silk, weight: 'normal' });
  const crystal = `<rect x="200" y="290" width="28" height="12" rx="5" fill="${METAL}" stroke="${METAL_EDGE}"/>` + svgText(214, 284, 'Q1', { size: 6, fill: C.silk });
  const leds = { LED1: { x: 116, y: 500 }, LED2: { x: 286, y: 500 } };
  const bottom = jumper(116, 448) + svgText(116, 434, 'P1.0', { size: 6, fill: C.silk }) + smd(116, 500, 'red') + svgText(116, 516, 'LED1', { size: 6, fill: C.silk })
    + `<circle cx="215" cy="459" r="34" fill="none" stroke="${C.silk}" stroke-width="1.5" stroke-dasharray="3 3"/>` + svgText(215, 462, 'DNP', { size: 6, fill: C.silk, weight: 'normal' })
    + [197, 215, 233].map(x => malePin(x, 515)).join('') + svgText(184, 518, 'J4', { size: 6, fill: C.silk, anchor: 'end' })
    + svgText(211, 533, 'Use', { size: 6, fill: C.silk, anchor: 'end', weight: 'normal' }) + svgText(219, 533, 'Charge', { size: 6, fill: C.silk, anchor: 'start', weight: 'normal' })
    + jumper(286, 448) + svgText(286, 434, 'P1.1', { size: 6, fill: C.silk }) + smd(286, 500, 'green') + svgText(286, 516, 'LED2', { size: 6, fill: C.silk });
  const s1 = { x: 12, y: 224 }, s2 = { x: W - 12, y: 224 };
  const art = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="8" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>`
    + fet + headers(part, xy) + supplyHeaders(xy, 'J6', 'J5') + mcu + crystal + bottom
    + sideButton(0, s1.y, true) + svgText(30, s1.y + 3, 'P2.3', { size: 7, fill: C.silk, anchor: 'start' })
    + sideButton(W, s2.y, false) + svgText(W - 30, s2.y + 3, 'P2.7', { size: 7, fill: C.silk, anchor: 'end' })
    + svgText(406, 120, 'MSP-EXP430FR2433', { size: 9, fill: C.silk, rotate: true });
  return { art, W, H, at, leds, buttons: { S1: s1, S2: s2 } };
}

/** The boards drawn here. */
export const MSP430_ARTS = ['msp-exp430g2et', 'msp-exp430fr2433'];
/** A board's drawing by its id: the circuit editor's and the emulator's. */
export const msp430Art = (id) => (id === 'msp-exp430g2et' ? g2etArt() : fr2433Art());


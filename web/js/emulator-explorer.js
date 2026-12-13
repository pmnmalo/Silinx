// Silinx - the System Emulator's Explorer 16/32 (#5484): Silinx's own drawing of the board, as the Arduino's
// (web/js/emulator-arduino.js), after the real DM240001-2, top view: its parts' places, sizes and silkscreen names measured
// on the Explorer 16/32 User's Guide's figure of its features (DS50002574, page 3: the board 636 x 459 of its pixels,
// its top left at (57, 44); 1.113 of ours a pixel, the 0.1 inch of its headers' pitch 11.4 of ours, the board about 6.0 x
// 4.4 inches), checked against its photo (#5579: its colours, its look) and its schematic (revision 6.3: which parts are
// fitted, DNP the footprints), its colours the stylesheet's (#5636). Its 16x2 LCD (LCD1, its header J15) showing its rows
// at the top beside the ICSP jack, the slide potentiometer R6 under it, the PIM socket (U1A) with the PIC24FJ1024GB610's
// PIM in the middle, the 25LC256 (U5) and the crystals Y2 and Y3 at its right, its LEDs D3 to D10 (lit as the PIC24
// drives RA0 to RA7; D10 at the left, D3 at the right, the jumper JP2 before them) above its buttons S3, S6, S5 and S4
// (held down while pressed) along the bottom edge, S7 (Power) at its left, MCLR (S1) by the USB connectors, its
// temperature sensor (U4, °C), the connectors on the left edge (the PICkit on board's micro-B J18, the USB-C J24, the
// USB-A J32, the USB-UART's micro-B J40 and its MCP2221A U10, the power jack J12), the PICkit header's footprint J14 at
// the top left, the mikroBUS sockets A (J20) and B (J21) with the Pmod footprints JA (J16) and JB (J17) above them at the
// top right, the I/O pin access headers J46 and J48 (2x25; J47 and J49 their footprints), the JTAG footprint J13, the
// PICtail Plus edge connector and the prototype area on the right. Its parts' names are data (core/bench-emu-explorer.js,
// silinx-pic24's EXPLORER_1632); what they do is the worker's.
import { boardFrame, svgText, ic } from './emulator-pcb.js';
import { esc } from './dom.js';
import { ledLook } from './emulator-paint.js';
import { PRESS_MS } from '/core/emulate-press.js';

// the board's colours: the stylesheet's (web/css/system-editor.css, .sys-emu's --exp-*: the board's own, the same in every
// theme), none written here (#5575, test/hex-colours.test.js)
const C = Object.fromEntries(['pcb', 'edge', 'trace', 'metal', 'metal-edge', 'black', 'gold', 'silk', 'lcd', 'lcd-frame', 'pim', 'slider'].map((k) => [k.replace(/-(\w)/g, (_, c) => c.toUpperCase()), `var(--exp-${k})`]));
// (the User's Guide's figure's places, at 1.113: each part's rectangle or centre measured on it)
const W = 708, H = 510, PITCH = 11.4;
const LCD = { x: 89, y: 46, w: 293, h: 93 }, GLASS = { x: 93, y: 50, w: 285, h: 85 }, PIM = { x: 217, y: 232, w: 165, h: 160 };
const POT = { x: 145, y: 149, w: 200, h: 35 };
const LED_Y = 451, LED_X0 = 241, LED_DX = 18;   // (D10 at LED_X0, D3 the last)
const ledX = (k) => LED_X0 + (7 - k) * LED_DX;   // (D3 + k's)
const BTN_Y = 488, BTN_XS = [240, 295, 351, 417];
const TEMP = { x: 392, y: 404 };
// the mikroBUS sockets: their outlines, their two 8-pin rows' x; their Pmod footprints' first hole's x, the footprints'
// names (JA J16, JB J17) and where the names are
const MIKRO = [{ x: 395, w: 120, rows: [401, 502], name: 'A', ref: 'J20', pmod: 444, pmodName: ['JA', 409], pmodRef: ['J16', 429] },
  { x: 526, w: 123, rows: [532, 637], name: 'B', ref: 'J21', pmod: 546, pmodName: ['JB', 634], pmodRef: ['J17', 613] }];
// (each part put by its centre's x and its top's y: emulator-pcb.js boardFrame's put)

/** The board's own parts, where they are (#8362: the bench's drawing, web/js/circuit-draw-explorer.js), each by its
 *  silkscreen name (`part`, the board's I/O list's: silinx-pic24's EXPLORER_1632) and its centre's x and its top's y:
 *  its LEDs D3 to D10 (0805s, 2 x 1.25 mm), its 6 mm buttons S3, S6, S5 and S4, its LCD's glass, the slide of R6 and the
 *  TC1047A (U4). */
export const EXPLORER_PLACES = [
  ...Array.from({ length: 8 }, (_, k) => ({ kind: 'led', part: `D${k + 3}`, x: ledX(k), y: LED_Y - 3, w: 9, h: 6 })),
  ...['S3', 'S6', 'S5', 'S4'].map((s, k) => ({ kind: 'btn', part: s, x: BTN_XS[k], y: BTN_Y - 14, w: 27, h: 27 })),
  { kind: 'lcd', part: 'LCD1', x: GLASS.x + GLASS.w / 2, y: GLASS.y, w: GLASS.w, h: GLASS.h },
  { kind: 'pot', part: 'R6', x: POT.x + POT.w / 2, y: POT.y, w: POT.w, h: POT.h },
  { kind: 'temp', part: 'TC1047A', x: 340, y: 416, w: 16, h: 11 },
];

/** The board's drawing: its SVG's body (the circuit editor's too, #5484: web/js/circuit-draw-board.js). */
export function explorerArt() {
  // a rectangle: its colours by their names (C's), its corners' radius a number (#1443: nothing but numbers and C's)
  const rect = (x, y, w, hh, fill, rx = 0, edge = null) => `<rect x="${+x}" y="${+y}" width="${+w}" height="${+hh}" rx="${+rx}" fill="${C[fill]}"${edge ? ` stroke="${C[edge]}"` : ''}/>`;
  const silk = (x, y, t, size = 7, anchor = 'middle', rotate = false) => svgText(x, y, t, { size, fill: C.silk, anchor, rotate });
  // a hole of a footprint (DNP): its gold ring
  const hole = (x, y) => `<circle cx="${+x}" cy="${+y}" r="2.6" fill="${C.gold}"/><circle cx="${+x}" cy="${+y}" r="1.2" fill="${C.black}"/>`;
  // a header of n rows and `cols` columns down from (x, y), its pins 0.1 inch apart; a footprint's holes the same, unfitted
  const header = (x, y, n, cols = 2) => rect(x, y, cols * PITCH, n * PITCH, 'black', 1)
    + Array.from({ length: n * cols }, (_, i) => rect(x + PITCH / 2 - 2 + (i % cols) * PITCH, y + PITCH / 2 - 2 + Math.floor(i / cols) * PITCH, 4, 4, 'gold')).join('');
  const footprint = (x, y, rows, cols) => Array.from({ length: rows * cols }, (_, i) => hole(x + (i % cols) * PITCH, y + Math.floor(i / cols) * PITCH)).join('');
  const part = (name, body) => `<g data-part="${esc(name)}">${body}</g>`;
  // a 6 mm button's round cap (MCLR's and S7's: S3 to S6 are the bench's, drawn with their state)
  const cap = (x, y) => `<circle cx="${+x}" cy="${+y}" r="8" fill="${C.slider}"/>`;
  // a mikroBUS socket: its outline, its two 8-pin rows (J20, J21), its name; its Pmod footprint above (2 rows of 6, DNP)
  const mikro = (m) => `<rect x="${m.x}" y="12" width="${m.w}" height="128" rx="6" fill="none" stroke="${C.silk}"/>`
    + part(m.ref, header(m.rows[0], 34, 8, 1) + header(m.rows[1], 34, 8, 1))
    + silk(m.x + m.w / 2, 128, m.name, 16) + silk(m.x + m.w / 2 + 14, 137, 'mikroBUS', 6) + silk(m.rows[0] + 6, 133, m.ref, 5)
    + part(m.pmodRef[0], footprint(m.pmod, 16, 2, 6)) + silk(m.pmod + 28, 10, 'Pmod', 6)
    + silk(m.pmodName[1], 10, m.pmodName[0], 7) + silk(m.pmodRef[1], 10, m.pmodRef[0], 5);
  const fingers = (y0, n) => Array.from({ length: n }, (_, i) => rect(W - 30, y0 + i * 7, 30, 4, 'gold')).join('');
  return `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="6" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>`
    // (a few of its traces)
    + [60, 200, 330, 420].map((y) => `<path d="M70 ${y} H ${W - 60}" stroke="${C.trace}" stroke-width="3" fill="none"/>`).join('')
    // the PICkit header's footprint J14 (6 holes, DNP), the ICSP jack (RJ11) under it
    + part('J14', footprint(18, 19, 1, 6)) + silk(20, 31, 'PICkit', 6, 'start') + silk(48, 31, 'J14', 5, 'start')
    + rect(0, 39, 81, 62, 'black', 2)
    // the LCD's module (LCD1): its header J15, its bezel, its glass in its blue frame, where its rows are shown
    + rect(150, 1, 107, 9, 'black') + silk(272, 9, 'J15', 5) + silk(272, 18, 'LCD1', 5)
    + rect(LCD.x, 21, LCD.w, 25, 'black', 2) + rect(LCD.x, LCD.y, LCD.w, LCD.h, 'lcdFrame', 3) + rect(GLASS.x, GLASS.y, GLASS.w, GLASS.h, 'lcd', 2)
    // the slide potentiometer R6
    + rect(POT.x, POT.y, POT.w, POT.h, 'metal', 3, 'metalEdge') + rect(POT.x + 20, POT.y + 14, POT.w - 40, 8, 'slider', 2)
    + silk(POT.x + 4, POT.y + POT.h + 9, 'R6', 7, 'start')
    // the connectors on the left edge: the PICkit on board's micro-B (J18), the USB-C (J24), the USB-A (J32), the
    // USB-UART's micro-B (J40) and its MCP2221A (U10), the power jack (J12)
    + rect(0, 127, 24, 32, 'metal', 3, 'metalEdge') + silk(31, 132, 'J18', 5, 'start') + silk(52, 151, 'PICkit', 6) + silk(52, 158, 'on board', 6)
    + rect(0, 196, 40, 36, 'metal', 6, 'metalEdge') + silk(48, 238, 'J24', 5, 'start') + silk(104, 227, 'USB', 9)
    + rect(0, 251, 59, 65, 'metal', 2, 'metalEdge') + silk(64, 314, 'J32', 5, 'start')
    + rect(0, 353, 26, 29, 'metal', 3, 'metalEdge') + silk(4, 349, 'Serial', 7, 'start')
    + part('U10', ic(59, 359, 15, 29)) + silk(66, 396, 'U10', 5)
    + rect(0, 407, 68, 44, 'black', 4) + silk(66, 404, 'J12', 5, 'start')
    // the PIM socket (U1A) and the PIM (MA240023) on it, its device
    + rect(PIM.x, PIM.y, PIM.w, PIM.h, 'black', 2) + rect(PIM.x + 16, PIM.y + 12, PIM.w - 32, PIM.h - 24, 'pim', 3)
    + ic(PIM.x + 48, PIM.y + 50, PIM.w - 96, PIM.h - 100, ['PIC24FJ', '1024GB610'], 7) + silk(PIM.x - 4, PIM.y - 3, 'U1A', 5, 'start')
    // the 25LC256 (U5), its jumper J27 (CS, P79_EECS); the 32.768 kHz crystal Y2 and the 8 MHz crystal Y3
    + part('U5', ic(417, 210, 20, 19)) + silk(440, 224, 'U5', 5, 'start') + rect(389, 151, 9, 24, 'black', 1) + silk(404, 188, 'P79_EECS', 5)
    + rect(390, 249, 50, 11, 'metal', 5, 'metalEdge') + silk(444, 258, 'Y2', 5, 'start')
    + rect(401, 290, 23, 48, 'metal', 8, 'metalEdge') + silk(428, 342, 'Y3', 5, 'start')
    // the mikroBUS sockets and their Pmod footprints, the board's name, the prototype area
    + MIKRO.map(mikro).join('')
    + silk(551, 164, 'EXPLORER 16/32', 18) + footprint(656, 8, 15, 5)
    // the I/O pin access headers J46 and J48 (2x25), their footprints J47 and J49 (DNP) beside them
    + part('J46', header(484, 179, 25)) + part('J47', footprint(518, 185, 25, 2)) + silk(520, 470, 'J47', 5)
    // (J48 0.8 inch to the right of J46, on the circuit's grid: core/circuit-boards.js; the figure's about 0.75)
    + part('J48', header(484 + 8 * PITCH, 179, 25)) + part('J49', footprint(610.2, 185, 25, 2)) + silk(604, 470, 'J49', 5)
    // the JTAG footprint J13 (2x7, DNP), the GND test point, the PIM current jumper J50, the white label
    + part('J13', footprint(490, 484, 2, 7)) + silk(495, 504, 'JTAG', 7) + silk(522, 504, 'J13', 5)
    + hole(574, 488) + silk(574, 502, 'GND', 7)
    + rect(456, 475, 18, 20, 'black', 1) + silk(460, 471, 'PIM Current', 6)
    + rect(604, 473, 100, 33, 'silk', 2)
    // the PICtail Plus edge connector
    + fingers(187, 9) + fingers(260, 9) + fingers(332, 21) + silk(660, 280, 'PICtail Plus', 8, 'middle', true)
    // the LEDs' names and their jumper JP2, the buttons', the temperature sensor's (U4), the reset button MCLR (S1) and
    // the power button S7
    + Array.from({ length: 8 }, (_, k) => silk(ledX(k), LED_Y + 13, `D${k + 3}`, 6)).join('')
    + rect(222, 448, 16, 13, 'black', 1) + silk(230, 445, 'JP2', 5)
    + ['S3', 'S6', 'S5', 'S4'].map((s, k) => silk(BTN_XS[k] + 17, BTN_Y + 19, s, 8, 'start')).join('')
    + rect(332, 416, 16, 11, 'black', 1) + silk(356, 426, 'U4', 5, 'start') + silk(305, 417, 'Temp Sensor', 7) + silk(305, 426, 'TC1047A', 7)
    + rect(95, 184, 28, 28, 'black', 3) + cap(109, 198) + silk(111, 180, 'MCLR', 7)
    + rect(26, 476, 28, 28, 'black', 3) + cap(40, 490) + silk(22, 490, 'S7', 7, 'end') + silk(40, 507, 'Power', 6);
}

/** The board drawn: { wrap, paint(shown) } (emu: core/bench-emu-explorer.js explorerBoard's, shown: its explorerState's);
 *  set(part, value): a button pressed (1) or let go (0), R6 (0 to 1) or the TC1047A (°C) set; holds and clock: the System
 *  Emulator's (core/emulate-press.js pressHolds, the boards' time: { now, busy }), a button let go held down until the
 *  PIC24 has had it for a real press (#5618). */
export function explorerLayout({ h, emu, title, set, holds, clock }) {
  const board = emu.board, buttonPins = Object.fromEntries(emu.inputs.filter((i) => i.kind === 'button').map((i) => [i.pin, i.nodePin]));
  const { put, wrap } = boardFrame({ h, W, H, art: explorerArt(), board, title, clockNote: `${board.mcu}, its 8 MHz crystal` });
  // the LCD's rows
  const rows = [0, 1].map((r) => h('div', { class: 'sys-exp-lcd-row', 'data-row': String(r), 'data-no-i18n': 'true' }, ''));
  put(h('div', { class: 'sys-exp-lcd', title: 'LCD 16x2 (the PMP: PMD0-7 RE0-RE7, RS RB15, E RD4)' }, ...rows), GLASS.x + GLASS.w / 2, GLASS.y + 14);
  // the LEDs, D3 to D10 (D10 at the left)
  const leds = new Map();
  Object.entries(emu.leds).forEach(([d, pin], k) => {
    const el = h('div', { class: 'emu-led sys-exp-led', 'data-part': d, title: `LED ${d} (${pin})` });
    leds.set(d, el);
    put(el, ledX(k), LED_Y - 8);
  });
  // the buttons, S3 S6 S5 S4 as on the board, each held down while pressed; let go, held down until the PIC24 has had it
  // for PRESS_MS of the boards' time, from when the press reached it (a click's press and release both sent before the
  // worker's next run: the PIC24 never saw it, #5618; the Board Emulator's buttons, #3109)
  const buttons = new Map();
  ['S3', 'S6', 'S5', 'S4'].forEach((s, k) => {
    const pin = buttonPins[s];
    const el = h('div', { class: 'b2-btn sys-exp-btn', 'data-part': s, title: pin ? `Button ${s} (${pin})` : `Button ${s}: its pin is a link's` });
    if (!pin) el.classList.add('nc');
    let down = false;
    const up = () => {
      if (!down) return;
      down = false;
      holds.release(el, { until: (from) => from + PRESS_MS * 1e9, now: clock.now, go: () => set(s, 0) });
    };
    el.addEventListener('pointerdown', (e) => {
      if (!pin) return;
      e.preventDefault();
      holds.press(el, { now: clock.now, busy: !!clock.busy });
      down = true;
      set(s, 1);
      try { el.setPointerCapture(e.pointerId); } catch { /* (a pointer the page does not know: a test's event) */ }
    });
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    buttons.set(s, el);
    put(el, BTN_XS[k], BTN_Y - 16);
  });
  // the potentiometer (its share of its travel) and the temperature sensor (°C)
  const pot = h('input', { type: 'range', class: 'sys-exp-pot', min: '0', max: '100', value: '50', title: 'Potentiometer R6 (AN5): 0 to 3.3 V' });
  pot.addEventListener('input', () => set('R6', Number(pot.value) / 100));
  put(pot, POT.x + POT.w / 2, POT.y + 10);
  const temp = h('input', { type: 'number', class: 'asm-input sys-exp-temp', min: '-40', max: '125', step: '1', value: '25', title: 'Temperature sensor TC1047A (AN4), °C' });
  temp.addEventListener('change', () => set('TC1047A', Number(temp.value)));
  put(temp, TEMP.x, TEMP.y);
  let shownKey = '';
  return {
    wrap,
    paint(s) {
      const key = s ? JSON.stringify(s) : '';
      if (key === shownKey) return;
      shownKey = key;
      for (const [d, el] of leds) Object.assign(el.style, ledLook(s?.leds?.[d] ?? 0, true));
      for (const [b, el] of buttons) el.classList.toggle('on', !!s?.held?.[b]);
      rows.forEach((el, r) => { const t = s?.lcd?.[r] ?? ''; if (el.textContent !== t) el.textContent = t; });
      if (s?.analog && document.activeElement !== pot) pot.value = String(Math.round(s.analog.R6 * 100));
      if (s?.analog && document.activeElement !== temp) temp.value = String(s.analog.TC1047A);
    },
  };
}

// Silinx - Board Emulator: the Terasic DE0-Nano drawn as the real board (#6755). Our own drawing, after its user manual
// (its photo, Figure 2-1; its headers, Figures 3-8 and 3-9): the board 75.2 x 49 mm, 12 pixels a millimetre (902 x 588),
// seen from above with its GPIO header JP1 on its top edge; each part where it is, in proportion, with its silkscreen's
// names. Its LEDs, keys and DIP switches the emulator's; under the board, the design's ports on its DIP switches.
import { ledNumbers } from '/core/emulate.js';
import { BOARD_ART } from '/core/circuit-boards.js';
import { boardFrame, svgText as text, ic, POWER_V_CSS, putPlaces } from './emulator-pcb.js';
import { TC, hdr, rings, usbB, mount, tsw, silk } from './emulator-terasic.js';

// (its size and its headers' pins where the circuit's DE0-Nano has them, #6755: core/circuit-boards.js)
const A = BOARD_ART['de0-nano'], { w: W, h: BH, pitch: P } = A, S = 56, H = BH + S;
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// its blue PCB
const C = { pcb: '#2160aa', pcb2: '#1a4f8f', edge: '#0e2c55' };
const col = (n) => Math.floor((n - 1) / 2);
// JP1's pin n (along the top edge, its odd pins on the inner row), JP2's (along the bottom edge, the same), JP3's (upright
// on the right edge, pin 1 at the top, its odd pins in the left column)
const jp1 = (n) => [A.pin1[0] + col(n) * P, A.pin1[1] - (n % 2 ? 0 : P)];
const jp2 = (n) => [A.pin1[0] + col(n) * P, A.pin1[1] + (n % 2 ? 16 : 17) * P];
const jp3 = (n) => [A.pin1[0] + (n % 2 ? 21 : 22) * P, A.pin1[1] + (2 + col(n)) * P];
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// where its parts are (their centres): LED7 (left) .. LED0 under JP1, KEY1 and KEY0 right of them; the DIP switch
// SW[3..0] (SW3 left) bottom left; the emulator's power switch by the USB port
const LED_X = (i) => 285 + i * 40.9, LED_Y = 122;
const KEYS = [[722, 117], [647, 117]];                  // (KEY0, KEY1)
const DIP_X = (i) => 224 + i * 17, DIP_Y = 475;
const POWER = [112, 248];

/** Terasic DE0-Nano: blue PCB. Along its top edge the 2 x 20 GPIO header JP1 (GPIO 0), along its bottom edge JP2 (GPIO 1),
 *  pin 1 left, their odd pins on the inner rows; upright on its right edge the 2 x 13 header JP3 (pin 1 at the top: the
 *  ADC's inputs and GPIO 2); under JP1 the POWER LED, the 24 MHz crystal, LED7..LED0 and KEY1, KEY0; the mini USB on the
 *  left edge, the USB-Blaster's FT245 and the EPCS16 by it; the Cyclone IV right of the middle, the A/D converter and the
 *  50 MHz oscillator under it; the DIP switch SW[3..0], the CPLD ISP pads and the accelerometer over JP2. The board has
 *  no power switch (the USB powers it): the emulator's by the USB port, its LED right of it. */
export function de0NanoLayout({ board, title, h, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const { put, wrap } = boardFrame({ h, W, H, art: de0NanoArt(board), board, title, clockNote });
  putPlaces(de0NanoPlaces(board), { h, put, silk: 'emu-silk tsc-silk', mkLed, mkSwitch, mkButton, mkPower, portLabel, bitFor });
  return wrap;
}

/** Its drawing alone (the circuit editor's DE0-Nano too, #6755: web/js/circuit-draw-board.js), its headers' pins where
 *  the circuit's part has them. */
export function de0NanoArt() {
  return `
    <defs><linearGradient id="dnpcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.pcb}"/><stop offset="1" stop-color="${C.pcb2}"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${BH - 4}" rx="8" fill="url(#dnpcb) ${C.pcb}" stroke="${C.edge}" stroke-width="3"/>
    ${mount(35, 41, 22)}${mount(866, 41, 22)}${mount(35, 547, 22)}${mount(866, 547, 22)}
    ${hdr(range(1, 40).map(jp1), P, { m: 0.5 })}${silk(137, 40, 'GPIO0', { size: 9, rotate: true })}${silk(156, 40, 'JP1', { size: 9, rotate: true })}
    ${hdr(range(1, 40).map(jp2), P, { m: 0.5 })}${silk(137, 559, 'GPIO1', { size: 9, rotate: true })}${silk(156, 559, 'JP2', { size: 9, rotate: true })}
    ${hdr(range(1, 26).map(jp3), P, { m: 0.5 })}${silk(851, 92, 'JP3', { size: 9 })}
    ${silk(A.pin1[0], A.pin1[1] + 26, '1', { size: 8 })}${silk(A.pin1[0], A.pin1[1] + 16 * P - 18, '1', { size: 8 })}${silk(jp3(1)[0] - 22, jp3(1)[1] + 4, '1', { size: 8 })}
    <rect x="110" y="64" width="12" height="7" fill="${TC.white}"/><rect x="132" y="64" width="12" height="7" fill="${TC.white}"/>${silk(98, 104, 'POWER', { size: 7, rotate: true })}${silk(116, 86, 'D2', { size: 7 })}${silk(138, 86, 'D4', { size: 7 })}
    ${usbB(0, 128, 66, 88)}${silk(80, 140, 'J3', { size: 8 })}
    <rect x="195" y="120" width="66" height="76" rx="6" fill="${TC.metal}" stroke="${TC.metalEdge}"/>${silk(228, 112, 'Y2 24MHz', { size: 7 })}
    ${Array.from({ length: 8 }, (_, i) => silk(LED_X(i), LED_Y - 14, `LED${7 - i}`, { size: 7 })).join('')}
    ${KEYS.map(([x, y]) => tsw(x, y, 56)).join('')}${silk(722, 82, 'KEY0', { size: 8 })}${silk(647, 82, 'KEY1', { size: 8 })}
    ${ic(379, 163, 122, 111, ['EPCS16'], 10)}${silk(512, 270, 'U9', { size: 7, anchor: 'start' })}
    ${ic(185, 245, 75, 75, ['FT245'], 9)}${silk(222, 336, 'U7', { size: 7 })}
    ${text(345, 235, 'DE0-Nano', { size: 30, weight: '900', fill: TC.silk, rotate: true, family: 'Arial Black, Arial' })}
    ${rings([[30, 270], [60, 270], [30, 300], [60, 300]], 7)}${silk(80, 290, 'J1', { size: 8 })}
    ${rings([0, 1, 2, 3].map((i) => [30, 340 + i * P]), 7)}${silk(30, 328, 'J2', { size: 8 })}
    ${rings([0, 1, 2, 3].map((i) => [337, 340 + i * P]), 7)}${silk(356, 344, '4', { size: 8 })}${silk(356, 435, '1', { size: 8 })}
    <rect x="6" y="462" width="62" height="50" rx="2" fill="${TC.white}" stroke="#8b8a85"/>${rings([[24, 487], [50, 487]], 6)}
    ${ic(559, 186, 210, 210, ['CYCLONE IV', 'EP4CE22F17C6N'], 11)}
    ${ic(400, 365, 30, 30)}${silk(415, 410, 'U6', { size: 7 })}
    <rect x="208" y="437" width="82" height="76" rx="2" fill="${TC.black}"/>${silk(249, 430, 'SW[3..0]', { size: 8 })}${silk(249, 528, 'ON', { size: 7 })}${silk(296, 446, 'SW1', { size: 7, anchor: 'start' })}
    ${rings(range(0, 9).map((i) => [306 + (i % 5) * 22, 470 + Math.floor(i / 5) * 24]), 5)}${silk(350, 525, 'CPLD ISP', { size: 7 })}
    ${ic(430, 450, 40, 50)}${silk(450, 512, 'U3', { size: 7 })}
    <rect x="558" y="431" width="36" height="40" rx="3" fill="#c9a86a"/><rect x="600" y="431" width="36" height="40" rx="3" fill="#c9a86a"/>
    <rect x="668" y="436" width="52" height="78" rx="4" fill="${TC.metal}" stroke="${TC.metalEdge}"/>${silk(694, 428, 'Y1 50MHz', { size: 7 })}
    ${ic(740, 420, 66, 76)}${silk(773, 512, 'U4', { size: 7 })}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power switch,
 *  LED7 .. LED0, KEY1 and KEY0, the DIP switch's SW3 .. SW0, the design's ports (the DIP switch's under the board,
 *  upright). */
export function de0NanoPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright, by the USB port, its LED right of it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'tsc-power'] });
  const n = ledNumbers(board);
  for (let i = 0; i < pinsOf(board, 'led').length; i++) {
    const k = 7 - i;
    at('led', LED_X(i), LED_Y - 4, { k, num: n.led + k, cls: 'emu-led tsc-led', w: 12, h: 8 });
    at('port', LED_X(i), LED_Y + 8, { res: 'led', k, wrap: 'tsc-port' });
  }
  KEYS.forEach(([x, y], k) => {
    at('btn', x, y - 15, { k, cls: 'emu-btn tsc-btn', w: 30, h: 30, look: 'dark' });
    at('port', x, y + 32, { res: 'btn', k, wrap: 'tsc-port' });
  });
  for (let i = 0; i < pinsOf(board, 'sw').length; i++) {
    const k = 3 - i;
    at('sw', DIP_X(i), DIP_Y - 24, { k, cls: 'emu-sw bs2-sw dn-sw', w: 14, h: 48 });
    at('port', DIP_X(i), BH + 3, { res: 'sw', k, wrap: 'tsc-vport' });
  }
  return out;
}
// its DIP switch's narrow slides (white on the black body); the upright power switch's LED right of it
de0NanoLayout.css = `${POWER_V_CSS}
.dn-sw { width: 14px; height: 48px; background: #141414; }
.dn-sw::after { left: 2px; right: 2px; height: 18px; bottom: 3px; background: #e8e8e8; }
.dn-sw.on::after { bottom: 26px; background: #ffffff; }
`;

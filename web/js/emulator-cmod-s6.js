// Silinx - Board Emulator: the Digilent Cmod S6 drawn as the real board (#3745). Our own drawing, after the board's
// photo in its reference manual and Digilent's schematic (#10827): a 48-pin DIP module, 2.6" x 0.7" (the board 936 x 252, 360 px to the inch), each part
// where it is, with its silkscreen names.
import { svgText as text, ic } from './emulator-pcb.js';

const W = 936, H = 252;
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// the DIP pins, 100 mil apart, 600 mil between the rows: 1..24 along the top edge right to left, 25..48 along the
// bottom edge left to right: the board part's pins (core/circuit-boards.js cmodS6)
const PIN_X = (i) => 54 + i * 36;
const dip = Array.from({ length: 24 }, (_, i) => [18, 234].map((y) => `<circle cx="${PIN_X(i)}" cy="${y}" r="9" fill="#d8c67e"/><circle cx="${PIN_X(i)}" cy="${y}" r="4" fill="#5a4a1a"/>`).join('')).join('');

// where the parts are (their centres)
const POWER = [108, 120];
const LED_X = 666, LED_Y = (i) => 70 + i * 29;            // LD3 (top) .. LD0
const BTN_AT = [[752, 104], [874, 104]];                   // BTN0, BTN1 (beside J4, #10827)

/** Its drawing (the circuit editor's Cmod S6 too, #6612: web/js/circuit-draw-board.js). */
export function cmodS6Art(board) {
  return `
    <defs><linearGradient id="cs6pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f6f5c"/><stop offset="1" stop-color="#18594a"/></linearGradient></defs>
    <rect x="4" y="2" width="${W - 8}" height="${H - 4}" rx="6" fill="url(#cs6pcb) #1f6f5c" stroke="#0b3329" stroke-width="3"/>
    ${dip}
    ${text(PIN_X(23), 42, '1', { size: 9 })}${text(PIN_X(0) - 22, 46, '24', { size: 9 })}${text(PIN_X(0) - 22, 214, '25', { size: 9 })}${text(PIN_X(23), 218, '48', { size: 9 })}
    <rect x="0" y="94" width="66" height="64" rx="4" fill="#c3c7cd" stroke="#6b7079"/><rect x="0" y="112" width="28" height="28" rx="3" fill="#55595f"/>
    ${text(136, 92, 'POWER', { size: 9 })}
    ${ic(170, 92, 92, 92, [], 7)}${text(216, 206, 'IC3', { size: 8, weight: 'normal' })}
    ${text(370, 82, 'Cmod S6', { size: 26, weight: '900', family: 'Arial Black, Arial' })}
    ${text(603, 178, 'REV A', { size: 9, weight: 'normal' })}
    <rect x="21" y="180" width="14" height="8" rx="1" fill="#e8e2c8" stroke="#7b8088"/>${text(54, 188, 'LD5', { size: 8, weight: 'normal' })}
    ${ic(450, 70, 126, 112, [], 9)}${text(513, 122, 'SPARTAN-6', { size: 11, fill: '#ddd' })}${text(513, 140, (board.device?.part || 'XC6SLX4').toUpperCase(), { size: 9, weight: 'normal', fill: '#bbb' })}
    ${BTN_AT.map(([x, y]) => `<rect x="${x - 26}" y="${y - 22}" width="52" height="44" rx="2" fill="#d6d9de" stroke="#7b8088"/>`).join('')}
    ${[0, 1, 2, 3, 4, 5].map((i) => `<circle cx="910" cy="${26 + i * 36}" r="8" fill="#d8c67e"/><circle cx="910" cy="${26 + i * 36}" r="3.5" fill="#5a4a1a"/>`).join('')}
    ${text(888, 60, 'J4', { size: 9 })}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power switch, LD3..LD0, BTN0 and
 *  BTN1, each named with its FPGA pin. */
export function cmodS6Places(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright by the USB, its LED the POWER LED
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'cs6-power'] });
  // LD3..LD0 in a column, each named on its left with its pin, its port on its right
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, y = LED_Y(i);
    at('silk', LED_X - 34, y - 6, { text: `LD${k}(${pinsOf(board, 'led')[k] ?? ''})` });
    at('led', LED_X, y - 4, { k, cls: 'emu-led b2-led cs6-led', w: 14, h: 8 });
    at('port', LED_X + 30, y - 7, { res: 'led', k });
  }
  // BTN0 and BTN1, their names under them
  for (let i = 0; i < 2; i++) {
    const k = 1 - i, [x, y] = BTN_AT[k];
    at('btn', x, y - 14, { k, cls: 'emu-btn nx2-btn cs6-btn', w: 28, h: 28, look: 'grey' });
    at('silk', x, y + 26, { text: `BTN${k}(${pinsOf(board, 'btn')[k] ?? ''})` });
    at('port', x, y + 37, { res: 'btn', k });
  }
  return out;
}

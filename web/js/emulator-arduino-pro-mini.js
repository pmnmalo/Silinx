// Silinx - the Arduino Pro Mini (#10121): Silinx's own drawing of it, as the Uno's and the Nano's (web/js/emulator-arduino.js, its
// arduinoArt gives this one too), 240 px an inch, turned with its serial header on the left: its size, its holes and its parts where
// SparkFun's picture and schematic of the board have them (DEV-11113, its pin data sheet and its schematic v14, read on
// 2026-12-24), its pins' names its silkscreen's; its A4 to A7, inside, have none there.
import { svgText, ic } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS } from '/core/circuit-boards.js';

// its silkscreen's names of the pins (D1 TXO, D0 RXI, D2…D13 their numbers alone)
const silk = (name) => ({ D1: 'TXO', D0: 'RXI' }[name] ?? name.replace(/^D(?=\d)/, ''));
// its serial header, from the edge by RAW: DTR (the green wire's), TXO, RXI, VCC, GND, GND (the black one's)
const SERIAL = ['DTR', 'TXO', 'RXI', 'VCC', 'GND', 'GND'];

/** The Pro Mini's drawing in the colours `C`: arduinoArt's { art, W, H, at(pin), l, on }. */
export function proMiniArt(board, C) {
  const a = BOARD_ART[board.id], part = BOARD_PARTS.find(p => p.type === board.id), P = a.pitch;
  const xy = (dx, dy) => ({ x: a.pin1[0] + dx * P, y: a.pin1[1] + dy * P });
  const at = (name) => { const q = part.pins.find(p => p.name === name); return xy(q.dx, q.dy); };
  const hole = ({ x, y }) => `<circle cx="${x}" cy="${y}" r="7" fill="${C.metal}"/><circle cx="${x}" cy="${y}" r="3" fill="${C.black}"/>`;
  const box = (fill) => ([x, y, w, h]) => `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="1" fill="${fill}"/>`;
  const names = part.pins.filter(q => !q.onboard).map(q => { const { x, y } = xy(q.dx, q.dy); return svgText(x, q.dy ? y + 17 : y - 11, silk(q.name), { size: 7, fill: C.silk }); }).join('');
  const l = { x: 295, y: 38 }, on = { x: 105, y: 84 };
  const art = `<rect x="1" y="1" width="${a.w - 2}" height="${a.h - 2}" rx="2" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>`
    + part.pins.map(q => hole(xy(q.dx, q.dy))).join('')
    // (its serial header's holes, half a pitch off its rows, and the names by them)
    + SERIAL.map((s, k) => hole({ x: 12, y: 24 + k * P }) + (k && k < 5 ? svgText(21, 26.5 + k * P, s, { size: 7, fill: C.silk, anchor: 'start' }) : '')).join('')
    + svgText(12, 11, 'GRN', { size: 7, fill: C.silk }) + svgText(12, 163, 'BLK', { size: 7, fill: C.silk })
    // (its two tantalum capacitors, its regulator, its solder jumper, its resonator, its small parts, its reset button)
    + [[66, 123, 38, 15], [85, 43, 38, 17], [84, 84, 26, 13]].map(box(C.dark)).join('') + [[102, 123, 13, 13], [132, 128, 30, 11]].map(box(C.metal)).join('')
    + [[59, 84, 9, 26], [119, 100, 9, 27], [243, 84, 10, 27], [262, 125, 27, 9], [293, 125, 27, 9], [266, 39, 27, 9]].map(box(C.metalEdge)).join('')
    + box(C.metal)([288, 82, 46, 46]) + `<circle cx="288" cy="82" r="10" fill="#c9a850"/>` + svgText(256, 84, 'Reset', { size: 7, fill: C.silk, rotate: true })
    // (its ATmega328P turned 45 degrees, its pin 1 toward the serial header)
    + `<g transform="rotate(-45 180 84)">${ic(149, 53, 62, 62, [board.mcu, `${board.clockHz / 1e6} MHz`], 8)}<circle cx="156" cy="60" r="3" fill="#2c2c2c"/></g>`
    // (its name, between the names by its upper pins and the lower capacitor, clear of both: the 3.3 V one's too, the longer)
    + svgText(46, 74, board.name, { size: 7, fill: C.silk, rotate: true })
    + names;
  return { art, W: a.w, H: a.h, at, l, on };
}

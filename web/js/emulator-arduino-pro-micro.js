// Silinx - SparkFun's Pro Micro (#10121): Silinx's own drawing of it, as the Arduinos' (web/js/emulator-arduino.js, its arduinoArt gives
// this one too), 240 px an inch, turned with its USB socket on the left: its size, its holes and its parts where SparkFun's picture
// and schematic of the board have them (DEV-12640, its pin data sheet and its schematic v1.3, read on 2026-12-24), its pins' names
// its silkscreen's. Which of its two small LEDs is RX, the picture does not say: here by the side of the chip its pin is on.
import { svgText, ic } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS } from '/core/circuit-boards.js';

// its silkscreen's names of the pins (D1 TXO, D0 RXI, D2…D16 their numbers alone)
const silk = (name) => ({ D1: 'TXO', D0: 'RXI' }[name] ?? name.replace(/^D(?=\d)/, ''));

/** The Pro Micro's drawing in the colours `C0` (its board SparkFun's red): arduinoArt's { art, W, H, at(pin), l, on }. */
export function proMicroArt(board, C0) {
  const C = { ...C0, pcb: '#b3202a', edge: '#7d141b', silk: '#fbeeee' };
  const a = BOARD_ART[board.id], part = BOARD_PARTS.find(p => p.type === board.id), P = a.pitch;
  const xy = (dx, dy) => ({ x: a.pin1[0] + dx * P, y: a.pin1[1] + dy * P });
  const at = (name) => { const q = part.pins.find(p => p.name === name); return xy(q.dx, q.dy); };
  const box = (fill) => ([x, y, w, h]) => `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="1" fill="${fill}"/>`;
  const holes = part.pins.map(q => { const { x, y } = xy(q.dx, q.dy); return `<circle cx="${x}" cy="${y}" r="7" fill="${C.metal}"/><circle cx="${x}" cy="${y}" r="3" fill="${C.black}"/>`; }).join('');
  const names = part.pins.map(q => { const { x, y } = xy(q.dx, q.dy); return svgText(x, q.dy ? y + 17 : y - 11, silk(q.name), { size: 7, fill: C.silk }); }).join('');
  const l = { x: 265, y: 125 }, on = { x: 73, y: 119 };
  const art = `<rect x="1" y="1" width="${a.w - 2}" height="${a.h - 2}" rx="2" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>` + holes
    // (its micro USB socket over the left edge, its solder jumper J1 under it, its two capacitors, its regulator, its fuse, its
    // diode, its small parts, its other LED, its crystal)
    + `<rect x="0" y="47" width="35" height="72" rx="3" fill="${C.metal}" stroke="${C.metalEdge}"/>` + box(C.metal)([11.5, 156, 15, 15]) + svgText(11.5, 144, 'J1', { size: 7, fill: C.silk })
    + [[106.5, 119, 37, 17], [106.5, 46, 37, 17], [104, 81, 25, 14], [61, 84, 11, 17]].map(box(C.dark)).join('') + box(C.metal)([77, 87, 16, 25])
    + [[46.5, 119, 9, 24], [60, 119, 9, 24], [46.5, 48, 9, 24], [60, 48, 9, 24], [73, 48, 9, 24], [138, 121.5, 10, 25], [138, 47, 10, 25], [233, 126, 24, 9], [233, 43, 24, 9],
      [292, 126, 22, 9], [292, 43, 22, 9], [265, 102, 9, 24], [265, 67.5, 9, 24], [265, 43, 20, 9]].map(box(C.metalEdge)).join('')
    + `<rect x="274" y="58" width="32" height="51" rx="4" fill="${C.metal}" stroke="${C.metalEdge}"/>` + svgText(292, 84, `${board.clockHz / 1e6}.000`, { size: 7, fill: C.black, rotate: true })
    // (its ATmega32U4 turned 45 degrees, its pin 1 toward the USB socket)
    + `<g transform="rotate(-45 179 84)">${ic(146, 51, 66, 66, [board.mcu, `${board.clockHz / 1e6} MHz`], 8)}<circle cx="153" cy="58" r="3" fill="#2c2c2c"/></g>`
    + svgText(246, 84, 'Pro Micro', { size: 9, fill: C.silk, rotate: true })
    + names;
  return { art, W: a.w, H: a.h, at, l, on };
}

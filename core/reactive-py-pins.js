// Silinx - the pins of a synchronous reactive model's ports on a MicroPython board (#5487, core/reactive-py.js): the
// GPIOs of an ESP32 or ESP8266 board (each its own, #10564) or the Raspberry Pi Pico's, one per bit, bit 0 first; those the
// user gives, the others the next free ones (on an ESP neither its strapping pins nor its serial port's, its USB's, its
// flash's or its inputs-only ones). In the program a pin is its GPIO number, machine.Pin's on every one of them.
// Isomorphic ES module: no DOM and no Node APIs.

import { MCU_BOARDS } from './boards-mcu.js';

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/** The MicroPython boards: their GPIOs, the free ones in their order, their names' prefix, their I/O level. */
export const PY_BOARDS = {
  esp32: {
    name: 'ESP32 DevKit', prefix: 'GPIO', vio: 3.3, gpios: [...range(0, 19), ...range(21, 23), ...range(25, 27), ...range(32, 39)],
    free: [4, 13, 14, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33], serial: [1, 3], flash: range(6, 11), inputOnly: [34, 35, 36, 37, 38, 39],
  },
  pico: { name: 'Raspberry Pi Pico', prefix: 'GP', vio: 3.3, gpios: [...range(0, 22), ...range(26, 28)], free: [...range(2, 22), ...range(26, 28)], serial: [], flash: [], inputOnly: [] },
};
// a chip's GPIOs never given on their own: its strapping pins (read as it starts) and its own USB's (Espressif's data sheets:
// the ESP32-C3's section 3, the ESP32-S3's section 3, the ESP8266EX's section 2)
const KEPT = { esp32c3: [2, 8, 9, 18, 19], esp32s3: [0, 3, 19, 20, 45, 46], esp8266: [0, 2, 15] };
// the boards whose USB serial port, or whose firmware's console, is a UART: its GPIOs (the others' is the chip's own USB)
const CONSOLE = { 'esp32-c3-devkitm': [20, 21], 'esp32c3-supermini': [20, 21], 'esp32-s3-devkitc': [43, 44], 'd1-mini': [1, 3], 'nodemcu-v1': [1, 3] };
const NO_PAD = { 'xiao-esp32s3': [21] };   // (its LED's, on none of its pads)
// (the other ESP boards, #10564: each its own GPIOs, core/boards-mcu.js's)
for (const b of MCU_BOARDS) {
  if (!KEPT[b.chip]) continue;
  const gpios = b.pins.map((p) => /^GPIO(\d+)$/.exec(p)?.[1]).filter((n) => n != null).map(Number).sort((x, y) => x - y), serial = CONSOLE[b.id] ?? [];
  const not = new Set([...KEPT[b.chip], ...serial, ...(NO_PAD[b.id] ?? [])]);
  PY_BOARDS[b.id] = { name: b.name, prefix: 'GPIO', vio: b.vio, gpios, free: gpios.filter((n) => !not.has(n)), serial, flash: [], inputOnly: [] };
}
/** The row of PY_BOARDS a node's board has ('esp32' the ESP32 DevKitC's, 'pico' every Pico's, another ESP board's its id), or
 *  null: no board, one that runs no MicroPython, or one whose pins a drawing's program is not made for (a micro:bit's). */
export const pyBoardOf = (board) => { const b = String(board ?? '').toLowerCase(); return PY_BOARDS[b] ? b : /^esp32/.test(b) ? 'esp32' : /pico|rp2040/.test(b) ? 'pico' : null; };
export const PY_BOARD = 'esp32';   // the default: the co-design's MicroPython board (docs/SPECIFICATION.md)

/** A pin's GPIO number on the board (GPIO4, IO4, GP4, 4), or null when the board has no such GPIO. */
export function gpioOf(name, board = PY_BOARD) {
  const m = /^\s*(?:GPIO|IO|GP)?(\d+)\s*$/i.exec(String(name));
  const n = m ? Number(m[1]) : NaN;
  return PY_BOARDS[board].gpios.includes(n) ? n : null;
}

/** A pin's name as the board writes it: GPIO4 on the ESP32, GP4 on the Pico. */
export const pinLabel = (n, board = PY_BOARD) => `${PY_BOARDS[board].prefix}${n}`;

/**
 * The ports' pins ([{ name, width, dir: 'in' | 'out' }], the inputs then the outputs): { pins: { name: [GPIO of bit 0,
 * …] }, errors, warnings } (messages). given: { name: [pins] | 'GPIO4' } the user's.
 */
export function assignPyPins(ports, given = {}, board = PY_BOARD) {
  const B = PY_BOARDS[board];
  const errors = [], warnings = [], pins = {}, used = new Map();
  const range0 = `${pinLabel(B.gpios[0], board)} to ${pinLabel(B.gpios[B.gpios.length - 1], board)}`;
  for (const p of ports) {
    const g = given[p.name];
    if (g == null) continue;
    const list = (Array.isArray(g) ? g : [g]).map((x) => ({ raw: x, pin: gpioOf(x, board) }));
    if (list.length !== p.width) { errors.push(`'${p.name}' is ${p.width} bit${p.width === 1 ? '' : 's'} wide: it needs ${p.width} pin${p.width === 1 ? '' : 's'}, not ${list.length}`); continue; }
    const bad = list.find((x) => x.pin == null);
    if (bad) { errors.push(`'${bad.raw}' is not a GPIO of the ${B.name} (${range0})`); continue; }
    const flash = list.find((x) => B.flash.includes(x.pin));
    if (flash) { errors.push(`${pinLabel(flash.pin, board)} is the ${B.name}'s flash memory's: '${p.name}' cannot use it`); continue; }
    const inOnly = p.dir === 'out' && list.find((x) => B.inputOnly.includes(x.pin));
    if (inOnly) { errors.push(`${pinLabel(inOnly.pin, board)} is an input only: '${p.name}' is an output`); continue; }
    const twice = list.find((x) => used.has(x.pin));
    if (twice) { errors.push(`${pinLabel(twice.pin, board)} is given to '${used.get(twice.pin)}' and to '${p.name}'`); continue; }
    for (const x of list) {
      used.set(x.pin, p.name);
      if (B.serial.includes(x.pin)) warnings.push(`${pinLabel(x.pin, board)} is the USB serial port's: '${p.name}' on it disturbs the REPL and the upload of the program`);
    }
    pins[p.name] = list.map((x) => x.pin);
  }
  const free = B.free.filter((x) => !used.has(x));
  const left = ports.filter((p) => !pins[p.name] && !errors.some((m) => m.includes(`'${p.name}'`)));
  const need = left.reduce((n, p) => n + p.width, 0);
  if (need > free.length) {
    errors.push(`The ports need ${need} more pin${need === 1 ? '' : 's'}: the ${B.name} has ${free.length} free`);
    return { pins, errors, warnings };
  }
  for (const p of left) pins[p.name] = free.splice(0, p.width);
  return { pins, errors, warnings };
}

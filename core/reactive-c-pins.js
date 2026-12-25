// Silinx - the pins of a synchronous reactive model's ports on an Arduino (#5486, core/reactive-c.js): one digital pin per
// bit, bit 0 first; those the user gives, the others the next free ones (D2 to D13, then its analog pins; a Mega 2560's
// D22 to D49 then, #10564: its D14 to D21 are its other serial ports' and Wire's, its D50 to D53 its SPI's). D0 and D1 are the
// serial port's, the USB's too but a Leonardo's.
// Isomorphic ES module: no DOM and no Node APIs.

const names = (k, a, b) => Array.from({ length: b - a + 1 }, (_, i) => `${k}${a + i}`);
// each board's last digital and last analog pin used as a digital one, A0's number in the Arduino API (its core's
// variants' pins_arduino.h), its free pins, and whether D0 and D1 are its USB serial port's
const UNO = { digital: 13, analog: 5, a0: 14, free: [...names('D', 2, 13), ...names('A', 0, 5)], usbSerial: true };
const BOARDS = {
  'arduino-mega': { digital: 53, analog: 15, a0: 54, free: [...names('D', 2, 13), ...names('A', 0, 15), ...names('D', 22, 49)], usbSerial: true },
  'arduino-leonardo': { ...UNO, a0: 18, usbSerial: false },
};
const rowOf = (board) => BOARDS[board] ?? UNO;
const SERIAL = new Set(['D0', 'D1']);

/** The number of an analog pin (A0) in the Arduino API on the board `board` (MCU_BOARDS' id; none: the Uno's). */
export const analogNumber = (pin, board = null) => rowOf(board).a0 + Number(pin.slice(1));

/** A pin's name as the board `board` writes it (D2, A0), or null when the board has no such digital pin. */
export function boardPin(name, board = null) {
  const m = /^\s*([DA])(\d+)\s*$/i.exec(String(name));
  if (!m) return null;
  const n = Number(m[2]), k = m[1].toUpperCase(), B = rowOf(board);
  return (k === 'D' && n <= B.digital) || (k === 'A' && n <= B.analog) ? `${k}${n}` : null;
}

/** A pin's number in the Arduino API: D2 is 2, A0 is A0. */
export const apiPin = (pin) => (pin[0] === 'D' ? pin.slice(1) : pin);

/**
 * The ports' pins ([{ name, width }], the inputs then the outputs): { pins: { name: [pin of bit 0, …] }, errors,
 * warnings } (messages). given: { name: [pins] | 'D2' } the user's; board: its board's id.
 */
export function assignPins(ports, given = {}, board = null) {
  const B = rowOf(board);
  const errors = [], warnings = [], pins = {}, used = new Map();
  const take = (pin, port) => { used.set(pin, port); };
  for (const p of ports) {
    const g = given[p.name];
    if (g == null) continue;
    const list = (Array.isArray(g) ? g : [g]).map((x) => ({ raw: x, pin: boardPin(x, board) }));
    if (list.length !== p.width) { errors.push(`'${p.name}' is ${p.width} bit${p.width === 1 ? '' : 's'} wide: it needs ${p.width} pin${p.width === 1 ? '' : 's'}, not ${list.length}`); continue; }
    const bad = list.find((x) => !x.pin);
    if (bad) { errors.push(`'${bad.raw}' is not a digital pin of the board (D0 to D${B.digital}, A0 to A${B.analog})`); continue; }
    const twice = list.find((x) => used.has(x.pin));
    if (twice) { errors.push(`${twice.pin} is given to '${used.get(twice.pin)}' and to '${p.name}'`); continue; }
    for (const x of list) {
      take(x.pin, p.name);
      if (B.usbSerial && SERIAL.has(x.pin)) warnings.push(`${x.pin} is the USB serial port's: '${p.name}' on it disturbs the upload of the program`);
    }
    pins[p.name] = list.map((x) => x.pin);
  }
  const free = B.free.filter((x) => !used.has(x));
  const need = ports.filter((p) => !pins[p.name] && !errors.some((m) => m.includes(`'${p.name}'`))).reduce((n, p) => n + p.width, 0);
  if (need > free.length) {
    errors.push(`The ports need ${need} more pin${need === 1 ? '' : 's'}: the board has ${free.length} free`);
    return { pins, errors, warnings };
  }
  for (const p of ports) if (!pins[p.name] && !errors.some((m) => m.includes(`'${p.name}'`))) pins[p.name] = free.splice(0, p.width);
  return { pins, errors, warnings };
}

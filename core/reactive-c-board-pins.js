// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The pins of a synchronous reactive model's ports on a microcontroller board whose drawings' C is on its registers (the
// STM32's and the MSP430's, #7842, as the PIC24's, core/reactive-c-pic24.js): one pin per bit, bit 0 first; those the
// user gives, checked (the board's pins, each once, a pin the board uses warned of); the others the board's own first (the
// inputs on its buttons, the outputs on its LEDs), then the pins it leaves free.
// Isomorphic ES module: no DOM and no Node APIs.

/**
 * The ports' pins ({ name, width }: the inputs, then the outputs) on a board `bd`: { pins: { name: [pin of bit 0, …] },
 * errors, warnings }. bd: { name (the board's), chip, range (its pins' first and last, said), pinOf(name) (a pin's name as
 * the board writes it, or null: not one of its pins), buttons, leds, free (its pins in the order they are given), used
 * ({ pin: what the board puts on it }) }; `given` the user's ({ name: [pins] | pin }).
 */
export function assignBoardPins(inputs, outputs, given, bd) {
  const errors = [], warnings = [], pins = {}, used = new Map();
  const ports = [...inputs.map((p) => ({ ...p, out: false })), ...outputs.map((p) => ({ ...p, out: true }))];
  for (const p of ports) {
    const g = given[p.name];
    if (g == null) continue;
    const list = (Array.isArray(g) ? g : [g]).map((x) => ({ raw: x, pin: bd.pinOf(x) }));
    if (list.length !== p.width) { errors.push(`'${p.name}' is ${p.width} bit${p.width === 1 ? '' : 's'} wide: it needs ${p.width} pin${p.width === 1 ? '' : 's'}, not ${list.length}`); continue; }
    const bad = list.find((x) => !x.pin);
    if (bad) { errors.push(`'${bad.raw}' is not a pin of the ${bd.name}'s ${bd.chip} (${bd.range})`); continue; }
    const twice = list.find((x) => used.has(x.pin));
    if (twice) { errors.push(`${twice.pin} is given to '${used.get(twice.pin)}' and to '${p.name}'`); continue; }
    for (const x of list) {
      used.set(x.pin, p.name);
      if (bd.used[x.pin]) warnings.push(`${x.pin} is ${bd.used[x.pin]} on the ${bd.name}: '${p.name}' on it disturbs it`);
    }
    pins[p.name] = list.map((x) => x.pin);
  }
  const left = ports.filter((p) => !pins[p.name] && !errors.some((m) => m.includes(`'${p.name}'`)));
  const pool = (out) => [...new Set([...(out ? bd.leds : bd.buttons), ...bd.free])].filter((x) => !used.has(x));
  const need = left.reduce((n, p) => n + p.width, 0), room = new Set([...pool(false), ...pool(true)]).size;
  if (need > room) { errors.push(`The ports need ${need} more pin${need === 1 ? '' : 's'}: the board has ${room} free`); return { pins, errors, warnings }; }
  for (const p of left) {
    const free = pool(p.out);
    if (free.length < p.width) { errors.push(`The ports need ${p.width} more pin${p.width === 1 ? '' : 's'} for '${p.name}': the board has ${free.length} free`); break; }
    pins[p.name] = free.slice(0, p.width);
    for (const x of pins[p.name]) used.set(x, p.name);
  }
  return { pins, errors, warnings };
}

/** A port's bits read from its pins as one value, C: `((IDR) >> 6) & 1` each, shifted to its bit (in uint32_t from bit
 *  `wide` on: the PIC24's and the MSP430's int is 16 bits, a Cortex-M's 32). bitOf(pin): its register's read and bit. */
export const readBits = (pins, bitOf, wide) => pins.map((p, k) => {
  const b = bitOf(p);
  const r = `((${b.reg} >> ${b.bit}) & 1)`;
  return !k ? r : k < wide ? `(${r} << ${k})` : `((uint32_t)${r} << ${k})`;
}).join(' | ');

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A processor board's header pins as inputs in the System Emulator (#5885, core/system-emu.js): an Arduino's, a Pico's,
// an ESP32's or the Explorer 16/32's pin that no link, shield or USB serial port uses, held at 0 or 1 from outside or
// let float (its pull-up's, its pull-down's or nothing's), as a wire to a switch or a push button would: the emulator's
// click on the pin, the MCP simulate's `controls` ({ node, control: 'D2', on | value: 0, 1 or 'z' }). Isomorphic module.

/** The header pins of the node `n` (its board `b`) that can be inputs: those no wire of the plan uses (`used`: 'node.pin'
 *  of every wire's ends, a held pin's) and that are not `taken` (the Explorer's buttons' pins): [{ pin, kind: 'pin' }]. */
export function headerInputs(n, b, used, taken = []) {
  return b.pins.filter(p => !used.has(`${n.id}.${p}`) && !taken.includes(p)).map(pin => ({ pin, kind: 'pin' }));
}

/** A pin's level from a control: 0, 1, or null (floating: 'z'); `c` { on } or { value }. Throws on any other value. */
export function pinLevel(c) {
  if ('value' in (c || {})) {
    if (c.value === 'z' || c.value === 'Z') return null;
    if (c.value === 0 || c.value === 1 || c.value === '0' || c.value === '1') return Number(c.value);
    throw new Error('its value: 0, 1 or \'z\' (floating)');
  }
  return c?.on ? 1 : 0;
}

/** The header pin `pin` of the board `b` held at `value` (0, 1) or let float (null); its level kept in b.pinsIn. */
export function setHeaderPin(sim, b, pin, value) {
  const v = value == null ? null : value ? 1 : 0;
  b.pinsIn ??= {};
  if (v == null) delete b.pinsIn[pin]; else b.pinsIn[pin] = v;
  sim.nodes.get(b.id).setPin(pin, v);
  sim.hold?.(b.id, pin, v);   // (its wave in a Simulate run, #6550)
}

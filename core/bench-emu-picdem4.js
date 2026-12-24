// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The PICDEM 4 of a bench's run (#10068, core/bench-emu.js): a PIC16 node's board, its parts that reach its chip as on the bench
// (silinx-pic24/pic16's PICDEM_4): its LEDs (RA0 to RA3, RB4 to RB7, lit by a 1), its buttons S1 and S3 (a press grounds RA4,
// RB0) and S2 (RA5: the reset, when the configuration word makes it MCLR), its potentiometers R33, R34, R15 and R12 (RA0 to
// RA3), all through the node's inputs (core/bench-sim-pic16.js). Its LCD and its RS-232 port do nothing yet.
//
//   const b = picdem4Board(node, board, driven, used);     // { id, kind: 'mcu', arch: 'pic16', board, inputs, outputs }
//   picdem4State(sim, b, lit)  setPicdem4Input(sim, b, 'S1', 1)
//
// Isomorphic ES module, no DOM.
import { picdem4Of } from '../packages/silinx-pic24/src/pic16/index.js';
import { picdemOf } from './bench-sim-pic16.js';
import { headerInputs } from './bench-emu-pins.js';

const POT = { kind: 'pot', min: 0, max: 1 }, REST = 0.5;

/** The PICDEM 4 of a PIC16 node: its buttons and its potentiometers where no link reaches their pins; its outputs its
 *  LEDs' pins (watched). */
export function picdem4Board(n, b, driven, used = driven) {
  const { leds, buttons, analog } = picdem4Of(b.mcu);
  const inputs = Object.entries(buttons).filter(([, pin]) => !driven.has(`${n.id}.${pin}`)).map(([name, pin]) => ({ pin: name, kind: 'button', nodePin: pin }))
    .concat(Object.entries(analog).filter(([, pin]) => !used.has(`${n.id}.${pin}`)).map(([name]) => ({ pin: name, ...POT, nodePin: `~${name}` })))
    .concat(headerInputs(n, b, used, [...Object.values(buttons), ...Object.values(analog)]));
  return { id: n.id, kind: 'mcu', arch: 'pic16', board: b, leds: { ...leds }, inputs, outputs: Object.values(leds), held: {}, analog: Object.fromEntries(Object.keys(analog).map((k) => [k, REST])) };
}

/** What the board shows: { leds: { D9: the share of the window it was lit… }, held: { S1: pressed… }, analog: { R33… } };
 *  lit(pin): a pin's share of the window at 1, as the PIC16 drove it. */
export function picdem4State(sim, b, lit) {
  const x = picdemOf(sim.nodes.get(b.id));
  // (a LED whose pin the PIC16 does not drive: dark, as Picdem4.leds())
  const led = (pin) => (x && x.ports.driven.get(pin) == null ? 0 : lit(pin));
  return { leds: Object.fromEntries(Object.entries(b.leds).map(([d, pin]) => [d, led(pin)])), held: { ...b.held }, analog: { ...b.analog },
    ...(b.pinsIn && Object.keys(b.pinsIn).length ? { pinsIn: { ...b.pinsIn } } : {}) };
}

/** A button pressed (value 1) or let go (0); a potentiometer set (0 to 1). */
export function setPicdem4Input(sim, b, pin, value) {
  const i = b.inputs.find((x) => x.pin === pin);
  if (!i) throw new Error(`'${pin}' is not a button nor a potentiometer of ${b.id}'s PICDEM 4 (${b.inputs.filter((x) => x.kind !== 'pin').map((x) => x.pin).join(', ')})`);
  const node = sim.nodes.get(b.id);
  if (i.kind === 'button') {
    const level = value ? 0 : 1;
    b.held[pin] = !!value;
    node.setPin(i.nodePin, level);
    sim.hold?.(b.id, i.nodePin, level);   // (its pin's wave in a Simulate run, #6550)
    return;
  }
  const v = Math.max(i.min, Math.min(i.max, Number(value)));
  if (!Number.isFinite(v)) throw new Error(`${pin}'s value: a number from ${i.min} to ${i.max}`);
  b.analog[pin] = v;
  node.setPin(i.nodePin, v);
}

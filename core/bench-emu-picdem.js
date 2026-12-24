// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The PICDEM 2 Plus of a bench's run (#5506, core/bench-emu.js): a PIC16 node's board, its parts as on the bench
// (silinx-pic24/pic16's PICDEM_2_PLUS): its LEDs D2 to D5 (RB0 to RB3, lit by a 1), its buttons S2 and S3 (a press grounds
// RA4, RB0) and S1 (the reset), its potentiometer R16 (RA0) and its thermal sensor's temperature, all through the node's
// inputs (core/bench-sim-pic16.js), its LCD's rows and its buzzer's frequency at the window's end.
//
//   const b = picdemBoard(node, board, driven, used);     // { id, kind: 'mcu', arch: 'pic16', board, inputs, outputs }
//   picdemState(sim, b, lit, trace)  setPicdemInput(sim, b, 'S2', 1)
//
// Isomorphic ES module, no DOM.
import { PICDEM_2_PLUS } from '../packages/silinx-pic24/src/pic16/index.js';
import { picdemOf } from './bench-sim-pic16.js';
import { TC74_RANGE } from './bench-picdem-i2c.js';
import { headerInputs } from './bench-emu-pins.js';

/** The potentiometer's and the thermal sensor's ranges: R16 a share of its travel, the TC74 in °C; `node`: their input of
 *  the node. */
const ANALOG = { R16: { kind: 'pot', min: 0, max: 1, rest: 0.5, node: '~R16' }, TC74: { kind: 'temp', ...TC74_RANGE, node: '~TC74' } };
const BUTTONS = { [PICDEM_2_PLUS.reset]: '~MCLR', ...PICDEM_2_PLUS.buttons };

/** The PICDEM 2 Plus of a PIC16 node: its buttons and R16 where no link drives their pins, its temperature; its outputs its
 *  LEDs' pins and its buzzer's (watched). */
export function picdemBoard(n, b, driven, used = driven) {
  const free = (pin) => !driven.has(`${n.id}.${pin}`), pot = PICDEM_2_PLUS.analog.R16;
  const inputs = Object.entries(BUTTONS).filter(([, pin]) => free(pin)).map(([name, pin]) => ({ pin: name, kind: 'button', nodePin: pin }))
    .concat(Object.entries(ANALOG).filter(([k]) => k !== 'R16' || !used.has(`${n.id}.${pot}`)).map(([name, a]) => ({ pin: name, kind: a.kind, min: a.min, max: a.max, nodePin: a.node })))
    .concat(headerInputs(n, b, used, [...Object.values(PICDEM_2_PLUS.buttons), pot]));
  return { id: n.id, kind: 'mcu', arch: 'pic16', board: b, leds: { ...PICDEM_2_PLUS.leds }, inputs, outputs: [...Object.values(PICDEM_2_PLUS.leds), PICDEM_2_PLUS.buzzer],
    held: {}, analog: Object.fromEntries(Object.entries(ANALOG).map(([k, a]) => [k, a.rest])) };
}

/** What the board shows: { leds: { D2: the share of the window it was lit… }, held: { S2: pressed… }, analog: { R16, TC74 },
 *  lcd: [its two rows], buzzer: { sounding, hz } }; lit(pin): a pin's share of the window at 1, as the PIC16 drove it;
 *  trace(pin): its changes ([t, value, …]). */
export function picdemState(sim, b, lit, trace) {
  const x = picdemOf(sim.nodes.get(b.id));
  // (a LED whose pin the PIC16 does not drive: dark, a pull-up's 4.7 kohm lighting none, as Picdem2Plus.leds())
  const led = (pin) => (x && x.ports.driven.get(pin) == null ? 0 : lit(pin));
  return { leds: Object.fromEntries(Object.entries(b.leds).map(([d, pin]) => [d, led(pin)])), held: { ...b.held }, analog: { ...b.analog },
    lcd: x ? x.lcd.lines() : ['', ''], buzzer: tone(trace(PICDEM_2_PLUS.buzzer)), ...(b.pinsIn && Object.keys(b.pinsIn).length ? { pinsIn: { ...b.pinsIn } } : {}) };
}

// the frequency of a pin's changes ([t (ps), value, …]) from its rises: { sounding, hz }
function tone(tr) {
  const rises = [];
  for (let i = 2; i < tr.length; i += 2) if (tr[i + 1] === 1 && tr[i - 1] !== 1) rises.push(tr[i]);
  const hz = rises.length > 1 ? Math.round(((rises.length - 1) * 1e12) / (rises.at(-1) - rises[0])) : 0;
  return { sounding: hz > 0, hz };
}

/** A button pressed (value 1) or let go (0); R16 (0 to 1) or the TC74's temperature (°C) set. */
export function setPicdemInput(sim, b, pin, value) {
  const i = b.inputs.find((x) => x.pin === pin);
  if (!i) throw new Error(`'${pin}' is not a button, the potentiometer nor the temperature sensor of ${b.id}'s PICDEM 2 Plus (${b.inputs.filter((x) => x.kind !== 'pin').map((x) => x.pin).join(', ')})`);
  if (i.kind === 'button') {
    const level = value ? 0 : 1;
    b.held[pin] = !!value;
    sim.nodes.get(b.id).setPin(i.nodePin, level);
    if (!i.nodePin.startsWith('~')) sim.hold?.(b.id, i.nodePin, level);   // (its pin's wave in a Simulate run, #6550)
    return;
  }
  const v = Math.max(i.min, Math.min(i.max, Number(value)));
  if (!Number.isFinite(v)) throw new Error(`${pin}'s value: a number from ${i.min} to ${i.max}`);
  b.analog[pin] = v;
  sim.nodes.get(b.id).setPin(i.nodePin, v);
}

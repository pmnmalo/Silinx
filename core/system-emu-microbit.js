// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Board Emulator's micro:bit (#6646): the emulated board of a micro:bit node, as the Explorer 16/32's
// (core/system-emu-explorer.js). Its inputs are its edge connector's pins no wire uses (core/system-emu-pins.js) and its
// sensors (core/microbit-sense.js: ACCEL_X, ACCEL_Y, ACCEL_Z, SHAKE, LOGO, LIGHT, TEMP, SOUND, the compass's MAG_X, MAG_Y,
// MAG_Z), set by the emulator's controls
// and the MCP's simulate `controls`. What it shows: its pins, its display's LEDs' brightness, its sensors' values.
// Isomorphic module (browser + Node).
import { MICROBIT_SENSES, senseValue, gestureOf, headingOf } from './microbit-sense.js';
import { MICROBIT_LEDS } from './system-sim-nrf52.js';
import { headerInputs } from './system-emu-pins.js';
import { engineOf } from './system-contract.js';

/** The micro:bit of a micro:bit node to emulate: its free pins and its sensors its inputs; its outputs its pins and its
 *  display's LEDs (watched); `senses` its sensors' values, at rest. */
export function microbitBoard(n, b, used) {
  const senses = Object.entries(MICROBIT_SENSES).map(([pin, d]) => ({ pin, kind: d.kind === 'button' ? 'sense-button' : 'sense', min: d.min, max: d.max }));
  return { id: n.id, kind: 'mcu', board: b, header: true, inputs: [...headerInputs(n, b, used), ...senses], outputs: [...b.pins, ...MICROBIT_LEDS], led: null,
    senses: Object.fromEntries(Object.entries(MICROBIT_SENSES).map(([k, d]) => [k, d.rest])) };
}

/** What the board shows: its pins' levels (a pin held from outside its level), its display's brightness (25, 0 to 9, row
 *  after row), its sensors' values, their gesture and the compass's heading, its speaker's tone and the audio's sound
 *  playing (its name, '' none) and how many it played (#7098), its radio. */
export function microbitState(sim, b, level) {
  const node = engineOf(sim.nodes.get(b.id));
  return { pins: { ...Object.fromEntries(b.outputs.map(p => [p, level(p)])), ...b.pinsIn }, ...(b.pinsIn && Object.keys(b.pinsIn).length ? { pinsIn: { ...b.pinsIn } } : {}),
    brightness: typeof node?.brightness === 'function' ? node.brightness() : Array(25).fill(0), senses: { ...b.senses }, gesture: gestureOf(b.senses), heading: headingOf(b.senses),
    // (its speaker's tone, Hz, and its radio: on, its channel and group, its packets sent and received, phase 3)
    speaker: node?.speaker?.() ?? 0, ...(node?.playing ? node.playing() : { sound: '', played: 0 }), radio: node?.radio?.() ?? { on: false, channel: null, group: null, sent: 0, received: 0 } };
}

/** A sensor set: its value checked (core/microbit-sense.js senseValue), kept on the board and given to its node (kept for a
 *  replay of its run). */
export function setMicrobitInput(sim, b, name, value) {
  const v = senseValue(name, value);
  b.senses[name] = v;
  sim.nodes.get(b.id).control('setSense', name, v);
}

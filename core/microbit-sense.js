// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A micro:bit's sensors (#6646's phase 2): what its board senses, set from outside as an Explorer 16/32's potentiometer
// is (the Board Emulator's controls, the MCP's simulate `controls`): its accelerometer's x, y and z (milli-g), a shake,
// its touch logo, the light on its display, its temperature. Its node hands them to its engine (core/esp32-engine.js),
// whose `microbit` reads them (core/microbit-python.js). The gesture is the micro:bit DAL's (MicroBitAccelerometer's
// instantaneous posture, its thresholds): a shake, a free fall, 3g, 6g or 8g, else a tilt (left, right, up, down) past
// 800 mg, else face up or face down, else none.
//
// Its engine's side (MicrobitInputs, phase 3): the sensed values at their times, the gesture and the sound event they
// make and those made since the program's reads, the radio's queue of packets received.
//
// Isomorphic ES module, no DOM, no imports.

/** The micro:bit's sensed inputs, by name: their kind, range and value at rest (the board flat on a table, face up). */
export const MICROBIT_SENSES = {
  ACCEL_X: { kind: 'accel', min: -2048, max: 2048, rest: 0, unit: 'mg' },
  ACCEL_Y: { kind: 'accel', min: -2048, max: 2048, rest: 0, unit: 'mg' },
  ACCEL_Z: { kind: 'accel', min: -2048, max: 2048, rest: -1024, unit: 'mg' },
  SHAKE: { kind: 'button', min: 0, max: 1, rest: 0 },
  LOGO: { kind: 'button', min: 0, max: 1, rest: 0 },
  LIGHT: { kind: 'level', min: 0, max: 255, rest: 0 },
  TEMP: { kind: 'temp', min: -40, max: 105, rest: 20, unit: '°C' },
  // (the microphone's sound level, phase 3)
  SOUND: { kind: 'level', min: 0, max: 255, rest: 0 },
};

/** The microphone's thresholds by default (Silinx's, on its 0 to 255 level: the board's are 85 and 65 dB on codal's own
 *  scale): LOUD once the level rises past `loud`, QUIET once it falls under `quiet`. */
export const SOUND_THRESHOLDS = { loud: 150, quiet: 75 };
// (the sound events kept, as MicroPython's history: 8)
const SOUND_HISTORY = 8;

/** The gestures, as MicroPython names them. */
export const GESTURES = ['up', 'down', 'left', 'right', 'face up', 'face down', 'freefall', '3g', '6g', '8g', 'shake'];

/** The gesture of the sensed values `s` ({ ACCEL_X, ACCEL_Y, ACCEL_Z, SHAKE }): one of GESTURES, or '' (none). */
export function gestureOf(s) {
  const x = Number(s.ACCEL_X ?? 0), y = Number(s.ACCEL_Y ?? 0), z = Number(s.ACCEL_Z ?? -1024);
  if (s.SHAKE) return 'shake';
  const force = x * x + y * y + z * z;
  if (force < 400 * 400) return 'freefall';
  if (force > 8192 * 8192) return '8g';
  if (force > 6144 * 6144) return '6g';
  if (force > 3072 * 3072) return '3g';
  if (x < -800) return 'left';
  if (x > 800) return 'right';
  if (y < -800) return 'up';
  if (y > 800) return 'down';
  if (z < -800) return 'face up';
  if (z > 800) return 'face down';
  return '';
}

/** A sensed input's value checked: its number within its range (a button's 0 or 1), or an Error naming its range. */
export function senseValue(name, value) {
  const d = MICROBIT_SENSES[name];
  if (!d) throw new Error(`'${name}' is no sensor of the micro:bit (${Object.keys(MICROBIT_SENSES).join(', ')})`);
  const v = d.kind === 'button' ? (value ? 1 : 0) : Number(value);
  if (!Number.isFinite(v) || v < d.min || v > d.max) throw new Error(`${name}'s value: from ${d.min} to ${d.max}${d.unit ? ` ${d.unit}` : ''}`);
  return d.kind === 'button' || d.kind === 'accel' || d.kind === 'level' ? Math.round(v) : v;
}

const hexOf = a => a.map(b => (b & 255).toString(16).padStart(2, '0')).join('');

/** A micro:bit's inputs on its engine's side (core/esp32-engine.js): what its node handed over, read by its `microbit`
 *  through bridge() (numbers, strings or null, never an object: core/micropython-guard.js). */
export class MicrobitInputs {
  constructor() {
    this.senses = {};
    this.gesture = '';
    this.gestureFlags = new Set();
    this.gestureList = [];
    this.sound = 'quiet';
    this.thresholds = { ...SOUND_THRESHOLDS };
    this.soundFlags = new Set();
    this.soundList = [];
    this.radio = { on: false, queue: 3, length: 32 };
    this.packets = [];       // ({ hex, rssi, us } received, at most the radio's queue)
  }

  /** An input of its node's (`e`: { sense, value } or { radio, rssi }) at the engine's time `us` (µs). */
  apply(e, us) {
    if (e.sense != null) this.sensed(e.sense, e.value);
    else if (e.radio != null && this.radio.on && this.packets.length < this.radio.queue) this.packets.push({ hex: e.radio, rssi: e.rssi, us });
  }

  // a sensed value: the gesture again (a new one kept for was_gesture and get_gestures), the sound event again
  sensed(name, value) {
    this.senses[name] = value;
    const g = gestureOf(this.senses);
    if (g !== this.gesture) { this.gesture = g; if (g) { this.gestureFlags.add(g); this.gestureList.push(g); } }
    const level = Number(this.senses.SOUND ?? 0);
    const ev = this.sound === 'quiet' && level > this.thresholds.loud ? 'loud' : this.sound === 'loud' && level < this.thresholds.quiet ? 'quiet' : null;
    if (ev) { this.sound = ev; this.soundFlags.add(ev); if (this.soundList.length < SOUND_HISTORY) this.soundList.push(ev); }
  }

  /** The bridge's functions for `microbit` (`take()`: the engine's inputs applied up to its time first). */
  bridge(take) {
    const m = this;
    return {
      sense: name => { take(); return m.senses[String(name)] ?? 0; },
      gesture: () => { take(); return m.gesture; },
      was_gesture: g => { take(); const had = m.gestureFlags.has(String(g)); m.gestureFlags.delete(String(g)); return had; },
      gestures: () => { take(); return m.gestureList.splice(0).join(','); },
      // (the microphone: its event now, one since the last read (that read also empties the history, as MicroPython's),
      // the events since the last call, a threshold set)
      sound_event: () => { take(); return m.sound; },
      sound_was: ev => { take(); const had = m.soundFlags.has(String(ev)); m.soundFlags.delete(String(ev)); m.soundList = []; return had; },
      sound_events: () => { take(); return m.soundList.splice(0).join(','); },
      sound_threshold: (ev, v) => { m.thresholds[String(ev)] = Number(v); },
      // (the radio: on or off, its queue and length; the next packet received: its bytes as hex, its RSSI and time in µs,
      // joined by commas, or null)
      radio_state: (on, queue, length) => { m.radio = { on: !!on, queue: Number(queue), length: Number(length) }; if (!on) m.packets = []; },
      radio_take: () => { take(); const q = m.packets.shift(); return q ? `${q.hex},${q.rssi},${q.us}` : null; },
    };
  }
}

/** Bytes as the hex string the bridge hands over. */
export const radioHex = hexOf;

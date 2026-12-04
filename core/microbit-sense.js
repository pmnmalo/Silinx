// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A micro:bit's sensors (#6646's phase 2): what its board senses, set from outside as an Explorer 16/32's potentiometer
// is (the Board Emulator's controls, the MCP's simulate `controls`): its accelerometer's x, y and z (milli-g), a shake,
// its touch logo, the light on its display, its temperature. Its node hands them to its engine (core/esp32-engine.js),
// whose `microbit` reads them (core/microbit-python.js). The gesture is the micro:bit DAL's (MicroBitAccelerometer's
// instantaneous posture, its thresholds): a shake, a free fall, 3g, 6g or 8g, else a tilt (left, right, up, down) past
// 800 mg, else face up or face down, else none.
//
// Its compass (#7097): the magnetic field's x, y and z (nT) on the accelerometer's axes (x to the right, y to the logo, z out
// of the display), set from outside as the accelerometer is; at rest a field of 44 µT dipping 52° (about Lisbon's), the logo
// to the north. Its heading is tilt-compensated (as the micro:bit's CODAL compensates it with its accelerometer): the field's
// horizontal part against the logo's direction, in degrees clockwise from the north (0 to 359), the accelerometer's
// values being the way down.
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
  // (the compass's magnetic field, #7097)
  MAG_X: { kind: 'mag', min: -100000, max: 100000, rest: 0, unit: 'nT' },
  MAG_Y: { kind: 'mag', min: -100000, max: 100000, rest: 27000, unit: 'nT' },
  MAG_Z: { kind: 'mag', min: -100000, max: 100000, rest: -35000, unit: 'nT' },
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

/** The compass's heading of the sensed values `s` ({ ACCEL_X…, MAG_X… }): degrees clockwise from the north, 0 to 359, the
 *  board's tilt compensated (the way down the accelerometer's; flat, face up, when it senses none, a free fall); 0 when
 *  the field has no horizontal part. */
export function headingOf(s) {
  const n = k => Number(s[k] ?? MICROBIT_SENSES[k].rest);
  let d = [n('ACCEL_X'), n('ACCEL_Y'), n('ACCEL_Z')];
  const len = Math.hypot(...d);
  d = len > 0 ? d.map(v => v / len) : [0, 0, -1];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const flat = v => { const k = dot(v, d); return v.map((x, i) => x - k * d[i]); };
  const north = flat([n('MAG_X'), n('MAG_Y'), n('MAG_Z')]), ahead = flat([0, 1, 0]);
  if (Math.hypot(...north) < 1e-9 || Math.hypot(...ahead) < 1e-9) return 0;
  const cross = [north[1] * ahead[2] - north[2] * ahead[1], north[2] * ahead[0] - north[0] * ahead[2], north[0] * ahead[1] - north[1] * ahead[0]];
  const deg = Math.round(Math.atan2(dot(cross, d), dot(north, ahead)) * 180 / Math.PI * 1e6) / 1e6;   // (-0.000001° not 359)
  return Math.floor((deg + 360) % 360) % 360;
}

/** A sensed input's value checked: its number within its range (a button's 0 or 1), or an Error naming its range. */
export function senseValue(name, value) {
  const d = MICROBIT_SENSES[name];
  if (!d) throw new Error(`'${name}' is no sensor of the micro:bit (${Object.keys(MICROBIT_SENSES).join(', ')})`);
  const v = d.kind === 'button' ? (value ? 1 : 0) : Number(value);
  if (!Number.isFinite(v) || v < d.min || v > d.max) throw new Error(`${name}'s value: from ${d.min} to ${d.max}${d.unit ? ` ${d.unit}` : ''}`);
  return d.kind === 'button' || d.kind === 'accel' || d.kind === 'level' || d.kind === 'mag' ? Math.round(v) : v;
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
      // (the compass's heading, #7097)
      compass_heading: () => { take(); return headingOf(m.senses); },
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

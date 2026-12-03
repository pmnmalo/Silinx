// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A micro:bit's sensors (#6646's phase 2): what its board senses, set from outside as an Explorer 16/32's potentiometer
// is (the Board Emulator's controls, the MCP's simulate `controls`): its accelerometer's x, y and z (milli-g), a shake,
// its touch logo, the light on its display, its temperature. Its node hands them to its engine (core/esp32-engine.js),
// whose `microbit` reads them (core/microbit-python.js). The gesture is the micro:bit DAL's (MicroBitAccelerometer's
// instantaneous posture, its thresholds): a shake, a free fall, 3g, 6g or 8g, else a tilt (left, right, up, down) past
// 800 mg, else face up or face down, else none.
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
};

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

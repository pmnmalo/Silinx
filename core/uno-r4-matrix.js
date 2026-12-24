// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An Arduino Uno R4 WiFi's LED matrix (#10124), 8 rows of 12 LEDs, as its program lights it: its schematic's (ABX00087,
// sheet 2) 96 LEDs between eleven of the RA4M1's pins, each LED from one pin to another, on while the first is driven to 1
// and the second to 0 (the others left as inputs), so a program scans them. What it shows is each LED's share of the last
// 50 ms, against the 1/96 of an LED scanned alone, one after another: that much or more is fully lit, less is dimmer.
// Isomorphic module.
import { mcuBoard } from './boards-mcu.js';

/** The RA4M1's pins the matrix is on (its board's row's); none is on a header. */
export const MATRIX_PINS = mcuBoard('uno-r4-wifi').matrix;

// (sheet 2's lines ROW0 to ROW10, each its port's number, 0 to 10; sheet 1 joins those ports to the pins in MATRIX_PINS' order)
const LINES = [7, 3, 4, 8, 0, 6, 5, 1, 2, 10, 9];
const MATRIX_COLS = 12, MATRIX_ROWS = 8;

/** Its LEDs, the schematic's 1 to 96 (left to right, then down): [the index in MATRIX_PINS of its anode's pin, its cathode's].
 *  Between each two lines two LEDs, the first from the earlier line to the later one. */
export const MATRIX_LEDS = LINES.flatMap((b, k) => LINES.slice(0, k).flatMap((a) => [[a, b], [b, a]])).slice(0, MATRIX_COLS * MATRIX_ROWS);
const ON = MATRIX_LEDS.length;   // (an LED scanned alone is on for 1/96 of the time)

/** The time (ps) a matrix is seen over: a scan's LEDs seen as lit together, as the eye does. */
const MATRIX_SPAN = 50e9;
const DARK = Object.freeze(Array(ON).fill(0));

/**
 * What the matrix shows at `t1` (ps): its 96 LEDs' brightness, 0 to 1, from its pins' watched traces (`traces`, in
 * MATRIX_PINS' order: each [t, value (1, 0; null: not driven), …]), cut here to what the next call needs. With no pin
 * driven since, nothing is counted: the same dark picture.
 */
export function matrixShows(traces, t1) {
  const t0 = Math.max(0, t1 - MATRIX_SPAN), events = [], level = Array(traces.length).fill(null);
  traces.forEach((trace, i) => {
    let from = 0;
    while (from + 2 < trace.length && trace[from + 2] <= t0) from += 2;
    if (from) trace.splice(0, from);
    level[i] = trace[1];
    for (let k = 2; k < trace.length; k += 2) if (trace[k] <= t1) events.push([trace[k], i, trace[k + 1]]);
  });
  if (!events.length && level.every((v) => v === null)) return DARK;
  const time = Array(ON).fill(0);
  const lit = (ps) => {
    const high = level.indexOf(1), low = level.indexOf(0);
    if (high >= 0 && low >= 0) MATRIX_LEDS.forEach(([a, k], n) => { if (level[a] === 1 && level[k] === 0) time[n] += ps; });
  };
  if (t1 <= t0) { lit(1); return time; }   // (at the start: what it drives now)
  let at = t0;
  for (const [t, i, v] of events.sort((x, y) => x[0] - y[0])) {
    if (t > at) { lit(t - at); at = t; }
    level[i] = v;
  }
  lit(t1 - at);
  return time.map((ps) => Math.min(1, (ps * ON) / (t1 - t0)));
}

/** A matrix's picture in digits, 0 (off) to 9 (fully lit), row after row: 000900000000:… */
export const matrixText = (shown) => Array.from({ length: MATRIX_ROWS }, (_, r) => shown.slice(r * MATRIX_COLS, (r + 1) * MATRIX_COLS)
  .map((v) => (v > 0 ? Math.max(1, Math.round(9 * v)) : 0)).join('')).join(':');

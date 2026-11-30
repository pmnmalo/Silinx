// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A part package's serial text display (#6504, core/part-check-bits.js reads it): its pin read as a UART's, 8N1 at its
// baud rate, by the Board Emulator's receiver (core/uart.js UartDecoder: each bit sampled at its middle, from the start
// bit's fall), its samples at the circuit simulator's wake-ups (core/circuit-sim-devices.js). What it receives is shown
// as a small terminal of `rows` lines of `cols` characters, text only: a printable ASCII character written at the cursor
// (a full line goes on to the next), a line feed a new line (the top one scrolled away), a carriage return the line's
// start, a backspace one back, a form feed a clear screen; a UTF-8 character one '?', any other byte nothing; a frame
// whose stop bit is 0 nothing, counted. Isomorphic module.
import { UartDecoder } from './uart.js';

/** A serial display's receiver: step(level, t) at each change of its line and each wake-up it asked for (t in ns), the
 *  time of the wake-up it asks for (its next sample) or null; state(): { lines, received (bytes), errors (frames whose
 *  stop bit was 0) }. Its line idle while it is not 0 (1, or floating). */
export function createUartRx({ baud, rows, cols }) {
  const dec = new UartDecoder(1e9 / baud);
  let lines = [''], col = 0, received = 0, errors = 0, was = null, asked = null;
  const newLine = () => { lines.push(''); if (lines.length > rows) lines.shift(); col = 0; };
  const put = (c) => {
    if (col >= cols) newLine();
    const l = lines[lines.length - 1];
    lines[lines.length - 1] = l.slice(0, col).padEnd(col) + c + l.slice(col + 1);
    col++;
  };
  function take(b) {
    received++;
    if (b >= 0x20 && b < 0x7f) put(String.fromCharCode(b));
    else if (b === 0x0a) newLine();
    else if (b === 0x0d) col = 0;
    else if (b === 0x08) col = Math.max(0, col - 1);
    else if (b === 0x0c) { lines = ['']; col = 0; }
    else if (b >= 0xc0) put('?');   // (a UTF-8 character's first byte; its next ones, 0x80 to 0xbf, nothing)
  }
  return {
    step(level, t) {
      const L = level === '0' ? 0 : 1;
      if (L !== was) dec.feed([t, L]); else dec.flush(t);
      was = L;
      for (const { byte, error } of dec.bytes()) { if (error) errors++; else take(byte); }
      const next = dec.next();
      if (next == null || next === asked) return null;
      return (asked = next);
    },
    state: () => ({ lines: [...lines], received, errors }),
  };
}

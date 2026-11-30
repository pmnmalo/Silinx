// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A part package's text display (#6503, core/part-check-bits.js reads it): the text it shows for its pins' levels. A
// small module of its own, for the circuit's drawing (web/js/circuit-draw-bits.js) without the simulator's.
// Isomorphic module.

/**
 * A text display's text (#6503) for its pins' levels (`level(name)`: a pin's, '0', '1', 'X' or 'Z'): its text for
 * them, '' when it has none, '?' while one of them is unknown or floating.
 */
export function bitText(b, level) {
  const lv = b.pins.map(level);
  if (lv.some((v) => v !== '0' && v !== '1')) return '?';
  return b.texts[lv.join('')] ?? '';
}

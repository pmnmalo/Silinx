// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The helpers that write the boards' connection points under Show inside (#8225, core/board-chip-wiring.js BOARD_CHIP; each
// family's file, core/board-chip-s3.js…): a row of points along a connector's edge, a display's segment lines, each
// with its exit and its via lanes (core/board-chip-route.js). In the board's drawing's coordinates. Isomorphic module.

/** The points `keys` ('res k') in a row from (x, y), each the next a step (dx, dy) on; `more` each one's exit and via ({
 *  exit, via: (i) => [{ v }] } : its lanes by its index in the row). */
export function row(keys, x, y, dx, dy, { exit, via } = {}) {
  return Object.fromEntries(keys.map((k, i) => [k, { x: x + i * dx, y: y + i * dy, ...(exit ? { exit } : {}), ...(via ? { via: via(i) } : {}) }]));
}

/** A resource's pins as row's keys: 'res 0', 'res 1'… (`n` of them). */
export const pinsOf = (res, n) => Array.from({ length: n }, (_, k) => `${res} ${k}`);

/** A seven-segment display's segment lines CA…CG and DP ('seg 0'…'seg 6', 'dp 0') down its left edge from (x, y), a step
 *  `dy` apart, each reached from the left along its own lane (`via(i)`, its lanes by its index). */
export const segments = (x, y, dy, { exit, via } = {}) => row([...pinsOf('seg', 7), 'dp 0'], x, y, 0, dy, { exit, via });

/** A row's wires of `n` parts down a channel between a board's parts (the Basys 3's buttons' cross and its display), the
 *  k-th at x - dx k, then each to its part along a lane from y on (dy apart): those right of the channel the farthest
 *  first, those left of it likewise; `at(k)` the k-th part's point's x. A placed part's `via`, of its index. */
export const channel = (x, dx, y, dy, n, at) => (k) => { const v = x - dx * k; return [{ v }, { v: y + dy * (at(k) > v ? k : n - 1 - k) }]; };

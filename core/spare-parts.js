// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A part a board has on pins that another part of it has too, there only while the design leaves those pins free (#10932, the
// maintainer's decision): the switches 4 to 7 of the STEP-MXO2 and of the Tang Nano 1K and 4K, the Tang Nano 1K's serial port. A
// board's `spare` (core/boards-*.js): [{ name (the part's: sw, rx), at (its first pin's bit: 4, after sw's own four), pins, dir,
// iostandard, pull, group, of (the parts whose pins they are), when (its heading in Board Resources: what it is and its
// condition), label }]. Out of `resources`, so that a pin's part is the board's own for all that reads them; Auto-assign gives it
// last, whole or not at all (packages/silinx-fpga/src/ucf.js boardAutoAssign); two ports on such a pin, an error that names both parts.
// Isomorphic module, no DOM.
const up = (x) => String(x ?? '').toUpperCase();

/** The board's spare parts as resources: its fields, each pin's name in `labels` (sw<4>, rx). */
export const spareParts = (board) => (board?.spare ?? []).map((s) => ({ ...s, labels: s.pins.map((_, i) => (s.at || s.pins.length > 1 ? `${s.name}<${(s.at ?? 0) + i}>` : s.name)) }));

/** The spare part on the pin `loc` that `named` (its name -> true) is of: { res, idx (its pin's, in res.pins) }, or null. */
export function spareAtPin(board, loc, named) {
  if (!board?.spare) return null;
  for (const res of spareParts(board)) {
    const idx = res.pins.findIndex((p) => up(p) === up(loc));
    if (idx >= 0 && named(res.name)) return { res, idx };
  }
  return null;
}

/** What a message of a pin given twice adds where two parts of the board are on it: ': LED4 and SW4 are both on it, …', else ''. */
export function bothPartsSaid(board, loc) {
  const s = spareAtPin(board, loc, () => true);
  if (!s) return '';
  const own = (board.resources ?? []).find((r) => s.res.of.includes(r.name) && r.pins.some((p) => up(p) === up(loc)));
  if (!own) return '';
  const name = (r, k) => `${up(r.name)}${k}`, k = own.pins.findIndex((p) => up(p) === up(loc));
  return `: ${name(own, own.pins.length > 1 ? k : '')} and ${name(s.res, s.res.at || s.res.pins.length > 1 ? (s.res.at ?? 0) + s.idx : '')} are both on it, and a design uses only one of them`;
}

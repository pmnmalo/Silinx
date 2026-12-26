// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A part a board has on pins that another part of it has too, there only while the design leaves those pins free (#10932, the
// maintainer's decision): the switches 4 to 7 of the STEP-MXO2 and of the Tang Nano 1K and 4K, the Tang Nano 1K's serial port; the
// iCEBreaker's LEDs 5 to 7, the OrangeCrab's serial port, buttons, LEDs and switches, with VGA its switches 1 to 3 (#10934). A
// board's `spare` (core/boards-*.js): [{ name (the part's: sw, rx), at (its first pin's bit: 4, after sw's own four), pins, dir,
// iostandard, pull, group, of (the parts whose pins they are), when (its heading in Board Resources: what it is and its
// condition), label }]. Out of `resources`, so that a pin's part is the board's own for all that reads them; Auto-assign gives it
// last, whole or not at all (packages/silinx-fpga/src/ucf.js boardAutoAssign); two ports on such a pin, an error that names both parts.
// Isomorphic module, no DOM.
const up = (x) => String(x ?? '').toUpperCase();

/** The board's spare parts as resources: its fields, each pin's name in `labels` (sw<4>, rx). */
export const spareParts = (board) => (board?.spare ?? []).map((s) => ({ ...s, labels: s.pins.map((_, i) => (s.at || s.pins.length > 1 ? `${s.name}<${(s.at ?? 0) + i}>` : s.name)) }));

const at = (res, loc) => (res.pins ?? []).findIndex((p) => up(p) === up(loc));

/** The spare part on the pin `loc` that `named` (its name -> true) is of: { res, idx (its pin's, in res.pins) }, or null. On a pin that the
 *  board's own part of the same name has too (the OrangeCrab's LD0 and LD4, #10934), the spare one only for its own bit, `bit`. */
export function spareAtPin(board, loc, named, bit = null) {
  if (!board?.spare) return null;
  for (const res of spareParts(board)) {
    const idx = at(res, loc);
    if (idx < 0 || !named(res.name)) continue;
    if (bit !== (res.at ?? 0) + idx && (board.resources ?? []).some((r) => r.name === res.name && at(r, loc) >= 0)) continue;
    return { res, idx };
  }
  return null;
}

// a part's name on the pin as a message says it: LED4, RX
const nameAt = (r, idx) => `${up(r.name)}${r.at || r.pins.length > 1 ? (r.at ?? 0) + idx : ''}`;
// the part the net is of on the pin: { name, spare }, or null
function partOfNet(board, loc, net) {
  const [, name, bit] = /^(.*?)(?:[<[](\d+)[>\]])?$/.exec(String(net).toLowerCase());
  const s = spareAtPin(board, loc, (n) => n === name, bit === undefined ? null : Number(bit));
  if (s) return { name: nameAt(s.res, s.idx), spare: true };
  const own = (board.resources ?? []).find((r) => r.name === name && at(r, loc) >= 0);
  return own ? { name: nameAt(own, at(own, loc)), spare: false } : null;
}

/** What a message of a pin given to the nets `nets` adds where two parts of the board are on it: ': LED4 and SW4 are both on it, …', else
 *  ''. The parts are the nets' (a pin may have more than two, #10934), the board's own first; of nets of other names, its own and its spare one. */
export function bothPartsSaid(board, loc, nets = []) {
  const s = spareAtPin(board, loc, () => true) ?? (board?.spare ?? []).map((res) => ({ res, idx: at(res, loc) })).find((x) => x.idx >= 0);
  if (!s) return '';
  const theirs = nets.map((n) => partOfNet(board, loc, n)).filter(Boolean).sort((a, b) => a.spare - b.spare);
  let names = theirs.some((x) => x.spare) ? [...new Set(theirs.map((x) => x.name))] : [];
  if (names.length < 2) {
    const own = (board.resources ?? []).find((r) => s.res.of.includes(r.name) && at(r, loc) >= 0);
    if (!own) return '';
    names = [nameAt(own, at(own, loc)), nameAt(s.res, s.idx)];
  }
  return `: ${names.slice(0, -1).join(', ')} and ${names.at(-1)} are ${names.length > 2 ? 'all' : 'both'} on it, and a design uses only one of them`;
}

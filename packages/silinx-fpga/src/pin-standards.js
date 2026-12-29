// Silinx toolchain - the I/O standard a UCF gives a pin (#10539): the board's (its resource's iostandard, or pinIostandards'
// for that pin, an Atlys's 1.8 V ones), on every pin the board describes. One rule, for every writer of a UCF: Auto-assign
// (ucf.js boardAutoAssign), I/O Pin Planning (its table, its board, the MCP server's) and a bench's device's.
//   A new file (no port on a pin yet) gets them. A file whose pins have none gets none with a pin more either: ISE and
//   Silinx's toolchain build a pin without one as LVCMOS25, and a bank cannot hold 2.5 V and 3.3 V. A file that has them (at
//   least half of its pins, a NET with wildcards counted) gets the board's.
//   The user's own is kept: another standard than the board's, or a pin left without one that stays where it is.
// The other formats' writers give a pin its board's themselves (board-constraints.js), so nothing is given here for them.
import { constraintsFormatOf } from './family.js';
import { ucfPattern } from './ucf-pattern.js';

const up = s => String(s ?? '').toUpperCase();

// the I/O standard of the package pin `loc` on the board (its resources), or null: a pin it does not describe
function boardStandardOf(board, loc) {
  const L = up(loc);
  for (const r of board?.resources || []) {
    const pin = L && r.pins.find(p => up(p) === L), std = pin && (r.pinIostandards?.[pin] || r.iostandard);
    if (std) return std;
  }
  return null;
}

// the standards the names with wildcards give (NET "*" IOSTANDARD = LVCMOS33): their matchers
const wildcards = assignments => Object.entries(assignments).filter(([n, a]) => /[*?]/.test(n) && a?.iostandard).map(([n]) => ucfPattern(n, 'i'));

/** Does a pin put in the file of these assignments ({ net: { loc, iostandard } }) get its board's standard? A file with no pin
 *  yet, or one where at least half of them have a standard (`given`: a pin asked for now, not the file's). */
export function givesStandards(assignments = {}) {
  const wild = wildcards(assignments), placed = Object.entries(assignments).filter(([, a]) => a?.loc && !a.given);
  return placed.filter(([n, a]) => a.iostandard || wild.some(w => w.test(n))).length * 2 >= placed.length;
}

/** What the net `net` put on the pin `loc` takes besides its LOC: { iostandard }, or {} (its own kept, if any). board: its
 *  resources and its device; assignments: the file's before; gives: givesStandards' answer, for several nets at once. */
export function standardOnPin(board, assignments, net, loc, gives = givesStandards(assignments)) {
  const std = board?.device && constraintsFormatOf(board.device) === 'ucf' ? boardStandardOf(board, loc) : null;
  if (!std) return {};
  const own = Object.hasOwn(assignments, net) ? assignments[net] : null;
  if (own?.iostandard) {
    // (its board's, of the pin it leaves: the new pin's; another, the user's)
    const was = own.loc ? [boardStandardOf(board, own.loc)] : board.resources.flatMap(r => [r.iostandard, ...Object.values(r.pinIostandards || {})]);
    return was.includes(up(own.iostandard)) ? { iostandard: std } : {};
  }
  if (own?.loc && !own.given && up(own.loc) === up(loc)) return {};
  return gives && !wildcards(assignments).some(w => w.test(net)) ? { iostandard: std } : {};
}

/** The assignments, each on its pin, with their boards' standards (standardOnPin); kept: the file's before ({}: a new file). */
export function withStandards(board, assignments, kept = {}) {
  const gives = givesStandards(kept);
  for (const [net, a] of Object.entries(assignments)) Object.assign(a, a.loc ? standardOnPin(board, kept, net, a.loc, gives) : {});
  return assignments;
}

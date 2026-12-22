// The test rig's comparison of a board's serial output with Try it's (#1830): the example's stimulus file types a text into
// the board's serial terminal; what comes back after it, in Try it's run and from the board, is the same, byte by byte.
// What a board sends before the text is its start-up's (a boot loader's, MicroPython's banner): said, not compared, as its
// moment and its length are the board's own. Pure functions.
import { bytesText } from '../../core/bench-run.js';

/** An example's stimulus (core/bench-stimulus-file.js readStimulus's) as the rig can play it: { typed: { terminal, text, at_ns }
 *  or null, notDriven: [its controls' names] (they need the helper board), refused: why the rig cannot play its text, or null }. */
export function rigInputs(stimulus) {
  const notDriven = [...new Set((stimulus?.controls ?? []).map((c) => `${c.node}.${c.control}`))];
  const type = stimulus?.type ?? [];
  if (type.length > 1) return { typed: null, notDriven, refused: `its stimulus types ${type.length} texts: the rig types one` };
  return { typed: type[0] ?? null, notDriven, refused: null };
}

/** The bytes ([{ t, byte }]) from the time `t` on. */
export const bytesFrom = (bytes, t) => bytes.filter((b) => b.t >= t);

/** Whether the bytes `got` can still become `expected`: a prefix of it, not whole. */
export const awaited = (expected, got) => got.length < expected.length && got.every((b, i) => b.byte === expected[i].byte);

/** Why the board's bytes `got` are not `expected` (Try it's), or null: the same. */
export function serialDifference(expected, got) {
  if (got.length === expected.length && got.every((b, i) => b.byte === expected[i].byte)) return null;
  const q = (bytes) => JSON.stringify(bytesText(bytes));
  return got.length ? `it answered ${q(got)}, Try it ${q(expected)}` : `it answered nothing, Try it ${q(expected)}`;
}

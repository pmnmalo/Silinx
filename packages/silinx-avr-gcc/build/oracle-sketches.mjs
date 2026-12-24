// @silinx/avr-gcc's oracle sketches (#5934, #10121): which boards each folder of build/oracle/ is built for, by the oracle
// (build/oracle.mjs) and the package's tests (test/silinx-avr-gcc-package.test.js).

/** One board of each chip: a chip's second board differs by its -D and its variant's names only; and one at another clock (#10430),
 *  whose Arduino core is compiled by its first build. */
export const ORACLE_BOARDS = ['arduino-uno', 'arduino-pro-mini-3v3', 'arduino-mega', 'arduino-leonardo'];
// (a sketch of one chip's own registers, ports or timers)
const ONLY = { mega: ['arduino-mega'], leonardo: ['arduino-leonardo'] };
/** The boards of the sketch `name`. */
export const boardsOf = (name) => ONLY[name] ?? ORACLE_BOARDS;

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A PIC24 board's node programmed by the user's MPLAB IPE, its command line ipecmd, over the board's on-board debugger
// (#8492: the Explorer 16/32's PKOB4, PICkit On Board 4): the local server's Program and the MCP's program_board
// (server/bench-program.js, server/pic24-program.js), and Identify's sign (server/board-identify-mcu.js). Its arguments:
// the tool (-TP), picked by its serial number (-TS, the PKOB4's USB serial number) when the USB listing gives one; the
// part (-P, its name without "PIC"); the whole device programmed (-M) with the node's .hex (-F), verified (-Y), the part
// released from reset (-OL) so its program runs. Identify's: the tool and the part alone, then released from reset: ipecmd
// connects, reads the part's id (its reset held: the program stops), then lets it go (it starts again); its flash untouched.
// Its lines read back as the run's: its errors (no tool, no target, a program or a verify that failed) as ERROR lines,
// with what to do, its progress as its own.
//
//   const args = pic24ProgramArgs({ board: 'explorer-1632', image: '/w/p/pic/build/pic.hex', serial: 'BUR201234567' });
//   const out = ipecmdLines(text, code);   // { lines, errors, ok }
//
// Isomorphic module.
import { mcuBoard } from './bench-doc.js';

/** The on-board debugger of each PIC24 board, as ipecmd's -TP names it, and as the run says it. */
export const PIC24_TOOLS = { 'explorer-1632': { tp: 'PKOB4', name: 'PKOB4' } };
/** The programmer, as the run names it. */
export const IPECMD_NAME = 'MPLAB IPE (ipecmd)';

// the board's tool and part: { tool, part } (its -TP's and -P's), or throws
function target(board) {
  const b = mcuBoard(board), tool = PIC24_TOOLS[board];
  if (!b || !tool) throw new Error(`${board} is not a PIC24 board Silinx programs`);
  return { tool, part: b.mcu.replace(/^PIC/i, '') };
}
// its tool picked by its serial number, a word of letters and digits (another character refused: not an option of ipecmd's)
function pick(serial) {
  if (serial == null || serial === '') return [];
  if (!/^[\w-]+$/.test(String(serial))) throw new Error(`${JSON.stringify(serial)}: not a debugger's serial number`);
  return [`-TS${serial}`];
}

/** ipecmd's arguments programming the PIC24 board `board`'s part with `image` (a .hex's path), its tool picked by
 *  `serial` (its USB serial number, or null: the first one ipecmd finds), verified, the part then run. */
export function pic24ProgramArgs({ board, image, serial = null }) {
  const { tool, part } = target(board);
  if (!/\.hex$/i.test(image)) throw new Error(`${image}: a PIC24 is programmed with its .hex`);
  if (/[\x00-\x1f\x7f]/.test(image)) throw new Error(`${JSON.stringify(image)}: a path with a control character`);
  return [`-TP${tool.tp}`, ...pick(serial), `-P${part}`, '-M', `-F${image}`, '-Y', '-OL'];
}

/** ipecmd's arguments of Identify's sign on the PIC24 board `board`, its tool picked by `serial`: the part's id read (its
 *  reset held), then released from reset; nothing written. */
export function pic24IdentifyArgs({ board, serial }) {
  const { tool, part } = target(board);
  if (serial == null || serial === '') throw new Error('Identify picks the board\'s debugger by its serial number');
  return [`-TP${tool.tp}`, ...pick(serial), `-P${part}`, '-OL'];
}

// a line that says the run failed: ipecmd's ("… failed", "Target device was not found", "Tool … not found", "Error …")
const ERROR = /^(\*+\s*)?(ERROR|Error)\b[:\s]*|\b(failed|failure|not found|could not|unable to|mismatch|invalid)\b/i;
// a line of progress worth keeping: the tool, the device found, what was erased, written, verified, and the outcome
const PROGRESS = /^(Connecting to|Target (device|voltage)|Device (Revision )?Id|Device ID|Erasing|Programming|Program |Verify|Verifying|The following memory|program memory|configuration memory|Release from reset|Running|Operation Succeeded)/i;

/** ipecmd's output (`text`) and exit `code` as the run's lines: { lines (its progress), errors (each said, with what to
 *  do), ok (its exit code 0 and no error said) }. */
export function ipecmdLines(text, code) {
  const lines = [], errors = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const l = raw.trim();
    if (!l || /^\*+$/.test(l)) continue;
    if (ERROR.test(l) && !/\bSucceeded\b/i.test(l)) { errors.push(explain(l.replace(/^(\*+\s*)?(ERROR|Error)\b[:\s]*/, ''))); continue; }
    if (PROGRESS.test(l)) lines.push(l);
  }
  // (its last word, "Operation Failed", said only when nothing else says why)
  const why = errors.length > 1 ? errors.filter(e => !/^Operation Failed\.?$/i.test(e)) : errors;
  if (code !== 0 && !why.length) why.push(`ipecmd exited with code ${code}`);
  return { lines, errors: [...new Set(why)], ok: code === 0 && !why.length };
}

// the error, with what to do when it says why
function explain(e) {
  if (/tool.*not found|no tool|could not (find|connect to) (the )?tool|unable to connect to (the )?tool|serial number/i.test(e)) return `${e} (no PKOB4 found: is the board connected, and not used by another program, MPLAB X or MPLAB IPE?)`;
  if (/target (device )?(was )?not found|device id|failed to get device|target.*not (powered|connected)/i.test(e)) return `${e} (the PKOB4 found no PIC24: is the board powered and its PIM in place?)`;
  if (/verif|mismatch/i.test(e)) return `${e} (what was written does not read back: program it again)`;
  return e;
}

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An MSP430 LaunchPad's node programmed by the user's mspdebug or TI's MSP430Flasher over the board's eZ-FET (#6648, phase
// 4c): the local server's Program and the MCP's program_board (server/bench-program.js). Their arguments: mspdebug's
// tilib driver (TI's MSP430 library, the eZ-FET's) with its `prog` and `verify` of the node's .hex; MSP430Flasher's device
// (-n), its .hex written (-w) and verified (-v), the part left powered and running (-z [VCC]). Their lines read back as
// the run's: their errors (no eZ-FET, no target, a write or a verify that failed) as ERROR lines, with what to do, their
// progress as their own. Neither picks a LaunchPad by its serial number
// (mspdebug's -s is not read by its tilib driver; its -d takes a serial port, the eZ-FET's debug port or its UART not told
// apart): the first one found is programmed, so with several connected none is (core/bench-program.js firstFoundRefusal, #9287).
//
//   const args = msp430ProgramArgs('mspdebug', { board: 'msp-exp430g2et', image: '/w/p/g2et/g2et.hex' });
//   const out = msp430ProgramLines('mspdebug', text, code);   // { lines, errors, ok }
//
// Isomorphic module.
import { mcuBoard } from './bench-doc.js';

/** The programmers, as the run names them. */
export const MSP430_PROGRAMMERS = { mspdebug: 'mspdebug (eZ-FET)', MSP430Flasher: 'MSP430Flasher (eZ-FET)' };

/** The command line of `tool` ('mspdebug' or 'MSP430Flasher') programming the LaunchPad `board`'s part with `image` (a
 *  .hex's path): its arguments. */
export function msp430ProgramArgs(tool, { board, image }) {
  const b = mcuBoard(board);
  if (b?.build !== 'msp430') throw new Error(`${board} is not an MSP430 LaunchPad`);
  if (!/\.hex$/i.test(image)) throw new Error(`${image}: an MSP430 LaunchPad is programmed with its .hex`);
  if (tool === 'mspdebug') { const q = mspdebugQuoted(image); return ['tilib', `prog ${q}`, `verify ${q}`]; }
  if (tool === 'MSP430Flasher') return ['-n', b.mcu, '-w', image, '-v', '-z', '[VCC]'];
  throw new Error(`${tool}: Silinx programs an MSP430 LaunchPad with mspdebug or MSP430Flasher`);
}

/** A path as one argument of an mspdebug command (its command line split by its own parser, util/util.c get_arg): in
 *  double quotes, its `"`, `'` (which opens a verbatim quote there) and `\` each escaped with a backslash; a control
 *  character (a newline: a second command) refused. */
export function mspdebugQuoted(path) {
  if (/[\x00-\x1f\x7f]/.test(path)) throw new Error(`${JSON.stringify(path)}: a path with a control character, which mspdebug's command line cannot hold`);
  return `"${path.replace(/["'\\]/g, '\\$&')}"`;
}

// a line that says the run failed: mspdebug's ("tilib: … failed", "… error = 35"), MSP430Flasher's ("* ERROR: …")
const ERROR = /^(\* )?ERROR:\s*|\b(failed|unable to|could not|couldn't|error = \d+|mismatch)\b/i;
// a line of progress worth keeping: what was written and verified, the device found, the driver's state
const PROGRESS = /^(Found FET|Device:|Erasing|Programming|Writing|Verifying|Done)|^\* (Found|Accessing|Loading|Verifying|Starting|Device\s+:|Verified\s+:|Driver\s+:)/;

/** `tool`'s output (`text`) and exit `code` as the run's lines: { lines (its progress), errors (each said, with what to
 *  do), ok (its exit code 0 and no error said) }. */
export function msp430ProgramLines(tool, text, code) {
  const lines = [], errors = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const l = raw.trim();
    if (!l) continue;
    if (ERROR.test(l) && !/\(No error\)/i.test(l)) { errors.push(explain(l.replace(/^(\* )?ERROR:\s*/i, ''))); continue; }
    if (PROGRESS.test(l)) lines.push(l);
  }
  if (code !== 0 && !errors.length) errors.push(`${tool} exited with code ${code}`);
  return { lines, errors: [...new Set(errors)], ok: code === 0 && !errors.length };
}

// the error, with what to do when it says why
function explain(e) {
  if (/no (unused )?FET|could not find|unable to find|no device|interface communication error|MSP430_Initialize|not found on/i.test(e)) return `${e} (no eZ-FET found: is the LaunchPad connected, and not used by another program, CCS or UniFlash?)`;
  if (/device (initialization|identification)|unknown device|could not (identify|connect)|MSP430_Identify|voltage/i.test(e)) return `${e} (the eZ-FET found no MSP430: are the board's jumpers between the eZ-FET and the target in place?)`;
  if (/mismatch|verif/i.test(e)) return `${e} (what was written does not read back: program it again)`;
  return e;
}

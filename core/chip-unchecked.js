// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A chip's project exported although the check of its reset did not finish (#11192), because its user asked for it: what it says of
// itself, the same in the LibreLane project and the Tiny Tapeout one. Nothing in it may read as checked. Isomorphic (no DOM, no Node APIs).
//
//   why: what stopped the check (core/chip-checks.js `why`): it may quote the design, so it goes as code(), one line
import { code } from './chip-text.js';

/** Said in the README's title, in the console's line and in the MCP's. */
export const MARK = 'reset not checked';
/** What the console and the MCP's answer say after the export. */
export const UNCHECKED_NOTE = 'The project is marked "reset not checked": whether its reset sets every register is not known, and the tools that make the chip do not say it. Look for a register that the reset does not set before you make a chip of it.';

/** The README's section, before any other; '' for a design that was checked. */
export const uncheckedSection = why => (why ? `
## Reset not checked

**Silinx does not know whether the reset sets every register of this design.** Its Check for a Chip did not finish: ${code(why)}. The project was
made all the same because that was asked for.

A register of a chip has no initial value. One that the reset does not set starts at any value, the chip may not work, and neither its layout's
checks nor a simulation that starts from initial values shows it. Before you make a chip of it, look in the sources for a register that is not set where the
reset is active, or make the check finish: on a faster computer, or on a smaller part of the design at a time.
` : '');

/** The first line of the design's Verilog, which may go without its README; '' for a design that was checked. */
export const uncheckedComment = why => (why ? `// Reset not checked: Silinx's check of this design did not finish (${code(why)}). A register that its reset does not set starts a chip at any value.\n` : '');

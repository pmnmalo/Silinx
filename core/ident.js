// The identifier rules, one copy of each (#3545: the same expression was written in some twenty modules). No Node or
// DOM API: the page, the server and the MCP server import it.

import { CONSTRAINTS_ALT } from '../packages/silinx-fpga/src/parts.js';

/** A name the interface gives a design's object (a module, a port, a drawing's signal, a test bench's
 *  name…): a letter, then letters, digits and _ (a basic identifier of VHDL's and Verilog's characters alike). The
 *  modules that also refuse __ and a last _ (VHDL's rule) check that after it. */
export const NAME_RE = /^[A-Za-z][A-Za-z0-9_]*$/;
export const isName = s => NAME_RE.test(s);

/** An identifier that may begin with _ (Verilog's, C's, a Yosys name's last part, XST's top module). */
export const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
export const isIdent = s => IDENT_RE.test(s);

/** The error of a project description whose `top` or `simTop` is not an identifier (an empty one is "no top yet": fine), or
 *  null. `held`: a description whose own such name is let be (the browser edition's project of before, #9761). */
export function topNameError(pj, held = null) {
  for (const key of ['top', 'simTop']) {
    const v = pj?.[key];
    if (v == null || v === '' || (held && v === held[key])) continue;
    if (typeof v !== 'string' || !isIdent(v)) return `invalid ${key === 'top' ? 'top' : 'simulation top'} module name '${v}' (a letter or _, then letters, digits and _)`;
  }
  return null;
}

/** A new source's file name (its base, before the extension): a letter, then letters, digits, _ and -. */
export const FILE_RE = /^[A-Za-z][A-Za-z0-9_-]*$/;

/** A project's name (its folder's): a letter, then up to 63 letters, digits, _ and - (FILE_RE's characters, at most 64);
 *  its message, a name made from a file's and the same name in another case: core/project-name.js (#3538). */
export const PROJECT_NAME_RE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

/** A new source's file name as typed, its extension taken off (any source's: an HDL file's, a drawing's…), one list for
 *  the New Source wizard and the MCP server's new_source (#4120: .circ.json was missing from both; a microcontroller's
 *  .ino, .asm, .py: #5873; a PIC24's .h and .s: #6093). */
const SOURCE_EXT_RE = new RegExp(`\\.(vhd|vhdl|v|${CONSTRAINTS_ALT}|mem|c|h|cpp|ino|asm|s|py|asm\\.json|tt\\.json|bool\\.json|sch\\.json|fsm\\.json|pn\\.json|circ\\.json|regs\\.json|lab\\.json)$`, 'i');   // (the constraints: the formats' registry's, #6071)
export const sourceBase = s => String(s ?? '').trim().replace(SOURCE_EXT_RE, '');

// New Source's file name and location checked (#6271): one check for the interface's wizard (web/js/new-source.js) and the
// MCP server's new_source (server/mcp-new-source.js); here, in the page's start (#6379: a module of its own was one more).
/** A location as typed: trimmed, its trailing slashes dropped. */
export const sourceLocation = loc => String(loc ?? '').trim().replace(/\/+$/, '');

/** Why New Source refuses the file name `file` (without its extension), or null. */
export const fileNameRefusal = file => (FILE_RE.test(String(file ?? '')) ? null : 'Enter a valid file name (letters, digits, _ and -).');

/** Why New Source refuses the file name `file` (without its extension) in the folder `location`, or null. A guided lab
 *  (lab) is in labs/. The messages are the wizard's (translated in web/js/i18n*.js). */
export function newSourceRefusal(file, location, { lab = false } = {}) {
  const bad = fileNameRefusal(file);
  if (bad) return bad;
  const loc = sourceLocation(location);
  if (!/^[A-Za-z0-9_/-]+$/.test(loc) || loc.split('/').some(s => !s || s.startsWith('.'))) return 'Invalid location.';
  if (/^build(\/|$)/i.test(loc)) return 'build/ is written by Silinx itself.';
  if (lab && loc !== 'labs') return 'A guided lab is in the labs folder: Location labs.';
  return null;
}

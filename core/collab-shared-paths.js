// The paths a shared project may hold and those an editor may change (core/collab-doc.js's, #3180, #3182): a module of
// their own, without Yjs, so the page's start-up (web/js/collab-state.js) does not load Yjs for them (#5093).
import { CONSTRAINTS_ALT } from '../packages/silinx-fpga/src/parts.js';

const PATH_MAX = 512;

/** A path a shared project may hold: relative, inside it, not of its build nor hidden (a follower trusts no other). Of a
 *  device's build, <device>/build/, its .hex is one (a follower's Try it runs it), its .uf2, the same for the board's drive, not (#11643). */
export function sharedPath(p) {
  if (typeof p !== 'string' || !p || p.length > PATH_MAX || /[\\\0]/.test(p) || p.startsWith('/') || /^[A-Za-z]:/.test(p)) return false;
  const parts = p.split('/');
  if (parts.some(s => !s || s === '.' || s === '..' || s.startsWith('.'))) return false;
  if (parts.length === 3 && parts[1].toLowerCase() === 'build' && /\.uf2$/i.test(parts[2])) return false;
  return parts[0].toLowerCase() !== 'build' && p.toLowerCase() !== 'silinx.json';
}

/** The text files an editor may change (#3182, phase 2): HDL, constraints, C / C++ (Silinx HLS), a processor's
 *  programs (a sketch, assembly, a linker script, Python and its data files, #11642), notes; never what a build makes (a .hex), a
 *  drawing (phase 3, #3183) nor the project's settings. */
const EDITABLE_RE = new RegExp(`\\.(vhd|vhdl|v|vh|sv|${CONSTRAINTS_ALT}|c|cc|cpp|cxx|h|hh|hpp|ino|s|asm|ld|py|toml|csv|txt|md)$`, 'i');   // (every family's constraints, #4733: the formats' registry's, #6071)
export const editablePath = p => sharedPath(p) && EDITABLE_RE.test(String(p));

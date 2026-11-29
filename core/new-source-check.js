// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// New Source's file name and location checked (#6271): one check for the interface's wizard (web/js/new-source.js) and
// the MCP server's new_source (server/mcp-new-source.js), which wrote it each its own way (the interface took Location
// build/, which Silinx writes itself). Isomorphic module.
import { FILE_RE } from './ident.js';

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

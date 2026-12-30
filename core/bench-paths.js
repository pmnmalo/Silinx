// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The paths of the project's files that the bench's devices hold, after a file or a folder is renamed (#11753, #11754): their
// constraints files, a microcontroller's program (its firmware is named after it), a Zynq's PS program and register map.
// Apart from core/file-rename.js for a shared project's owner (core/collab-files.js). Isomorphic.
import { builtFirmwarePath } from './bench-layout.js';
import { moved } from './file-moves.js';

// the fields of a device's part that hold a path of the project
const PATHS = ['constraints', 'circuit', 'ps', 'psMap', 'psFn', 'firmware'];
const stemOf = (p) => p.split('/').pop().replace(/\.[^.]*$/, '').toLowerCase();
const isProgram = (f) => /\.(ino|c|cpp|s|asm)$/i.test(f);

// the firmware of the microcontroller `p` once its program is renamed, or null: it is built from none of the files renamed, or from
// one its folder has another of by the same name (which of them it is, its name does not say)
function firmwareAfter(p, files, move) {
  const id = String(p.label || p.id), dir = `${id.toLowerCase()}/`, built = (f) => f.toLowerCase().startsWith(`${dir}build/`), own = (f) => f.toLowerCase().startsWith(dir) && !built(f);
  // (a .hex there in another place is a file of the user's, built from none; one that is not there only names its program, #7787)
  if (typeof p.firmware !== 'string' || !/\.hex$/i.test(p.firmware) || (!built(p.firmware) && files.includes(p.firmware))) return null;
  const from = files.filter((f) => own(f) && isProgram(f) && stemOf(f) === stemOf(p.firmware));
  if (from.length !== 1) return null;
  const to = moved(from[0], [move]);
  if (stemOf(to) === stemOf(from[0]) || !own(to) || !isProgram(to)) return null;
  return builtFirmwarePath(id, to.split('/').pop().replace(/\.[^.]*$/, ''));   // (core/bench-top.js programFirmware's)
}

/** The bench's text with its devices' paths after `move` ({ from, to }), or null: none of them changes. `files`: the project's paths before it. */
export function benchFollows(text, files, move) {
  let m;
  try { m = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(m?.parts)) return null;
  let changed = false;
  for (const p of m.parts) {
    if (!p || typeof p !== 'object') continue;
    const fw = firmwareAfter(p, files, move);
    for (const k of PATHS) {
      if (typeof p[k] !== 'string' || !p[k]) continue;
      const to = k === 'firmware' && fw ? fw : moved(p[k], [move]);
      if (to !== p[k]) { p[k] = to; changed = true; }
    }
  }
  return changed ? JSON.stringify(m, null, 2) : null;
}

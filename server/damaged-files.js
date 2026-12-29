// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The files of the configuration folder that cannot be read (#11552: config.json, the records of server/config-records.js, a
// project's GitHub record): damaged by a power cut, a disk, a hand. What they held is taken as none, and the next change writes
// them anew: so the damaged one is kept beside first, <file>.damaged-<time>, and the console says it as a project opens, once
// for each run of the server. The file stays at its place until then: the trust records missing would be made again from the
// workspace (server/trust-store.js), every project in it trusted.
import fs from 'node:fs';
import path from 'node:path';

const said = new Set(), lines = [];
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

/** The file `file` (absolute), when it is there and does not hold a JSON object, kept beside under another name, once; its
 *  line to say as a project opens. Throws when it cannot be kept: it is not to be written over then. */
export function keepDamaged(file) {
  let why = 'damaged', st;
  try { st = fs.statSync(file); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  try { if (isObject(JSON.parse(fs.readFileSync(file, 'utf8')))) return; } catch (e) { if (!(e instanceof SyntaxError)) why = e.code || e.message; }
  const real = fs.realpathSync(file), dir = path.dirname(real), base = path.basename(real), mark = `${base}.damaged-`;
  // (the same file under both names, a link of the disk's: nothing read nor copied; a disk with none has a copy, of its time)
  const time = st.mtime.toISOString().replace(/[:.]/g, '-');
  let kept = fs.readdirSync(dir).find(n => n.startsWith(mark) && (n === mark + time || fs.statSync(path.join(dir, n), { throwIfNoEntry: false })?.ino === st.ino));
  if (!kept) {
    kept = mark + time;
    try { fs.linkSync(real, path.join(dir, kept)); } catch { fs.copyFileSync(real, path.join(dir, kept), fs.constants.COPYFILE_EXCL); }
  }
  if (said.has(kept)) return;
  said.add(kept);
  lines.push(path.basename(file) === 'config.json'
    ? `WARNING: Silinx's settings could not be read (config.json: ${why}): their defaults are used. The file was kept as ${kept}, beside it.`
    : `WARNING: Silinx's file ${base} could not be read (${why}): what it held is not known. It was kept as ${kept}, beside it.`);
}

/** The lines for the files `files` (absolute) that cannot be read now, and for those kept since the last call. */
export function damagedLines(files) {
  for (const f of files) try { keepDamaged(f); } catch { /* not kept: its next change is refused */ }
  return lines.splice(0);
}

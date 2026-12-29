// The writing of a project's files and of its description, once for every place a project is kept in (#9761), as
// core/project-read.js reads them: the local server's disk (server/projects.js), the browser's storage and the folder the
// user picks (web/js/project-store.js projectOps). What is refused, what is kept first and in which order it is written is
// said here; how the bytes are written, the project's lock, the path as the place has it and what a place alone checks (the
// server's links, hidden files and folders) stay in the place. Isomorphic module (browser + Node).
//
// A place is given as `at`, made for one write of one project, under its lock, and dropped with it:
//   fail(status, message, more)   throws the place's refusal, with `more`'s fields
//   keepVersion(was)              the project kept first, a version (#5906, #5907): { error }, or its rejection, when it could
//                                 not be, which never stops the write. `was`: its description of before, when that is what
//                                 is written
//   notKept(path, why)            (optional) told that that version, before `path`'s first save in a newer format, was not
//                                 kept (#10853: versionNotKept's line, said with the write's answer)
// and, for a file (writeOver):
//   tagged(rel), stored(rel)      its text now, null when it is not there: as its writer's tag was made of it, as it is stored
//   kind(path)                    what is at a path: 'file', 'folder', or null
//   named(rel)                    (optional) its name checked (nameRefusal) where the place does it, after the tag
//   keep(rel)                     (optional) before it: what puts the file back as it is now (none: removes it), or null: a
//                                 file with no entry (build/'s), never put back
//   write(rel, data)              the file written, whole or not at all: { converted }, or nothing
//   before(), after()             the project as it is before the write and, to be changed and saved, after it
//   save(project)                 its description saved
//   movable(moves)                (optional) refuses a bench with devices renamed or taken off, before it is written: a
//                                 process of the project runs
//   devicesMoved(moves)           (optional) its bench written with devices renamed or taken off: what is kept by their
//                                 names, their builds, follows them (#11296, core/bench-device-moves.js)
//   keepParts()                   (optional) before a circuit whose devices are named in another way is written (#11363): what is
//                                 kept by a device's name says its part of the bench too (core/device-identity.js)
// or, for its description (writeDescription):
//   writeBench(text), writeJson(json)   the bench and silinx.json written; the bench again as it was, silinx.json not written
// A step that fails has the ones before it taken back, and the error says so (core/take-back.js, #9761).
import { normalizePath } from './import-gate.js';
import { topNameError } from './ident.js';
import { BENCH_PATH } from './bench-doc.js';
import { changedMeanwhile, textTag } from './text-tag.js';
import { downgradeRefusal, migratingWrite, newerProjectRefusal } from './doc-format.js';
import { registerWritten } from './project-entries.js';
import { PROJECT_FILE } from './fold-name.js';
import { olderProject, sameDescription } from './project-json.js';
import { ON_BENCH } from './project-devices.js';
import { takenBack } from './take-back.js';

const inBuild = rel => /^build\//.test(rel);

/** Why the file `rel` is not written by its name, said of it as it was asked for (`asked`), or null: the import gate's
 *  rules (#3414: no backslash, stream, trailing dot or space, invisible character…), as Rename's; build/'s own files by
 *  the rest of their path. */
export function nameRefusal(rel, asked = rel) {
  const { reason } = normalizePath(inBuild(rel) ? `b${rel.slice(5)}` : rel);   // (build/x as b/x: its own name checked)
  return reason ? `'${asked}': not written: ${reason}` : null;
}

/** The version of the project `name` before the first save of `path` in a newer format could not be kept: `why` (#10853). */
export const versionNotKept = (name, path, why) => `WARNING: Project "${name}": its version before ${path}'s first save in the newer format could not be kept (${why}).`;
// (the write goes on)
async function keptFirst(at, path, was) {
  let error;
  try { error = (await at.keepVersion(was))?.error; } catch (e) { error = e?.message || String(e); }
  if (error) at.notKept?.(path, error);
}

/** Why nothing of the project `name` (`json`: its description as stored) is written, or null: a newer Silinx's is read-only
 *  (#7190); build/'s files (`rel`), a run's outputs, apart. */
export const writeRefusal = (name, json, rel = null) => (rel != null && inBuild(rel) ? null : newerProjectRefusal(name, json));

/** Refused (`at.fail`, `at.kind`: a place's): nothing new is put at `rel` when one of its folders is a file, on a disk nor in
 *  the browser's storage, which would take both (#9761, difference 9). */
export async function refuseInFile(at, rel) {
  for (let i = rel.indexOf('/'); i > 0; i = rel.indexOf('/', i + 1)) {
    const folder = rel.slice(0, i);
    if (await at.kind(folder) === 'file') at.fail(400, `'${folder}' is a file, not a folder`);
  }
}

/** The file `rel` of the project, its path the place's and checked, written with `data` (its text or its bytes; `text`: its
 *  text), and its entry in the project's description. `ifMatch`: over the text its writer read only, its tag given (#5915:
 *  else a 412 with the tag of the text now). Returns { converted }: its first character that made it UTF-8 (#9321). */
export async function writeOver(at, rel, data, text, { ifMatch = null } = {}) {
  const there = await at.kind(rel);
  if (there === 'folder') at.fail(400, `'${rel}' is a folder, not a file`);
  if (ifMatch) {
    const now = await at.tagged(rel), changed = changedMeanwhile(rel, now, ifMatch);
    if (changed) at.fail(412, changed, { tag: textTag(now) });
  }
  at.named?.(rel);
  // (one that is there already, in a project of before, is written: its text is not lost)
  if (!there) await refuseInFile(at, rel);
  const was = await at.stored(rel);
  // (a drawing a newer Silinx saved never written over in an older format: what it added would be lost, #4756)
  const refused = downgradeRefusal(rel, was, text);
  if (refused) at.fail(409, refused);
  // (a document's first save in a newer format: the project kept as it was first, #5906)
  if (migratingWrite(rel, was, text)) await keptFirst(at, rel);
  // (its bench: the project as it was read with it, its single device's settings kept in its silinx.json if the part that
  // held them goes, #7191)
  const bench = rel === BENCH_PATH, before = bench ? await at.before() : null;
  const moves = bench && at.devicesMoved ? (await import('./bench-device-moves.js')).deviceMoves(was, text) : null;
  if (moves) await at.movable?.(moves);
  if (at.keepParts && was !== null && /\.circ\.json$/i.test(rel) && !rel.startsWith('build/') && (await import('./device-identity.js')).namesChanged(was, text)) await at.keepParts();
  return takenBack(async undo => {
    const back = await at.keep?.(rel);
    const { converted } = await at.write(rel, data) ?? {};
    if (back) undo(rel, back);
    // (an HDL file registered by its write, not build/'s, e.g. the open synthesis's netlists; one written again is back in the
    // project, not excluded; the description written only when it changes, #4733)
    const pj = await at.after();
    const left = bench ? (await import('./device-settings.js')).leftSettings(was, text, before) : null;
    if (left) Object.assign(pj, left);
    if (registerWritten(pj, rel) || left) await at.save(pj);
    // (last, once the bench and the description are written: a write that fails leaves the builds under the names it has)
    if (moves) await at.devicesMoved(moves);
    return { converted };
  });
}

/** The description `pj` a page saves over the project's current one, `cur`: with what is not the page's to change. A
 *  project from outside stays so until the user trusts it (#2830), and says who made it or changed it (#2981, #3355); its id
 *  and origin are its copies' record (#4205). */
export function savedOver(pj, cur) {
  const { id, origin, ...rest } = pj;   // eslint-disable-line no-unused-vars
  return { ...rest, ...(cur?.trusted === false ? { trusted: false, ...(cur.madeBy ? { madeBy: cur.madeBy } : {}) } : {}),
    ...(cur?.id !== undefined ? { id: cur.id } : {}), ...(cur?.origin !== undefined ? { origin: cur.origin } : {}) };
}

/** The description of the project `name` written: `json`, in today's form, over `was` (as stored, null: none; `asStored`:
 *  with the fields a reading drops), `next` what is compared with it. `bench`: its bench's text; `devices`:
 *  its bench's devices as the project was read (its ON_BENCH), only asked, never written (#7892); `kept`: its version kept
 *  already (core/project-open.js's format 6, #7925); `held`: a description whose top that is no identifier is let be. Returns { bench }: the bench's text when it was written too; null when
 *  nothing was: an older project of which nothing but its version's form changed keeps its text (#5907; but format 6's step
 *  on its opening writes it in today's form, else it ran again at each opening). */
export async function writeDescription(at, name, json, { was, asStored = was, next = json, bench = null, devices = null, kept = false, held = null }) {
  const badTop = topNameError(json, held);   // (it names the build's files, #1431)
  if (badTop) at.fail(400, badTop);
  const refused = writeRefusal(name, was);
  if (refused) at.fail(409, refused);
  if (olderProject(was) && !kept) {
    if (sameDescription({ ...asStored, name }, { ...next, name })) return null;
    await keptFirst(at, PROJECT_FILE, was);
  }
  // (a single device's settings onto its bench's part, #7191: its description without them; the bench written first, only
  // when they changed)
  const split = (await import('./device-settings.js')).benchFromProject(devices ? { ...json, [ON_BENCH]: devices } : json, bench);
  return takenBack(async undo => {
    if (split?.bench) { await at.writeBench(split.bench); undo(BENCH_PATH, () => at.writeBench(bench)); }
    await at.writeJson(split ? split.json : json);
    return { bench: split?.bench ?? null };
  });
}

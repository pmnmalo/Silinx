// The reading of a project's files, once for every place a project is kept in (#9761): the local server's disk
// (server/projects.js), the browser's storage and the folder the user picks (web/js/project-store.js projectOps). What is
// said of a path, of a file that is not there and of a project listed is said here; where the bytes come from, and what a
// place alone checks (the server's links and hidden files), stays in the place. Isomorphic module (browser + Node).
//
// A place is given as `at`, made for one call on one project and dropped with it:
//   fail(status, message)   throws the place's refusal
//   names(folder)           the names in a folder of the project ('' its root), or a promise of them; onceListed's for a
//                           call that reads many files
//   key(rel)                (optional) the path `rel`, of a right shape, as the place has it, once checked: the server's
//   text(key, rel), bytes(key, rel)   the contents of the file `key` (`rel`: as it was asked for), or a promise of them;
//                           null or undefined: not there. What the place refuses, it throws
import { filePath, hiddenRefusal } from './import-gate.js';
import { spelledAs } from './fold-name.js';
import { withoutMark } from './file-bytes.js';

/** `list(folder)` asked once for each folder (#9842): the names one call keeps, never past it: the next one sees the place
 *  as it is then. */
export function onceListed(list) {
  const seen = new Map();
  return folder => {
    if (!seen.has(folder)) seen.set(folder, Promise.resolve(list(folder)).then(l => new Set(l)));
    return seen.get(folder);
  };
}

/** A path of the project with its folders and its file spelled as the project spells them (#3536: SRC/a.vhd is src/a.vhd
 *  when the project has src, on every system), or the refusal of its shape (#3598: src/../x.v and src\y.v, never resolved).
 *  last: false, the last name kept as asked (a rename's new name). */
export async function spelledPath(at, rel, { last = true } = {}) {
  const shape = filePath(rel);
  if (shape.reason) at.fail(400, shape.message);
  const key = at.key ? at.key(rel) : shape.path;
  return key ? spelledAs(key, at.names, { last }) : key;
}

// (a hidden file is no part of the project, wherever it is kept, #9761, difference 10)
async function readPath(at, rel) {
  const key = await spelledPath(at, rel), hidden = hiddenRefusal(key, 'read', rel);
  if (hidden) at.fail(400, hidden);
  return key;
}
const there = (at, rel, data) => data ?? at.fail(404, `file '${rel}' not found`);
/** A file's text, without its byte order mark (its writes keep it: core/file-bytes.js, difference 15). */
export const readText = async (at, rel) => withoutMark(there(at, rel, await at.text(await readPath(at, rel), rel)));
/** A file's bytes, a Uint8Array (a firmware's .elf, #5198). */
export const readBytes = async (at, rel) => there(at, rel, await at.bytes(await readPath(at, rel), rel));

/** The project's sources (its description's `files`) with their texts: read(path) -> a text; none, or an error: the file
 *  is not there, its text '' and `missing` true; false for one that is there. */
export async function sourcesOf(files, read) {
  const out = [];
  for (const f of files) {
    let text;
    try { text = await read(f.path); } catch { /* not there, or not to be read */ }
    const missing = text == null;
    out.push({ ...f, text: text ?? '', missing });
  }
  return out;
}

/** What a list says of a project: its device, top and board, what its bench holds (`onBench`, read with it: Open Project's
 *  Board), its constraints file (whether its lone FPGA's sources sit apart from the devices' folders, #7925,
 *  core/project-devices.js devicesApart), and when it last changed (ms). */
export const listedProject = (name, { device, top, board, constraints, onBench }, modified) => ({ name, device, top, board, ...(constraints ? { constraints } : {}), ...(onBench ? { onBench } : {}), modified });
/** What a list says of a project whose description cannot be read (#4755, #9800): there, its name taken, with why. */
export const listedDamaged = (name, damaged, modified) => ({ name, damaged, modified });

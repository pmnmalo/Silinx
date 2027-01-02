// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A file or a folder of a project renamed or moved (#11753, #11754), over a project store `P` (the page's, the MCP server's):
// what names it follows it, worked out here alone for the Files page, the Design pane and the MCP: the drawings' links to their
// HDL files, and the paths the bench's devices hold (core/bench-paths.js). In a store with `commitChange` it is one noted change (core/whole-change.js; a folder's #11715): one that a
// stop leaves halfway is settled at the project's next opening. Else step by step, all or nothing. Isomorphic.
import { BENCH_PATH } from './bench-doc.js';
import { benchFollows } from './bench-paths.js';
import { moved, relinked } from './file-moves.js';
import { VIEW_RE } from './drawing-kinds.js';
import { allOrNothing } from './take-back.js';
import { asOneChange } from './whole-change.js';

/** The files of the project `name` that name what `move` renames, as they are after it: Map(path after -> text). */
async function followers(P, name, move, bench_ = true) {
  const files = await P.fileTree(name), out = new Map(), read = (f) => P.readFile(name, f).catch(() => null);
  for (const f of files.filter((x) => VIEW_RE.test(x) && x !== BENCH_PATH)) {
    const t = await read(f), now = t === null ? null : relinked(f, t, [move]);
    if (now !== null) out.set(moved(f, [move]), now);
  }
  const bench = bench_ && files.includes(BENCH_PATH) ? await read(BENCH_PATH) : null, now = bench === null ? null : benchFollows(bench, files, move);
  if (now !== null) out.set(BENCH_PATH, now);
  return out;
}

// (a disk that does not tell the case apart finds `from` under another spelling, as a rename just made left it: what has it open, and what
// names it, would not follow, #12172)
function spelled(files, from) {
  const within = (f, p) => f === p || f.startsWith(`${p}/`), low = from.toLowerCase();
  const now = files.some((f) => within(f, from)) ? null : files.find((f) => within(f.toLowerCase(), low));
  if (now) throw new Error(`'${from}' has the name '${now.slice(0, from.length)}' now: nothing was renamed`);
}

/** The file or the folder `from` of the project `name` renamed `to`, with what names it: { links: [drawings whose link follows], bench: whether
 *  its devices' paths did }. `before(paths)`: called with the files to be rewritten, once they are known. `follow`
 *  false: it alone (a followed project's, whose owner's page does the rest, core/collab-files.js); `bench` false: the bench left to the command this is part of. */
export async function renamePath(P, name, from, to, { follow = true, bench = true, before = null } = {}) {
  spelled(await P.fileTree(name), from);
  const move = { from, to }, first = follow ? await followers(P, name, move, bench) : new Map();
  await before?.([...first.keys()]);
  const run = async (W) => {
    const texts = follow ? await followers(W, name, move, bench) : new Map();
    await W.renameFile(name, from, to);
    for (const [f, t] of texts) await W.writeFile(name, f, t);
    return { links: [...texts.keys()].filter((f) => f !== BENCH_PATH), bench: texts.has(BENCH_PATH) };
  };
  if (!first.size) return run(P);
  const folder = !(await P.fileTree(name)).includes(from);
  return P.commitChange ? asOneChange(P, name, () => ({ op: folder ? 'folder' : 'file', from, to }), run) : allOrNothing(P, name, run);
}

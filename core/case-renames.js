// A file renamed only in the case of its name, or of a folder's (Counter.vhd → counter.vhd, rtl/ → RTL/), in what is
// written into a project from elsewhere (#9290): a contribution merged (core/project-merge.js), a merge undone, a
// version restored, a git pull. Compared by their exact paths, such a change is a file to write and another to remove,
// but the stores take both names for one file, as a case-insensitive disk does: written, then removed, it is lost. Here
// it is a rename: made as one, by the storage, before anything is written. Isomorphic.
//   respelled(sides) -> { sides, renames }              a merge's other sides by the project's spelling, and its renames
//   caseMoves(pairs, paths) -> [{ from, to }]           the storage's renames that make `pairs`, a folder's as one
//   await respellFiles(storage, name, plan) -> { write, remove, moves }   a plan's case renames made by the storage
import { foldName, movedPath, speller, within } from './fold-name.js';
import { renameEntries } from './project-entries.js';

// `paths` by the spelling of `spell`; a path whose other spelling is one of `paths` too stays (a disk that has both)
function canonical(paths, spell) {
  const all = new Set(paths);
  return new Map(paths.map(p => { const to = spell(p); return [p, to !== p && all.has(to) ? p : to]; }));
}
function sideAs(side, map) {
  const json = structuredClone(side.json);
  let files = side.files;
  if ([...map].some(([p, to]) => p !== to)) {
    files = Object.fromEntries(Object.entries(side.files).map(([p, t]) => [map.get(p), t]));
    for (const [p, to] of map) if (p !== to && json) renameEntries(json, p, to);
  }
  return { ...side, json, files };
}

/** The sides of a merge ({ ancestor (or null), mine, theirs: { json, files } }) by the project's spelling (mine's, else
 *  the ancestor's): { sides, renames: [{ from, to }] }: the files of the project whose name theirs spells otherwise and
 *  mine left as the ancestor's, to rename (folder by folder: each one's, three-way); with no ancestor, none. */
export function respelled({ ancestor = null, mine, theirs }) {
  const M = Object.keys(mine.files), A = canonical(Object.keys(ancestor?.files || {}), speller(M));
  const T = canonical(Object.keys(theirs.files), speller([...M, ...A.values()]));
  const was = new Map([...A].map(([p, to]) => [to, p])), renames = [];
  for (const [t, m] of T) {
    if (t === m || !Object.hasOwn(mine.files, m) || !was.has(m)) continue;
    const a = was.get(m).split('/'), x = m.split('/'), y = t.split('/');
    const to = x.map((s, i) => (s === a[i] ? y[i] : s)).join('/');
    if (to !== m) renames.push({ from: m, to });
  }
  return { sides: { ancestor: ancestor && sideAs(ancestor, A), mine, theirs: sideAs(theirs, T) }, renames };
}

/** The renames that give each file of `pairs` ([{ from, to }]: the same path in another case) its new name in a project
 *  of `paths`: a folder's as one rename, all it holds with it; a file's alone where the project has the other folder too. */
export function caseMoves(pairs, paths) {
  let all = [...paths];
  const moves = [];
  const move = (from, to) => { moves.push({ from, to }); all = all.map(p => movedPath(p, from, to)); };
  for (const { from, to } of pairs) {
    const want = to.split('/');
    let at = moves.reduce((p, m) => movedPath(p, m.from, m.to), from).split('/');
    for (let i = 0; i < at.length && at.length === want.length; i++) {
      if (at[i] === want[i]) continue;
      const a = at.slice(0, i + 1).join('/'), b = [...at.slice(0, i), want[i]].join('/');
      if (!all.some(p => within(p, b))) { move(a, b); at = movedPath(at.join('/'), a, b).split('/'); continue; }
      const whole = [...at.slice(0, i), ...want.slice(i)].join('/');
      if (i < at.length - 1 && !all.includes(whole)) move(at.join('/'), whole);
      break;
    }
  }
  return moves;
}

/** The case renames among what is to be written and removed (`write`: { path: text }, `remove`: [path]) in a project of
 *  `paths`, made by the storage (rename(name, from, to)): { write, remove (the rest, by the names the files have now),
 *  moves }. A removal of a name that a file written takes in another case is a rename; never a removal. */
export async function respellFiles(storage, name, { paths, write, remove }) {
  const there = new Set(paths), byFold = new Map();
  for (const p of Object.keys(write)) if (!there.has(p)) byFold.set(foldName(p), p);
  const pairs = remove.filter(p => there.has(p) && byFold.has(foldName(p))).map(p => ({ from: p, to: byFold.get(foldName(p)) }));
  const moves = caseMoves(pairs, paths);
  for (const m of moves) await storage.rename(name, m.from, m.to);
  return afterMoves(moves, paths, { write, remove: remove.filter(p => !pairs.some(x => x.from === p)) });
}

/** A plan by the names the files have once `moves` are made. */
export function afterMoves(moves, paths, { write, remove }) {
  const now = p => moves.reduce((x, m) => movedPath(x, m.from, m.to), p);
  const files = paths.map(now), spell = speller(files);
  return { write: Object.fromEntries(Object.entries(write).map(([p, t]) => [spell(now(p)), t])), remove: remove.map(now), moves };
}

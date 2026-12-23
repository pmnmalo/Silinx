// A file's name as a case-insensitive file system may read it (#2956, #3034): one fold for the server, the import gate,
// the browser's folder store and the design links. Isomorphic module (browser + Node), no imports.

// full case folding (ſ is s, K is k) and NFKC, not toLowerCase alone ('ſilinx.json' is silinx.json on APFS, #2956)
export const foldName = s => String(s).normalize('NFKC').toUpperCase().toLowerCase();
/** The project's description, silinx.json. */
export const PROJECT_FILE = 'silinx.json';
/** Whether a name (a path's last segment, or a project-relative path) is silinx.json to a case-insensitive file system. */
export const foldsToProjectFile = s => foldName(s) === PROJECT_FILE;

/** The name of `names` (a folder's) that a case-insensitive file system reads as `name`: `name` itself if there, else
 *  the first that folds to it (SRC for src), else null. */
export function sameNameIn(name, names) {
  if (names instanceof Set && names.has(name)) return name;   // (a folder of many names, asked for each: #9842)
  const all = [...names];
  if (all.includes(name)) return name;
  const f = foldName(name);
  return all.find(n => foldName(n) === f) ?? null;
}

/** A project-relative path (a/b/c) with each of its folders, and its last name unless `last` is false, spelled as the
 *  project already spells it (#3536): SRC/extra.vhd is src/extra.vhd when the project has a folder src, as a
 *  case-insensitive file system (macOS, Windows) writes it, so the project's description, its export and a clone on a
 *  case-sensitive one (Linux) name the same file. names(folder): the names in the project's folder ('' its root), an
 *  array or a promise of one ([] for a folder that does not exist). */
export async function spelledAs(key, names, { last = true } = {}) {
  const parts = key.split('/'), out = [];
  for (let i = 0; i < parts.length; i++) {
    const n = (last || i < parts.length - 1) ? sameNameIn(parts[i], await names(out.join('/'))) : null;
    out.push(n ?? parts[i]);
  }
  return out.join('/');
}

/** The path of `paths` (a project's files) that a case-insensitive file system reads as `path` though it is spelled
 *  otherwise (rtl/a.vhd for RTL/a.vhd), when `path` itself is not one of them; else null (#9289). Asked before a file is
 *  removed or read by a name it had: on such a disk that name still reaches the file, on any other it is another file. */
export function otherSpelling(path, paths) {
  const all = paths instanceof Set ? paths : new Set(paths);
  if (all.has(path)) return null;
  const f = foldName(path);
  for (const p of all) if (foldName(p) === f) return p;
  return null;
}

/** Whether `p` is `dir` (a file, or a folder) or in it. */
export const within = (p, dir) => p === dir || p.startsWith(`${dir}/`);
/** `p` once `from` (a file, or a folder and what it holds) is renamed `to`. */
export const movedPath = (p, from, to) => (within(p, from) ? to + p.slice(from.length) : p);

/** spelledAs of a list of paths, at once: speller(paths)(path) -> the path with its folders and its name as they spell them. */
export function speller(paths) {
  const names = new Map();
  for (const p of paths) {
    const parts = p.split('/');
    parts.forEach((s, i) => { const d = parts.slice(0, i).join('/'); if (!names.has(d)) names.set(d, new Set()); names.get(d).add(s); });
  }
  return path => path.split('/').reduce((d, s) => { const n = sameNameIn(s, names.get(d) || []) ?? s; return d ? `${d}/${n}` : n; }, '');
}

/** spelledAs's `names` of a project's files (their paths): the names in each of its folders. */
export const namesOfPaths = paths => folder => [...new Set([...paths].filter(p => !folder || p.startsWith(`${folder}/`))
  .map(p => p.slice(folder ? folder.length + 1 : 0).split('/')[0]))];

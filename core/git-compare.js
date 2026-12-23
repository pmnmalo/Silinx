// Two commits of a project compared (#9240): the files that differ between them (History…'s list, git_diff without a
// path) and one file's text in each (History…'s Compare, git_diff with from and to), the same for the system's git
// (server/git.js gitBetween) and GitHub's API (core/git-rest.js between). A file renamed between the two is compared
// with what it was; one that is in a commit alone is null in the other. Isomorphic.
import { findRenames } from './text-merge.js';

// how many files removed and added are read to find the renames that changed too (git has a limit of its own)
const MAX_RENAMES = 40;
const ext = p => (/\.[^./]+$/.exec(p)?.[0] || '').toLowerCase();

/** The files that differ between two trees ({ path: blob hash }), by their path: [{ path, state: 'new' | 'deleted' |
 *  'modified' | 'renamed', from? (a renamed one's path before) }]. A rename: the same content under another name, else
 *  the most alike by its lines, as git's (textOfBlob(hash): its text, null when it is none). */
export async function treeChanges(before, after, textOfBlob) {
  const files = [], renamed = [];
  let gone = Object.keys(before).filter(p => !Object.hasOwn(after, p)).sort(), added = Object.keys(after).filter(p => !Object.hasOwn(before, p)).sort();
  for (const p of Object.keys(after)) if (Object.hasOwn(before, p) && before[p] !== after[p]) files.push({ path: p, state: 'modified' });
  const take = (from, to) => { renamed.push({ path: to, state: 'renamed', from }); gone = gone.filter(p => p !== from); added = added.filter(p => p !== to); };
  for (const to of [...added]) { const from = gone.find(p => before[p] === after[to]); if (from) take(from, to); }
  // (only those a rename may pair: of an extension both sides have)
  const R = gone.filter(p => added.some(q => ext(q) === ext(p))), A = added.filter(p => gone.some(q => ext(q) === ext(p)));
  if (R.length && R.length <= MAX_RENAMES && A.length <= MAX_RENAMES) {
    const texts = async (list, tree) => Object.fromEntries((await Promise.all(list.map(async p => [p, await textOfBlob(tree[p])]))).filter(([, t]) => t !== null && !t.includes('\0')));
    for (const r of findRenames(await texts(R, before), await texts(A, after))) take(r.from, r.to);
  }
  return byPath([...files, ...renamed, ...gone.map(path => ({ path, state: 'deleted' })), ...added.map(path => ({ path, state: 'new' }))]);
}
export const byPath = files => files.sort((a, b) => a.path.localeCompare(b.path));

/** A file in two commits: { path, from (its path in the first commit), a, b (its text in each, null: not there) }.
 *  between(a, b) -> { files } and show(commit, path) -> { text }: the back end's; before null: no commit before (the
 *  project's first), the file new. A failure but the file's absence (a binary file, no such commit) is the caller's. */
export async function compareCommits({ between, show }, before, after, path) {
  const at = async (commit, p) => { try { return (await show(commit, p)).text; } catch (e) { if (e.status === 404) return null; throw e; } };
  const f = before ? (await between(before, after)).files.find(x => x.path === path || x.from === path) : null;
  const now = f?.path ?? path, was = f?.from ?? path;
  const [a, b] = await Promise.all([before && f?.state !== 'new' ? at(before, was) : null, f?.state !== 'deleted' ? at(after, now) : null]);
  return { path: now, from: was, a, b };
}

// The project's files that differ between two commits, through GitHub's API (#9240, core/git-rest.js between; the
// system's git: server/git.js gitBetween): the two commits' trees compared (core/git-compare.js treeChanges), not GitHub's
// own comparison, which is with the commits' common ancestor. Isomorphic.
import { GitHubError as GitError } from './github-api.js';
import { isOwn } from './git-ignore.js';
import { treeChanges } from './git-compare.js';

const HINT = 'Give a commit\'s hash, as the history lists it.';

/** treeOf(m, tree) -> { tree (its hash), blobs: { path: { sha, mode, size } } }: a tree's files, all its folders'. */
export function treeReader({ request, R }) {
  return async function treeOf(m, tree) {
    const t = await request('GET', `${R(m.owner, m.repo)}/git/trees/${tree}?recursive=1`);
    if (t.truncated) throw new GitError('the repository is too large for GitHub\'s API to list at once', 'Open it with git, in the server editions of Silinx.', 413);
    const blobs = {};
    for (const e of t.tree) if (e.type === 'blob') blobs[e.path] = { sha: e.sha, mode: e.mode, size: e.size ?? 0 };
    return { tree, blobs };
  };
}

/** between(name, from, to) -> { project, from, to (whole hashes), files: [{ path, state, from? }] }, a renamed file with its
 *  path before; from the back end's own request, repository address, meta, trees and blobs (core/git-rest.js restGit). */
export function restBetween({ request, R, need, treeOf, blobText }) {
  return async function between(name, from, to) {
    for (const c of [from, to]) if (!/^[0-9a-f]{7,64}$/i.test(String(c ?? ''))) throw new GitError(`not a commit: ${String(c ?? '')}`, HINT);
    const m = await need(name);
    const [a, b] = await Promise.all([from, to].map(async sha => {
      const c = await request('GET', `${R(m.owner, m.repo)}/commits/${sha}`, undefined, { allow: [404, 422] });
      if (c.status) throw new GitError(`no commit ${String(sha).slice(0, 7)} in the project's repository`, HINT, 404);
      const { blobs } = await treeOf(m, c.commit.tree.sha);
      return { commit: c.sha, tree: Object.fromEntries(Object.entries(blobs).filter(([p]) => isOwn(p)).map(([p, x]) => [p, x.sha])) };
    }));
    return { project: name, from: a.commit, to: b.commit, files: await treeChanges(a.tree, b.tree, sha => blobText(m, sha)) };
  };
}

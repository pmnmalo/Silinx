// Git through GitHub's REST API (#3196, phase 2 of #3194): the back end of the browser edition, which has no git, with
// the functions and the results of the server's (server/git.js): clone, init, status, commit, push, pull, log, show, between; the
// interface (web/js/git.js) and the messages (core/git-messages.js) are the same.
//
// A project has no .git here: what it was at its last commit or pull is kept beside it (meta: the repository, the
// branch, the commit and its tree, and for each of its files the blob's hash on GitHub and the hash of its text as the
// project holds it), and its changes are its files' hashes against those. A commit is pushed at once, several files in
// one commit through the Git Data API (a tree on the last one's, a commit, the branch moved: never forced, so a branch
// GitHub moved meanwhile rejects it: Pull first). A pull is a merge of the files: one changed on GitHub only is taken,
// one changed here only is kept, one changed on both sides is a conflict, and a conflict pulls nothing. Only the
// project's files are its own (what passes the import gate, core/import-gate.js): its text files, and, where the project's
// storage keeps bytes (projects.bytes, #10085), the others as their bytes, a picture, a source in Latin-1; the repository's
// other files (its hidden ones: .gitignore, .github; its binary ones in a storage of texts) stay on GitHub as they are,
// never deleted by a commit. A drawing
// changed on both sides is merged by its objects (#3197, core/git-resolve.js): at once when no object is in conflict,
// else by the user's choices; its HDL file made from it again (projects.regenerate). A text file changed on both sides
// is merged by its lines (#4214, core/text-merge.js): at once when its changes are apart, else by the user's choices
// per hunk (the merge view's); a file renamed on one side and changed on the other is found as a rename, its change
// merged into the renamed file.
// Isomorphic: the project's files and the meta are the caller's (adapters), GitHub's client core/github-api.js.
import { respellFiles } from './case-renames.js';
import { otherSpelling } from './fold-name.js';
import { blobEntry, changesOf, encodedAs, mergeable, takenFiles, unreadLines } from './git-bytes.js';
import { GitHubError, HINT, blobSha, fromBase64, textOf } from './github-api.js';
import { checkUrl, nameFromRepo } from './github-url.js';
import { isOwn as own, GITIGNORE } from './git-ignore.js';
import { gateEntries, gateMessages, GateError, GATE_LIMITS } from './import-gate.js';
import { resolveConflict, pullConflictHint } from './git-resolve.js';
import { resolveText } from './text-merge.js';
import { mergeConflicts, pullRenames } from './git-rest-merge.js';

import { notText } from './git-messages.js';
import { restBranches } from './git-rest-branch.js';
import { restBetween, treeReader } from './git-rest-compare.js';

export const GitError = GitHubError;
// the words of a merge's messages: a pull's, Switch Branch…'s, Merge Branch…'s (#4213)
const WORDS = { pull: { did: 'pulled', again: 'Pull' }, switch: { did: 'switched', again: 'Switch Branch…' }, merge: { did: 'merged', again: 'Merge Branch…' } };
export const PROJECT_FILE = 'silinx.json';

const notRepo = name => new GitError(`the project '${name}' is not in a git repository`, 'Store Project in a GitHub Repository… puts it in one, or Open from GitHub Repository… opens a project from GitHub.', 409);
const rejected = () => new GitError('git push: rejected by GitHub (fetch first)', HINT.rejected, 409);

// a few requests at a time
async function each(items, fn, n = 8) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

// The files among `paths` edited here while GitHub's came (their hashes `now` before, `later` after, #9524): null for none,
// else the choices left (`resolve`'s, without those made for their text before). The command starts again: such a file is a
// conflict like any, never lost under GitHub's.
function editedSince(now, later, paths, resolve) {
  const edited = new Set(paths.filter(p => later[p] !== now[p]));
  return edited.size ? { resolve: resolve && Object.fromEntries(Object.entries(resolve).filter(([p]) => !edited.has(p))) } : null;
}

/** The back end: client (core/github-api.js githubClient); projects: { exists(name), files(name, unreadable) -> { path: text } (with
 *  silinx.json, as committed; unreadable(path, error): told of a file that cannot be read, left out then; none: it fails), bytes() (whether the storage keeps a file that is no UTF-8 text: a Uint8Array then in place of
 *  its text, given and taken; none: texts only), create(name, files) (a clone: untrusted, the caller's), write(name, path, text),
 *  remove(name, path), rename(name, from, to), regenerate(name, drawing) (its HDL file made from it again) }; meta: { get(name), set(name, m) }. */
export function restGit({ client, projects, meta }) {
  const { request, repo: R, pathOf } = client;
  const treeOf = treeReader({ request, R });

  const need = async name => {
    if (!await projects.exists(name)) throw new GitError(`project '${name}' not found`, null, 404);
    const m = await meta.get(name);
    if (!m) throw notRepo(name);
    return m;
  };
  // (unread: told of a file that is there and cannot be read, { path: why }, the others given; with none, it fails)
  const local = async (name, unread = null) => Object.fromEntries(Object.entries(await projects.files(name, unread && ((p, e) => { if (own(p)) unread[p] = e.message; }))).filter(([p]) => own(p)));
  const hashes = async files => Object.fromEntries(await each(Object.entries(files), async ([p, t]) => [p, await blobSha(t)]));

  // the branch's head and its tree's blobs ({ path: { sha, mode, size } }); null: an empty repository
  async function headOf(m) {
    const ref = await request('GET', `${R(m.owner, m.repo)}/git/ref/heads/${pathOf(m.branch)}`, undefined, { allow: [404, 409] });
    if (ref.status) return null;
    const commit = ref.object.sha;
    const c = await request('GET', `${R(m.owner, m.repo)}/git/commits/${commit}`);
    return { commit, ...await treeOf(m, c.tree.sha) };
  }
  // the blobs of the project's own files that pass the gate: { files: { path: text }, warnings } (or a GitError)
  async function fetchOwn(m, blobs, paths) {
    const list = paths.filter(p => own(p) && blobs[p].mode !== '120000');
    if (list.length > GATE_LIMITS.maxFiles) throw new GitError(`not opened: the repository has too many files (${list.length}, at most ${GATE_LIMITS.maxFiles})`, null, 413);
    const total = list.reduce((a, p) => a + blobs[p].size, 0);
    if (total > GATE_LIMITS.maxTotal) throw new GitError('not opened: the repository\'s files are too large to open in the browser', null, 413);
    const entries = await each(list, async p => {
      const b = await request('GET', `${R(m.owner, m.repo)}/git/blobs/${blobs[p].sha}`);
      return { path: p, data: b.encoding === 'base64' ? fromBase64(b.content) : new TextEncoder().encode(b.content || '') };
    });
    let gated;
    try { gated = gateEntries(entries); } catch (e) { throw e instanceof GateError ? new GitError(`not opened: ${e.message}`, null, 422) : e; }
    if (gated.refusals.length) throw new GitError(`not opened: ${gateMessages({ refusals: gated.refusals, warnings: [] }).join('; ')}`, null, 422);
    return { files: takenFiles(gated.files, projects.bytes?.()), warnings: gated.warnings };
  }
  // the meta after a commit or a pull: the head, and each own file's hashes (GitHub's, the project's)
  async function remember(name, m, head, mine) {
    const paths = {};
    for (const [p, l] of Object.entries(mine)) if (head.blobs[p]) paths[p] = { remote: head.blobs[p].sha, local: l };
    const next = { ...m, commit: head.commit, tree: head.tree, paths, gitignore: !!head.blobs['.gitignore'] };
    await meta.set(name, next);
    return next;
  }

  /** The project's changes since its last commit or pull: as server/git.js gitStatus (ahead: never, a commit is pushed). */
  async function status(name) {
    if (!await projects.exists(name)) throw new GitError(`project '${name}' not found`, null, 404);
    const m = await meta.get(name);
    if (!m) return { project: name, repository: false, files: [] };
    const unread = {}, files = changesOf(m, await hashes(await local(name, unread)), unread);
    return { project: name, repository: true, root: 'project', remote: `${m.owner}/${m.repo}`, branch: m.branch, upstream: `origin/${m.branch}`, ahead: 0, behind: 0, files, ...unreadLines(unread) };
  }

  /** Open from GitHub Repository: the repository's project into a new one, untrusted (projects.create) -> { project, url,
   *  repository, warnings }. replace: a project of the name removed by it once the clone is fetched and checked (#4618). */
  async function clone({ url, name = null, replace = null }) {
    const remote = checkUrl(url);
    const project = name || nameFromRepo(remote.repo);
    if (!replace && await projects.exists(project)) throw new GitError(`project '${project}' already exists`, 'Choose another name for the project.', 409);
    const info = await request('GET', R(remote.owner, remote.repo));
    const m = { owner: info.owner?.login || remote.owner, repo: info.name || remote.repo, branch: info.default_branch || 'main', url: remote.url };
    const head = await headOf(m);
    if (!head) throw new GitError('the repository is not a Silinx project: it is empty', null, 422);
    if (!head.blobs[PROJECT_FILE]) {
      const inside = [...new Set(Object.keys(head.blobs).filter(p => /^[^./][^/]*\/silinx\.json$/.test(p)).map(p => p.split('/')[0]))].sort();
      throw inside.length
        ? new GitError(`the repository holds several Silinx projects (${inside.join(', ')}), not one`, 'Open it with git as the workspace, in the server editions of Silinx.', 422, { projects: inside })
        : new GitError('the repository is not a Silinx project: it has no silinx.json', null, 422);
    }
    const { files, warnings } = await fetchOwn(m, head.blobs, Object.keys(head.blobs));
    try { JSON.parse(files[PROJECT_FILE]); } catch { throw new GitError('not opened: its silinx.json is not valid JSON', null, 422); }
    if (await projects.exists(project)) {
      if (!replace) throw new GitError(`project '${project}' already exists`, 'Choose another name for the project.', 409);
      await replace();
    }
    await projects.create(project, files);
    await remember(project, m, head, await hashes(await local(project)));
    return { project, url: remote.url, repository: `${m.owner}/${m.repo}`, warnings };
  }

  /** Store Project in a GitHub Repository: the project's GitHub repository (remote: required here, there is no repository without
   *  GitHub's), which must be empty: its first commit is the project's. */
  async function init(name, { remote = null } = {}) {
    if (!await projects.exists(name)) throw new GitError(`project '${name}' not found`, null, 404);
    if (!remote) throw new GitError('the browser edition keeps a project\'s repository on GitHub: give its address', 'Make an empty repository on GitHub (github.com/new), then give its address here.', 400);
    const r = checkUrl(remote);
    const info = await request('GET', R(r.owner, r.repo));
    const m = { owner: info.owner?.login || r.owner, repo: info.name || r.repo, branch: info.default_branch || 'main', url: r.url, commit: null, tree: null, paths: {}, gitignore: false };
    if (await headOf(m)) throw new GitError('the GitHub repository already has commits', 'Open it with Open from GitHub Repository… instead, or give an empty repository.', 409);
    await meta.set(name, m);
    return { project: name, created: true, remote: r.url, gitignore: false };
  }

  /** Commit the project's changes and push them, in one step: { commit, branch, files, gitignore, pushed, remote }. */
  // (parents: a merge commit's, #4213: the project's last commit and the branch merged in; with no change, the same tree)
  async function commit(name, message, { parents = null } = {}) {
    const msg = String(message ?? '').trim();
    if (!msg) throw new GitError('a commit needs a message', 'Say in a few words what changed.');
    if (msg.length > 10_000) throw new GitError('the commit message is too long (at most 10000 characters)');
    let m = await need(name);
    const unread = {}, mine = await local(name, unread), now = await hashes(mine), files = changesOf(m, now, unread), said = unreadLines(unread);
    if (!files.length && !parents) throw new GitError('nothing to commit: the project has no change since the last commit', said.warnings?.join('\n') ?? null, 409);
    const gitignore = !m.gitignore;
    let parent = m.commit, base = m.tree;
    if (!parent) {
      // an empty repository: the Git Data API needs a first commit, made by the Contents API (the .gitignore)
      const put = await request('PUT', `${R(m.owner, m.repo)}/contents/.gitignore`, { message: msg, content: btoa(GITIGNORE), branch: m.branch }, { allow: [409, 422] });
      if (put.status) throw rejected();
      parent = put.commit.sha; base = put.commit.tree.sha;
    }
    const blobOf = data => blobEntry(data, body => request('POST', `${R(m.owner, m.repo)}/git/blobs`, body));
    const tree = await each(files, async f => ({ path: f.path, mode: '100644', type: 'blob', ...(f.state === 'deleted' ? { sha: null } : await blobOf(mine[f.path])) }));
    if (gitignore && m.commit) tree.push({ path: '.gitignore', mode: '100644', type: 'blob', content: GITIGNORE });
    const t = tree.length ? await request('POST', `${R(m.owner, m.repo)}/git/trees`, { base_tree: base, tree }) : { sha: base };
    const c = await request('POST', `${R(m.owner, m.repo)}/git/commits`, { message: msg, tree: t.sha, parents: parents || [parent] });
    const moved = await request('PATCH', `${R(m.owner, m.repo)}/git/refs/heads/${pathOf(m.branch)}`, { sha: c.sha, force: false }, { allow: [409, 422] });
    if (moved.status) throw rejected();
    // (what was committed is the base now; a file changed while committing stays a change)
    const paths = { ...m.paths };
    for (const f of files) {
      if (f.state === 'deleted') delete paths[f.path];
      else paths[f.path] = { remote: now[f.path], local: now[f.path] };
    }
    m = { ...m, commit: c.sha, tree: t.sha, paths, gitignore: true };
    await meta.set(name, m);
    return { project: name, commit: c.sha, branch: m.branch, files, gitignore, pushed: true, remote: `${m.owner}/${m.repo}`, ...said };
  }

  /** Push: a commit is pushed when it is made, so nothing is left to push. */
  async function push(name) {
    const m = await need(name);
    if (!m.commit) throw new GitError('nothing to push: the repository has no commit yet', 'Commit first.', 409);
    return { project: name, branch: m.branch, remote: `${m.owner}/${m.repo}`, pushed: false };
  }

  // a blob's text (a version in a merge); path: its file's, whose text a storage of bytes takes in another encoding too
  const blobText = async (m, sha, path = null) => {
    if (!sha) return null;
    const b = await request('GET', `${R(m.owner, m.repo)}/git/blobs/${sha}`);
    const data = b.encoding === 'base64' ? fromBase64(b.content) : new TextEncoder().encode(b.content || '');
    return path !== null && projects.bytes?.() ? mergeable(path, data) : textOf(data);
  };
  /** Pull GitHub's commits into the project (a merge of its files): { branch, upToDate, files, resolved, merged,
   *  renamed, moved (the registers given another address, #10555) }; a conflict left (a drawing's objects, a text file's hunks, a file removed on one side and changed on the
   *  other) pulls nothing and is a GitError with its files, the drawings' and the text files' conflicts still to choose
   *  (`drawings`, `texts`) and whether they can be (`resolvable`). resolve: { path: { id: 'mine' | 'theirs' } } for a
   *  drawing, { path: { hunk: 'mine' | 'theirs' | 'both' | { text } } } for a text file. */
  async function pull(name, { resolve = null } = {}) {
    const m = await need(name);
    const head = await headOf(m);
    if (!head) throw new GitError('git pull: the GitHub repository has nothing on this branch yet', 'The GitHub repository has nothing on this branch yet: Push first.', 409);
    if (head.commit === m.commit) return { project: name, branch: m.branch, upToDate: true, files: [] };
    return pullFrom(name, m, head, resolve);
  }
  // another commit's files merged into the project's, from m (its base: the commit, the files' hashes) to head: a pull's,
  // Switch Branch…'s and Merge Branch…'s (#4213, core/git-rest-branch.js: op, their messages' words); the meta then at
  // head, on m's branch
  async function pullFrom(name, m, head, resolve, op = 'pull') {
    const w = WORDS[op];
    await projects.keepDeviceParts?.(name);   // (#11362)
    const held = await local(name), now = await hashes(held);
    const mine = Object.fromEntries(Object.entries(held).map(([p, d]) => [p, mergeable(p, d)]));   // (as a merge reads them)
    const theirs = Object.keys(head.blobs).filter(p => own(p) && head.blobs[p].mode !== '120000');
    let take = [], drop = [], conflicts = [];
    for (const p of new Set([...theirs, ...Object.keys(m.paths)])) {
      const base = m.paths[p], remote = head.blobs[p]?.sha ?? null;
      if (remote === (base?.remote ?? null)) continue;   // (unchanged on GitHub)
      const here = now[p] ?? null;
      const changedHere = here !== (base?.local ?? null);
      if (here === remote) continue;   // (the same change on both sides: the base moves only)
      if (changedHere) conflicts.push(p);
      else if (remote) take.push(p); else drop.push(p);
    }
    // (a file of the project's own that GitHub's new one would be written over: the same name in another case, #9290)
    for (const p of take) { const twin = otherSpelling(p, Object.keys(mine)); if (twin && !drop.includes(twin) && !conflicts.includes(twin)) conflicts.push(twin); }
    conflicts.sort();
    // (a file renamed on one side, changed on the other: the conflict is the renamed file's; GitHub's renamed file
    // is no longer taken as it is, and the old one GitHub removed goes)
    const renamed = conflicts.length ? await pullRenames({ paths: m.paths, blobs: head.blobs, mine, conflicts, take, base: p => blobText(m, m.paths[p]?.remote, p), theirs: p => blobText(m, head.blobs[p]?.sha, p) }) : [];
    if (renamed.length) {
      const from = new Set(renamed.map(r => r.from)), to = new Set(renamed.filter(r => r.side === 'theirs').map(r => r.path));
      conflicts = conflicts.filter(p => !from.has(p));
      take = take.filter(p => !to.has(p));
      drop = [...drop, ...renamed.filter(r => r.side === 'theirs').map(r => r.from)];
    }
    let merge = { drawings: [], texts: [], generated: [] };
    if (conflicts.length || renamed.length) {
      merge = await mergeConflicts({ blobText: (sha, p) => blobText(m, sha, p), each }, m, head, mine, conflicts, resolve, renamed);
      if (merge.pending.length || merge.waiting.length || merge.left.length) {
        const c = pullConflictHint({ drawings: merge.pending, texts: merge.waiting, others: merge.left }, { op });
        throw new GitError(`git ${op}: a conflict in ${[...conflicts, ...renamed.map(r => r.path)].sort().join(', ')}: nothing was ${w.did}, the project's files are as they were`,
          c.hint, 409, { files: [...conflicts, ...renamed.map(r => r.path)].sort(), drawings: merge.pending, texts: merge.waiting, resolvable: c.resolvable });
      }
      for (const d of merge.drawings) {
        try { d.out = await resolveConflict(d.path, d.v.base, d.v.mine, d.v.theirs, resolve?.[d.path] || {}); }
        catch (e) { throw new GitError(`git ${op}: ${e.message}: nothing was ${w.did}`, `Choose the other side for an object, then ${w.again} again.`, e.status || 422, { files: conflicts }); }
      }
    }
    const { files } = await fetchOwn(m, head.blobs, take);
    const late = editedSince(now, await hashes(await local(name)), [...take, ...drop, ...conflicts, ...renamed.flatMap(r => [r.from, r.path])], resolve);
    if (late) return pullFrom(name, m, head, late.resolve, op);   // (edited here while they came, #9524)
    // (a file GitHub's commits renamed only in case: renamed, its new text then written, #9290)
    const plan = await respellFiles(projects, name, { paths: Object.keys(mine), write: Object.fromEntries(take.filter(p => files[p] !== undefined).map(p => [p, files[p]])), remove: drop.filter(p => mine[p] !== undefined) });
    for (const [p, t] of Object.entries(plan.write)) await projects.write(name, p, t);
    for (const p of plan.remove) await projects.remove(name, p);
    for (const d of merge.drawings) await projects.write(name, d.path, d.out.text);
    // (in the encoding the file has here, as an edit of it is saved)
    const warnings = [];
    for (const t of merge.texts) await projects.write(name, t.path, encodedAs(t.path, resolveText(t.m, resolve?.[t.path] || {}), held[t.side === 'theirs' ? t.from : t.path], warnings));
    for (const d of merge.drawings) await projects.regenerate?.(name, d.path);
    // (what GitHub has of the merged files, as the project would hold it: the base of their change, which a commit
    // pushes; a file renamed here has none: it is a new file still)
    const theirsLocal = {}, hashOf = (p, t) => (projects.bytes?.() && p !== PROJECT_FILE ? head.blobs[p].sha : blobSha(t));   // (a storage of bytes holds GitHub's own)
    for (const p of [...merge.drawings.map(d => d.path), ...merge.texts.filter(t => t.side !== 'mine').map(t => t.path), ...merge.generated]) {
      const t = merge.drawings.find(d => d.path === p)?.v.theirs ?? merge.texts.find(x => x.path === p)?.v.theirs ?? await blobText(m, head.blobs[p]?.sha, p);
      if (t !== null) theirsLocal[p] = await hashOf(p, t);
    }
    // (a file renamed here: GitHub's version its base, so that a commit removes it there)
    for (const r of renamed) if (r.side === 'mine') theirsLocal[r.from] = await hashOf(r.from, r.v.theirs);
    // the new base: a file taken from GitHub (or the same on both sides) at GitHub's; one changed here only keeps its
    // base, so that it stays a change (a file GitHub's version of which is no text of the project's: left out, as at
    // the clone)
    const after = await hashes(await local(name));
    const paths = {};
    for (const [p, base] of Object.entries(m.paths)) if (head.blobs[p]?.sha === base.remote) paths[p] = base;
    for (const p of theirs) if (!paths[p] && after[p] !== undefined && (take.includes(p) || now[p] === head.blobs[p].sha)) paths[p] = { remote: head.blobs[p].sha, local: after[p] };
    for (const [p, l] of Object.entries(theirsLocal)) paths[p] = { remote: head.blobs[p].sha, local: l };
    await meta.set(name, { ...m, commit: head.commit, tree: head.tree, paths, gitignore: !!head.blobs['.gitignore'] });
    const moved = merge.drawings.flatMap(d => d.out.moved.map(x => ({ path: d.path, ...x })));
    const resolved = merge.drawings.map(d => d.path), merged = merge.texts.map(t => t.path);
    return {
      project: name, branch: m.branch, upToDate: false, files: [...new Set([...take.filter(p => files[p] !== undefined), ...drop, ...resolved, ...merged, ...merge.generated])].sort(),
      ...(resolved.length ? { resolved } : {}), ...(merged.length ? { merged } : {}), ...(renamed.length ? { renamed: renamed.map(r => ({ from: r.from, to: r.path, side: r.side })) } : {}), ...(moved.length ? { moved } : {}), ...(warnings.length ? { warnings } : {}),
    };
  }

  /** The project's commits, the newest first: [{ commit, parent (its first one, null: none), author, date, message, files }]
   *  (the subject: the first line). */
  async function log(name, { limit = 100 } = {}) {
    const m = await need(name);
    if (!m.commit) return [];
    const n = Math.max(1, Math.min(1000, Math.floor(Number(limit) || 100)));
    const list = [];
    for (let page = 1; list.length < n; page++) {
      const got = await request('GET', `${R(m.owner, m.repo)}/commits?sha=${encodeURIComponent(m.branch)}&per_page=${Math.min(100, n)}&page=${page}`, undefined, { allow: [409] });
      if (!Array.isArray(got) || !got.length) break;
      list.push(...got);
      if (got.length < Math.min(100, n)) break;
    }
    const STATE = { added: 'new', removed: 'deleted', renamed: 'new', copied: 'new' };
    return each(list.slice(0, n), async c => {
      const d = await request('GET', `${R(m.owner, m.repo)}/commits/${c.sha}`);
      return {
        commit: c.sha, parent: c.parents?.[0]?.sha || null, author: c.commit?.author?.name || c.author?.login || '', date: c.commit?.author?.date || '', message: String(c.commit?.message || '').split('\n')[0],
        files: (d.files || []).filter(f => own(f.filename)).map(f => ({ path: f.filename, state: STATE[f.status] || 'modified' })),
      };
    });
  }

  /** A file of the project as it was in a commit (read only): its text. */
  async function show(name, commitSha, rel) {
    if (!/^[0-9a-f]{7,64}$/i.test(String(commitSha ?? ''))) throw new GitError(`not a commit: ${String(commitSha ?? '')}`, 'Give a commit\'s hash, as the history lists it.');
    const key = String(rel ?? '').replace(/^\.\/+/, '');
    if (!key || key.split('/').some(s => !s || s.startsWith('.'))) throw new GitError(`'${rel}': not a file of the project`);
    const m = await need(name);
    const c = await request('GET', `${R(m.owner, m.repo)}/contents/${pathOf(key)}?ref=${encodeURIComponent(commitSha)}`, undefined, { allow: [404, 422] });
    if (c.status || c.type !== 'file') throw new GitError(`no file '${key}' in the commit ${String(commitSha).slice(0, 7)}`, null, 404);
    const text = textOf(fromBase64(c.content));
    if (text === null || text.includes('\0')) throw new GitError(notText(key, commitSha), null, 415);
    return { project: name, commit: commitSha, path: key, text };
  }

  /** The checks GitHub ran on the project's last pushed commit (#3194: a Classroom assignment's visible tests):
   *  { project, remote, ...commitChecks }. */
  async function checks(name) {
    const m = await need(name);
    if (!m.commit) throw new GitError('nothing pushed to GitHub yet: the project has no commit there', 'Commit and Push first: GitHub then runs the repository\'s workflows on the commit.', 409);
    return { project: name, remote: `${m.owner}/${m.repo}`, ...await (await import('./github-pulls.js')).pullChecks(client, { owner: m.owner, repo: m.repo, branch: m.branch, ref: m.commit }) };
  }

  /** The project's repository on GitHub, 'owner/repo', or null: not in one (#3995: where a short link is made). */
  async function remote(name) {
    const m = await meta.get(name);
    return m ? `${m.owner}/${m.repo}` : null;
  }

  // the branches (#4213): listed, made, switched, merged (core/git-rest-branch.js)
  const branches = restBranches({ request, R, pathOf, need, headOf, status, pullFrom, commit, meta, own });
  const between = restBetween({ request, R, need, treeOf, blobText });   // (#9240)
  return { status, clone, init, commit, push, pull, log, show, between, checks, remote, ...branches };
}

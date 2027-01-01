// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The mark of a Pull, a Merge Branch… or a Switch Branch… whose files have not passed the import gate yet: made before git
// writes them, removed once the gate and the trust marks are done (server/git.js gatePulled, broughtUntrusted). A server
// stopped in between leaves it: the repository's projects are untrusted while it is there (server/projects.js), and the next opening of one
// runs the gate over what the command brought, and marks untrusted what the gate would have refused.
//   A command that may be under way still (another computer's, on a shared folder; one an hour old) is not known to have
// ended: untrusted meanwhile, its mark left to it, never settled by an opening here.
//   A command under way, in this process or another, is no stop: nothing changes for it. The user who trusts a project whose
//   mark is still there (one that cannot be removed) trusts it with that mark: kept in the configuration folder, for that
//   project and that very mark only.
//   silinx-gate.json in the repository's own folder (.git, or the one a git worktree's .git file names): { version: 1, op, before (the commit it was on, null: none), had (its projects
//   then), status (git status's text, hashed), pid, host, time }
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import * as P from './projects.js';
import { configRecords, recordsByProject } from './config-records.js';
import { folderKey } from './trust-store.js';
import { gateStopped, gateUnsure, gateNote } from '../core/gate-mark.js';

const NAME = 'silinx-gate.json';
const running = new Set();   // (the repositories this process has a command under way in: their marks' files)
const real = d => { try { return fs.realpathSync.native(d); } catch { return path.resolve(d); } };
const there = f => fsp.lstat(f).then(() => true, () => false);
const hash = text => crypto.createHash('sha256').update(text).digest('hex');

// the git folder of the folder `top`: its .git, or the one its .git file names (a git worktree's); null: none
async function gitFolder(top) {
  const at = path.join(top, '.git'), st = await fsp.lstat(at).catch(() => null);
  if (st?.isDirectory()) return real(at);
  const m = st?.isFile() ? /^gitdir: (.+?)\r?\n?$/.exec(await fsp.readFile(at, 'utf8').catch(() => '')) : null;
  return m ? real(path.resolve(top, m[1])) : null;
}
const markOf = async top => { const d = await gitFolder(top); return d && path.join(d, NAME); };

// the marks the user trusted a project with: { its folder's key: the mark's text, hashed }
const accepted = configRecords('gate-trusted.json', recordsByProject);
const isAccepted = (dir, text) => accepted.read().projects[folderKey(dir)] === hash(text);

/** Whether the project's folder `dir` is in a repository whose last command was stopped before its files passed the gate:
 *  untrusted meanwhile. */
export const gatePending = async dir => await pendingIn(dir, dir) || pendingIn(path.dirname(dir), dir);
// (the repository of the folder `top`, the project's own or the workspace's)
async function pendingIn(top, dir) {
  const f = await markOf(top);
  if (!f || running.has(f) || !await there(f)) return false;
  const text = await fsp.readFile(f, 'utf8').catch(e => (e.code === 'ENOENT' ? null : ''));
  return !(text === null || underWay(parsed(text)) || isAccepted(dir, text));   // (null: removed meanwhile)
}

/** The user trusts the project of the folder `dir` (Trust Project): with the mark still there too, removed when no other
 *  project is in its repository and its command has ended. */
export async function acceptGate(dir) {
  for (const top of [dir, path.dirname(dir)]) {
    const f = await markOf(top), text = f && await fsp.readFile(f, 'utf8').catch(e => (e.code === 'ENOENT' ? null : ''));
    if (text == null || running.has(f) || underWay(parsed(text))) continue;
    if (top === dir && stateOf(parsed(text)) === 'ended' && await fsp.rm(f, { force: true }).then(() => true, () => false)) continue;
    await accepted.change(s => { s.projects[folderKey(dir)] = hash(text); });
  }
}

/** Before Rename Project… of the project `name`: the gate reads what came by the folders' names then, so a mark a stop left is settled
 *  first (-> the lines the console says); one that stays in the workspace's repository (another computer's, or one that fails)
 *  leaves the project its own mark, which goes with its name. In its own repository the mark goes with the folder. */
export async function gateBeforeRename(name) {
  const lines = await settleGate(name).catch(() => []), ws = path.dirname(P.projectDir(name));
  if (await pendingIn(ws, P.projectDir(name))) await P.keepTrustInRepo(name, 'workspace', { fromOutside: true });
  return lines;
}
/** Whether the user trusted the project of this folder's key with a mark still there. */
export const hasAccepted = key => key in accepted.read().projects;
/** That trust goes with the project's folder, renamed: from its old folder's key to its new one's (or back). */
export const moveAccepted = (fromKey, toKey) => accepted.change(({ projects: p }) => { if (fromKey in p) { const was = p[fromKey]; delete p[fromKey]; p[toKey] = was; } });
/** …and is gone with a project deleted. */
export const forgetAccepted = key => accepted.change(({ projects: p }) => { delete p[key]; });

const git = async (repo, args) => (await import('./git.js')).git(args, { cwd: repo.top });
const statusOf = async repo => {
  const r = await git(repo, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
  if (r.code) throw new Error('git status failed');
  return r.stdout;
};
const headOf = async repo => { const r = await git(repo, ['rev-parse', '--verify', '--quiet', 'HEAD']); return r.code ? null : r.stdout.trim(); };
const merging = async repo => there(path.join(await gitFolder(repo.top), 'MERGE_HEAD'));
// (the files as they were when the mark was made: nothing came)
const untouched = async (repo, m) => await headOf(repo) === m.before && !await merging(repo) && hash(await statusOf(repo)) === m.status;

// a mark's text read: {} for one damaged
function parsed(text) {
  let m;
  try { m = JSON.parse(text); } catch { return {}; }
  const ok = m?.version === 1 && ['pull', 'merge', 'switch'].includes(m.op) && (m.before === null || /^[0-9a-f]{40,64}$/.test(m.before))
    && Array.isArray(m.had) && m.had.every(x => typeof x === 'string') && typeof m.status === 'string';
  return ok ? m : {};
}
const readMark = async f => { try { return parsed(await fsp.readFile(f, 'utf8')); } catch (e) { return e.code === 'ENOENT' ? null : {}; } };
// the command of a mark: 'running' in another process, 'ended', or 'unsure': another computer's, whose processes are not
// seen here, or one of an hour ago whose process's number is still used (git's longest one takes minutes)
function stateOf(m) {
  if (!m || m.version !== 1) return 'ended';
  if (m.host !== os.hostname() || !Number.isInteger(m.pid)) return 'unsure';
  if (m.pid === process.pid) return 'ended';
  try { process.kill(m.pid, 0); } catch (e) { if (e.code !== 'EPERM') return 'ended'; }
  return Date.now() - m.time < 60 * 60 * 1000 ? 'running' : 'unsure';
}
const underWay = m => stateOf(m) === 'running';
// (the mark `text` only: never one another computer has made since)
const removeMark = async (f, text) => { if (await fsp.readFile(f, 'utf8').catch(() => null) === text) await fsp.rm(f, { force: true }); };

/** Before a command that writes files in the repository of the project `name`, and before its projects' trust is looked at
 *  (server/git.js keepTrust): a mark a stop left settled first; refused while another command is under way. */
export async function gateReady(name, repo) {
  const f = await markOf(repo.top);
  if (!f) return;
  const m = await readMark(f);
  if (running.has(f) || underWay(m)) throw new (await import('./git.js')).GitError('another git command of Silinx is under way in this repository', 'Try again once it is done.', 409);
  if (!m) return;
  // (the user who trusted this project with that mark there says it has ended: what it brought to the others is not known)
  const unsure = stateOf(m) === 'unsure', text = unsure && await fsp.readFile(f, 'utf8').catch(() => '');
  if (unsure && !isAccepted(P.projectDir(name), text)) throw new (await import('./git.js')).GitError('a git command of Silinx that another computer began may be under way in this repository', 'Try again once it is done; if it was stopped, Trust Project first.', 409);
  await settleGate(name, repo, { ended: true });
}

/** fn() run, a git command `op` that brings files into the repository `repo`, its gate and its trust marks (`had`: the
 *  projects before) with it, the mark there meanwhile: refused when it cannot be written. It stays when fn fails and
 *  what came is not all undone. */
export async function gateMarked(repo, op, had, fn) {
  const { GitError } = await import('./git.js'), file = await markOf(repo.top);
  const refused = why => new GitError(`git ${op}: the mark of a command under way could not be written in the repository's git folder (${why}): nothing was done`, 'Check that Silinx may write in it.', 500);
  // (the folder git itself uses)
  const r = await git(repo, ['rev-parse', '--absolute-git-dir']);
  if (!file || r.code || real(r.stdout.trim()) !== path.dirname(file)) throw refused('not found');
  if (running.has(file)) throw new GitError('another git command of Silinx is under way in this repository', 'Try again once it is done.', 409);
  running.add(file);
  try {
    const m = { version: 1, op, before: await headOf(repo), had: [...had], status: hash(await statusOf(repo)), pid: process.pid, host: os.hostname(), time: Date.now() };
    const text = `${JSON.stringify(m)}\n`;
    try { await P.writeAtomic(file, text); } catch (e) { throw refused(e.code || e.message); }
    let out;
    try { out = await fn(); } catch (e) {
      if (await untouched(repo, m).catch(() => false)) await removeMark(file, text);
      throw e;
    }
    await removeMark(file, text);
    return out;
  } finally { running.delete(file); }
}

// the projects of the repository that a command changed: those with a file of its commits, or one not committed
async function touched(repo, name, m) {
  if (repo.root !== 'workspace') return [name];
  const all = (await P.listProjects()).map(p => p.name);
  if (m.before === undefined || stateOf(m) === 'unsure') return all;
  const head = await headOf(repo), files = (await statusOf(repo)).split('\0').map(l => l.replace(/^.. /, ''));
  if (head && head !== m.before) {
    const r = await git(repo, m.before ? ['diff', '-z', '--name-only', m.before, head] : ['ls-files', '-z']);
    if (r.code) return all;
    files.push(...r.stdout.split('\0'));
  }
  const at = new Set(files.map(f => f.split('/')[0].toLowerCase()));
  return all.filter(n => at.has(n.toLowerCase()));
}

/** What a command that a stop left halfway in the repository of the project `name` brought, through the gate: what the gate
 *  leaves out taken out of the folder; when it refuses a file, or what came cannot be told (a merge half made, the files half
 *  written), the projects it changed are untrusted, no commit and no file of theirs undone (the user's own may be among
 *  them). One not known to have ended is left as it is, unless the user says it has (`ended`): the projects the user did
 *  not trust with it are then untrusted. -> the lines the console says. The mark goes last: a failure on the way leaves the projects untrusted. */
export async function settleGate(name, repo = null, { ended = false } = {}) {
  if (!repo) {
    await P.settleRenames().catch(() => {});   // (one a stop left halfway: the project has its folder first)
    if (!await gatePending(P.projectDir(name))) return [];
  }
  const G = await import('./git.js');
  repo ??= await G.needRepo(name);
  const file = await markOf(repo.top), text = await fsp.readFile(file, 'utf8').catch(e => { if (e.code === 'ENOENT') return null; throw e; });
  const m = text === null ? null : parsed(text);
  if (!m || running.has(file) || underWay(m)) return [];
  const unsure = stateOf(m) === 'unsure';
  if (unsure && !ended) return isAccepted(P.projectDir(name), text) ? [] : [gateUnsure(name, m.op)];
  running.add(file);
  try {
    let why = null, warnings = [];
    if (unsure) why = 'another computer began it';
    else if (m.before === undefined) why = 'its mark cannot be read';
    else if (await merging(repo)) why = 'its merge is not finished';
    else if (await headOf(repo) === m.before) { if (!await untouched(repo, m)) why = 'the project\'s files are not those of before it'; } else {
      let refused = false;
      try { ({ warnings } = await G.gatePulled(repo, m.before, await headOf(repo), [], {}, { op: m.op, undo: () => { refused = true; } })); } catch (e) {
        if (!refused) throw e;
        why = e.message.replace(/^git \w+: /, '').replace(/: nothing was \w+, the project's files are as they were$/, '');
      }
    }
    await G.broughtUntrusted(repo, new Set(m.had ?? (await P.listProjects()).map(p => p.name.toLowerCase())));
    const names = (why ? await touched(repo, name, m) : []).filter(n => !isAccepted(P.projectDir(n), text));
    // (one whose own mark cannot be written: this one stays for it)
    let kept = true;
    for (const n of names) await P.keepTrustInRepo(n, repo.root, { fromOutside: true }).catch(() => { kept = false; });
    if (kept) await removeMark(file, text);
    return [...names.map(n => gateStopped(n, m.op ?? 'pull', why)), ...warnings.map(gateNote)];
  } finally { running.delete(file); }
}

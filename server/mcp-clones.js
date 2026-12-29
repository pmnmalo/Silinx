// The projects the MCP server cloned (#6982): an assistant's git_clone takes any GitHub repository, so git_push sends such
// a project only to a repository of the user's mcp.remotes (mcp-git.js). Which projects they are is kept in Silinx's
// configuration folder, out of the workspace (the MCP's file tools cannot change it, and the trust marks it outlives are
// the repository's), one file per workspace: { project: its repository, owner/repo }. A clone the interface makes takes a
// project's record away; a rename gives it to the new name first (server/projects.js), a delete forgets it (server/git-clone.js,
// project-delete.js). A file that is there and cannot be read is said, never taken for no record.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { nativeRealOf } from './paths.js';
import { replaceFlushed } from './flushed.js';
import { configDir } from './toolchain.js';
import { defaultWorkspace } from './workspace-folder.js';

// (the workspace's file: one per workspace, by its real folder, #9057; an earlier file, by the name given, is read too
// and moved at the next change)
const fileOf = folder => path.join(configDir(), 'mcp-clones', `${crypto.createHash('sha256').update(folder).digest('hex').slice(0, 16)}.json`);
const real = p => nativeRealOf(path.resolve(p));
const here = () => real(P.workspaceDir());
const filesOf = folder => [...new Set([folder, ...[P.workspaceDir(), defaultWorkspace()].map(w => path.resolve(w)).filter(w => real(w) === folder)])].map(fileOf);
const key = name => String(name).toLowerCase();   // (a project's name in any case is the same folder on some systems)
// (no file: {}; one that is there and cannot be read, or holds no records: its error, with the file's name in the
// configuration folder)
async function readFile(f) {
  const bad = code => Object.assign(new Error(`${path.basename(path.dirname(f))}/${path.basename(f)} in Silinx's configuration folder cannot be read (${code})`), { code, unread: true });
  let text;
  try { text = await fs.readFile(f, 'utf8'); } catch (e) {
    if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') throw bad(e.code || e.message);
    // (something else in its folder's place: Windows says ENOENT)
    if (await fs.stat(path.dirname(f)).then(d => !d.isDirectory(), x => { if (x.code !== 'ENOENT') throw bad(x.code || x.message); return false; })) throw bad('EEXIST');
    return {};
  }
  let m = null;
  try { m = JSON.parse(text); } catch { /* damaged: said below */ }
  if (!m || typeof m !== 'object' || Array.isArray(m) || Object.values(m).some(r => typeof r !== 'string')) throw bad('damaged');
  return m;
}
const read = async folder => Object.assign({}, ...(await Promise.all(filesOf(folder).map(readFile))).reverse());
let queue = Promise.resolve();
// (one change at a time, written whole then renamed; a change that fails rejects when `failing`, the next ones run still)
const change = (fn, { failing = false } = {}) => {
  const run = queue.then(async () => {
    const folder = here(), m = await read(folder);
    if (fn(m) === false) return;
    const [f, ...before] = filesOf(folder);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await replaceFlushed(f, JSON.stringify(m));   // (a power cut leaves the file of before or this one, never an empty one)
    for (const b of before) await fs.rm(b, { force: true });
  });
  queue = run.catch(() => {});
  return failing ? run : queue;
};

/** The project `name` was cloned by the MCP server from `repository` (owner/repo); rejects when it cannot be recorded
 *  (#8714: a clone with no record would be pushed anywhere, its caller removes it). */
export const recordMcpClone = (name, repository) => change(m => { m[key(name)] = String(repository); }, { failing: true });
/** The repository the MCP server cloned the project `name` from, or null (not one the MCP cloned). The folders
 *  that hold the project are looked up too (#9057). Rejects when the records cannot be read. */
export async function mcpCloneOf(name) {
  await queue;
  const at = [path.join(here(), name)];
  for (let d = real(P.projectDir(name)); d !== path.dirname(d); d = path.dirname(d)) at.push(d);
  for (const d of at) {
    const r = (await read(path.dirname(d)))[key(path.basename(d))];
    if (typeof r === 'string') return r;
  }
  return null;
}
/** A project about to be renamed: its record given to the new name too, the old one's kept until the rename is done
 *  (forgetMcpClone), so that a stop or a failure on the way never leaves the clone without one. Rejects when it cannot be
 *  written -> undo(), the new name's as it was; null: nothing to give. */
export async function copyMcpClone(from, to) {
  let was, repository = null;
  if (key(from) === key(to)) return null;
  await change(m => {
    if (!Object.hasOwn(m, key(from))) return false;
    was = m[key(to)];
    repository = m[key(from)];
    if (was === repository) return false;
    m[key(to)] = repository;
    return true;
  }, { failing: true });
  if (repository === null) return null;
  // (one that cannot be undone stays: a limit on a name that no project has, never one lost)
  return () => change(m => { if (was === undefined) delete m[key(to)]; else m[key(to)] = was; });
}
/** A project deleted, or cloned again by the interface: its record forgotten. */
export const forgetMcpClone = name => change(m => (Object.hasOwn(m, key(name)) ? delete m[key(name)] : false));

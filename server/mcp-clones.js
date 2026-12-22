// The projects the MCP server cloned (#6982): an assistant's git_clone takes any GitHub repository, so git_push sends such
// a project only to a repository of the user's mcp.remotes (mcp-git.js). Which projects they are is kept in Silinx's
// configuration folder, out of the workspace (the MCP's file tools cannot change it, and the trust marks it outlives are
// the repository's), one file per workspace: { project: its repository, owner/repo }. A clone the interface makes takes a
// project's record away; a rename moves it, a delete forgets it (server/git-clone.js, project-rename.js, project-delete.js).
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { nativeRealOf } from './paths.js';
import { configDir } from './toolchain.js';
import { defaultWorkspace } from './workspace-folder.js';

// (the workspace's file: one per workspace, by its real folder, #9057; an earlier file, by the name given, is read too
// and moved at the next change)
const fileOf = folder => path.join(configDir(), 'mcp-clones', `${crypto.createHash('sha256').update(folder).digest('hex').slice(0, 16)}.json`);
const real = p => nativeRealOf(path.resolve(p));
const here = () => real(P.workspaceDir());
const filesOf = folder => [...new Set([folder, ...[P.workspaceDir(), defaultWorkspace()].map(w => path.resolve(w)).filter(w => real(w) === folder)])].map(fileOf);
const key = name => String(name).toLowerCase();   // (a project's name in any case is the same folder on some systems)
async function readFile(f) {
  try { const m = JSON.parse(await fs.readFile(f, 'utf8')); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; } catch { return {}; }
}
const read = async folder => Object.assign({}, ...(await Promise.all(filesOf(folder).map(readFile))).reverse());
let queue = Promise.resolve();
// (one change at a time, written whole then renamed; a change that fails rejects when `failing`, the next ones run still)
const change = (fn, { failing = false } = {}) => {
  const run = queue.then(async () => {
    const folder = here(), m = await read(folder);
    if (fn(m) === false) return;
    const [f, ...before] = filesOf(folder), tmp = `${f}.${process.pid}.tmp`;
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(tmp, JSON.stringify(m));
    await fs.rename(tmp, f);
    for (const b of before) await fs.rm(b, { force: true });
  });
  queue = run.catch(() => {});
  return failing ? run : queue;
};

/** The project `name` was cloned by the MCP server from `repository` (owner/repo); rejects when it cannot be recorded
 *  (#8714: a clone with no record would be pushed anywhere, its caller removes it). */
export const recordMcpClone = (name, repository) => change(m => { m[key(name)] = String(repository); }, { failing: true });
/** The repository the MCP server cloned the project `name` from, or null (not one the MCP cloned). The folders
 *  that hold the project are looked up too (#9057). */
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
/** A project renamed: its record follows it. */
export const moveMcpClone = (from, to) => change(m => {
  if (!Object.hasOwn(m, key(from))) return false;
  const r = m[key(from)];
  delete m[key(from)];
  m[key(to)] = r;
  return true;
});
/** A project deleted, or cloned again by the interface: its record forgotten. */
export const forgetMcpClone = name => change(m => (Object.hasOwn(m, key(name)) ? delete m[key(name)] : false));

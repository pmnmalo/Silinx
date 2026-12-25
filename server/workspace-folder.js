// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The application's workspace folder changed (#8876): the Start page's Change Folder… (PUT /api/workspace, the folder
// picked in a folder browser of the server's disk, GET /api/workspace/folders) and the MCP's workspace_folder, through
// the same checks and messages. The folder is kept in config.json's workspace (across restarts); SILINX_WORKSPACE, when
// set, wins over it (a launcher's, a test's, a classroom's folder: then the folder is not changed from the page). The
// folder chosen: an existing folder, the user's own and writable, kept as its real path (every link followed, so a
// link changed later moves nothing), never a system folder, the home folder itself, Silinx's configuration folder or a
// project's folder.
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { configDir, ownInTests, saveConfig, workspaceSetting } from './toolchain.js';

/** The default workspace folder (no SILINX_WORKSPACE, none chosen). */
export const defaultWorkspace = (home = os.homedir()) => path.join(home, 'Silinx-projects');

/** Where the workspace folder comes from: 'environment' (SILINX_WORKSPACE), 'chosen' (config.json's), 'default'. */
function workspaceSource(env = process.env) {
  if (env.SILINX_WORKSPACE) return 'environment';
  return workspaceSetting() ? 'chosen' : 'default';
}

/** The workspace folder: SILINX_WORKSPACE, else the one chosen, else ~/Silinx-projects. */
export const currentWorkspace = (env = process.env) => env.SILINX_WORKSPACE || workspaceSetting() || defaultWorkspace();

/** A test run never has the user's own workspace (#10624), the default one of their account's home or the one chosen in their
 *  own configuration: a test that forgot its scratch set-up made its projects there. `dir`: the workspace in use. */
export function refuseUserWorkspaceInTests({ env = process.env, dir = currentWorkspace(env), config = configDir(), ...run } = {}) {
  if (ownInTests('Silinx-projects', dir, { env, ...run }) || (workspaceSource(env) === 'chosen' && ownInTests('.silinx', config, { env, ...run })))
    throw new Error(`a test run does not use the user's own workspace (${dir}): set SILINX_WORKSPACE to a temporary folder (test/server-helpers.js scratchEnv, awaited)`);
}

/** What GET /api/workspace and the MCP's workspace_folder say: { folder, source, changeable }. */
export function workspaceInfo(env = process.env) {
  const source = workspaceSource(env);
  return { folder: currentWorkspace(env), source, changeable: source !== 'environment' };
}

const refused = (status, message) => Object.assign(new Error(message), { status });

// the system's folders (never a workspace, nor anything inside them: their files are the system's); on Windows its
// drives' Windows and Program Files
const SYSTEM = ['/bin', '/boot', '/dev', '/etc', '/lib', '/lib64', '/opt', '/proc', '/root', '/run', '/sbin', '/srv', '/sys',
  '/usr', '/var', '/System', '/Library', '/Applications', '/private', '/cores'];
const WIN_SYSTEM = /^[a-z]:\\(?:windows|program files(?: \(x86\))?|programdata)(?:\\|$)/i;
// (the separator the platform's: a path of Linux's checked on Windows too, #9148)
const inside = (dir, root, sep = path.sep) => dir === root || dir.startsWith(root.endsWith(sep) ? root : root + sep);

/** Why `real` (a real path) cannot be the workspace, or null. */
export function systemFolderError(real, { platform = process.platform, home = os.homedir(), config = configDir() } = {}) {
  // (native: Windows's long names, as fs.realpath gives them, never its 8.3 short ones, RUNNER~1, #9148)
  const real0 = f => { try { return fsSync.realpathSync.native(f); } catch { return path.resolve(f); } };
  const sep = platform === 'win32' ? '\\' : '/';
  // (the user's own temporary folder is not the system's: macOS's is in /private/var/folders)
  const temp = real0(os.tmpdir()), inTemp = real !== temp && inside(real, temp, sep);
  if (platform === 'win32' ? /^[a-z]:\\?$/i.test(real) || WIN_SYSTEM.test(real) : real === '/' || (!inTemp && SYSTEM.some(s => inside(real, s, sep))))
    return `'${real}' is a system folder`;
  if (real === real0(home)) return `'${real}' is the home folder itself: choose a folder inside it`;
  if (inside(real, real0(config), sep)) return `'${real}' is Silinx's configuration folder`;
  return null;
}

// the folders of a home where the system keeps the applications' data; those of the user's own files in them (iCloud
// Drive, and the other clouds' folders)
const APP_DATA = { darwin: ['Library'], win32: ['AppData'] };
const CLOUD = ['Library/Mobile Documents', 'Library/CloudStorage'];

/** Whether `real` (a real path) is the interface's only to choose (#9058): a hidden folder or one inside it, an
 *  application's data, a Windows network folder. */
export function interfaceOnly(real, { platform = process.platform, home = os.homedir(), temp = os.tmpdir() } = {}) {
  const real0 = f => { try { return fsSync.realpathSync.native(f); } catch { return f; } };
  const p = platform === 'win32' ? path.win32 : path.posix, h = real0(home), t = real0(temp);
  // (a file system that ignores the case, whatever the case of the name)
  const low = f => (platform === 'linux' ? f : f.toLowerCase());
  const isIn = (dir, root) => inside(low(dir), low(root), p.sep);
  if (platform === 'win32' && /^[\\/]{2}/.test(real)) return true;
  if (real.split(p.sep).some(s => s.startsWith('.'))) return true;
  if (isIn(t, h) && isIn(real, t)) return false;   // (Windows's temporary folder is in AppData)
  if (platform === 'darwin' && CLOUD.some(c => isIn(real, p.join(h, c)))) return false;
  return (APP_DATA[platform] || []).some(d => isIn(real, p.join(h, d)));
}

/** The folder given, checked: its real path, or a refusal ({ status, message }) as the route and the tool say it.
 *  assistant: asked by the MCP server, which takes no folder that is the interface's only (interfaceOnly). */
export async function checkWorkspaceFolder(given, { platform = process.platform, uid = process.getuid?.(), home = os.homedir(), assistant = false } = {}) {
  if (typeof given !== 'string' || !given.trim()) throw refused(400, 'give the folder');
  // (a Windows network folder: the interface's to choose, #9058; refused before it is looked up)
  if (assistant && platform === 'win32' && /^\s*[\\/]{2}/.test(given)) throw refused(403, `'${given}' is a network folder: the user chooses it in the interface (Change Folder…)`);
  if (/[\x00-\x1f]/.test(given)) throw refused(400, 'the folder\'s name has a control character');
  const expanded = given === '~' || given.startsWith('~/') ? path.join(home, given.slice(1)) : given;
  if (!path.isAbsolute(expanded)) throw refused(400, `'${given}' is not an absolute path`);
  let real;
  try { real = await fs.realpath(expanded); } catch { throw refused(404, `the folder '${given}' does not exist`); }
  const st = await fs.stat(real);
  if (!st.isDirectory()) throw refused(400, `'${given}' is not a folder`);
  const sys = systemFolderError(real, { platform, home });
  if (sys) throw refused(403, sys);
  if (assistant && interfaceOnly(real, { platform, home })) throw refused(403, `'${given}' is a hidden folder, an application's or a network's: the user chooses it in the interface (Change Folder…)`);
  if (platform !== 'win32' && uid != null && st.uid !== uid) throw refused(403, `the folder '${real}' is not yours`);
  try { await fs.access(real, fsSync.constants.W_OK); } catch { throw refused(403, `the folder '${real}' cannot be written`); }
  if (fsSync.existsSync(path.join(real, 'silinx.json'))) throw refused(400, `'${real}' is a project's folder: choose the folder that holds the projects`);
  return real;
}

/** The workspace folder changed to `given` (checked), kept in config.json: { folder, source, changeable, was }. The page
 *  closes its open project first. */
export async function setWorkspaceFolder(given, { env = process.env, ...opts } = {}) {
  if (env.SILINX_WORKSPACE) throw refused(409, `the workspace folder is set by SILINX_WORKSPACE (${env.SILINX_WORKSPACE}): it is changed where Silinx is started`);
  const real = await checkWorkspaceFolder(given, opts);
  const was = currentWorkspace(env);
  // (the trust records settled first, #9057; imported here, as projects.js imports this module)
  await (await import('./projects.js')).recordedTrust(real, null);
  // (not fromApi: Toolchain Settings never sets it, FILE_ONLY; its own checks above)
  await saveConfig({ workspace: real });
  return { ...workspaceInfo(env), was };
}

const MAX_FOLDERS = 2000;

/** A folder of the server's disk for the folder browser: { path (real), parent (null at the root), home, folders
 *  (the names of its folders: no file, no hidden folder, no link) }. Default: the workspace folder, else the home. */
export async function browseFolders(given, { env = process.env, home = os.homedir() } = {}) {
  let dir = typeof given === 'string' && given ? given : currentWorkspace(env);
  if (/[\x00-\x1f]/.test(dir)) throw refused(400, 'the folder\'s name has a control character');
  if (dir === '~' || dir.startsWith('~/')) dir = path.join(home, dir.slice(1));
  if (!path.isAbsolute(dir)) throw refused(400, `'${dir}' is not an absolute path`);
  let real;
  try { real = await fs.realpath(dir); } catch {
    // (the workspace not made yet: its parent's)
    if (given) throw refused(404, `the folder '${dir}' does not exist`);
    real = await fs.realpath(home);
  }
  let ents;
  try { ents = await fs.readdir(real, { withFileTypes: true }); } catch { throw refused(403, `the folder '${real}' cannot be read`); }
  const folders = ents.filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => e.name)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })).slice(0, MAX_FOLDERS);
  const parent = path.dirname(real);
  return { path: real, parent: parent === real ? null : parent, home: await fs.realpath(home).catch(() => home), folders };
}

/** A request from this computer (#8876: the workspace folder is changed and browsed by the local owner only, never
 *  from another machine, even one that has the token). */
export function fromThisComputer(req) {
  const a = String(req.socket?.remoteAddress || '');
  return a === '::1' || a.startsWith('127.') || a.startsWith('::ffff:127.');
}

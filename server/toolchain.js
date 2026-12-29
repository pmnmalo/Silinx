// External toolchain detection + configuration (Xilinx ISE 14.7 and JTAG programmers).
//
// ISE 14.7 does not run natively on macOS (and only poorly on modern Linux), so the ISE flow
// can be executed in three modes, chosen by the user and saved in ~/.silinx/config.json:
//   local  - ISE binaries on this machine (sourced from settings64.sh if not on PATH)
//   docker - inside a user-supplied docker image that contains ISE, with build/ mounted at /work
//   ssh    - build/ is streamed (tar over ssh) to another machine, run there (with ISE installed
//            on it, or in a docker image on it: ssh.image, e.g. an Intel Mac) and the results
//            are streamed back
// Which toolchain implements a design is the project's (its synthesis tool, project.synthTool, offered by its device:
// core/family-profile.js toolchainsFor, #6800): the Silinx toolchain (server/open-flow.js, no ISE), ISE, Vivado or Quartus; a project with
// none of its own takes legacy.toolchain, what the old global mode chose (migrateConfig).
// AMD Vivado (the 7-series' back end, #1649, server/vivado.js) and Intel Quartus Prime (the Intel FPGAs', #5378, server/quartus.js,
// quartus.mode / image / path) run each in a mode of its own, vivado.mode (docker, ssh or
// local: ISE's ways, with ISE's docker command and ssh host), in its own image (vivado.image).
// Programmers always run locally (they need the USB device).

import { deviceLanguagesError } from '../core/device-languages.js';
import { getDeviceDb } from '../core/devices.js';
import { supportedFamilies } from '../core/family-profile.js';
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { capture } from './jobs.js';
import { replaceFlushed } from './flushed.js';
import { keepDamaged } from './damaged-files.js';
import { TOOLS as PROGRAMMER_TOOLS, VALUE as PROGRAMMER_VALUE } from './programmer-values.js';

const ISE_TOOLS = ['xst', 'ngdbuild', 'map', 'par', 'trce', 'bitgen'];
const PROGRAMMERS = ['openFPGALoader', 'xc3sprog', 'djtgcfg', 'impact'];
export const DEFAULT_SETTINGS = '/opt/Xilinx/14.7/ISE_DS/settings64.sh';
// the ways of running ISE (mode, #6800: how ISE runs on this computer; the toolchain is the project's device's)
const ISE_MODES = ['local', 'docker', 'ssh'];
// the toolchain of a project with none of its own (legacy.toolchain, #6800): the one it built with before, Silinx or ISE
const LEGACY_TOOLCHAINS = ['silinx', 'ise'];

/** The ISE mode used for the tasks that need ISE (a device description built, the ISE flow). */
export const iseModeOf = cfg => (ISE_MODES.includes(cfg.mode) ? cfg.mode : 'docker');

/**
 * A saved configuration from before #6800 in its new form: mode said both the toolchain (silinx, or 'open' before #28)
 * and how ISE ran (local, docker, ssh; open.iseMode with the Silinx toolchain). Now mode is how ISE runs alone, and what
 * the old mode chose, with the old global programmer, is legacy: { toolchain, programmer }, the defaults of the projects
 * with none of their own. A file in the new form (with legacy) is returned as it is.
 */
export function migrateConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const { open, ...out } = raw;
  if (raw.legacy === undefined) {
    const pg = raw.programmer && typeof raw.programmer === 'object' ? raw.programmer : {};
    out.legacy = { toolchain: ISE_MODES.includes(raw.mode) ? 'ise' : 'silinx', programmer: { tool: pg.tool || '', cable: pg.cable || '' } };
  }
  if (out.programmer && typeof out.programmer === 'object') {
    const { tool, cable, ...rest } = out.programmer;
    if (Object.keys(rest).length) out.programmer = rest; else delete out.programmer;
  }
  if (!ISE_MODES.includes(raw.mode)) {
    if (ISE_MODES.includes(open?.iseMode)) out.mode = open.iseMode;
    else delete out.mode;
  }
  return out;
}

/** A change asked in the old form (#6800): mode silinx (or open) is legacy.toolchain silinx; an ISE mode is how ISE runs
 *  and, with no legacy of its own, legacy.toolchain ise (what it chose before); open.iseMode is mode; programmer.tool and
 *  .cable are legacy.programmer's. */
function partialOf(partial) {
  const { open, ...out } = partial;
  const legacy = partial.legacy && typeof partial.legacy === 'object' ? { ...partial.legacy } : null;
  const mode = partial.mode === 'open' ? 'silinx' : partial.mode;
  const toolchain = mode === 'silinx' ? 'silinx' : ISE_MODES.includes(mode) ? 'ise' : undefined;
  if (mode === 'silinx') delete out.mode;
  if (open?.iseMode !== undefined && out.mode === undefined) out.mode = open.iseMode;
  const pg = partial.programmer && typeof partial.programmer === 'object' ? partial.programmer : null;
  if (pg) {
    const { tool, cable, ...rest } = pg;
    if (Object.keys(rest).length) out.programmer = rest; else delete out.programmer;
    if (tool !== undefined || cable !== undefined) out.legacy = { ...(out.legacy || {}), programmer: { ...(legacy?.programmer || {}), ...(tool !== undefined ? { tool } : {}), ...(cable !== undefined ? { cable } : {}) } };
  }
  if (toolchain && legacy?.toolchain === undefined) out.legacy = { ...(out.legacy || {}), toolchain };
  return out;
}

export function configDir() {
  return process.env.SILINX_CONFIG_DIR || path.join(os.homedir(), '.silinx');
}
export const configPath = () => path.join(configDir(), 'config.json');

// config.json as it is on disk (null: none, or not JSON), for the settings read per request (the relay's, a page's CSP:
// server/server.js; the MCP server's remotes): read and parsed once per change of the file, its status looked at
// only, not its text (#4775). Its callers read it, never change it.
let configSeen = null;   // { path, sig, value }
function configFile() {
  const file = configPath();
  let st;
  try { st = fss.statSync(file); } catch { st = null; }
  const sig = st ? `${st.ino}:${st.size}:${st.mtimeMs}:${st.ctimeMs}` : '';
  if (configSeen?.path === file && configSeen.sig === sig) return configSeen.value;
  let value = null;
  if (st) try { value = JSON.parse(fss.readFileSync(file, 'utf8')); } catch { /* not JSON */ }
  configSeen = { path: file, sig, value };
  return value;
}

/** Whether `dir` is the folder `name` of the user's own home (their account's: not HOME's, which a test may point elsewhere)
 *  and this is a test run (node --test, or a *.test.js file run alone), which leaves it alone; SILINX_TEST_REAL_CONFIG=1
 *  allows it. */
export function ownInTests(name, dir, { env = process.env, execArgv = process.execArgv, script = process.argv[1] || '' } = {}) {
  const testing = env.NODE_TEST_CONTEXT || execArgv.includes('--test') || /\.test\.[cm]?js$/.test(script);
  if (!testing || env.SILINX_TEST_REAL_CONFIG === '1') return false;
  let home;
  try { home = os.userInfo().homedir; } catch { return false; }   // (no account's home: none to protect)
  const canon = p => { try { return fss.realpathSync.native(p); } catch { return path.resolve(p); } };
  const own = canon(path.join(home, name)), at = canon(dir);
  return at === own || (process.platform !== 'linux' && at.toLowerCase() === own.toLowerCase());
}

/** A test run never writes the user's own configuration (#3420): a test
 *  that saves settings without its own SILINX_CONFIG_DIR (or HOME) wrote its placeholder ssh host, user, port and
 *  settings script into the developer's ~/.silinx/config.json (ownInTests). */
export function refuseUserConfigInTests({ dir = configDir(), ...run } = {}) {
  if (ownInTests('.silinx', dir, run))
    throw new Error(`a test run does not write the user's own configuration (${path.join(dir, 'config.json')}): set SILINX_CONFIG_DIR to a temporary folder`);
}

/** The folder on the ssh host for ISE work outside a project (scripts/check-open-flow.mjs, #482): SILINX_ISE_REMOTE_DIR,
 *  else config.json's ssh.remoteDir (Docker Desktop on the host may share only some folders: /Users/Shared/silinx-ise/build),
 *  else `fallback` in the remote home; without a leading '~/' or a trailing '/'. */
export function iseWorkBase(fallback, env = process.env) {
  let dir = env.SILINX_ISE_REMOTE_DIR;
  if (!dir) dir = configFile()?.ssh?.remoteDir;
  return String(dir || '').replace(/^~\/?/, '').replace(/(.)\/+$/, '$1') || fallback;
}

export const DEFAULT_CONFIG = Object.freeze({
  mode: 'docker',                               // how ISE runs (#6800: the toolchain is the project's): local|docker|ssh
  local: { settings: '' },                      // '' = auto-detect
  docker: { command: 'docker', image: '', platform: 'linux/amd64', settings: DEFAULT_SETTINGS, extraArgs: [], memory: '' },   // memory: docker run --memory (8g; '' = no limit, #1435)
  ssh: { host: '', user: '', port: 22, identity: '', remoteDir: 'silinx-build', settings: DEFAULT_SETTINGS, image: '', sshArgs: [], earlierDirs: [] },   // image: docker image on the host ('' = ISE installed there); earlierDirs: remoteDir's earlier values (#3407)
  vivado: { mode: 'docker', image: '', settings: '' },   // AMD Vivado (7-series): its mode (local|docker|ssh), image, settings64.sh ('' = found)
  quartus: { mode: 'local', image: '', path: '' },      // Intel Quartus Prime (#5378: the Intel FPGAs): its mode (local|docker|ssh), image, quartus/bin ('' = found)
  // the projects with no toolchain or programmer of their own (#6800): what they built and programmed with before, the Silinx
  // toolchain on a new installation (#27); the board's programmer before legacy.programmer's
  legacy: { toolchain: 'silinx', programmer: { tool: '', cable: '' } },
  paths: {},                                    // explicit binary paths, e.g. { djtgcfg: '/usr/local/bin/djtgcfg' }
  relay: { origins: [], key: '', relays: [] },  // shared projects (#3227): the sites whose pages use this relay, the key that opens a room; the other relays this server's pages use
  mcp: { remotes: [] },                         // the GitHub repositories the MCP server may make a project's remote (#3363): "owner/repo", "owner/*"
  languages: { fpga: 'vhdl-93', python: 'micropython', c: 'c' },   // the language a device takes when it is added (#7192: core/device-languages.js)
});

// http(s) origins, as a browser sends them (no user nor password), once each
function originsOf(list) {
  const out = [];
  for (const o of Array.isArray(list) ? list : []) {
    try { const u = new URL(String(o)); if ((u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password) out.push(u.origin); } catch { /* not an address */ }
  }
  return [...new Set(out)];
}
/** The relay's settings (#3227; config.json only): { origins (the sites whose pages may use this server's relay),
 *  key (opens a room on it besides the server's token: 24 characters at least, else none), relays (the other Silinx
 *  relays this server's pages may share and follow through: their Content-Security-Policy lets them connect to these
 *  only) }. */
export function relayConfig(cfg = null) {
  let r = cfg?.relay;
  if (cfg === null) r = configFile()?.relay;
  const key = typeof r?.key === 'string' && r.key.length >= 24 ? r.key : '';
  return { origins: originsOf(r?.origins), key, relays: originsOf(r?.relays) };
}

function merge(base, over) {
  const out = { ...base };
  for (const [k, v] of Object.entries(over || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]))
      out[k] = merge(base[k], v);
    else if (v !== undefined) out[k] = v;
  }
  return out;
}

export async function loadConfig() {
  try { return merge(DEFAULT_CONFIG, migrateConfig(JSON.parse(await fs.readFile(configPath(), 'utf8')))); }
  catch { return merge(DEFAULT_CONFIG, {}); }
}

// (the settings with no default, known all the same: the programmer's device, as a request's, #1433)
const OPTIONAL = ['programmer.device'];
// (the old form's, #6800: partialOf makes them legacy's)
const OLD_FORM = ['open', 'programmer.tool', 'programmer.cable'];
// the settings of partial that are none of DEFAULT_CONFIG's (a section's keys, or FILE_ONLY's), as "ssh.hots"
function unknownSettings(partial) {
  const out = [];
  for (const [k, v] of Object.entries(partial)) {
    if (FILE_ONLY.includes(k) || OLD_FORM.includes(k)) continue;
    if (k === 'programmer') { for (const s of Object.keys(v || {})) if (!OPTIONAL.includes(`${k}.${s}`) && !OLD_FORM.includes(`${k}.${s}`)) out.push(`${k}.${s}`); continue; }
    if (!Object.hasOwn(DEFAULT_CONFIG, k)) { out.push(k); continue; }
    const d = DEFAULT_CONFIG[k];
    if (d && typeof d === 'object' && !Array.isArray(d) && v && typeof v === 'object' && !Array.isArray(v))
      for (const s of Object.keys(v)) if (!Object.hasOwn(d, s) && !FILE_ONLY.includes(`${k}.${s}`) && !OPTIONAL.includes(`${k}.${s}`)) out.push(`${k}.${s}`);
  }
  return out;
}

/** The settings that name a program to run or its arguments: set in config.json (or with the
 *  command line) only, never through the API (Toolchain Settings does not show them). */
// (quartus.path: the folder whose quartus_* tools run, as paths' binaries: the file's only, #5378)
// (workspace: the workspace folder, set by its own route and checks, PUT /api/workspace, #8876, never Toolchain Settings')
// (qemu: { images }, the folder of the user's QEMU images, an absolute path, #5501: server/qemu-run.js)
export const FILE_ONLY = ['docker.command', 'docker.extraArgs', 'ssh.sshArgs', 'ssh.identity', 'ssh.earlierDirs', 'paths', 'relay', 'mcp', 'editor', 'quartus.path', 'workspace', 'qemu'];
// the earlier build folders on the ssh host remembered (their files came from projects and stay there, #3407)
const EARLIER_DIRS = 100;

/** The workspace folder the user chose (#8876: Open Project's Change Folder…, the MCP's workspace_folder; config.json's
 *  workspace, an absolute path, its real one when chosen), or null. */
export function workspaceSetting(cfg = null) {
  const w = (cfg === null ? configFile() : cfg)?.workspace;
  return typeof w === 'string' && w && path.isAbsolute(w) && !/[\x00-\x1f]/.test(w) ? w : null;
}

/** The GitHub repositories the MCP server may make a project's remote (#3363; config.json only): ["owner/repo",
 *  "owner/*"], in lower case. */
export function mcpRemotes(cfg = null) {
  let list = cfg?.mcp?.remotes;
  if (cfg === null) list = configFile()?.mcp?.remotes;
  return (Array.isArray(list) ? list : []).map(x => String(x).trim().toLowerCase()).filter(x => /^[\w.-]+\/(\*|[\w.-]+)$/.test(x));
}
/** A settings script ISE's way: …/settings64.sh or …/settings32.sh ('' = auto-detect). */
const SETTINGS = /(^|[\\/])settings(32|64)\.sh$/;

/** A docker image name: no option (a leading '-'), no space or shell character. */
const IMAGE = /^[\w.\/:@][\w.\/:@-]*$/;
// docker.memory: a size for `docker run --memory` (8g, 512m); '' for no limit (#1435)
const DOCKER_MEMORY = /^\d+[kmg]?$/i;
// docker.platform: `docker run --platform` os/arch[/variant] (linux/amd64, linux/arm64/v8); '' for docker's own (#1433)
const DOCKER_PLATFORM = /^[a-z0-9]+\/[a-z0-9]+(\/[a-z0-9]+)?$/;

const at = (o, key) => key.split('.').reduce((v, k) => (v && typeof v === 'object' ? v[k] : undefined), o);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const bad = msg => Object.assign(new Error(msg), { status: 400 });
// a programmer's settings go into the tools' command lines, as a request's values do (#1433)
function checkProgrammer(pg, key) {
  if (!pg || typeof pg !== 'object') return;
  if (pg.tool && !PROGRAMMER_TOOLS.includes(pg.tool)) throw bad(`${key}.tool must be one of ${PROGRAMMER_TOOLS.join(', ')} or empty`);
  for (const k of ['cable', 'device']) if (pg[k] != null && pg[k] !== '' && (typeof pg[k] !== 'string' || !PROGRAMMER_VALUE.test(pg[k]))) throw bad(`${key}.${k} contains invalid characters`);
}

/** This computer's settings script, set through the API: an existing file outside the workspace
 *  (whose files the API writes), owned by root or this user and writable by nobody else, its folders too. Its real path, the one to keep: a link could be changed after this check. */
async function checkLocalSettings(file, key = 'local.settings', tool = "ISE's") {
  if (!path.isAbsolute(file)) throw bad(`${key} must be an absolute path`);
  let real;
  try { real = await fs.realpath(file); } catch { throw bad(`${key}: ${file} does not exist`); }
  const { workspaceDir } = await import('./projects.js');
  let ws = path.resolve(workspaceDir());
  try { ws = await fs.realpath(ws); } catch { /* no workspace yet */ }
  if (real === ws || real.startsWith(ws + path.sep)) throw bad(`${key} cannot be a file of the workspace`);
  if (!(await fs.stat(real)).isFile()) throw bad(`${key}: ${file} is not a file`);
  if (!SETTINGS.test(real)) throw bad(`${key}: ${file} is not ${tool} settings64.sh (or settings32.sh)`);
  if (typeof process.getuid !== 'function') return real;   // Windows: no owners and modes to check
  const me = process.getuid();
  for (let p = real, leaf = true; ; p = path.dirname(p), leaf = false) {
    const st = await fs.stat(p);
    const sticky = !leaf && (st.mode & 0o1000);
    if ((st.uid !== 0 && st.uid !== me) || ((st.mode & 0o022) && !sticky))
      throw bad(`${key}: ${p} may be changed by other users (it must belong to root or to you, and be writable by its owner only)`);
    if (p === path.dirname(p)) break;
  }
  return real;
}

/** A settings script in the docker image or on the ssh host: an absolute path, not in the folder
 *  the build is copied to (whose files come from the project). */
function checkRemoteSettings(cfg) {
  // another spelling of the build folder (/proc/self/cwd/…, a '..') would pass the checks below (#3032)
  for (const key of ['docker.settings', 'ssh.settings']) {
    const v = String(at(cfg, key) || '');
    if (v && (v.split('/').some(p => p === '.' || p === '..') || /^\/+(proc|dev|sys)(\/|$)/i.test(v)))
      throw bad(`${key} must be a plain path: no . or .. in it, not under /proc, /dev or /sys`);
  }
  const d = cfg.docker.settings ? path.posix.normalize(String(cfg.docker.settings)) : '';
  if (d && (!d.startsWith('/') || d === '/work' || d.startsWith('/work/'))) throw bad('docker.settings must be an absolute path outside /work (the build folder)');
  const s = cfg.ssh.settings ? path.posix.normalize(String(cfg.ssh.settings)).toLowerCase() : '';
  const base = buildBase(cfg.ssh.remoteDir);
  if (base === '.' || base === '/') throw bad('ssh.remoteDir must name a folder of its own for the builds');
  if (s && (!s.startsWith('/') || inBuildBase(s, base)))
    throw bad('ssh.settings must be an absolute path outside ssh.remoteDir (the build folder)');
  // nor in a build folder used before: the files a run uploaded stay there when ssh.remoteDir changes (#3407)
  const earlier = s && earlierDirs(cfg).find(d => inBuildBase(s, buildBase(d)));
  if (earlier) throw bad(`ssh.settings must be a path outside the earlier build folder ${earlier} (its files came from projects)`);
}

/** A build folder on the ssh host as the checks compare it: normalized, no '~/', lower case. */
const buildBase = dir => path.posix.normalize(String(dir || 'silinx-build').replace(/^~\/?/, '') || 'silinx-build').replace(/\/$/, '').toLowerCase();
/** A normalized, lower-case absolute path inside a build folder (an absolute one; a relative one: in the remote home). */
const inBuildBase = (p, base) => (base.startsWith('/') ? p.startsWith(base + '/') : p.includes(`/${base}/`));
/** The build folders used before on the ssh host: ssh.earlierDirs, and the default one. */
const earlierDirs = cfg => [...new Set([...(Array.isArray(cfg.ssh.earlierDirs) ? cfg.ssh.earlierDirs : []), 'silinx-build'].map(String))]
  .filter(d => buildBase(d) !== buildBase(cfg.ssh.remoteDir) && !['.', '/'].includes(buildBase(d)));

/** Vivado's settings in its image or on the ssh host: an absolute plain path, outside the build folder (/work, ssh.remoteDir). */
function checkVivadoRemoteSettings(cfg) {
  const v = String(cfg.vivado.settings);
  if (v.split('/').some(p => p === '.' || p === '..') || /^\/+(proc|dev|sys)(\/|$)/i.test(v)) throw bad('vivado.settings must be a plain path: no . or .. in it, not under /proc, /dev or /sys');
  const n = path.posix.normalize(v);
  if (!n.startsWith('/') || n === '/work' || n.startsWith('/work/')) throw bad('vivado.settings must be an absolute path outside /work (the build folder)');
  if (inBuildBase(n.toLowerCase(), buildBase(cfg.ssh.remoteDir))) throw bad('vivado.settings must be a path outside ssh.remoteDir (the build folder)');
  const earlier = earlierDirs(cfg).find(d => inBuildBase(n.toLowerCase(), buildBase(d)));
  if (earlier) throw bad(`vivado.settings must be a path outside the earlier build folder ${earlier} (its files came from projects)`);
}

/** ssh.remoteDir set through the API: a folder inside the remote home (every run removes and remakes
 *  <remoteDir>/<project> on the host), an optional leading '~/', then no leading '/' or '-', no other '~'
 *  and no '..'; an absolute folder (a folder Docker Desktop shares on the host) is set in config.json only (#2958). */
export function checkApiRemoteDir(dir) {
  const rel = String(dir ?? '').replace(/^~\//, '');
  if (rel === '') return;   // the default, silinx-build
  if (rel.startsWith('/')) throw Object.assign(new Error(`ssh.remoteDir: an absolute folder can only be set in ${configPath()}`), { status: 403 });
  if (/^-|~/.test(rel) || rel.split('/').includes('..'))
    throw bad('ssh.remoteDir must be a folder inside the remote home (no leading / or -, no ~ or ..)');
}

/** Validate + persist a (partial) config, merged over the current one. fromApi: a change asked
 *  through the HTTP API (the FILE_ONLY settings may only be sent unchanged). */
export async function saveConfig(partial, { fromApi = false } = {}) {
  if (!partial || typeof partial !== 'object') throw Object.assign(new Error('config must be an object'), { status: 400 });
  refuseUserConfigInTests();
  const current = await loadConfig();
  if (fromApi) {
    // (a setting the API does not know: refused, never kept in config.json, #4753)
    const unknown = unknownSettings(partial);
    if (unknown.length) throw Object.assign(new Error(`unknown setting${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}`), { status: 400 });
    for (const key of FILE_ONLY) {
      const v = at(partial, key);
      if (v !== undefined && !same(v, at(current, key)))
        throw Object.assign(new Error(`${key} can only be set in ${configPath()}`), { status: 403 });
    }
    for (const key of ['local.settings', 'docker.settings', 'ssh.settings']) {
      const v = at(partial, key);
      if (v && !SETTINGS.test(String(v))) throw Object.assign(new Error(`${key} must be ISE's settings64.sh (or settings32.sh)`), { status: 400 });
    }
    // (the devices' default languages, #7192: each its kind's)
    if (partial.languages !== undefined) { const why = deviceLanguagesError(partial.languages); if (why) throw Object.assign(new Error(why), { status: 400 }); }
    const vs = at(partial, 'vivado.settings');
    if (vs && !/(^|\/)settings64\.sh$/.test(String(vs))) throw bad("vivado.settings must be Vivado's settings64.sh");
  }
  // the old form's programmer checked as before (#1433), then the change in the new form (#6800)
  checkProgrammer(partial.programmer, 'programmer');
  partial = partialOf(partial);
  const cfg = merge(current, partial);
  // a build folder left: remembered, its files are no settings script's (#3407); the API forgets none of them
  if (buildBase(cfg.ssh.remoteDir) !== buildBase(current.ssh.remoteDir)) {
    const dirs = [...new Set([...(Array.isArray(current.ssh.earlierDirs) ? current.ssh.earlierDirs : []), String(current.ssh.remoteDir || 'silinx-build')])];
    if (fromApi && dirs.length > EARLIER_DIRS) throw Object.assign(new Error(`ssh.remoteDir: ${EARLIER_DIRS} build folders used already; another can only be set in ${configPath()}`), { status: 403 });
    cfg.ssh.earlierDirs = dirs.slice(-EARLIER_DIRS);
  }
  // the settings scripts run as the user who started the server: through the API (any process of
  // this computer may call it) only one that the project's files cannot be; a changed value only
  if (fromApi) {
    const changed = key => { const v = at(partial, key); return v !== undefined && !same(v, at(current, key)); };
    if (changed('local.settings') && cfg.local.settings) cfg.local.settings = await checkLocalSettings(String(cfg.local.settings));
    if (changed('ssh.remoteDir')) checkApiRemoteDir(cfg.ssh.remoteDir);
    if (['docker.settings', 'ssh.settings', 'ssh.remoteDir'].some(changed)) checkRemoteSettings(cfg);
    // Vivado's settings: this computer's (local mode) as local.settings, else a path in the image or on the host as theirs
    // (and when the ssh build folder changes: a script the folder now holds, #3407)
    if ((changed('vivado.settings') || changed('vivado.mode') || (changed('ssh.remoteDir') && cfg.vivado.mode !== 'local')) && cfg.vivado.settings) {
      if (cfg.vivado.mode === 'local') cfg.vivado.settings = await checkLocalSettings(String(cfg.vivado.settings), 'vivado.settings', "Vivado's");
      else checkVivadoRemoteSettings(cfg);
    }
  }
  if (cfg.docker.image && !IMAGE.test(cfg.docker.image)) throw Object.assign(new Error('docker.image contains invalid characters'), { status: 400 });
  if (cfg.docker.memory && !DOCKER_MEMORY.test(String(cfg.docker.memory))) throw Object.assign(new Error('docker.memory must be a size (8g, 512m) or empty'), { status: 400 });
  if (cfg.docker.platform && !DOCKER_PLATFORM.test(String(cfg.docker.platform))) throw bad('docker.platform must be os/arch (linux/amd64) or empty');
  // the programmer's defaults go into the tools' command lines, as a request's values do (#1433)
  checkProgrammer(cfg.programmer, 'programmer');
  checkProgrammer(cfg.legacy?.programmer, 'legacy.programmer');
  if (!LEGACY_TOOLCHAINS.includes(cfg.legacy?.toolchain)) throw bad(`invalid legacy.toolchain '${cfg.legacy?.toolchain}' (${LEGACY_TOOLCHAINS.join('|')})`);
  if (!ISE_MODES.includes(cfg.mode)) throw Object.assign(new Error(`invalid mode '${cfg.mode}' (${[...ISE_MODES, 'silinx'].join('|')})`), { status: 400 });
  if (!ISE_MODES.includes(cfg.vivado?.mode)) throw bad(`invalid vivado.mode '${cfg.vivado?.mode}' (${ISE_MODES.join('|')})`);
  if (cfg.vivado.image && !IMAGE.test(cfg.vivado.image)) throw bad('vivado.image contains invalid characters');
  if (cfg.vivado.settings && (typeof cfg.vivado.settings !== 'string' || /[\x00-\x1f]/.test(cfg.vivado.settings))) throw bad('vivado.settings must be a path');
  if (!ISE_MODES.includes(cfg.quartus?.mode)) throw bad(`invalid quartus.mode '${cfg.quartus?.mode}' (${ISE_MODES.join('|')})`);
  if (cfg.quartus.image && !IMAGE.test(cfg.quartus.image)) throw bad('quartus.image contains invalid characters');
  if (cfg.quartus.path && (typeof cfg.quartus.path !== 'string' || /[\x00-\x1f]/.test(cfg.quartus.path) || !cfg.quartus.path.startsWith('/') && !/^[A-Za-z]:[\\/]/.test(cfg.quartus.path))) throw bad('quartus.path must be an absolute path (Quartus\'s quartus/bin)');
  for (const k of ['extraArgs']) if (!Array.isArray(cfg.docker[k])) throw Object.assign(new Error(`docker.${k} must be an array of strings`), { status: 400 });
  if (!Array.isArray(cfg.ssh.sshArgs)) throw Object.assign(new Error('ssh.sshArgs must be an array of strings'), { status: 400 });
  if (cfg.ssh.host && !/^[A-Za-z0-9._@:\-[\]]+$/.test(cfg.ssh.host)) throw Object.assign(new Error('ssh.host contains invalid characters'), { status: 400 });
  if (cfg.ssh.host && String(cfg.ssh.host).startsWith('-')) throw bad('ssh.host cannot start with - (an option of ssh)');
  if (!/^\d{1,5}$/.test(String(cfg.ssh.port)) || !(+cfg.ssh.port >= 1 && +cfg.ssh.port <= 65535)) throw bad('ssh.port must be a whole number from 1 to 65535');
  cfg.ssh.port = +cfg.ssh.port;
  if (!Array.isArray(cfg.ssh.earlierDirs)) throw bad('ssh.earlierDirs must be an array of strings');
  if (cfg.ssh.image && !IMAGE.test(cfg.ssh.image)) throw Object.assign(new Error('ssh.image contains invalid characters'), { status: 400 });
  if (cfg.ssh.user && !/^[A-Za-z0-9._-]+$/.test(cfg.ssh.user)) throw Object.assign(new Error('ssh.user contains invalid characters'), { status: 400 });
  // only the user may read it (the ssh host and user, the identity file's path): the folder too, one that exists (#3410)
  await fs.mkdir(configDir(), { recursive: true, mode: 0o700 });
  const { tightenConfigFolder } = await import('./config-folder.js');
  tightenConfigFolder();
  keepDamaged(configPath());
  // (whole or not at all, #11552; a link the user put at its place kept, the file it leads to replaced)
  await replaceFlushed(await fs.realpath(configPath()).catch(() => configPath()), JSON.stringify(cfg, null, 2) + '\n', { mode: 0o600 });
  configSeen = null;
  await fs.chmod(configPath(), 0o600).catch(() => {});   // a file written before with another mode
  return cfg;
}

// ---------------------------------------------------------------------------------------------
// Detection helpers
// ---------------------------------------------------------------------------------------------

function isExec(p) {
  try { const st = fss.statSync(p); return st.isFile() && (process.platform === 'win32' || (st.mode & 0o111) !== 0); }
  catch { return false; }
}

/** Find an executable on PATH (plus extra directories). */
export function which(name, extraDirs = []) {
  if (name.includes('/')) return isExec(name) ? name : null;
  const exts = process.platform === 'win32' ? ['.exe', '.bat', '.cmd', ''] : [''];
  const dirs = [...extraDirs, ...(process.env.PATH || '').split(path.delimiter)].filter(Boolean);
  for (const d of dirs) for (const e of exts) {
    const p = path.join(d, name + e);
    if (isExec(p)) return p;
  }
  return null;
}

/** Candidate ISE_DS roots (directory containing settings64.sh). */
function iseRoots(cfg) {
  const roots = [];
  if (cfg?.local?.settings) roots.push(path.dirname(cfg.local.settings));
  const X = process.env.XILINX;               // usually .../14.7/ISE_DS/ISE
  if (X) roots.push(path.basename(X) === 'ISE' ? path.dirname(X) : X);
  const home = os.homedir();
  roots.push('/opt/Xilinx/14.7/ISE_DS', path.join(home, 'Xilinx/14.7/ISE_DS'), '/tools/Xilinx/14.7/ISE_DS',
    '/opt/Xilinx/14.7/LabTools', path.join(home, 'Xilinx/14.7/LabTools'), 'C:\\Xilinx\\14.7\\ISE_DS');
  return [...new Set(roots)];
}

function iseBinDirs(root) {
  return ['ISE/bin/lin64', 'ISE/bin/lin', 'LabTools/bin/lin64', 'ISE/bin/nt64', 'bin/lin64']
    .map(d => path.join(root, d));
}

/** Locate a local ISE install. */
export function detectIse(cfg) {
  const out = { found: false, root: null, settings: null, binDir: null, tools: {}, onPath: false };
  for (const t of ISE_TOOLS) out.tools[t] = which(t);
  out.onPath = ISE_TOOLS.every(t => out.tools[t]);
  for (const root of iseRoots(cfg)) {
    const settings = ['settings64.sh', 'settings32.sh'].map(s => path.join(root, s)).find(s => fss.existsSync(s));
    if (!settings) continue;
    out.root = root; out.settings = settings;
    out.binDir = iseBinDirs(root).find(d => fss.existsSync(d)) || null;
    if (out.binDir) for (const t of ISE_TOOLS) out.tools[t] ||= which(t, [out.binDir]);
    break;
  }
  out.found = out.onPath || ISE_TOOLS.every(t => out.tools[t]) || !!out.settings;
  const m = /(\d+\.\d+)/.exec(out.root || '');
  out.version = m ? m[1] : null;
  return out;
}

/** Path of a programmer binary (explicit config path, PATH, ISE bin dir for impact). */
export function resolveTool(name, cfg, ise) {
  const explicit = cfg?.paths?.[name];
  if (explicit) return isExec(explicit) ? explicit : null;
  const extra = [];
  if (name === 'impact' && ise?.binDir) extra.push(ise.binDir);
  if (name === 'djtgcfg') extra.push('/usr/local/bin', '/usr/bin', '/opt/homebrew/bin');
  return which(name, extra);
}

const VERSION_PROBES = {
  openFPGALoader: [['--Version'], /openFPGALoader\s+v?([\w.\-]+)/i],
  xc3sprog: [['-h'], /XC3SPROG.*?(\$Rev[^$]*\$|r\d+|\d+\.\d+)/i],
  djtgcfg: [['--version'], /([\d]+\.[\d.]+)/],
};

async function probeVersion(name, bin) {
  const p = VERSION_PROBES[name];
  if (!p || !bin) return null;
  const r = await capture(bin, p[0], { timeoutMs: 3000 });
  const m = p[1].exec(r.out || '');
  return m ? m[1].trim() : (r.out || '').split('\n').find(l => l.trim())?.trim().slice(0, 80) || null;
}

/** Full detection report for GET /api/toolchain. */
export async function detectToolchain() {
  const cfg = await loadConfig();
  const ise = detectIse(cfg);
  const programmers = {};
  await Promise.all(PROGRAMMERS.map(async name => {
    const bin = resolveTool(name, cfg, ise);
    programmers[name] = { found: !!bin, path: bin, version: name === 'impact' ? (ise.version || null) : await probeVersion(name, bin) };
  }));
  {
    const { adepttoolPaths } = await import('./programmer.js');
    const a = adepttoolPaths(cfg);
    programmers.adepttool = { found: a.ok, path: a.ok ? path.join(a.src, 'basys2_prog.py') : null, version: null, python: a.py };
  }
  // impact found via settings64.sh even when not on PATH
  if (!programmers.impact.found && ise.settings && ise.binDir && isExec(path.join(ise.binDir, 'impact'))) {
    programmers.impact = { found: true, path: path.join(ise.binDir, 'impact'), version: ise.version, viaSettings: true };
  }
  const helpers = {};
  for (const h of ['docker', 'ssh', 'tar', 'bash']) helpers[h] = which(h);
  if (cfg.docker.command && cfg.docker.command !== 'docker') helpers.docker = which(cfg.docker.command);

  let dockerImage = null;
  if (iseModeOf(cfg) === 'docker' && helpers.docker && cfg.docker.image) {
    const r = await capture(helpers.docker, ['image', 'inspect', '--format', '{{.Id}}', cfg.docker.image], { timeoutMs: 5000 });
    dockerImage = { image: cfg.docker.image, present: r.code === 0, detail: r.code === 0 ? r.out.trim() : (r.error || r.out.trim().slice(0, 200)) };
  }
  const status = iseStatus(cfg, { ise, helpers, dockerImage });
  // the projects with no toolchain of their own (legacy.toolchain silinx, #6800): ise is the Silinx toolchain's status, as the
  // old mode silinx's; iseRun is how ISE runs (mode: Toolchain Settings' Installed tools, a device description built)
  const iseRun = status;
  const builder = status;
  const { detectVivadoToolchain } = await import('./vivado.js');
  const { detectQuartusToolchain } = await import('./quartus.js');
  return {
    platform: process.platform,
    config: cfg,
    configPath: configPath(),
    ise: { ...ise, ...(cfg.legacy.toolchain === 'silinx' ? iseStatus({ ...cfg, mode: 'silinx' }, { ise, helpers, dockerImage }) : status) },
    // (the Silinx toolchain's, what the start-up line says whatever the old global mode: XST no more, #6940)
    silinx: iseStatus({ ...cfg, mode: 'silinx' }, { ise, helpers, dockerImage }),
    iseRun,
    vivado: await detectVivadoToolchain(cfg, helpers),
    quartus: await detectQuartusToolchain(cfg, helpers, { capture }),
    deviceBuilder: { mode: iseModeOf(cfg), available: builder.available, reason: builder.reason },
    programmers,
    helpers,
    dockerImage,
  };
}

/**
 * Can the ISE flow run in the configured mode? Returns { mode, available, reason, help }.
 * `det` is { ise, helpers, dockerImage? } from detection.
 */
export function iseStatus(cfg, det) {
  const mode = cfg.mode;
  const help = HELP[mode];
  if (mode === 'local') {
    if (!det.helpers.bash) return { mode, available: false, reason: 'bash not found (the flow script run.sh needs bash)', help };
    if (det.ise.onPath || det.ise.settings) return { mode, available: true, reason: det.ise.onPath ? 'ISE tools found on PATH' : `ISE found via ${det.ise.settings}`, help };
    const mac = process.platform === 'darwin' ? ' Xilinx ISE does not run natively on macOS; use the docker or ssh mode.' : '';
    return { mode, available: false, reason: `Xilinx ISE 14.7 not found (looked for xst/ngdbuild/map/par/trce/bitgen on PATH and settings64.sh under /opt/Xilinx/14.7/ISE_DS, ~/Xilinx/14.7/ISE_DS, $XILINX).${mac}`, help };
  }
  if (mode === 'docker') {
    if (!det.helpers.docker) return { mode, available: false, reason: `'${cfg.docker.command || 'docker'}' command not found`, help };
    if (!cfg.docker.image) return { mode, available: false, reason: 'no docker image configured (docker.image)', help };
    if (det.dockerImage && !det.dockerImage.present) return { mode, available: false, reason: `docker image '${cfg.docker.image}' not present locally (docker image inspect failed). Build or pull it yourself; Silinx never pulls images.`, help };
    return { mode, available: true, reason: `docker image ${cfg.docker.image}`, help };
  }
  if (mode === 'ssh') {
    if (!det.helpers.ssh) return { mode, available: false, reason: 'ssh not found', help };
    if (!det.helpers.tar) return { mode, available: false, reason: 'tar not found (used to copy the build directory over ssh)', help };
    if (!cfg.ssh.host) return { mode, available: false, reason: 'no ssh host configured (ssh.host)', help };
    return { mode, available: true, reason: `remote host ${cfg.ssh.user ? cfg.ssh.user + '@' : ''}${cfg.ssh.host}${cfg.ssh.image ? ` (docker image ${cfg.ssh.image})` : ''}`, help };
  }
  if (mode === 'silinx') {
    // (its families from the device database, as About Silinx's Toolchain row, #8609)
    return { mode, available: true, reason: `Silinx toolchain (no ISE): synthesis, place and route and bitstream by Silinx and Yosys, for ${supportedFamilies(getDeviceDb()).silinx.join(', ')}`, help };
  }
  return { mode, available: false, reason: `unknown mode '${mode}'`, help: HELP.local };
}

export const HELP = {
  local: 'Install Xilinx ISE 14.7 (WebPACK) on a Linux/Windows machine and either put its bin directory on PATH or set "local.settings" to .../14.7/ISE_DS/settings64.sh via PUT /api/toolchain. On macOS use mode "docker" (an x86-64 image containing ISE 14.7 at /opt/Xilinx/14.7/ISE_DS) or mode "ssh" (a Linux host with ISE). You can also choose "generate scripts only" and run build/run.sh on any machine with ISE.',
  docker: 'Set {"mode":"docker","docker":{"image":"<your-ise-image>","settings":"/opt/Xilinx/14.7/ISE_DS/settings64.sh"}} via PUT /api/toolchain. The image must already exist locally (Silinx never pulls/builds images). The build directory is mounted at /work and run.sh is executed there.',
  silinx: 'The Silinx toolchain needs no Xilinx tool: Implement Design and Generate Programming File run Silinx\'s own flow (Yosys synthesis, pack, place, route, bitstream) on this machine. It supports the Spartan-3E XC3S100E and XC3S250E (Basys2-100, Basys2-250), XC3S500E and XC3S1200E (Nexys2-500, Nexys2-1200) for now: their device descriptions and bit databases ship with Silinx. Use an ISE mode for the other devices.',
  ssh: 'Set {"mode":"ssh","ssh":{"host":"build-box","user":"me","remoteDir":"silinx-build","settings":"/opt/Xilinx/14.7/ISE_DS/settings64.sh"}} via PUT /api/toolchain. Password-less (key) authentication is required; the build directory is streamed with tar over ssh into <remoteDir>/<project> and the results are copied back the same way. With "image" (a docker image with ISE 14.7 on the host, e.g. on an Intel Mac) the flow runs in that image instead of an ISE installed on the host.',
};

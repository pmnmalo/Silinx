// Git through GitHub's REST API on a server (#3196): the second back end of the interface's routes (git-routes.js) and
// the MCP's tools (mcp-git.js), SILINX_GIT=github, for a computer or a server with no git (the first, server/git.js:
// the system's git). The same functions and results as server/git.js, through the browser edition's back end
// (core/git-rest.js) on the workspace's project folders. The token is the environment's (GH_TOKEN or GITHUB_TOKEN:
// GitHub's command line, a CI's), sent only to GitHub's API in a header: Silinx never asks for, stores or logs it. What a
// project was at its last commit or pull is kept in Silinx's configuration folder, out of the workspace (the MCP's file
// tools cannot point a project's commits at another repository).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import * as P from './projects.js';
import { replaceFlushed } from './flushed.js';
import { keepDamaged } from './damaged-files.js';
import { intoNewProjectDir } from './new-project-dir.js';
import { githubClient, GitHubError } from '../core/github-api.js';
import { restGit } from '../core/git-rest.js';
import { exactText } from '../core/file-bytes.js';
import { readProjectWhole } from './whole-read.js';
import { markUntrusted, markMadeByMcp } from '../core/trust.js';
import { parseDescription } from '../core/project-json.js';
import { folderKey } from './trust-store.js';
import { defaultWorkspace } from './workspace-folder.js';

export { GitHubError as GitError };
// the tests' GitHub (test/fake-github.mjs): its fetch; never set by the server or the MCP
export const GITHUB_TESTING = { fetch: null };

/** Whether this back end is the one in use (SILINX_GIT=github). */
export const githubBackend = () => String(process.env.SILINX_GIT || '').toLowerCase() === 'github';
const token = () => process.env.GH_TOKEN || process.env.GITHUB_TOKEN || null;
const TOKEN_HINT = 'set GH_TOKEN before starting Silinx (with GitHub\'s command line: GH_TOKEN=$(gh auth token)); Silinx never stores it';
export const HINTS = { signIn: `GitHub's API needs a token: ${TOKEN_HINT}.`, again: `GitHub refused the token of GH_TOKEN: ${TOKEN_HINT}.` };

const render = json => `${JSON.stringify(json, null, 2)}\n`;
const exists = name => fs.existsSync(path.join(P.projectDir(name), P.PROJECT_FILE));

// what a project was at its last commit or pull: one file per project, one folder per workspace (the same project name in
// two workspaces is two projects), named from where the workspace really is, so that a link to it is the same one (#9546);
// a project's name only (P.projectDir's message for any other), and the check after it
// says so where CodeQL's js/path-injection sees it, as projectDir's (#4866)
export const metaFile = async name => fileIn(name, folderKey(P.workspaceDir()));
async function fileIn(name, folder) {
  P.projectDir(name);
  const { configDir } = await import('./toolchain.js');
  const ws = crypto.createHash('sha256').update(folder).digest('hex').slice(0, 16);
  const dir = path.resolve(configDir(), 'github-git', ws), file = path.resolve(dir, `${name}.json`);
  if (!file.startsWith(dir + path.sep)) throw new P.HttpError(400, `invalid project name '${name}'`);
  return file;
}
// the project's record, one kept under a name of before (the workspace's folder as it was given, or the default folder
// when it is a link to this workspace) moved to its name of now; of several, the last written (#9546)
async function recordFile(name) {
  const file = await metaFile(name), here = folderKey(P.workspaceDir());
  const given = [P.workspaceDir(), defaultWorkspace()].map(w => path.resolve(w)).filter(w => w !== here && folderKey(w) === here);
  const time = f => fsp.stat(f).then(s => s.mtimeMs, () => null);
  for (const folder of new Set(given)) {
    const old = await fileIn(name, folder), [now, was] = await Promise.all([time(file), time(old)]);
    if (was === null) continue;
    if (now !== null && now >= was) { await fsp.rm(old, { force: true }); continue; }
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.rename(old, file).catch(e => { if (e.code !== 'ENOENT') throw e; });   // (moved by another call meanwhile)
  }
  return file;
}
/** A project renamed (#4641): its record follows it (none: nothing done). */
export async function moveGithubMeta(from, to) {
  const [a, b] = [await recordFile(from), await recordFile(to)];
  if (!fs.existsSync(a)) return;
  // (through another name: a change of case alone is the same file on a case-insensitive file system)
  await fsp.rename(a, `${a}.renaming`);
  await fsp.rm(b, { force: true });
  try { await fsp.rename(`${a}.renaming`, b); } catch (e) { await fsp.rename(`${a}.renaming`, a).catch(() => {}); throw e; }   // (e is what is said)
}

function backend({ madeBy = null } = {}) {
  const projects = {
    exists: async name => exists(name),
    // silinx.json as committed: without the trust mark, which is this computer's (#2830)
    // (all of one moment, #9937; one that is no UTF-8 text as its bytes, #10088)
    bytes: () => true,
    files: async (name, unreadable = null) => {
      const r = await readProjectWhole(P, name, { unreadable }), files = { [P.PROJECT_FILE]: r.text };
      for (const [rel, data] of r.files) files[rel] = exactText(data) ?? new Uint8Array(data);
      try { const { trusted, madeBy: m, ...json } = parseDescription(r.text); files[P.PROJECT_FILE] = render(json); } catch { /* as it is */ }   // eslint-disable-line no-unused-vars
      return files;
    },
    // a clone: written into a folder of its own, then moved into place; untrusted
    create: async (name, files) => {
      const dir = P.projectDir(name);
      await intoNewProjectDir(dir, async tmp => {
        for (const [rel, text] of Object.entries(files)) {
          const json = rel === P.PROJECT_FILE ? parseDescription(text) : null;
          const full = P.safeJoin(tmp, rel);
          await fsp.mkdir(path.dirname(full), { recursive: true });
          await fsp.writeFile(full, json ? render(madeBy === 'mcp' ? markMadeByMcp(json) : markUntrusted(json)) : text);
        }
      }, async () => {
        if (fs.existsSync(dir)) throw new GitHubError(`project '${name}' already exists`, 'Choose another name for the project.', 409);
      });
    },
    write: async (name, rel, text) => {
      if (rel === P.PROJECT_FILE) return P.writeProject(name, parseDescription(text));
      const full = P.safeJoin(P.projectDir(name), rel);
      await fsp.mkdir(path.dirname(full), { recursive: true });
      await P.writeAtomic(full, text, P.projectDir(name));   // (whole or not at all, #4758)
    },
    keepDeviceParts: async name => (await import('./device-identity.js')).keepDeviceParts(name),
    remove: async (name, rel) => { if (rel !== P.PROJECT_FILE) await fsp.rm(P.safeJoin(P.projectDir(name), rel), { force: true }); },
    // (a rename of its case alone, silinx.json left to the pull, #9290)
    rename: (name, from, to) => fsp.rename(P.safeJoin(P.projectDir(name), from), P.safeJoin(P.projectDir(name), to)),
    // a merged drawing's HDL file made from it again (#3197)
    regenerate: async (name, rel) => (await import('./drawing-sync.js')).syncDrawing(P, name, rel),
  };
  const meta = {
    get: async name => { try { return JSON.parse(await fsp.readFile(await recordFile(name), 'utf8')); } catch { return null; } },
    set: async (name, m) => {
      const f = await recordFile(name);
      if (!m) { await fsp.rm(f, { force: true }); return; }
      await fsp.mkdir(path.dirname(f), { recursive: true });
      keepDamaged(f);
      await replaceFlushed(f, JSON.stringify(m));
    },
  };
  const f = GITHUB_TESTING.fetch || globalThis.fetch;
  return restGit({ client: githubClient({ fetch: (...a) => f(...a), token, hints: HINTS }), projects, meta });
}

// server/git.js's functions, through GitHub's API
const known = async name => { await P.readProject(name); return name; };
export const gitStatus = async name => backend().status(await known(name));
export const gitInit = async (name, { remote = null } = {}) => backend().init(await known(name), { remote });
export const gitCommit = async (name, message) => backend().commit(await known(name), message);
export const gitPush = async name => backend().push(await known(name));
export const gitRemote = async name => backend().remote(await known(name));
export const gitChecks = async name => backend().checks(await known(name));
export const gitPull = async (name, { resolve = null } = {}) => backend().pull(await known(name), { resolve });
export const gitLog = async (name, { limit = 100 } = {}) => backend().log(await known(name), { limit });
export const gitShow = async (name, commit, rel) => backend().show(await known(name), commit, rel);
export const gitBetween = async (name, from, to) => backend().between(await known(name), from, to);
// the branches (#4213, core/git-rest-branch.js)
export const gitBranches = async name => backend().branches(await known(name));
export const gitNewBranch = async (name, branch) => backend().newBranch(await known(name), branch);
export const gitSwitch = async (name, branch) => backend().switchBranch(await known(name), branch);
export const gitMerge = async (name, branch, { resolve = null } = {}) => backend().merge(await known(name), branch, { resolve });
export const gitClone = ({ url, name = null, madeBy = null, replace = null }) => backend({ madeBy }).clone({ url, name, replace });

/** GitHub's API with the environment's token (or none: a public repository's), for the system git's back end's checks
 *  (server/git.js gitChecks, #3194). */
export function apiClient() {
  const f = GITHUB_TESTING.fetch || globalThis.fetch;
  return githubClient({ fetch: (...a) => f(...a), token, hints: HINTS });
}

// ------------------------------------------------------------------ a short link's gist (#3223, core/gist-link.js)
/** Whether this server can make a short link: a GitHub token in its environment (GH_TOKEN, GITHUB_TOKEN). */
export const gistAvailable = () => !!token();
/** Whether the environment has a GitHub token: the user's repositories listed with it (#4653, server/git-repos.js). */
export const hasToken = () => !!token();
/** A short link's secret gist, made with the environment's token -> { id, key, url }. */
export async function makeGist(design, { days = 0 } = {}) {
  if (!token()) throw new GitHubError('a short link needs a GitHub token on this server', `Set GH_TOKEN before starting Silinx (with GitHub's command line: GH_TOKEN=$(gh auth token)), or copy the full link; Silinx never stores it.`, 409);
  const { saveGist } = await import('../core/gist-link.js');
  const f = GITHUB_TESTING.fetch || globalThis.fetch;
  return saveGist(githubClient({ fetch: (...a) => f(...a), token, hints: HINTS }), design, { days });
}
/** The short links of the token's account (#3635, core/gist-link.js listGists). */
export async function listShortLinks() {
  if (!token()) throw new GitHubError('the short links need a GitHub token on this server', 'Set GH_TOKEN before starting Silinx (with GitHub\'s command line: GH_TOKEN=$(gh auth token)); Silinx never stores it.', 409);
  const { listGists } = await import('../core/gist-link.js');
  const f = GITHUB_TESTING.fetch || globalThis.fetch;
  return listGists(githubClient({ fetch: (...a) => f(...a), token, hints: HINTS }));
}
/** Short links of the token's account deleted: `ids`, or the expired ones (expired: true) -> the ids deleted. */
export async function deleteShortLinks({ ids = [], expired = false } = {}) {
  if (!token()) throw new GitHubError('the short links need a GitHub token on this server', 'Set GH_TOKEN before starting Silinx (with GitHub\'s command line: GH_TOKEN=$(gh auth token)); Silinx never stores it.', 409);
  const { deleteGists, deleteExpiredGists } = await import('../core/gist-link.js');
  const f = GITHUB_TESTING.fetch || globalThis.fetch;
  const client = githubClient({ fetch: (...a) => f(...a), token, hints: HINTS });
  return expired ? deleteExpiredGists(client) : deleteGists(client, ids);
}
/** Where the short links are made (#3995, core/gist-link.js gistAccount): the token's account, and the project's
 *  (`name`) repository, the back end's (GitHub's API, or the system git's origin), with whether it is private. */
export async function shortLinkAccount(name = null) {
  if (!token()) throw new GitHubError('the short links need a GitHub token on this server', 'Set GH_TOKEN before starting Silinx (with GitHub\'s command line: GH_TOKEN=$(gh auth token)); Silinx never stores it.', 409);
  const { gistAccount } = await import('../core/gist-link.js');
  const repository = name ? await (githubBackend() ? gitRemote(name) : import('./git.js').then(G => G.gitRemote(name))).catch(() => null) : null;
  return gistAccount(apiClient(), repository);
}
/** A short link's design, read from its gist (no token needed). */
export async function readGist(ref) {
  const { loadGist } = await import('../core/gist-link.js');
  const f = GITHUB_TESTING.fetch || globalThis.fetch;
  return loadGist(ref, { fetch: (...a) => f(...a) });
}

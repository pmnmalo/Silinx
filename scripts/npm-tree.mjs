// The installed production dependencies' tree (npm ls --omit=dev --all --json), for the third-party notices
// (scripts/third-party.mjs). An agent's worktree may share the main checkout's node_modules through a symbolic link
// (#7039): npm ls run there finds the workspaces' links pointing at the other checkout's packages/ ("invalid") and their
// dependencies "missing", so it is run in the checkout node_modules belongs to, as long as that checkout's lock file
// installs the same dependencies as this one's; another lock file is said, never hidden.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

/** A lock file's dependencies: its packages, without the versions of the repository's own (the root and its
 *  workspaces, which a release changes, not what is installed). */
export function lockDependencies(lock) {
  const out = {};
  for (const [k, v] of Object.entries(lock.packages || {})) {
    if (k === '' || !k.includes('node_modules/')) { const { version, ...rest } = v; out[k] = rest; } else out[k] = v;
  }
  return JSON.stringify(out);
}

const readLock = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'package-lock.json'), 'utf8')); } catch { return null; } };

/** The checkout to run npm ls in: root itself, or the one root's node_modules links to (its lock file's dependencies
 *  the same, else an error saying so). */
export function npmLsDir(root) {
  const nm = path.join(root, 'node_modules');
  let st;
  try { st = fs.lstatSync(nm); } catch { return root; }
  if (!st.isSymbolicLink()) return root;
  const real = fs.realpathSync(nm);
  if (path.basename(real) !== 'node_modules') throw new Error(`${nm} links to ${real}, not a checkout's node_modules: run npm ci in ${root}`);
  const other = path.dirname(real), mine = readLock(root), theirs = readLock(other);
  if (!mine || !theirs || lockDependencies(mine) !== lockDependencies(theirs))
    throw new Error(`${nm} is ${other}'s, whose package-lock.json installs other dependencies than ${root}'s: run npm ci in ${other} (or in ${root}, its own node_modules)`);
  return other;
}

/** npm ls's tree of the production dependencies; its problems said when it fails (not only "Command failed"). */
export function npmTree(root, run = execFileSync) {
  const cwd = npmLsDir(root);
  try {
    return JSON.parse(run('npm', ['ls', '--omit=dev', '--all', '--json'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: process.platform === 'win32', maxBuffer: 64 * 1024 * 1024 }));
  } catch (e) {
    let problems = [];
    try { problems = JSON.parse(e.stdout).problems || []; } catch { /* no JSON */ }
    const more = problems.length > 5 ? `\n  … and ${problems.length - 5} more` : '';
    throw new Error(`npm ls --omit=dev --all failed in ${cwd}${problems.length ? `:\n  ${problems.slice(0, 5).join('\n  ')}${more}` : `: ${e.message}`}`);
  }
}

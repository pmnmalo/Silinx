// The program a bare command name runs (git, docker, bash), found through PATH alone. On Windows a bare name spawned
// with a folder as `cwd` is looked for in that folder before PATH, so a project's own git.exe would run when the
// server spawns git in it, trusted or not (#2830's rule: an untrusted project runs nothing). The servers' modules that
// spawn in a project's folder (git.js, jobs.js) import this one: on Windows it sets NoDefaultCurrentDirectoryInExePath
// at once (the system's own switch for that search), and commandPath gives them the absolute path of the program,
// whichever the switch does.
import fs from 'node:fs';
import path from 'node:path';

if (process.platform === 'win32' && !process.env.NoDefaultCurrentDirectoryInExePath) process.env.NoDefaultCurrentDirectoryInExePath = '1';

const isFile = p => { try { return fs.statSync(p).isFile(); } catch { return false; } };

/** The absolute path of the program `name` runs, found in PATH's absolute folders only (never the current folder nor a
 *  relative one), or null; a name with a folder is the caller's own and kept. Off Windows the name itself (the system
 *  searches PATH alone). The platform, PATH and the file test can be given (the tests'). */
export function commandPath(name, { platform = process.platform, PATH = process.env.PATH ?? process.env.Path ?? '', exists = isFile } = {}) {
  if (platform !== 'win32') return name;
  const p = path.win32;
  if (/[\\/]/.test(name) || p.isAbsolute(name)) return name;
  const exts = p.extname(name) ? [''] : ['.exe', '.com'];
  for (const dir of PATH.split(';').map(d => d.trim().replace(/^"(.*)"$/, '$1'))) {
    if (!dir || !/^(?:[a-zA-Z]:[\\/]|\\\\)/.test(dir)) continue;
    for (const e of exts) { const f = p.join(dir, name + e); if (exists(f)) return f; }
  }
  return null;
}

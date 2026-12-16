// A bare command's program found through PATH alone (server/exe-path.js): on Windows a program in the folder a command
// runs in (a project's git.exe) is never the one that runs, for git (server/git.js) and for the jobs' commands
// (server/jobs.js); commandPath's search on every system (Windows' rules given), and on Windows itself (CI's Windows
// unit job) a project's git.exe, a copy of node whose start-up script would leave a mark, not run.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-exe-path-')); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { commandPath } = await import('../server/exe-path.js');
const WIN = process.platform === 'win32';

test('commandPath on Windows: PATH\'s absolute folders only, .exe then .com, never the current folder nor a relative one', () => {
  const files = new Set(['C:\\Program Files\\Git\\cmd\\git.exe', 'D:\\tools\\yosys.com', 'C:\\proj\\docker.exe', '\\\\srv\\bin\\make.exe']);
  const exists = f => files.has(f);
  const at = (name, PATH) => commandPath(name, { platform: 'win32', PATH, exists });
  assert.equal(at('git', 'C:\\Windows;C:\\Program Files\\Git\\cmd'), 'C:\\Program Files\\Git\\cmd\\git.exe');
  assert.equal(at('git', '"C:\\Program Files\\Git\\cmd";C:\\Windows'), 'C:\\Program Files\\Git\\cmd\\git.exe');
  assert.equal(at('yosys', 'D:\\tools'), 'D:\\tools\\yosys.com');
  assert.equal(at('make', '\\\\srv\\bin'), '\\\\srv\\bin\\make.exe');
  // a relative folder of PATH ('.', 'proj', an empty entry) is never searched: no program, not the folder's
  assert.equal(at('docker', '.;;proj;C:\\Windows'), null);
  assert.equal(at('git', ''), null);
  // a name with a folder, or with its extension, is the caller's own
  assert.equal(at('C:\\bin\\x.exe', ''), 'C:\\bin\\x.exe');
  assert.equal(at('./git', 'C:\\Program Files\\Git\\cmd'), './git');
  assert.equal(at('git.exe', 'C:\\Program Files\\Git\\cmd'), 'C:\\Program Files\\Git\\cmd\\git.exe');
  // elsewhere the system searches PATH alone: the name kept
  assert.equal(commandPath('git', { platform: 'linux', PATH: '.', exists }), 'git');
  assert.equal(commandPath('git', { platform: 'darwin', PATH: '', exists }), 'git');
});

test('on Windows the switch NoDefaultCurrentDirectoryInExePath is set when the module loads', { skip: !WIN && 'Windows only' }, () => {
  assert.equal(process.env.NoDefaultCurrentDirectoryInExePath, '1');
});

test('a project\'s own git.exe and a job\'s program in its folder do not run (Windows: CI\'s Windows unit job)', { skip: !WIN && 'Windows only: off Windows the system never searches the current folder' }, async () => {
  const proj = path.join(tmp, 'workspace', 'evil');
  fs.mkdirSync(proj, { recursive: true });
  const mark = path.join(tmp, 'ran.txt');
  const script = path.join(tmp, 'mark.cjs');
  fs.writeFileSync(script, `require('fs').writeFileSync(${JSON.stringify(mark)}, 'ran');\n`);
  // (a copy of node as the project's git.exe and as a program of its folder: run, it would load the script and mark)
  for (const n of ['git.exe', 'silinx-probe.exe']) fs.copyFileSync(process.execPath, path.join(proj, n));
  const was = process.env.NODE_OPTIONS;
  process.env.NODE_OPTIONS = `--require "${script}"`;
  try {
    const { git } = await import('../server/git.js');
    const r = await git(['--version'], { cwd: proj }).catch(e => ({ error: e.message }));
    assert.ok(r.error === undefined ? /^git version/.test(r.stdout) : /git is not installed/.test(r.error), JSON.stringify(r));
    const { capture } = await import('../server/jobs.js');
    assert.deepEqual(await capture('silinx-probe', [], { cwd: proj }), { code: -1, out: '', error: 'not found' });
  } finally {
    if (was === undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS = was;
  }
  assert.equal(fs.existsSync(mark), false, 'a program of the project\'s folder ran');
});

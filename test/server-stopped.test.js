// The local server stopped in the middle of a command (#11260): its process ended (SIGKILL) just before each change it
// makes to the disk. What a new server finds is the workspace of before the command or the one of after it, never a part;
// every project opens and can be written. The others have tests of their own: an import and a new project
// (project-made-aside.test.js, #11405), a new file, a file renamed or deleted and a project renamed (change-note.test.js,
// #11406, #11407, #11517).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { scratchEnv, HERE, POSIX_ONLY } from './server-helpers.js';
import './git-env.js';   // (a git hook's variables taken out: the clone's remote is the test's own, #10549)

const run = promisify(execFile);
const CHILD = path.join(HERE, 'fixtures', 'stopped', 'one-change.mjs');
const TOGETHER = 3;   // (the stops tried at once, each on a copy of the workspace of its own)
let tmp, env;

before(async () => {
  if (POSIX_ONLY) return;
  tmp = await scratchEnv('silinx-stopped-');
  const P = await import('../server/projects.js'), V = await import('../server/versions.js');
  await P.createProject({ name: 'A', template: 'gates-fpga' });
  await P.createProject({ name: 'Other', template: 'blinky-arduino' });
  const file = (await P.readProject('A')).files[0].path;
  const { version } = await V.saveVersion(P, 'A', { name: 'first' });
  // (a repository to clone: the project's files committed, on this disk)
  const remote = path.join(tmp, 'remote'), git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: remote, stdio: 'ignore' });
  fs.cpSync(path.join(tmp, 'ws', 'A'), remote, { recursive: true, filter: f => path.basename(f) !== '.silinx' });
  git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-qm', 'first');
  await P.writeFile('A', file, '-- changed since the version\n');
  env = { ...process.env, STOP_FILE: file, STOP_VERSION: String(version.id), STOP_REMOTE: remote };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[k];
});
after(() => { if (tmp) fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

// a workspace of its own, a copy of the one made above -> the environment that uses it
function copyOf(name) {
  const at = path.join(tmp, name);
  for (const d of ['ws', 'cfg']) fs.cpSync(path.join(tmp, d), path.join(at, d), { recursive: true });
  // (the trust records name the folders: the copy's)
  const trust = path.join(at, 'cfg', 'trusted-projects.json');
  if (fs.existsSync(trust)) fs.writeFileSync(trust, fs.readFileSync(trust, 'utf8').replaceAll(`${path.sep}${path.basename(tmp)}${path.sep}ws`, `${path.sep}${path.basename(tmp)}${path.sep}${name}${path.sep}ws`));
  return { at, env: { ...env, SILINX_WORKSPACE: path.join(at, 'ws'), SILINX_CONFIG_DIR: path.join(at, 'cfg') } };
}

// what the workspace shows: each file's text by its path, the hidden ones apart (silinx.json's id, made anew, left out)
function shown(ws) {
  const out = {};
  for (const rel of fs.readdirSync(ws, { recursive: true }).map(String).sort()) {
    const f = path.join(ws, rel);
    if (rel.split(path.sep).some(p => p.startsWith('.')) || !fs.statSync(f).isFile()) continue;
    const text = fs.readFileSync(f, 'latin1');
    if (path.basename(f) !== 'silinx.json') { out[rel] = text; continue; }
    const { id, ...pj } = JSON.parse(text);   // eslint-disable-line no-unused-vars
    out[rel] = JSON.stringify(pj);
  }
  return out;
}

// a new server on the workspace left: each project it lists opens, all its sources there, and is written
const LOOK = `import(process.argv[1]).then(async P => {
  const out = [];
  for (const { name } of await P.listProjects()) {
    const missing = (await P.readSources(name)).filter(s => s.missing).map(s => s.path);
    await P.writeFile(name, 'after.txt', 'x');
    out.push([name, (await P.readProject(name)).trusted !== false, missing]);
  }
  console.log(JSON.stringify(out));
})`;
const look = async e => JSON.parse((await run(process.execPath, ['--input-type=module', '-e', LOOK, new URL('../server/projects.js', import.meta.url).href], { env: e })).stdout);
const stopped = (command, at, e) => run(process.execPath, [CHILD, command, String(at)], { env: e }).then(r => r.stdout.trim(), x => (x.signal === 'SIGKILL' ? 'stopped' : `failed ${x.message}`));

const OPENED = { deleteProject: [['Other', true, []]], clone: [['A', true, []], ['Cloned', false, []], ['Other', true, []]] };
for (const command of ['write', 'save', 'version', 'restore', 'deleteProject', 'clone']) {
  test(`#11260 the server stopped at each change of the disk: ${command}`, { skip: POSIX_ONLY }, async () => {
    const whole = copyOf(`${command}-0`), was = shown(whole.env.SILINX_WORKSPACE);
    const n = Number(/^done (\d+)$/.exec(await stopped(command, 0, whole.env))?.[1]);
    assert.ok(n >= 2, `${command}: ${n} changes`);
    const now = shown(whole.env.SILINX_WORKSPACE), both = [['A', true, []], ['Other', true, []]];
    const points = Array.from({ length: n }, (_, i) => i + 1);
    await Promise.all(Array.from({ length: TOGETHER }, async () => {
      for (let k; (k = points.shift());) {
        const c = copyOf(`${command}-${k}`), what = `${command} stopped before change ${k} of ${n}`;
        assert.equal(await stopped(command, k, c.env), 'stopped', what);
        const left = JSON.stringify(shown(c.env.SILINX_WORKSPACE));
        const before = left === JSON.stringify(was), after = left === JSON.stringify(now);
        assert.ok(before || after, `${what}: neither the workspace of before nor the one of after`);
        assert.deepEqual(await look(c.env), before ? both : OPENED[command] ?? both, what);
        fs.rmSync(c.at, { recursive: true, force: true });
      }
    }));
  });
}

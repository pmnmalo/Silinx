// A power cut in the middle of a command of the local server, or just after it (#11552): what a program wrote and the system
// had not flushed to the disk is lost, though the file's name or its rename is kept. Imitated: the command's process ended
// just before each of its changes of the disk, and after the last; then each file it wrote and had not flushed left empty,
// and, after the last, cut in half, or gone; then a new server. It finds the workspace of before the command or the one of after it,
// every project trusted as it was. (A real cut may do more: a disk that says it flushed and has not, a folder's own entry.)
// The stops without the loss: server-stopped.test.js.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { scratchEnv, HERE, POSIX_ONLY } from './server-helpers.js';
import { flushFolder, flushTree, replaceFlushed } from '../server/flushed.js';
import './git-env.js';   // (a git hook's variables taken out: the clone's remote is the test's own, #10549)

const CHILD = path.join(HERE, 'fixtures', 'stopped', 'power-cut.mjs');
let tmp, given, was;

const envOf = at => {
  const e = { ...process.env, SILINX_WORKSPACE: path.join(at, 'ws'), SILINX_CONFIG_DIR: path.join(at, 'cfg'), CUT_LOG: `${at}.flushed` };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete e[k];
  return e;
};
const run = (at, command, k = 0) => new Promise(done => execFile(process.execPath, [CHILD, command, String(k), given[command] ?? ''], { env: envOf(at), maxBuffer: 1e8 },
  (x, out, err) => done(x ? (x.signal === 'SIGKILL' ? 'stopped' : `failed ${err}`) : out.trim())));
const look = async at => JSON.parse(await run(at, 'look'));

before(async () => {
  tmp = await scratchEnv('silinx-power-cut-');
  if (POSIX_ONLY) return;
  const P = await import('../server/projects.js'), V = await import('../server/versions.js');
  await P.createProject({ name: 'A', template: 'gates-fpga' });
  await P.createProject({ name: 'Other', template: 'blinky-arduino' });
  const { version } = await V.saveVersion(P, 'A', { name: 'first' });
  const zip = path.join(tmp, 'a.zip'), remote = path.join(tmp, 'remote');
  fs.writeFileSync(zip, (await (await import('../server/project-zip.js')).exportProjectZip(P, 'A', 'silinx')).zip);
  fs.cpSync(path.join(tmp, 'ws', 'A'), remote, { recursive: true, filter: f => path.basename(f) !== '.silinx' });
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: remote, stdio: 'ignore', env: envOf(tmp) });
  git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-qm', 'first');
  await P.writeFile('A', (await P.readProject('A')).files[0].path, '-- changed since the version\n');
  await (await import('../server/toolchain.js')).saveConfig({ docker: { image: 'before' } });
  await (await import('../server/part-library.js')).libraryStore().write('mine', '{"before":1}');
  given = { import: zip, clone: remote, restore: String(version.id) };
  was = await look(copyOf('was'));
  assert.deepEqual([was.projects.A.trusted, was.projects.Other.trusted, was.image, was.part], [true, true, 'before', '{"before":1}']);
});
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

// a workspace and a configuration folder of its own, copies of those made above (the trust records name its folders)
function copyOf(name) {
  const at = path.join(tmp, name), real = fs.realpathSync.native(tmp), trust = path.join(at, 'cfg', 'trusted-projects.json');
  for (const d of ['ws', 'cfg']) fs.cpSync(path.join(tmp, d), path.join(at, d), { recursive: true });
  const j = JSON.parse(fs.readFileSync(trust, 'utf8'));
  for (const r of j.projects) r.dir = path.join(real, name, path.relative(real, r.dir));
  fs.writeFileSync(trust, JSON.stringify(j));
  fs.writeFileSync(`${at}.flushed`, '');
  return at;
}
const filesIn = at => fs.readdirSync(at, { recursive: true }).map(f => path.join(at, String(f))).filter(f => fs.lstatSync(f).isFile());
const stamp = f => { const s = fs.lstatSync(f, { bigint: true }); return `${s.ino} ${s.mtimeNs}`; };
// what the cut does to the files written since `old` and never flushed (git's objects apart: git flushes them itself)
function cut(at, old, left) {
  const flushed = new Set(fs.readFileSync(`${at}.flushed`, 'utf8').split('\n')), lost = filesIn(at).filter(f => !old.has(stamp(f)) && !flushed.has(stamp(f)) && !/\.git[\\/]objects/.test(f));
  for (const f of lost) { const b = fs.readFileSync(f); fs.rmSync(f); if (left !== 'gone') fs.writeFileSync(f, b.subarray(0, Math.floor(b.length * left))); }
}

// (a version's index is written after the version itself: made again from it, and said, #5908; a restore keeps a version first)
const REPAIRED = 'the versions\' index of \'A\' was repaired: 1 version(s) taken from their own records; the others kept';
const plain = s => JSON.stringify(s, (k, v) => (k === 'warning' && v === REPAIRED ? null : k === 'versions' ? undefined : v));
for (const command of ['create', 'import', 'clone', 'write', 'save', 'version', 'restore', 'file', 'remove', 'add', 'project', 'deleteProject', 'settings', 'part']) {
  test(`#11552 a power cut at each change of the disk, and after the last: ${command}: the workspace of before or of after`, { skip: POSIX_ONLY, timeout: 300_000 }, async () => {
    const whole = copyOf(`${command}-0`), n = Number(/^done (\d+)$/.exec(await run(whole, command))?.[1]);
    assert.ok(n >= 2, `${n} changes`);
    const now = await look(whole), points = [...Array.from({ length: n }, (_, i) => [i + 1, 0]), [0, 0], [0, 0.5], [0, 'gone']];
    await Promise.all([0, 1, 2].map(async () => {
      for (let p; (p = points.shift());) {
        const [k, left] = p, what = `${k ? `cut before change ${k} of ${n}` : 'cut after the last change'}, the files not flushed ${left === 'gone' ? 'gone' : left ? 'cut in half' : 'empty'}`;
        const at = copyOf(`${command}-${k}-${left}`), old = new Set(filesIn(at).map(stamp));
        assert.match(await run(at, command, k), k ? /^stopped$/ : /^done /, what);
        cut(at, old, left);
        const found = await look(at);
        if (k) assert.ok([plain(was), plain(now)].includes(plain(found)), `${what}: ${JSON.stringify(found)}`);
        else assert.deepEqual(found, now, what);
        fs.rmSync(at, { recursive: true, force: true });
      }
    }));
  });
}

test('#11552 replaceFlushed: the file replaced with its mode; a failure leaves the one of before and nothing beside it', async () => {
  const dir = path.join(tmp, 'replace'), f = path.join(dir, 'a.json');
  fs.mkdirSync(dir);
  await replaceFlushed(f, 'one', { mode: 0o600 });
  await replaceFlushed(f, 'two', { mode: 0o600 });
  assert.equal(fs.readFileSync(f, 'utf8'), 'two');
  if (!POSIX_ONLY) assert.equal(fs.statSync(f).mode & 0o777, 0o600);
  fs.mkdirSync(path.join(dir, 'folder', 'in'), { recursive: true });
  await assert.rejects(replaceFlushed(path.join(dir, 'folder'), 'x'));
  assert.deepEqual(fs.readdirSync(dir).sort(), ['a.json', 'folder']);
});

// the folders flushed by fn(), relative to `root`
async function foldersFlushed(root, fn) {
  const fsp = fs.promises, open = fsp.open, out = [];
  fsp.open = async (p, flags, ...rest) => {
    const fh = await open.call(fsp, p, flags, ...rest), sync = fh.sync, rel = path.relative(root, String(p)) || '.';
    if (flags === 'r' && !rel.startsWith('..')) fh.sync = async () => { await sync.call(fh); out.push(rel.split(path.sep).join('/')); };
    return fh;
  };
  try { await fn(); } finally { fsp.open = open; }
  return out;
}
test('#11552 the folder of a file replaced, and of a project made, imported or renamed, is flushed after it; none on Windows', { skip: POSIX_ONLY }, async () => {
  const P = await import('../server/projects.js'), ws = P.workspaceDir(), dir = path.join(tmp, 'folder-flush');
  fs.mkdirSync(dir);
  assert.deepEqual(await foldersFlushed(dir, () => replaceFlushed(path.join(dir, 'a'), 'x')), ['.']);
  assert.deepEqual(await foldersFlushed(dir, () => flushFolder(dir, 'win32')), []);
  await flushFolder(path.join(dir, 'none'));   // (not there: passed over)
  const made = await foldersFlushed(ws, () => P.createProject({ name: 'Flushed', template: 'gates-fpga' }));
  assert.equal(made.at(-1), '.', 'the workspace, last: the project\'s name');
  assert.ok(made.filter(d => d.startsWith('.new-Flushed-')).length > 1, 'its own folders before it');
  const src = (await P.readProject('Flushed')).files[0].path;
  assert.ok((await foldersFlushed(ws, () => P.writeFile('Flushed', src, '-- x\n'))).includes(path.posix.join('Flushed', path.posix.dirname(src))));
  assert.ok((await foldersFlushed(ws, () => P.renameProject('Flushed', 'Flushed2'))).includes('.'));
});

test('#11552 flushTree: a file that cannot be opened to be written, and an empty folder, stop nothing', async () => {
  const dir = path.join(tmp, 'tree');
  fs.mkdirSync(path.join(dir, 'a', 'b'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'a', 'read-only.txt'), 'x', { mode: 0o444 });
  await flushTree(dir);
  await flushTree(path.join(dir, 'a', 'b'));
  assert.equal(fs.readFileSync(path.join(dir, 'a', 'read-only.txt'), 'utf8'), 'x');
});

test('#11552 the settings\' file a link the user made: the link kept, the file it leads to written', { skip: POSIX_ONLY }, async () => {
  const { saveConfig, loadConfig, configPath } = await import('../server/toolchain.js');
  const real = path.join(tmp, 'my-config.json'), was_ = fs.readFileSync(configPath(), 'utf8');
  fs.writeFileSync(real, was_);
  fs.rmSync(configPath());
  fs.symlinkSync(real, configPath());
  await saveConfig({ docker: { image: 'linked' } });
  assert.ok(fs.lstatSync(configPath()).isSymbolicLink());
  assert.equal(JSON.parse(fs.readFileSync(real, 'utf8')).docker.image, 'linked');
  assert.equal((await loadConfig()).docker.image, 'linked');
});

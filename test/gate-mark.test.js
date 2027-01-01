// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Pull whose server is stopped after git wrote its files and before they passed the import gate (server/gate-mark.js): the project
// is untrusted at once, and its next opening runs the gate: what it refuses leaves the project untrusted, what it leaves
// out is taken out, a pull it lets pass leaves the project trusted. Against local bare repositories (no network).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { scratchEnv, POSIX_ONLY } from './server-helpers.js';
import { gitAuthor } from './git-env.js';

let tmp, ws, P, G, open;
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-gate-mark-'));
  ws = process.env.SILINX_WORKSPACE;
  gitAuthor(tmp, { HOME: tmp });
  P = await import('../server/projects.js');
  G = await import('../server/git.js');
  G.GIT_TESTING.localRemotes = true;
  const { migrateOnOpen } = await import('../server/bench-migrate.js');
  open = async name => (await migrateOnOpen(P, name))?.moved ?? null;
});
after(() => { G.GIT_TESTING.localRemotes = false; fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

// the pull in a process of its own, ended (SIGKILL) as the gate looks at the first file that came
const CHILD = `
import fsp from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
const [server, name, last] = process.argv.slice(1), was = fsp.lstat;
fsp.lstat = async (p, ...a) => { if (String(p).endsWith(last)) { process.kill(process.pid, 'SIGKILL'); for (;;); } return was.call(fsp, p, ...a); };
syncBuiltinESMExports();
const G = await import(server + 'git.js');
G.GIT_TESTING.localRemotes = true;
await G.gitPull(name);
`;
const pullStopped = (name, last) => new Promise(done => execFile(process.execPath, ['--input-type=module', '-e', CHILD, new URL('../server/', import.meta.url).href, name, last],
  { env: process.env }, (x, out, err) => done(x?.signal === 'SIGKILL' ? 'stopped' : `not stopped: ${err}`)));

// a trusted project `name` with its repository, and another's clone of it: push(files) commits them there
async function pair(name) {
  const bare = path.join(tmp, `${name}.git`), theirs = path.join(tmp, `${name}-theirs`);
  fs.mkdirSync(bare);
  sh(bare, 'init', '--quiet', '--bare', '-b', 'main');
  await P.createProject({ name, template: 'gates-fpga' });
  await G.gitInit(name, { remote: bare });
  const dir = path.join(ws, name);
  sh(dir, 'add', '--all', '.'); sh(dir, 'commit', '--quiet', '-m', 'Gates'); sh(dir, 'push', '--quiet', '-u', 'origin', 'HEAD');
  sh(tmp, 'clone', '--quiet', bare, theirs);
  return { dir, push: files => {
    for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(theirs, f)), { recursive: true }); fs.writeFileSync(path.join(theirs, f), text); }
    sh(theirs, 'add', '--all', '--force', '.'); sh(theirs, 'commit', '--quiet', '-m', 'More'); sh(theirs, 'push', '--quiet');
  } };
}
const trusted = async name => (await P.readProject(name)).trusted !== false;
const mark = dir => path.join(dir, '.git', 'silinx-gate.json');

test('regression: a file the gate refuses, the server stopped before the gate: untrusted at once and after the opening, until the user trusts it', { skip: POSIX_ONLY }, async () => {
  const { dir, push } = await pair('Refused');
  push({ 'src/bad.vhd': 'entity bad is\0 end;\n' });
  assert.equal(await trusted('Refused'), true);
  assert.equal(await pullStopped('Refused', 'bad.vhd'), 'stopped');
  assert.equal(fs.existsSync(path.join(dir, 'src', 'bad.vhd')), true, 'git had written it');
  assert.equal(await trusted('Refused'), false, 'before it opens');
  assert.match(await open('Refused'), /^WARNING: Project "Refused": Pull stopped halfway \(.*src\/bad\.vhd.*\): untrusted until you trust it again\.$/);
  assert.deepEqual([await trusted('Refused'), fs.existsSync(mark(dir)), await open('Refused')], [false, false, null]);
  await P.trustProject('Refused');
  assert.equal(await trusted('Refused'), true);
});

test('a hidden file that came is taken out at the opening, said; a pull the gate lets pass leaves the project trusted, nothing said', { skip: POSIX_ONLY }, async () => {
  const { dir, push } = await pair('Hidden');
  push({ '.vscode/tasks.json': '{}\n', 'src/more.vhd': '-- more\n' });
  assert.equal(await pullStopped('Hidden', 'more.vhd'), 'stopped');
  assert.equal(fs.existsSync(path.join(dir, '.vscode', 'tasks.json')), true);
  assert.match(await open('Hidden'), /^WARNING: \.vscode\/tasks\.json: not pulled into the project: .+$/);
  assert.deepEqual([fs.existsSync(path.join(dir, '.vscode')), fs.existsSync(path.join(dir, 'src', 'more.vhd')), await trusted('Hidden'), fs.existsSync(mark(dir))], [false, true, true, false]);
  push({ 'src/again.vhd': '-- again\n' });
  assert.equal(await pullStopped('Hidden', 'again.vhd'), 'stopped');
  assert.equal(await trusted('Hidden'), false);
  assert.deepEqual([await open('Hidden'), await trusted('Hidden')], [null, true]);
});

test('a pull that ends leaves no mark, one the gate refuses neither; a mark damaged, or of a merge not finished: untrusted, no file touched', async () => {
  const { dir, push } = await pair('Ends');
  push({ 'src/good.vhd': '-- good\n' });
  await G.gitPull('Ends');
  assert.deepEqual([fs.existsSync(mark(dir)), await trusted('Ends')], [false, true]);
  push({ 'src/bad.vhd': 'x\0' });
  await assert.rejects(G.gitPull('Ends'), /nothing was pulled/);
  assert.deepEqual([fs.existsSync(mark(dir)), fs.existsSync(path.join(dir, 'src', 'bad.vhd')), await trusted('Ends')], [false, false, true]);
  const head = sh(dir, 'rev-parse', 'HEAD');
  fs.writeFileSync(mark(dir), '{');
  assert.equal(await open('Ends'), 'WARNING: Project "Ends": Pull stopped halfway (its mark cannot be read): untrusted until you trust it again.');
  assert.deepEqual([await trusted('Ends'), fs.existsSync(mark(dir)), sh(dir, 'rev-parse', 'HEAD')], [false, false, head]);
});

test('a git worktree, whose .git is a file: the mark in the folder it names, the stop seen, the user\'s trust taken; one that cannot be written refuses the pull', { skip: POSIX_ONLY }, async () => {
  const { push } = await pair('Whole');
  const main = path.join(tmp, 'Whole-main'), dir = path.join(ws, 'Tree');
  sh(tmp, 'clone', '--quiet', path.join(tmp, 'Whole.git'), main);
  sh(main, 'switch', '--quiet', '-c', 'aside');
  sh(main, 'worktree', 'add', '--quiet', dir, 'main');
  assert.equal(fs.statSync(path.join(dir, '.git')).isFile(), true);
  await P.trustProject('Tree');
  assert.equal(await trusted('Tree'), true);
  const at = path.join(sh(dir, 'rev-parse', '--absolute-git-dir').trim(), 'silinx-gate.json');
  push({ 'src/bad.vhd': 'x\0' });
  assert.equal(await pullStopped('Tree', 'bad.vhd'), 'stopped');
  assert.deepEqual([fs.existsSync(at), await trusted('Tree')], [true, false]);
  assert.match(await open('Tree'), /^WARNING: Project "Tree": Pull stopped halfway \(.*bad\.vhd.*\): untrusted until you trust it again\.$/);
  assert.equal(await trusted('Tree'), false);
  await P.trustProject('Tree');
  assert.deepEqual([await trusted('Tree'), await open('Tree'), await trusted('Tree')], [true, null, true]);
  push({ 'src/bad.vhd': '-- good now\n' });
  const folder = path.dirname(at), head = sh(dir, 'rev-parse', 'HEAD');
  fs.chmodSync(folder, 0o555);
  try { await assert.rejects(G.gitPull('Tree'), { message: "git pull: the mark of a command under way could not be written in the repository's git folder (EACCES): nothing was done" }); } finally { fs.chmodSync(folder, 0o755); }
  assert.deepEqual([sh(dir, 'rev-parse', 'HEAD'), await trusted('Tree')], [head, true]);
});

test('a mark nobody can remove: untrusted until the user trusts the project, then trusted for good; another mark is another question', { skip: POSIX_ONLY }, async () => {
  const { dir, push } = await pair('Stuck');
  push({ 'src/bad.vhd': 'x\0' });
  assert.equal(await pullStopped('Stuck', 'bad.vhd'), 'stopped');
  fs.chmodSync(path.join(dir, '.git'), 0o555);
  try {
    assert.match(await open('Stuck'), /untrusted until you trust it again\.$/);
    assert.deepEqual([await trusted('Stuck'), fs.existsSync(mark(dir))], [false, true]);
    await P.trustProject('Stuck');
    assert.deepEqual([await trusted('Stuck'), await open('Stuck'), await trusted('Stuck'), fs.existsSync(mark(dir))], [true, null, true, true]);
  } finally { fs.chmodSync(path.join(dir, '.git'), 0o755); }
  fs.writeFileSync(mark(dir), fs.readFileSync(mark(dir), 'utf8').replace(/"time":\d+/, '"time":1'));
  assert.equal(await trusted('Stuck'), false);
});

test('the mark of a command under way in another process is no stop: trusted as before, left there, another command refused, nothing made untrusted; once that process is gone it is one', { skip: POSIX_ONLY }, async () => {
  const { dir, push } = await pair('Live');
  push({ 'src/bad.vhd': 'x\0' });
  assert.equal(await pullStopped('Live', 'bad.vhd'), 'stopped');
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }), gone = new Promise(r => other.on('exit', r));
  try {
    const m = { ...JSON.parse(fs.readFileSync(mark(dir), 'utf8')), pid: other.pid, time: Date.now() };
    fs.writeFileSync(mark(dir), JSON.stringify(m));
    assert.deepEqual([await trusted('Live'), await open('Live'), fs.existsSync(mark(dir))], [true, null, true]);
    await assert.rejects(G.gitPull('Live'), { message: 'another git command of Silinx is under way in this repository', status: 409 });
    assert.deepEqual([await trusted('Live'), fs.existsSync(path.join(dir, P.CLONE_TRUST)), JSON.parse(fs.readFileSync(mark(dir), 'utf8'))], [true, false, m]);
  } finally { other.kill('SIGKILL'); await gone; }
  assert.equal(await trusted('Live'), false);
  assert.match(await open('Live'), /untrusted until you trust it again\.$/);
});

test('two projects in the workspace\'s repository: all untrusted till the gate runs, then those a refused pull changed or brought; one it did not change trusted again; one trusted alone', { skip: POSIX_ONLY }, async () => {
  const own = process.env.SILINX_WORKSPACE, many = path.join(tmp, 'many'), bare = path.join(tmp, 'many.git'), theirs = path.join(tmp, 'many-theirs');
  fs.mkdirSync(many); fs.mkdirSync(bare);
  process.env.SILINX_WORKSPACE = many;
  try {
    for (const n of ['A', 'B', 'D', 'E']) await P.createProject({ name: n, template: 'gates-fpga' });
    sh(bare, 'init', '--quiet', '--bare', '-b', 'main');
    sh(many, 'init', '--quiet', '-b', 'main'); sh(many, 'add', '--all', '.'); sh(many, 'commit', '--quiet', '-m', 'Two');
    sh(many, 'remote', 'add', 'origin', bare); sh(many, 'push', '--quiet', '-u', 'origin', 'main');
    sh(tmp, 'clone', '--quiet', bare, theirs);
    fs.writeFileSync(path.join(theirs, 'A', 'bad.vhd'), 'x\0');
    fs.writeFileSync(path.join(theirs, 'B', 'good.vhd'), '-- good\n');
    fs.cpSync(path.join(theirs, 'B'), path.join(theirs, 'C'), { recursive: true });
    sh(theirs, 'add', '--all', '.'); sh(theirs, 'commit', '--quiet', '-m', 'More'); sh(theirs, 'push', '--quiet');
    assert.equal(await pullStopped('B', 'bad.vhd'), 'stopped');
    const all = async () => Object.fromEntries(await Promise.all(['A', 'B', 'C', 'D', 'E'].map(async n => [n, await trusted(n)])));
    assert.deepEqual(await all(), { A: false, B: false, C: false, D: false, E: false });
    await P.trustProject('D');   // (it alone, the mark there for the others)
    assert.deepEqual(await all(), { A: false, B: false, C: false, D: true, E: false });
    const said = await open('B');
    assert.match(said, /Project "A": Pull stopped halfway \(.*A\/bad\.vhd.*\)/);
    assert.deepEqual([await all(), fs.existsSync(mark(many))], [{ A: false, B: false, C: false, D: true, E: true }, false]);
  } finally { process.env.SILINX_WORKSPACE = own; }
});

test('regression: a mark of another computer, on one shared folder, is of a command that may be under way: untrusted meanwhile, never settled nor removed by an opening here, whatever has come so far; gone once that command ends', async () => {
  const { dir } = await pair('Shared');
  const status = createHash('sha256').update(sh(dir, 'status', '--porcelain=v1', '-z', '--untracked-files=all')).digest('hex');
  const m = JSON.stringify({ version: 1, op: 'pull', before: sh(dir, 'rev-parse', 'HEAD').trim(), had: ['shared'], status, pid: process.pid, host: 'another-computer', time: Date.now() });
  fs.writeFileSync(mark(dir), m);
  // (its pull still fetching: no file has come)
  const said = 'WARNING: Project "Shared": a Pull that another computer began may be under way: untrusted until it ends, or until you trust it again.';
  assert.deepEqual([await trusted('Shared'), await open('Shared'), await trusted('Shared')], [false, said, false]);
  assert.equal(fs.readFileSync(mark(dir), 'utf8'), m);
  // (then its files come)
  fs.writeFileSync(path.join(dir, 'bad.vhd'), 'x\0');
  assert.deepEqual([await trusted('Shared'), await open('Shared')], [false, said]);
  await assert.rejects(G.gitPull('Shared'), { message: 'a git command of Silinx that another computer began may be under way in this repository', status: 409 });
  assert.equal(fs.readFileSync(mark(dir), 'utf8'), m);
  fs.rmSync(mark(dir));
  assert.deepEqual([await trusted('Shared'), await open('Shared')], [true, null]);
});

test('a mark of another computer that never ends: the project trusted by the user, the mark kept; the next command there runs, and leaves untrusted the others of its repository', async () => {
  const own = process.env.SILINX_WORKSPACE, many = path.join(tmp, 'left'), bare = path.join(tmp, 'left.git');
  fs.mkdirSync(many); fs.mkdirSync(bare);
  process.env.SILINX_WORKSPACE = many;
  try {
    for (const n of ['A', 'B']) await P.createProject({ name: n, template: 'gates-fpga' });
    sh(bare, 'init', '--quiet', '--bare', '-b', 'main');
    sh(many, 'init', '--quiet', '-b', 'main'); sh(many, 'add', '--all', '.'); sh(many, 'commit', '--quiet', '-m', 'Two');
    sh(many, 'remote', 'add', 'origin', bare); sh(many, 'push', '--quiet', '-u', 'origin', 'main');
    const text = JSON.stringify({ version: 1, op: 'pull', before: sh(many, 'rev-parse', 'HEAD').trim(), had: ['a', 'b'], status: 'x', pid: 1, host: 'another-computer', time: 0 });
    fs.writeFileSync(mark(many), text);
    const all = async () => [await trusted('A'), await trusted('B')];
    assert.deepEqual(await all(), [false, false]);
    await P.trustProject('A');
    assert.deepEqual([await all(), await open('A'), fs.readFileSync(mark(many), 'utf8')], [[true, false], null, text]);
    await assert.rejects(G.gitPull('B'), { status: 409 });
    assert.equal((await G.gitPull('A')).upToDate, true);
    assert.deepEqual([await all(), fs.existsSync(mark(many))], [[true, false], false]);
  } finally { process.env.SILINX_WORKSPACE = own; }
});

// (a rename whose server is stopped once the folder has its new name: as its note and its folder are then)
async function renameStopped(from, to) {
  const { folderKey } = await import('../server/trust-store.js');
  const N = await import('../server/change-note.js');
  const root = process.env.SILINX_WORKSPACE, dir = path.join(root, from);
  const id = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')).id ?? null, ino = String(fs.statSync(dir, { bigint: true }).ino);
  assert.equal(await N.noteRename({ ws: folderKey(root), from, to, via: null, ino, id, key: folderKey(dir), trusted: true }), true);
  fs.renameSync(dir, path.join(root, to));
}

test('a project whose pull was stopped, renamed before it opens, or its rename stopped too: untrusted under its new name, said there; the user\'s trust with a mark that stays goes with a rename', { skip: POSIX_ONLY }, async () => {
  for (const [from, rename] of [['Moved', P.renameProject], ['Halted', renameStopped]]) {
    const { push } = await pair(from), to = `${from}2`;
    push({ 'src/bad.vhd': 'x\0' });
    assert.equal(await pullStopped(from, 'bad.vhd'), 'stopped');
    await rename(from, to);
    assert.equal(await trusted(to), false, to);
    assert.match(await open(to), /: Pull stopped halfway \(.*src\/bad\.vhd.*\): untrusted until you trust it again\.$/m);
    assert.deepEqual([await trusted(to), await open(to), await trusted(to)], [false, null, false]);
    await P.trustProject(to);
    assert.equal(await trusted(to), true);
  }
  // (another computer's mark, never settled here: it goes with the folder; then the user's trust with it)
  const { dir } = await pair('Far'), m = JSON.stringify({ version: 1, op: 'pull', before: null, had: ['far'], status: 'x', pid: 1, host: 'another-computer', time: 0 });
  fs.writeFileSync(mark(dir), m);
  await P.renameProject('Far', 'Far2');
  assert.equal(await trusted('Far2'), false);
  await P.trustProject('Far2');
  await P.renameProject('Far2', 'Far3');
  assert.deepEqual([await trusted('Far3'), fs.readFileSync(mark(path.join(ws, 'Far3')), 'utf8')], [true, m]);
  await P.createProject({ name: 'Far2', template: 'gates-fpga' });
  fs.mkdirSync(path.join(ws, 'Far2', '.git')); fs.writeFileSync(mark(path.join(ws, 'Far2')), m);
  assert.equal(await trusted('Far2'), false, 'the old name keeps no trust');
});

test('regression: a project of the workspace\'s repository renamed while another computer\'s mark is there, or its rename stopped: its own mark goes with its name, untrusted once that one is gone; renamed after a stop here, the gate runs first', { skip: POSIX_ONLY }, async () => {
  const own = process.env.SILINX_WORKSPACE, many = path.join(tmp, 'named'), bare = path.join(tmp, 'named.git'), theirs = path.join(tmp, 'named-theirs');
  fs.mkdirSync(many); fs.mkdirSync(bare);
  process.env.SILINX_WORKSPACE = many;
  try {
    for (const n of ['A', 'B', 'C', 'D']) await P.createProject({ name: n, template: 'gates-fpga' });
    sh(bare, 'init', '--quiet', '--bare', '-b', 'main');
    sh(many, 'init', '--quiet', '-b', 'main'); sh(many, 'add', '--all', '.'); sh(many, 'commit', '--quiet', '-m', 'Four');
    sh(many, 'remote', 'add', 'origin', bare); sh(many, 'push', '--quiet', '-u', 'origin', 'main');
    sh(tmp, 'clone', '--quiet', bare, theirs);
    fs.writeFileSync(path.join(theirs, 'A', 'bad.vhd'), 'x\0');
    sh(theirs, 'add', '--all', '.'); sh(theirs, 'commit', '--quiet', '-m', 'More'); sh(theirs, 'push', '--quiet');
    assert.equal(await pullStopped('B', 'bad.vhd'), 'stopped');
    // (B's name free: A takes a name that was there as the pull began)
    await P.deleteProject('B');
    await P.renameProject('A', 'B');
    assert.deepEqual([await trusted('B'), await trusted('C'), fs.existsSync(mark(many))], [false, true, false]);
    assert.match(await open('B'), /^WARNING: Project "A": Pull stopped halfway \(.*A\/bad\.vhd.*\): untrusted until you trust it again\.$/);
    fs.writeFileSync(mark(many), JSON.stringify({ version: 1, op: 'pull', before: null, had: ['b', 'c', 'd'], status: 'x', pid: 1, host: 'another-computer', time: 0 }));
    await P.renameProject('C', 'E');
    assert.deepEqual([await trusted('E'), await trusted('D')], [false, false]);
    fs.rmSync(mark(many));
    assert.deepEqual([await trusted('E'), await trusted('D')], [false, true]);
    await renameStopped('E', 'F');
    await P.listProjects();
    assert.equal(await trusted('F'), false);
  } finally { process.env.SILINX_WORKSPACE = own; }
});

test('regression: the user\'s trust with a mark that stays, when a rename is taken back, cannot be put back, or is cut short with another folder put at its old name: with its own project, never for another at the other name', async () => {
  const fsp = (await import('node:fs')).promises, trust = await import('../server/trust-store.js');
  const N = await import('../server/change-note.js');
  const backups = await import('../server/backup-store.js');
  const own = process.env.SILINX_WORKSPACE, many = path.join(tmp, 'kept'), at = n => path.join(many, n), rename = fsp.rename;
  fs.mkdirSync(many);
  process.env.SILINX_WORKSPACE = many;
  try {
    sh(many, 'init', '--quiet', '-b', 'main');
    for (const n of ['A', 'C', 'E']) await P.createProject({ name: n, template: 'gates-fpga' });
    fs.writeFileSync(mark(many), JSON.stringify({ version: 1, op: 'pull', before: null, had: ['a', 'c', 'e'], status: 'x', pid: 1, host: 'another-computer', time: 0 }));
    for (const n of ['A', 'C', 'E']) { await P.trustProject(n); await backups.record(at(n), 'export'); }
    // (the back-ups' record, moved last, refused)
    const refused = async (from, to) => {
      fsp.rename = async (a, b) => { if (path.basename(String(b)) === 'backups.json') throw Object.assign(new Error('full'), { code: 'ENOSPC' }); return rename(a, b); };
      try { await assert.rejects(P.renameProject(from, to)); } finally { fsp.rename = rename; }
    };
    await refused('A', 'B');
    await P.createProject({ name: 'B', template: 'gates-fpga' });
    assert.deepEqual([await trusted('A'), await trusted('B')], [true, false], 'taken back');
    // (its folder not put back: under its new name, the trust with it)
    P.RENAME_TESTING.failUndo = true;
    try { await refused('C', 'D'); } finally { P.RENAME_TESTING.failUndo = false; }
    fs.cpSync(at('B'), at('C'), { recursive: true });
    await P.listProjects();
    await trust.record(at('C'), JSON.parse(fs.readFileSync(path.join(at('C'), 'silinx.json'), 'utf8')).id ?? null);
    assert.deepEqual([await trusted('D'), await trusted('C')], [true, false], 'not put back');
    // (stopped once the trust record had moved)
    const key = trust.folderKey(at('E')), id = JSON.parse(fs.readFileSync(path.join(at('E'), 'silinx.json'), 'utf8')).id ?? null;
    assert.equal(await N.noteRename({ ws: trust.folderKey(many), from: 'E', to: 'F', via: null, ino: String(fs.statSync(at('E'), { bigint: true }).ino), id, key, trusted: true }), true);
    fs.renameSync(at('E'), at('F'));
    await trust.move(key, at('F'));
    fs.cpSync(at('B'), at('E'), { recursive: true });
    await P.listProjects();
    await trust.record(at('E'), JSON.parse(fs.readFileSync(path.join(at('E'), 'silinx.json'), 'utf8')).id ?? null);
    assert.deepEqual([await trusted('F'), await trusted('E')], [true, false], 'cut short');
  } finally { fsp.rename = rename; process.env.SILINX_WORKSPACE = own; }
});

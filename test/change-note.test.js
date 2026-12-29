// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A change of several steps that a stop of the local server leaves halfway (#11406, #11407, #11517, #11544, server/change-note.js): a file
// and a folder renamed, a file deleted, a new source, a project renamed (its case alone too), the process ended (SIGKILL) before each change of the disk,
// then another server on the same workspace: the project as before or as after, trusted as it was, said when it opens. And what a
// note cannot do: give a trust, reach a file that is not the project's.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { scratchEnv } from './server-helpers.js';
import { endOf, trustMoved } from './stopped-helpers.js';
import { CASES } from './fixtures/module-moves-cases.mjs';

let tmp, P, trust, N, open;
before(async () => {
  tmp = await scratchEnv('silinx-change-note-');
  P = await import('../server/projects.js');
  trust = await import('../server/trust-store.js');
  N = await import('../server/change-note.js');
  const { migrateOnOpen } = await import('../server/bench-migrate.js');
  open = async name => (await migrateOnOpen(P, name))?.moved ?? null;
});
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

const CHILD = `
import fsp from 'node:fs/promises';
import path from 'node:path';
const [server, command, at] = process.argv.slice(1), { stopBefore } = await import(server + '../test/fixtures/stopped/stop.mjs'), stop = stopBefore(at);
const P = await import(server + 'projects.js');
const moving = async () => (await import(server + '../test/fixtures/module-moves-cases.mjs')).CASES[process.env.STOP_MODULE];
const COMMANDS = {
  make: async () => (await moving())?.make(P, 'A') ?? P.createProject({ name: 'A', template: process.env.STOP_TEMPLATE }),
  moved: async () => (await moving()).run({ ...P, commitChange: (await import(server + 'change-note.js')).commitChange }, 'A'),
  file: async () => { const f = (await P.readProject('A')).files[0].path; await P.renameFile('A', f, f.replace(/[^/]+$/, 'moved.vhd')); },
  folder: async () => { const f = path.posix.dirname((await P.readProject('A')).files[0].path); await P.renameFile('A', f, path.posix.join(path.posix.dirname(f), 'other')); },
  remove: async () => P.deleteFile('A', (await P.readProject('A')).files[0].path, { trash: true }),
  add: () => P.writeFile('A', 'src/more/new.vhd', 'entity n is end;\\n'),
  module: async () => {
    const [mod, to, file] = process.env.STOP_MODULE.split(' ');
    await (await import(server + 'rename-module.js')).renameModule({ ...P, commitChange: (await import(server + 'change-note.js')).commitChange }, 'A', mod, to, { to: file });
  },
  library: async () => {
    const [mod, submodules] = process.env.STOP_MODULE.split(' ');
    await (await import(server + '../core/library-moves.js')).moveToLibrary({ ...P, commitChange: (await import(server + 'change-note.js')).commitChange }, 'A', mod, { submodules: submodules === 'all' });
  },
  project: () => P.renameProject('A', 'B'),
  case: () => P.renameProject('A', 'a'),
  look: async () => {
    const { migrateOnOpen } = await import(server + 'bench-migrate.js'), out = [];
    await P.emptyTrash();
    for (const { name } of await P.listProjects()) {
      const said = (await migrateOnOpen(P, name))?.moved ?? null, pj = await P.readProject(name);
      out.push({ name, said, trusted: pj.trusted !== false, missing: (await P.readSources(name)).filter(s => s.missing).map(s => s.path), again: (await migrateOnOpen(P, name))?.moved ?? null });
    }
    console.log(JSON.stringify(out));
  },
};
if (command !== 'look' && command !== 'make') stop.arm();
await COMMANDS[command]();
stop.disarm();
if (command !== 'look') console.log('done ' + stop.count());
process.exit(0);
`;
const SERVER = new URL('../server/', import.meta.url).href;
const run = (command, at, c, { template = 'gates-fpga', module = '' } = {}) => new Promise(done => {
  const e = { ...process.env, STOP_TEMPLATE: template, STOP_MODULE: module, SILINX_WORKSPACE: path.join(c, 'ws'), SILINX_CONFIG_DIR: path.join(c, 'cfg') };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete e[k];
  execFile(process.execPath, ['--input-type=module', '-e', CHILD, SERVER, command, String(at)], { env: e },
    (...r) => done(endOf(...r)));
});
const place = name => { const c = path.join(tmp, name); for (const d of ['ws', 'cfg']) fs.mkdirSync(path.join(c, d), { recursive: true }); return c; };
// what the workspace shows, the hidden files apart
const shown = c => {
  const ws = path.join(c, 'ws');
  return Object.fromEntries(fs.readdirSync(ws, { recursive: true }).map(String).sort()
    .filter(f => !f.split(path.sep).some(p => p.startsWith('.')) && fs.statSync(path.join(ws, f)).isFile()).map(f => [f, fs.readFileSync(path.join(ws, f), 'latin1')]));
};

for (const [command, names, line, opts = {}, dir = command] of [
  ['file', ['A', 'A'], /^Project "A": the rename of \S+ to \S+moved\.vhd, stopped halfway, was finished\.$/],
  ['folder', ['A', 'A'], /^Project "A": the rename of \S+ to \S*other, stopped halfway, was finished\.$/],
  ['remove', ['A', 'A'], /^Project "A": the deletion of \S+, stopped halfway, was finished\.$/],
  ['add', ['A', 'A'], /^Project "A": the addition of src\/more\/new\.vhd, stopped halfway, was finished\.$/],
  // (#11544: Rename Module: its source, its instances in another and the test bench; one drawn, its drawing and its HDL)
  ['module', ['A', 'A'], /^Project "A": the rename of the module debounce to bounce, stopped halfway, was finished\.$/, { template: 'pong-fpga', module: 'debounce bounce basys2/src/bounce.v' }],
  ['module', ['A', 'A'], /^Project "A": the rename of the module speed_ctrl to pace, stopped halfway, was finished\.$/, { template: 'blinky-fpga', module: 'speed_ctrl pace basys2/src/pace.vhd' }, 'drawn'],
  // (#11608: Move to Library: its file, its device listing it; one drawn, its HDL and its test bench; one with its sub-modules)
  ['library', ['A', 'A'], /^Project "A": the move of the module debounce to the Library, stopped halfway, was finished\.$/, { template: 'pong-fpga', module: 'debounce alone' }],
  ['library', ['A', 'A'], /^Project "A": the move of the module traffic to the Library, stopped halfway, was finished\.$/, { template: 'traffic-fpga', module: 'traffic all' }, 'librarydrawn'],
  // (#11619: a module moved or copied to another place: test/fixtures/module-moves-cases.mjs)
  ...['a drawing to another device', 'a drawing to the bench', 'a drawing to a microcontroller', 'Make Local Copy of a drawing', 'Implement in, the bench\'s module', 'Remove with local copies, a drawing deleted', 'Convert to Schematic, a module of a file of two', 'Change of an FPGA for another family, in Verilog, a device alone'].map((module, i) => ['moved', ['A', 'A'],
    new RegExp(`^Project "A": ${CASES[module].what}, stopped halfway, was finished\\.$`), { module }, `moved${i}`]),
  ['project', ['A', 'B'], /^Project "B": its rename from "A", stopped halfway, was finished\.$/],
  ['case', ['A', 'a'], /^Project "a": its rename from "A", stopped halfway, was finished\.$/],
]) test(`the server stopped at each change of the disk: ${command}${opts.module ? ` ${opts.module}` : ''}: the project as before or as after, trusted, its files there; said once`, { timeout: 300_000 }, async () => {
  const whole = place(`${dir}-0`);
  assert.match(await run('make', 0, whole, opts), /^done/);
  const base = place(`${dir}-base`), copy = (from, to) => {
    fs.rmSync(to, { recursive: true, force: true });
    fs.cpSync(from, to, { recursive: true });
    trustMoved(path.join(to, 'cfg'), path.join(from, 'ws'), path.join(to, 'ws'));
  };
  copy(whole, base);
  const was = shown(whole), n = Number(/^done (\d+)$/.exec(await run(command, 0, whole, opts))?.[1]);
  assert.ok(n >= 4, `${n} changes`);
  const now = shown(whole);
  assert.deepEqual(JSON.parse(await run('look', 0, whole)), [{ name: names[1], said: null, trusted: true, missing: [], again: null }]);
  const points = Array.from({ length: n }, (_, i) => i + 1);
  let finished = 0;
  await Promise.all([0, 1, 2].map(async () => {
    for (let k; (k = points.shift());) {
      const c = path.join(tmp, `${dir}-${k}`), what = `stopped before change ${k} of ${n}`;
      copy(base, c);
      assert.equal(await run(command, k, c, opts), 'stopped', what);
      const [p, ...more] = JSON.parse(await run('look', 0, c)), at = JSON.stringify(shown(c));
      assert.deepEqual([more, p.trusted, p.missing, p.again], [[], true, [], null], what);
      const done = at === JSON.stringify(now);
      assert.ok(done || at === JSON.stringify(was), `${what}: neither the project of before nor the one of after`);
      assert.equal(p.name, names[done ? 1 : 0], what);
      if (p.said) { finished++; assert.match(p.said, line, what); assert.ok(done, what); }
      fs.rmSync(c, { recursive: true, force: true });
    }
  }));
  assert.ok(finished > 0, 'one of them finished at the opening');
});

const ws = () => process.env.SILINX_WORKSPACE;
const noteOf = name => path.join(ws(), name, '.silinx', 'change.json');
// (a note as this computer writes it, signed; a text as it is)
const put = async (name, note) => { const { version, ...n } = note; fs.mkdirSync(path.dirname(noteOf(name)), { recursive: true }); fs.writeFileSync(noteOf(name), typeof note === 'string' ? note : await N.noteText(name, { ...n, ...(version === 1 ? {} : { version }) })); };

test('#11406 a note deletes nothing and reaches no other file: one that says so by hand, damaged, of what is still there', async () => {
  await P.createProject({ name: 'Hand', template: 'gates-fpga' });
  fs.writeFileSync(path.join(ws(), 'outside.txt'), 'x');
  const files = () => fs.readdirSync(ws(), { recursive: true }).map(String).filter(f => !f.endsWith('change.json')).sort(), pj = await P.readProject('Hand'), first = pj.files[0].path;
  await put('Hand', 'x');
  await open('Hand');
  const was = files(), text = fs.readFileSync(path.join(ws(), 'Hand', 'silinx.json'), 'utf8');
  for (const note of ['{', 'null', '[]', {}, { version: 2, op: 'delete', path: first }, { version: 1, op: 'delete', path: first }, { version: 1, op: 'delete', path: '../outside.txt' }, { version: 1, op: 'delete', path: 'silinx.json' },
    { version: 1, op: 'add', path: first }, { version: 1, op: 'add', path: 'src/gone.vhd' }, { version: 1, op: 'add', path: '../outside.txt' }, { version: 1, op: 'add', path: 'silinx.json' }, { version: 1, op: 'add' },
    { version: 1, op: 'rename', from: '../gone', to: '../outside.txt' }, { version: 1, op: 'rename', from: first, to: '.silinx/change.json' }, { version: 1, op: 'rename', from: first, to: 7 }]) {
    await put('Hand', note);
    assert.equal(await open('Hand'), null, JSON.stringify(note));
    assert.deepEqual([files(), fs.readFileSync(path.join(ws(), 'Hand', 'silinx.json'), 'utf8'), fs.existsSync(noteOf('Hand'))], [was, text, false], JSON.stringify(note));
  }
});

test('#11517 only a new source is noted, and its note goes with it: not one written over, nor a file the project does not list', async () => {
  await P.createProject({ name: 'New', template: 'gates-fpga' });
  const first = (await P.readProject('New')).files[0].path, seen = [], was = fsp.writeFile, open_ = fsp.open;
  const { syncBuiltinESMExports } = await import('node:module'), look = p => { if (/change\.json/.test(String(p))) seen.push(p); };
  fsp.writeFile = (p, ...a) => { look(p); return was.call(fsp, p, ...a); };
  fsp.open = (p, ...a) => { look(p); return open_.call(fsp, p, ...a); };
  syncBuiltinESMExports();
  try {
    await P.writeFile('New', first, '-- over\n');
    await P.writeFile('New', 'notes.txt', 'x');
    assert.equal(seen.length, 0);
    await P.writeFile('New', 'src/n.vhd', 'entity n is end;\n');
    assert.ok(seen.length > 0);
  } finally { fsp.writeFile = was; fsp.open = open_; syncBuiltinESMExports(); }
  assert.deepEqual([fs.existsSync(noteOf('New')), (await P.readProject('New')).files.some(f => f.path === 'src/n.vhd'), await open('New')], [false, true, null]);
});

test('#11406 a rename whose description cannot be saved at the opening: moved back, a warning; a change done keeps no note', async () => {
  await P.createProject({ name: 'Back', template: 'gates-fpga' });
  const from = (await P.readProject('Back')).files[0].path, to = from.replace(/[^/]+$/, 'new.vhd'), at = p => path.join(ws(), 'Back', p);
  await P.renameFile('Back', from, to);
  assert.equal(fs.existsSync(noteOf('Back')), false);
  await P.renameFile('Back', to, from);
  fs.renameSync(at(from), at(to));
  await put('Back', { version: 1, op: 'rename', from, to });
  const text = fs.readFileSync(at('silinx.json'), 'utf8');
  fs.writeFileSync(at('silinx.json'), '<<<<<<< a conflict');   // (no description: nothing is saved over it)
  const line = (await N.settleOnOpen('Back')).join('\n');
  assert.match(line, /^WARNING: Project "Back": the rename of \S+ to \S+new\.vhd, stopped halfway, could not be finished \([\s\S]+\): taken back\.$/);
  assert.deepEqual([fs.existsSync(at(from)), fs.existsSync(at(to)), fs.existsSync(noteOf('Back'))], [true, false, false]);
  fs.writeFileSync(at('silinx.json'), text);
  assert.deepEqual((await P.readSources('Back')).filter(s => s.missing), []);
});

// the state a stop leaves after the folder of `from` moved to `to`: its note, its trust record still the old folder's
async function halfway(from, to) {
  const dir = path.join(ws(), from), id = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')).id ?? null;
  const note = { ws: trust.folderKey(ws()), from, to, via: null, ino: String(fs.statSync(dir, { bigint: true }).ino), id, key: trust.folderKey(dir) };
  fs.renameSync(dir, path.join(ws(), to));
  assert.equal(await N.noteRename(note), true);
  return note;
}

test('#11407 a note gives no trust: an untrusted project stays so, another folder at the new name gets none, nor one beside the old name again', async () => {
  await P.createProject({ name: 'Theirs', template: 'gates-fpga', fromOutside: true });
  await halfway('Theirs', 'Theirs2');
  await P.listProjects();
  assert.deepEqual([(await P.readProject('Theirs2')).trusted, trust.isRecorded(path.join(ws(), 'Theirs2'))], [false, false]);
  // (another folder, the project's own copy, at the new name)
  await P.createProject({ name: 'Mine', template: 'gates-fpga' });
  await halfway('Mine', 'Mine2');
  fs.cpSync(path.join(ws(), 'Mine2'), path.join(ws(), 'copy'), { recursive: true });
  fs.renameSync(path.join(ws(), 'Mine2'), path.join(tmp, 'away'));
  fs.renameSync(path.join(ws(), 'copy'), path.join(ws(), 'Mine2'));
  await P.listProjects();
  assert.equal((await P.readProject('Mine2')).trusted, false);
  assert.equal(N.notedRenames(trust.folderKey(ws())).length, 0);
  // (a folder at the old name again: neither touched)
  await P.createProject({ name: 'Two', template: 'gates-fpga' });
  await halfway('Two', 'Two2');
  fs.cpSync(path.join(ws(), 'Two2'), path.join(ws(), 'Two'), { recursive: true });
  await P.listProjects();
  assert.equal((await P.readProject('Two2')).trusted, false);
  assert.equal(JSON.parse(fs.readFileSync(path.join(ws(), 'Two2', 'silinx.json'), 'utf8')).name, 'Two');
});

test('#11407 a step that fails at the settling: all taken back, the old name, trusted, a warning', async () => {
  for (const at of ['mark', 'files', 'json']) {
    const from = `Old-${at}`, to = `New-${at}`;
    await P.createProject({ name: from, template: 'gates-fpga' });
    await halfway(from, to);
    P.RENAME_TESTING.failAt = at;
    try { await P.settleRenames(); } finally { P.RENAME_TESTING.failAt = null; }
    assert.deepEqual([fs.existsSync(path.join(ws(), from)), fs.existsSync(path.join(ws(), to))], [true, false], at);
    assert.equal(await open(from), `WARNING: Project "${from}": its rename to "${to}", stopped halfway, could not be finished (rename failed (test)): taken back.`);
    const pj = await P.readProject(from);
    assert.deepEqual([pj.trusted !== false, JSON.parse(fs.readFileSync(path.join(ws(), from, 'silinx.json'), 'utf8')).name], [true, from], at);
  }
});

test('a rename stopped once its trust record was moved, taken back at the settling: trusted under its old name, and nothing put at the new one is', async () => {
  const put = (name, id) => {   // (another program's: a folder with a project of its own, never trusted here)
    fs.mkdirSync(path.join(ws(), name));
    fs.writeFileSync(path.join(ws(), name, 'silinx.json'), JSON.stringify({ format: 6, name, files: [], ...(id && { id }) }));
  };
  const id = '33333333-0000-4000-8000-000000000001', another = '33333333-0000-4000-8000-000000000002';
  let i = 0;
  // (the project's own id or none; the other's; whether it was trusted, else a record left at the new name is another's)
  for (const own of [null, id]) for (const other of [another, null]) for (const trusted of [true, false]) {
    const from = `Was${++i}`, to = `Now${i}`, what = JSON.stringify({ own, other, trusted }), file = path.join(ws(), from, 'silinx.json');
    await P.createProject({ name: from, template: 'gates-fpga', fromOutside: !trusted });
    if (own) fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), id: own }));
    assert.equal((await P.readProject(from)).trusted !== false, trusted, what);
    const note = await halfway(from, to);
    await N.noteRename({ ...note, trusted });
    if (trusted) await trust.move(note.key, path.join(ws(), to)); else await trust.record(path.join(ws(), to));
    P.RENAME_TESTING.failAt = 'json';
    try { await P.settleRenames(); } finally { P.RENAME_TESTING.failAt = null; }
    assert.deepEqual([fs.existsSync(path.join(ws(), from)), fs.existsSync(path.join(ws(), to))], [true, false], what);
    put(to, other);
    assert.equal((await P.readProject(to)).trusted, false, `${what}: another project at the new name`);
    assert.equal((await P.readProject(from)).trusted !== false, trusted, `${what}: under its old name`);
  }
});

test('a rename taken back, stopped between its trust record and its folder: the record is back first, and the next settling finishes it, trusted', async () => {
  await P.createProject({ name: 'Twice', template: 'gates-fpga' });
  const note = await halfway('Twice', 'Twice2'), there = trust.folderKey(path.join(ws(), 'Twice2')), { rename } = fsp, seen = [];
  await N.noteRename({ ...note, trusted: true });
  await trust.move(note.key, path.join(ws(), 'Twice2'));
  // (the folder's move back refused, as a stop before it leaves the disk; the records as they are then)
  fsp.rename = async (a, b) => { if (path.basename(String(a)) !== 'Twice2') return rename(a, b); seen.push([trust.hasKey(note.key), trust.hasKey(there)]); throw Object.assign(new Error('busy'), { code: 'EBUSY' }); };
  P.RENAME_TESTING.failAt = 'json';
  try { await P.settleRenames(); } finally { P.RENAME_TESTING.failAt = null; fsp.rename = rename; }
  assert.ok(seen.length > 0 && seen.every(([old, now]) => old && !now), JSON.stringify(seen));
  assert.equal(await open('Twice2'), 'Project "Twice2": its rename from "Twice", stopped halfway, was finished.');
  assert.equal((await P.readProject('Twice2')).trusted !== false, true);
  assert.deepEqual([trust.hasKey(note.key), trust.hasKey(there)], [false, true]);
});

test('a rename stopped before its trust record was moved, another project put at the old name since: the record is with the rename\'s own folder, or gone; the other\'s never', async () => {
  const id = '55555555-0000-4000-8000-000000000001', another = '55555555-0000-4000-8000-000000000002';
  let i = 0;
  for (const own of [null, id]) for (const other of [another, null]) for (const trusted of [true, false]) for (const hidden of [false, true]) {
    const from = `Left${++i}`, to = `Right${i}`, what = JSON.stringify({ own, other, trusted, hidden }), at = n => path.join(ws(), n), file = path.join(at(from), 'silinx.json');
    await P.createProject({ name: from, template: 'gates-fpga' });
    if (own) fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), id: own }));
    await P.readProject(from);
    const note = await halfway(from, to), via = hidden ? `.rename-${to}-${Date.now()}` : null;
    await N.forgetRename(note);
    await N.noteRename({ ...note, via, trusted });   // (not trusted: a record there that is none of its own)
    if (hidden) fs.renameSync(at(to), at(via));
    fs.mkdirSync(at(from));
    fs.writeFileSync(file, JSON.stringify({ format: 6, name: from, files: [], ...(other && { id: other }) }));
    await P.settleRenames();
    assert.equal((await P.readProject(from)).trusted, false, `${what}: the other project, at the old name`);
    if (!hidden) assert.equal((await P.readProject(to)).trusted !== false, trusted, `${what}: its own, at the new one`);
    assert.equal(N.notedRenames(trust.folderKey(ws())).length, 0, what);
  }
});

test('Rename Project whose folder cannot be put back: its trust record is with the folder, at the new name, not at the old one', async () => {
  // (failed before the record was moved, and after)
  for (const failAt of ['json', null]) {
    const from = failAt ? 'Early' : 'Late', to = `${from}2`, { rename } = fsp;
    await P.createProject({ name: from, template: 'gates-fpga' });
    const key = trust.folderKey(path.join(ws(), from));
    if (!failAt) await (await import('../server/backup-store.js')).record(path.join(ws(), from), 'export');   // (its back-ups' record, moved last: refused)
    fsp.rename = async (a, b) => { if (path.basename(String(a)) === to || (!failAt && path.basename(String(b)) === 'backups.json')) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return rename(a, b); };
    P.RENAME_TESTING.failAt = failAt;
    try { await assert.rejects(P.renameProject(from, to), /putting it back failed too/, from); } finally { P.RENAME_TESTING.failAt = null; fsp.rename = rename; }
    assert.deepEqual([fs.existsSync(path.join(ws(), from)), fs.existsSync(path.join(ws(), to))], [false, true], from);
    assert.deepEqual([trust.hasKey(key), trust.hasKey(trust.folderKey(path.join(ws(), to)))], [false, true], from);
    assert.equal(await open(to), `Project "${to}": its rename from "${from}", stopped halfway, was finished.`);
    assert.equal((await P.readProject(to)).trusted !== false, true, from);
  }
});

test('#10853 GitHub\'s record that cannot be moved at the settling: the rename finished, the warning said as the project opens, the record left whole', async () => {
  const { metaFile } = await import('../server/git-github.js');
  await P.createProject({ name: 'Hub', template: 'gates-fpga' });
  const file = await metaFile('Hub');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '{"repo":"a/b"}');
  await halfway('Hub', 'Hub2');
  const real = fs.promises.rename;
  fs.promises.rename = async (a, b) => { if (String(a).includes('github-git')) throw new Error('no space left'); return real(a, b); };
  try { await P.settleRenames(); } finally { fs.promises.rename = real; }
  assert.deepEqual((await open('Hub2')).split('\n'), ['Project "Hub2": its rename from "Hub", stopped halfway, was finished.',
    "WARNING: the link of 'Hub' to its GitHub repository was not moved to 'Hub2' (no space left): 'Hub2' is no clone of it, and a new project named 'Hub' would be."]);
  assert.deepEqual([fs.readFileSync(file, 'utf8'), fs.existsSync(await metaFile('Hub2')), await open('Hub2')], ['{"repo":"a/b"}', false, null]);
});

test('#10853 a project\'s rename that can be neither finished nor put back: its note kept, said at each opening under the name its folder has, the other renames settled; then finished', async () => {
  await P.createProject({ name: 'Other', template: 'gates-fpga' });
  for (const name of ['Stuck', 'After']) await P.createProject({ name, template: 'gates-fpga' });
  for (const name of ['Stuck', 'After']) await halfway(name, `${name}2`);
  const { projectRenameUnsettled } = await import('../core/change-note.js');
  const { rename, readdir } = fsp, stuck = p => path.basename(String(p)) === 'Stuck2', refused = code => { throw Object.assign(new Error('busy'), { code }); };
  fsp.rename = async (a, b) => (stuck(a) ? refused('EPERM') : rename(a, b));
  fsp.readdir = async (d, ...o) => (stuck(d) ? refused('EIO') : readdir(d, ...o));
  try {
    const line = projectRenameUnsettled('Stuck2', 'Stuck', 'Stuck2', 'EIO', 'Stuck2 → Stuck (EPERM)');
    for (let i = 0; i < 2; i++) assert.deepEqual(await N.settleOnOpen('Stuck2'), [line], 'each time');
    assert.deepEqual(await N.settleOnOpen('Other'), [], 'another project\'s opening: nothing');
    assert.deepEqual(await N.settleOnOpen('After2'), ['Project "After2": its rename from "After", stopped halfway, was finished.']);
    assert.deepEqual(N.notedRenames(trust.folderKey(ws())).map(r => r.from), ['Stuck']);
  } finally { Object.assign(fsp, { rename, readdir }); }
  assert.equal(await open('Stuck2'), 'Project "Stuck2": its rename from "Stuck", stopped halfway, was finished.');
  assert.deepEqual([await open('Stuck2'), N.notedRenames(trust.folderKey(ws())).length], [null, 0]);
});

test('#10853 a rename of the case alone left under its hidden name, that no list shows: said as any project opens, with the folder to look at', async () => {
  await P.createProject({ name: 'Any', template: 'gates-fpga' });
  await P.createProject({ name: 'Caso', template: 'gates-fpga' });
  const dir = path.join(ws(), 'Caso'), via = '.rename-CASO-1', id = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')).id ?? null;
  await N.noteRename({ ws: trust.folderKey(ws()), from: 'Caso', to: 'CASO', via, ino: String(fs.statSync(dir, { bigint: true }).ino), id, key: trust.folderKey(dir) });
  fs.renameSync(dir, path.join(ws(), via));
  const { rename } = fsp;
  fsp.rename = async (a, b) => { if (path.basename(String(a)) === via) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return rename(a, b); };
  try {
    assert.deepEqual(await N.settleOnOpen('Any'), [`WARNING: Project "CASO": its rename from "Caso" to "CASO", stopped halfway, could be neither finished (EBUSY) nor taken back (${via} → Caso (EBUSY)). To finish it, close the program that has the workspace's folder ${via} open, then open the project again.`]);
  } finally { fsp.rename = rename; }
  assert.deepEqual(await N.settleOnOpen('Any'), [], 'free again: finished, nothing more of it');
  assert.equal(await open('CASO'), 'Project "CASO": its rename from "Caso", stopped halfway, was finished.');
});

test('#10853 a file\'s change that can be neither finished nor taken back at the opening: said, its note kept, finished at the next', async () => {
  await P.createProject({ name: 'Held', template: 'gates-fpga' });
  const from = (await P.readProject('Held')).files[0].path, to = from.replace(/[^/]+$/, 'new.vhd'), at = p => path.join(ws(), 'Held', p);
  const text = fs.readFileSync(at('silinx.json'), 'utf8'), { rename } = fsp;
  const settle = async () => {
    fs.writeFileSync(at('silinx.json'), '<<<<<<< a conflict');   // (nothing is saved over it)
    fsp.rename = async (a, b) => { if (path.basename(String(a)) === 'new.vhd') throw Object.assign(new Error('busy'), { code: 'ENOSPC' }); return rename(a, b); };
    try { return await N.settleOnOpen('Held'); } finally { fsp.rename = rename; fs.writeFileSync(at('silinx.json'), text); }
  };
  fs.renameSync(at(from), at(to));
  await put('Held', { version: 1, op: 'rename', from, to });
  const [said, ...others] = await settle();
  assert.ok(said.startsWith(`WARNING: Project "Held": the rename of ${from} to ${to}, stopped halfway, could be neither finished nor taken back (`), said);
  assert.match(said, /; ENOSPC\): look for both names in its files\. To finish it, check that silinx\.json is whole and can be read and written, then open the project again\.$/);
  assert.deepEqual(others, []);
  assert.deepEqual([fs.existsSync(at(to)), fs.existsSync(noteOf('Held'))], [true, true]);
  assert.equal(await open('Held'), `Project "Held": the rename of ${from} to ${to}, stopped halfway, was finished.`);
  // (a deletion that the description cannot say)
  fs.rmSync(at(to));
  await put('Held', { version: 1, op: 'delete', path: to });
  const [line, ...more] = await settle();
  assert.match(line, /^WARNING: Project "Held": the deletion of \S+new\.vhd, stopped halfway, could not be finished \([\s\S]+\)\. To finish it, check that silinx\.json is whole and can be read and written, then open the project again\.$/);
  assert.deepEqual([more, fs.existsSync(noteOf('Held'))], [[], true]);
});

test('#10853 a Move to Library stopped within one of its files\' moves, that nothing can settle: said once at each opening, both notes kept, finished at the next', async () => {
  const { plannedChange } = await import('../core/whole-change.js');
  const { moveToLibrary } = await import('../core/library-moves.js');
  await P.createProject({ name: 'HeldLib', template: 'pong-fpga' });
  await open('HeldLib');
  const at = p => path.join(ws(), 'HeldLib', p), command = at('.silinx/command.json');
  const { change } = await plannedChange(P, 'HeldLib', { op: 'library', from: 'debounce', to: 'lib' }, W => moveToLibrary(W, 'HeldLib', 'debounce', { submodules: true }));
  const [from, to] = change.moves[0], text = fs.readFileSync(at('silinx.json'), 'utf8');
  fs.mkdirSync(path.dirname(at(to)), { recursive: true });
  fs.renameSync(at(from), at(to));
  await put('HeldLib', { version: 1, op: 'rename', from, to });
  fs.writeFileSync(command, await N.noteText('HeldLib', { change }, '.silinx/command.json'));
  const { rename } = fsp;
  for (const opening of ['first', 'second']) {
    fs.writeFileSync(at('silinx.json'), '<<<<<<< a conflict');   // (nothing is saved over it)
    fsp.rename = async (a, b) => { if (String(a) === at(to)) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return rename(a, b); };
    let lines;
    try { lines = await N.settleOnOpen('HeldLib'); } finally { fsp.rename = rename; fs.writeFileSync(at('silinx.json'), text); }
    assert.equal(lines.length, 1, `${opening}: ${lines.join('\n')}`);
    assert.match(lines[0], /^WARNING: Project "HeldLib": the move of the module debounce to the Library, stopped halfway, could be neither finished nor taken back \([\s\S]+\): look for its files in both places\.$/, opening);
    assert.deepEqual([fs.existsSync(at(to)), fs.existsSync(at(from)), fs.existsSync(noteOf('HeldLib')), fs.existsSync(command)], [true, false, true, true], opening);
  }
  assert.equal(await open('HeldLib'), 'Project "HeldLib": the move of the module debounce to the Library, stopped halfway, was finished.');
  assert.deepEqual([fs.existsSync(noteOf('HeldLib')), fs.existsSync(command)], [false, false]);
});

test('#11619 a Make Local Copy stopped within its new file, that nothing can settle: said once at each opening as a copy, both notes kept, finished at the next', async () => {
  const c = CASES['Make Local Copy'], copy = 'basys2/src/debounce_basys2.v', at = p => path.join(ws(), 'HeldCopy', p), command = at('.silinx/command.json');
  await c.make(P, 'HeldCopy');
  await open('HeldCopy');
  let change = null;
  await c.run({ ...P, commitChange: async (n, x) => { change = x; } }, 'HeldCopy');
  const text = fs.readFileSync(at('silinx.json'), 'utf8');
  fs.writeFileSync(at(copy), change.writes.find(w => w.path === copy).text);
  await put('HeldCopy', { version: 1, op: 'add', path: copy });
  fs.writeFileSync(command, await N.noteText('HeldCopy', { change }, '.silinx/command.json'));
  for (const opening of ['first', 'second']) {
    fs.writeFileSync(at('silinx.json'), '<<<<<<< a conflict');   // (nothing is saved over it)
    const { rm, rename } = fsp, held = f => (...a) => (String(a[0]) === at(copy) ? Promise.reject(Object.assign(new Error('busy'), { code: 'EBUSY' })) : f(...a));
    Object.assign(fsp, { rm: held(rm), rename: held(rename) });
    let lines;
    try { lines = await N.settleOnOpen('HeldCopy'); } finally { Object.assign(fsp, { rm, rename }); fs.writeFileSync(at('silinx.json'), text); }
    assert.equal(lines.length, 1, `${opening}: ${lines.join('\n')}`);
    assert.match(lines[0], /^WARNING: Project "HeldCopy": the copy of the module debounce to basys2, stopped halfway, could be neither finished nor taken back \([\s\S]+\): look for both names in its files\.$/, opening);
    assert.deepEqual([fs.existsSync(at(copy)), fs.existsSync(noteOf('HeldCopy')), fs.existsSync(command)], [true, true, true], opening);
  }
  assert.equal(await open('HeldCopy'), 'Project "HeldCopy": the copy of the module debounce to basys2, stopped halfway, was finished.');
  assert.deepEqual([fs.existsSync(noteOf('HeldCopy')), fs.existsSync(command), (await P.readProject('HeldCopy')).files.some(f => f.path === copy)], [false, false, true]);
});

test('#11407 a rename left halfway is finished before a project is made, imported or cloned at its old name: its trust and its name are its own', async () => {
  const { importXiseProject } = await import('../server/impl-routes.js');
  const { intoNewProjectDir } = await import('../server/new-project-dir.js');
  const XISE = '<?xml version="1.0"?>\n<project xmlns="http://www.xilinx.com/XMLSchema"><files/><properties/></project>\n';
  const ways = {
    made: name => P.createProject({ name }),
    imported: name => importXiseProject(P, name, XISE, {}),
    cloned: name => intoNewProjectDir(P.projectDir(name), async dir => { fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ name })); }),
  };
  for (const [way, make] of Object.entries(ways)) {
    const from = `Was-${way}`, to = `Now-${way}`;
    await P.createProject({ name: from, template: 'gates-fpga' });
    await halfway(from, to);
    await make(from);   // (the projects not listed before)
    assert.deepEqual([(await P.readProject(to)).trusted !== false, JSON.parse(fs.readFileSync(path.join(ws(), to, 'silinx.json'), 'utf8')).name], [true, to], way);
    assert.deepEqual([fs.existsSync(path.join(ws(), from, 'silinx.json')), N.notedRenames(trust.folderKey(ws())).length], [true, 0], way);
    assert.equal(await open(to), `Project "${to}": its rename from "${from}", stopped halfway, was finished.`, way);
  }
});

test('its lines in Portuguese', async () => {
  const M = await import('../core/change-note.js');
  // (the module takes the language from localStorage when it loads)
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
  const { t } = await import('../web/js/i18n.js');
  assert.equal(t(M.changeFinished('A', { op: 'rename', from: 'src/a.vhd', to: 'src/b.vhd' })), 'Projeto "A": a mudança de nome de src/a.vhd para src/b.vhd, parada a meio, foi terminada.');
  assert.equal(t(M.changeFinished('A', { op: 'delete', path: 'src/a.vhd' })), 'Projeto "A": a eliminação de src/a.vhd, parada a meio, foi terminada.');
  assert.equal(t(M.changeFinished('A', { op: 'add', path: 'src/a.vhd' })), 'Projeto "A": a adição de src/a.vhd, parada a meio, foi terminada.');
  assert.equal(t(M.changeTakenBack('A', { op: 'rename', from: 'a.vhd', to: 'b.vhd' }, 'ENOSPC')), 'WARNING: Projeto "A": a mudança de nome de a.vhd para b.vhd, parada a meio, não pôde ser terminada (ENOSPC): foi desfeita.');
  const n = { op: 'module', from: 'old', to: 'now' };
  assert.equal(t(M.changeFinished('A', n)), 'Projeto "A": a mudança de nome do módulo old para now, parada a meio, foi terminada.');
  assert.equal(t(M.changeTakenBack('A', n, 'src/a.v, src/b.v changed since by another program')), 'WARNING: Projeto "A": a mudança de nome do módulo old para now, parada a meio, não pôde ser terminada (alterado entretanto por outro programa: src/a.v, src/b.v): foi desfeita.');
  assert.equal(t(M.changeUnsettled('A', n, 'ENOSPC')), 'WARNING: Projeto "A": a mudança de nome do módulo old para now, parada a meio, não pôde ser terminada nem desfeita (ENOSPC): procure os dois nomes nos seus ficheiros.');
  assert.equal(t('\'src/a.v\' was changed meanwhile (by another window, tab or tool): nothing was renamed; try again'), '\'src/a.v\' foi alterado entretanto (por outra janela, separador ou ferramenta): não foi mudado nenhum nome; tente de novo');
  // (#10853: what the person does, by the system's code)
  const del = { op: 'delete', path: 'src/a.vhd' }, left = 'WARNING: Projeto "A": a eliminação de src/a.vhd, parada a meio, não pôde ser terminada';
  for (const [code, en, pt] of [
    ['ENOSPC', 'free some space on the disk of silinx.json', 'liberte espaço no disco de silinx.json'],
    ['EBUSY', 'close the program that has silinx.json open', 'feche o programa que tem silinx.json aberto'],
    ['EACCES', 'close the program that has silinx.json open, or give back the right to write in it', 'feche o programa que tem silinx.json aberto, ou devolva-lhe o direito de escrita'],
    ['EIO', 'check that silinx.json is whole and can be read and written', 'verifique que silinx.json está completo e pode ser lido e escrito'],
  ]) {
    assert.ok(M.changeLeft('A', del, code, code).endsWith(` could not be finished (${code}). To finish it, ${en}, then open the project again.`), code);
    assert.equal(t(M.changeLeft('A', del, code, code)), `${left} (${code}). Para a terminar, ${pt}, e volte a abrir o projeto.`);
  }
  assert.equal(t(M.changeLeft('A', { op: 'rename', from: 'a.vhd', to: 'b.vhd' }, 'ENOSPC; EPERM', 'ENOSPC')), 'WARNING: Projeto "A": a mudança de nome de a.vhd para b.vhd, parada a meio, não pôde ser terminada nem desfeita (ENOSPC; EPERM): procure os dois nomes nos seus ficheiros. Para a terminar, liberte espaço no disco de silinx.json, e volte a abrir o projeto.');
  assert.equal(t(M.projectRenameUnsettled('B', 'A', 'B', 'EBUSY', 'B → A (EPERM)')), 'WARNING: Projeto "B": a mudança do seu nome de "A" para "B", parada a meio, não pôde ser terminada (EBUSY) nem desfeita (B → A (EPERM)). Para a terminar, feche o programa que tem a pasta B da área de trabalho aberta, e volte a abrir o projeto.');
  assert.equal(t(M.projectRenameFinished('A', 'B')), 'Projeto "B": a mudança do seu nome, antes "A", parada a meio, foi terminada.');
  assert.equal(t(M.projectRenameTakenBack('A', 'B', 'EPERM')), 'WARNING: Projeto "A": a mudança do seu nome para "B", parada a meio, não pôde ser terminada (EPERM): foi desfeita.');
});

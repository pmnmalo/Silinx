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
import { scratchEnv, POSIX_ONLY } from './server-helpers.js';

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
import { syncBuiltinESMExports } from 'node:module';
const [server, command, at] = process.argv.slice(1), root = path.dirname(process.env.SILINX_WORKSPACE);
let armed = false, n = 0;
const change = p => { if (armed && typeof p === 'string' && path.resolve(p).startsWith(root) && ++n === Number(at)) { process.kill(process.pid, 'SIGKILL'); for (;;); } };
for (const f of ['writeFile', 'rename', 'mkdir', 'rm', 'unlink', 'rmdir']) { const was = fsp[f]; fsp[f] = async (...a) => { change(a[0]); return was.apply(fsp, a); }; }
const open = fsp.open;
fsp.open = async (p, flags = 'r', ...rest) => { if (/[wa+]/.test(flags)) change(p); return open.call(fsp, p, flags, ...rest); };
syncBuiltinESMExports();
const P = await import(server + 'projects.js');
const COMMANDS = {
  make: () => P.createProject({ name: 'A', template: process.env.STOP_TEMPLATE }),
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
armed = command !== 'look' && command !== 'make';
await COMMANDS[command]();
armed = false;
if (command !== 'look') console.log('done ' + n);
process.exit(0);
`;
const SERVER = new URL('../server/', import.meta.url).href;
const run = (command, at, c, { template = 'gates-fpga', module = '' } = {}) => new Promise(done => {
  const e = { ...process.env, STOP_TEMPLATE: template, STOP_MODULE: module, SILINX_WORKSPACE: path.join(c, 'ws'), SILINX_CONFIG_DIR: path.join(c, 'cfg') };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete e[k];
  execFile(process.execPath, ['--input-type=module', '-e', CHILD, SERVER, command, String(at)], { env: e },
    (x, out, err) => done(x ? (x.signal === 'SIGKILL' ? 'stopped' : `failed ${err}`) : out.trim()));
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
  ['project', ['A', 'B'], /^Project "B": its rename from "A", stopped halfway, was finished\.$/],
  ['case', ['A', 'a'], /^Project "a": its rename from "A", stopped halfway, was finished\.$/],
]) test(`the server stopped at each change of the disk: ${command}${opts.module ? ` ${opts.module}` : ''}: the project as before or as after, trusted, its files there; said once`, { skip: POSIX_ONLY, timeout: 300_000 }, async () => {
  const whole = place(`${dir}-0`);
  assert.match(await run('make', 0, whole, opts), /^done/);
  const base = place(`${dir}-base`), copy = (from, to) => {
    fs.rmSync(to, { recursive: true, force: true });
    fs.cpSync(from, to, { recursive: true });
    const f = path.join(to, 'cfg', 'trusted-projects.json');   // (the records name the folders: the copy's)
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replaceAll(`${path.sep}${path.basename(from)}${path.sep}ws`, `${path.sep}${path.basename(to)}${path.sep}ws`));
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
  assert.equal(t(M.projectRenameFinished('A', 'B')), 'Projeto "B": a mudança do seu nome, antes "A", parada a meio, foi terminada.');
  assert.equal(t(M.projectRenameTakenBack('A', 'B', 'EPERM')), 'WARNING: Projeto "A": a mudança do seu nome para "B", parada a meio, não pôde ser terminada (EPERM): foi desfeita.');
});

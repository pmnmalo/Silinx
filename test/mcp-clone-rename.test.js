// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The record of a project that the MCP server cloned (#6982, server/mcp-clones.js) and its limit on git_push, as the project is
// renamed: given to the new name before its folder has it, the rename refused when it cannot be written; the same at the settling
// of a rename that a stop left halfway (#11407); a record that is there and cannot be read refuses the push, none at all is no
// clone. Against a local bare repository of the test's own: nothing leaves this computer.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { scratchEnv, ROOT } from './server-helpers.js';
import { gitAuthor } from './git-env.js';

let tmp, bare, records, n = 0, name, to;
const G = await import('../server/git.js');
const P = await import('../server/projects.js');
const C = await import('../server/mcp-clones.js');
const N = await import('../server/change-note.js');
const { renameProjectChecked } = await import('../server/project-rename.js');
const trust = await import('../server/trust-store.js');
const { handle } = await import('../server/mcp.js');
const { default: fsp } = await import('node:fs/promises');
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
async function git(args) {
  const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'git', arguments: args } })).result;
  return { text: r.content[0].text, isError: r.isError };
}
const LIMIT = /was cloned by the MCP server from local\/lab: the MCP pushes such a project only to a repository of mcp\.remotes/;
const refs = () => sh(bare, 'show-ref');
const there = p => fs.existsSync(path.join(process.env.SILINX_WORKSPACE, p));

before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-clone-rename-'));
  gitAuthor(tmp, { HOME: tmp });
  G.GIT_TESTING.localRemotes = true;
  bare = path.join(tmp, 'lab.git');
  fs.mkdirSync(bare);
  sh(bare, 'init', '--quiet', '--bare');
  const seed = path.join(tmp, 'seed');
  fs.cpSync(path.join(ROOT, 'examples', 'gates-fpga'), seed, { recursive: true });
  for (const a of [['init', '--quiet'], ['add', '-A'], ['commit', '--quiet', '-m', 'Starter'], ['push', '--quiet', bare, 'HEAD:main']]) sh(seed, ...a);
  records = path.join(process.env.SILINX_CONFIG_DIR, 'mcp-clones');
});
after(() => { G.GIT_TESTING.localRemotes = false; fs.rmSync(tmp, { recursive: true, force: true }); });
// (each test: a clone of the MCP's with a commit to push)
beforeEach(async () => {
  name = `lab${++n}`; to = `new${n}`;
  assert.equal((await git({ action: 'clone', url: bare, name })).isError, false);
  await P.writeFile(name, 'notes.txt', 'x\n');
  assert.equal((await git({ action: 'commit', project: name, message: 'x' })).isError, false);
});

// (the records' file cannot be written)
const unwritable = t => {
  const open = fsp.open;
  t.mock.method(fsp, 'open', async (f, ...a) => { if (String(f).startsWith(records)) throw Object.assign(new Error(`EACCES: permission denied, open '${f}'`), { code: 'EACCES' }); return open(f, ...a); });
};
const limited = async project => {
  const at = refs(), r = await git({ action: 'push', project });
  assert.equal(r.isError, true, r.text);
  assert.match(r.text, LIMIT);
  assert.equal(refs(), at, 'nothing sent');
};

test('a clone of the MCP\'s renamed: its limit under the new name, none left under the old', async () => {
  assert.deepEqual(await renameProjectChecked(name, to).then(r => [r.name, r.warning]), [to, undefined]);
  await limited(to);
  assert.deepEqual([await C.mcpCloneOf(to), await C.mcpCloneOf(name)], ['local/lab', null]);
  // (its case alone changed)
  await renameProjectChecked(to, to.toUpperCase());
  assert.equal(await C.mcpCloneOf(to.toUpperCase()), 'local/lab');
});

test('its record cannot be written: the rename refused, the reason said, the clone as it was and limited still', async t => {
  unwritable(t);
  await assert.rejects(renameProjectChecked(name, to), { status: 500, message: `the project '${name}' is not renamed: the MCP server's record of the projects it cloned could not be kept (EACCES). Check Silinx's configuration folder, then rename it again.` });
  t.mock.restoreAll();
  assert.deepEqual([there(name), there(to), (await P.readProject(name)).name], [true, false, name]);
  assert.equal(N.notedRenames(trust.folderKey(process.env.SILINX_WORKSPACE)).length, 0);
  await limited(name);
  await renameProjectChecked(name, to);
  await limited(to);
});

test('a later step of the rename fails: all of it back, the record the old name\'s alone; one that cannot be put back limited under both', async () => {
  P.RENAME_TESTING.failAt = 'files';
  try { await assert.rejects(renameProjectChecked(name, to), { message: 'rename failed (test)' }); } finally { P.RENAME_TESTING.failAt = null; }
  assert.deepEqual([there(name), await C.mcpCloneOf(name), await C.mcpCloneOf(to)], [true, 'local/lab', null]);
  Object.assign(P.RENAME_TESTING, { failAt: 'files', failUndo: true });
  try { await assert.rejects(renameProjectChecked(name, to), { halfway: true }); } finally { Object.assign(P.RENAME_TESTING, { failAt: null, failUndo: false }); }
  assert.deepEqual([there(to), await C.mcpCloneOf(name), await C.mcpCloneOf(to)], [true, 'local/lab', 'local/lab']);
  await P.settleRenames();
  assert.deepEqual([there(to), await C.mcpCloneOf(name), await C.mcpCloneOf(to)], [true, null, 'local/lab']);
});

// (the folder moved, then the server stopped: as test/change-note.test.js's)
async function halfway() {
  const dir = P.projectDir(name);
  await N.noteRename({ ws: trust.folderKey(P.workspaceDir()), from: name, to, via: null, ino: String(fs.statSync(dir, { bigint: true }).ino), id: JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')).id ?? null, key: trust.folderKey(dir), trusted: trust.hasKey(trust.folderKey(dir)) });
  fs.renameSync(dir, P.projectDir(to));
}

test('a rename that a stop left halfway: finished with its record; one whose record cannot be written taken back, limited still', async t => {
  await halfway();
  unwritable(t);
  await P.settleRenames();
  t.mock.restoreAll();
  assert.deepEqual([there(name), there(to)], [true, false]);
  await limited(name);
  await halfway();
  await P.settleRenames();
  assert.deepEqual([there(name), there(to), await C.mcpCloneOf(name)], [false, true, null]);
  await limited(to);
});

// (where the clone's two records are: its limit's and its trust's, at the old name and at the new one)
const both = async () => ({ limit: [await C.mcpCloneOf(name), await C.mcpCloneOf(to)].map(Boolean), trust: [name, to].map(n => trust.hasKey(trust.folderKey(P.projectDir(n)))) });

test('a trusted clone whose rename stops or fails: its limit and its trust are with its folder, whichever name it has, and no other project gets its trust', async () => {
  await trust.record(P.projectDir(name));
  const old = { limit: [true, false], trust: [true, false] };
  assert.deepEqual(await both(), old);
  // (a step fails: with the rename, then at the settling of a stopped one, its trust moved before the stop or not)
  P.RENAME_TESTING.failAt = 'json';
  try {
    await assert.rejects(renameProjectChecked(name, to), { message: 'rename failed (test)' });
    assert.deepEqual([there(name), there(to), await both()], [true, false, old]);
    for (const late of [false, true]) {
      await halfway();
      if (late) { await C.copyMcpClone(name, to); await trust.move(trust.folderKey(P.projectDir(name)), P.projectDir(to)); }
      await P.settleRenames();
      assert.deepEqual([there(name), there(to), (await both()).trust, (await both()).limit[0]], [true, false, old.trust, true], `late: ${late}`);
      await limited(name);
    }
    // (its folder cannot be put back: both with it, at the new name)
    P.RENAME_TESTING.failUndo = true;
    await assert.rejects(renameProjectChecked(name, to), { halfway: true });
  } finally { Object.assign(P.RENAME_TESTING, { failAt: null, failUndo: false }); }
  assert.deepEqual([there(name), there(to), await both()], [false, true, { limit: [true, true], trust: [false, true] }]);
  await limited(to);
  // (another project at the old name since: no trust from the note)
  fs.mkdirSync(P.projectDir(name));
  fs.writeFileSync(path.join(P.projectDir(name), 'silinx.json'), JSON.stringify({ format: 6, name, files: [] }));
  await P.settleRenames();
  assert.deepEqual([(await both()).trust, (await both()).limit[1], (await P.readProject(name)).trusted], [[false, true], true, false]);
  await limited(to);
});

test('a record that is there and cannot be read refuses the push and the rename; no file at all is no clone', async t => {
  const file = path.join(records, fs.readdirSync(records).find(f => f.endsWith('.json'))), text = fs.readFileSync(file, 'utf8'), at = refs();
  const rel = `mcp-clones/${path.basename(file)} in Silinx's configuration folder cannot be read`;
  const refused = async why => {
    const r = await git({ action: 'push', project: name });
    assert.deepEqual([r.isError, r.text, refs()], [true, `git: '${name}' is not pushed: whether the MCP server cloned it is not known, as ${rel} (${why}); repair that file, or push the project from the interface (File ▸ Git ▸ Push)`, at]);
    await assert.rejects(renameProjectChecked(name, to), { status: 500, message: new RegExp(`is not renamed: .*\\(${why}\\)`) });
  };
  for (const bad of ['', '{"lab', '[]', 'null', '{"lab1":1}']) {
    fs.writeFileSync(file, bad);
    await refused('damaged');
    assert.equal(fs.readFileSync(file, 'utf8'), bad, 'not written over');
  }
  fs.writeFileSync(file, text);
  const read = fsp.readFile;
  t.mock.method(fsp, 'readFile', async (f, ...a) => { if (f === file) throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); return read(f, ...a); });
  await refused('EACCES');
  t.mock.restoreAll();
  // (a file in the folder's place)
  fs.renameSync(records, `${records}.kept`);
  fs.writeFileSync(records, '');
  await refused('EEXIST');
  fs.rmSync(records);
  // (none: a project the user made)
  assert.equal(await C.mcpCloneOf(name), null);
  await renameProjectChecked(name, to);
  fs.renameSync(`${records}.kept`, records);
  assert.equal(await C.mcpCloneOf(name), 'local/lab');
});

test('a record is on the disk before it takes its file\'s name', async t => {
  const { open, rename } = fsp, steps = [], ours = f => String(f).startsWith(records);
  t.mock.method(fsp, 'open', async (f, ...a) => {
    const fh = await open(f, ...a);
    if (ours(f)) { const { sync } = fh; fh.sync = async () => { steps.push(`flushed ${fs.readFileSync(f, 'utf8').includes('else/lab')}`); return sync.call(fh); }; }
    return fh;
  });
  t.mock.method(fsp, 'rename', async (a, b) => { if (ours(a)) steps.push('renamed'); return rename(a, b); });
  await C.recordMcpClone('another', 'else/lab');
  t.mock.restoreAll();
  assert.deepEqual(steps, ['flushed true', 'renamed']);
  assert.equal(await C.mcpCloneOf('another'), 'else/lab');
});

test('the refusal in Portuguese', async () => {
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
  const { lateDictionaries, t } = await import('../web/js/i18n.js');
  await lateDictionaries;
  const say = why => `the project 'lab' is not renamed: the MCP server's record of the projects it cloned could not be kept (${why}). Check Silinx's configuration folder, then rename it again.`;
  const pt = why => `o projeto 'lab' não é renomeado: o registo do servidor MCP dos projetos que clonou não pôde ser guardado (${why}). Verifique a pasta de configuração do Silinx e renomeie-o de novo.`;
  assert.equal(t(say('EACCES')), pt('EACCES'));
  assert.equal(t(say("mcp-clones/ab12.json in Silinx's configuration folder cannot be read (damaged)")), pt('mcp-clones/ab12.json, na pasta de configuração do Silinx, não pode ser lido (damaged)'));
});

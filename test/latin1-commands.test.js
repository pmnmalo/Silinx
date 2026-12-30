// #9321 A source saved in Latin-1 is read with its accents and saved in its own encoding; one that no longer fits it becomes
// UTF-8, said. #9326 The commands that rewrite or copy a source by its names (Rename Module, a signal's rename, Duplicate, Make Local
// Copy) leave every other byte of one saved in Latin-1 as it was, on the server's store and a workspace folder; a picture
// not duplicated; the MCP's rename_module. Compared by their bytes on the disk.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { folderStore, projectOps } from '../web/js/project-store.js';
import { createHistory } from '../web/js/history.js';
import { localMergeStorage } from '../web/js/merge-local.js';
import { mergeStorage } from '../server/merge-projects.js';
import { renameModule } from '../core/rename-module.js';
import { renameSignalInProject } from '../core/rename-signal-project.js';
import { duplicateSource } from '../core/duplicate-source.js';
import { moveToLibrary, makeLocalCopy } from '../core/library-moves.js';

let tmp;
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-latin1-')); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const SP = await import('../server/projects.js');
const { handle } = await import('../server/mcp.js');

const lat = t => Uint8Array.from(Buffer.from(t, 'latin1'));
const COUNTER = 'library ieee; use ieee.std_logic_1164.all;\nentity counter is port (clk : in std_logic); end counter;\narchitecture rtl of counter is begin end rtl;\n';
const TOP = '-- sele\xe7\xe3o da opera\xe7\xe3o \x80\xff\r\nlibrary ieee; use ieee.std_logic_1164.all;\nentity top is port (c : in std_logic); end top;\narchitecture rtl of top is\nbegin\n  u1 : entity work.counter port map (clk => c);  -- c\xf3pia\nend rtl;\n';
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0xff, 0xfe, 1]);

let n = 0;
const STORES = {
  async server() {
    const name = `L${++n}`;
    await SP.createProject({ name });
    const at = f => path.join(SP.projectDir(name), f);
    return { name, P: SP, storage: mergeStorage(SP), bytes: async f => new Uint8Array(fs.readFileSync(at(f))) };
  },
  async 'workspace folder'() {
    const name = `W${++n}`, store = folderStore(fakeDirectory('ws')), ops = projectOps(() => store, {});
    await ops.create({ name });
    const P = {   // (as web/js/page-store.js)
      readProject: x => ops.project(x), fileTree: async x => (await ops.project(x)).fileTree, readSources: x => ops.sources(x),
      readFile: ops.readFile, readFileBytes: ops.readFileBytes, writeFile: ops.writeFile, deleteFile: ops.deleteFile, renameFile: ops.renameFile,
      updateProject: async (x, fn) => { const pj = await ops.project(x); delete pj.fileTree; return ops.saveProject(x, fn(pj) || pj); },
    };
    const storage = localMergeStorage({ store: () => store, ops, snapshots: () => ({ read: async () => null }), storage: () => ({ getItem: () => null, setItem() {}, removeItem() {} }) });
    return { name, P, storage, bytes: f => ops.readFileBytes(name, f) };
  },
};

for (const [kind, make] of Object.entries(STORES)) {
  test(`#9326 ${kind}: Rename Module in a Latin-1 source: the name replaced, every other byte as it was`, async () => {
    const { name, P, bytes } = await make();
    await P.writeFile(name, 'src/counter.vhd', COUNTER); await P.writeFile(name, 'src/top.vhd', lat(TOP));
    const r = await renameModule(P, name, 'counter', 'contador');
    assert.deepEqual(r.changed.sort(), ['src/counter.vhd', 'src/top.vhd']);
    assert.deepEqual(await bytes('src/top.vhd'), lat(TOP.replace('work.counter', 'work.contador')));
    assert.equal(await P.readFile(name, 'src/counter.vhd'), COUNTER.replaceAll('counter', 'contador'));
  });

  test(`#9326 ${kind}: Duplicate of a Latin-1 source (a picture refused); Make Local Copy, its user in Latin-1`, async () => {
    const { name, P, bytes } = await make();
    await P.writeFile(name, 'src/counter.vhd', COUNTER); await P.writeFile(name, 'src/top.vhd', lat(TOP)); await P.writeFile(name, 'docs/logo.png', PNG);
    const d = await duplicateSource(P, name, 'src/top.vhd', { to: 'src/top2.vhd', module: 'top2' });
    assert.deepEqual(d.modules, [['top', 'top2']]);
    assert.deepEqual(await bytes('src/top2.vhd'), lat(TOP.replace('entity top is', 'entity top2 is').replace('end top;', 'end top2;').replace('of top is', 'of top2 is')));
    await assert.rejects(duplicateSource(P, name, 'docs/logo.png', { to: 'docs/logo2.png' }), /docs\/logo\.png is not a text file: it is not duplicated\./);
    assert.deepEqual(await bytes('src/top.vhd'), lat(TOP), 'the original as it was');
    await moveToLibrary(P, name, 'counter');
    await makeLocalCopy(P, name, 'counter', 'bench');
    assert.deepEqual(await bytes('src/top.vhd'), lat(TOP.replace('work.counter', 'work.counter_bench')));
  });

  test(`#9326 ${kind}: a drawing's signal renamed: its instance in a Latin-1 source, the rest as it was`, async () => {
    const { name, P, bytes } = await make();
    const fsm = { name: 'ctl', type: 'moore', encoding: 'binary', clock: 'clk', reset: 'rst', inputs: [{ name: 'go', width: 1 }], outputs: [{ name: 'busy', width: 1 }], states: [{ id: 's1', name: 'A', x: 100, y: 100, initial: true, actions: [] }], transitions: [] };
    await P.writeFile(name, 'src/ctl.fsm.json', JSON.stringify(fsm));
    const user = '-- opera\xe7\xe3o\nentity t is end t;\narchitecture r of t is signal a, b, c, d : bit;\nbegin\n  u : entity work.ctl port map (clk => a, rst => b, go => c, busy => d);\nend r;\n';
    await P.writeFile(name, 'src/t.vhd', lat(user));
    const r = await renameSignalInProject(P, name, 'src/ctl.fsm.json', 'go', 'start');
    assert.ok(r.changed.includes('src/t.vhd'), JSON.stringify(r));
    assert.deepEqual(await bytes('src/t.vhd'), lat(user.replace('go => c', 'start => c')));
  });
}

test('#9326 the MCP: rename_module leaves a Latin-1 source\'s accents', async () => {
  const name = `L${++n}`;
  await SP.createProject({ name });
  await SP.writeFile(name, 'src/counter.vhd', COUNTER); await SP.writeFile(name, 'src/top.vhd', lat(TOP));
  const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'rename_module', arguments: { project: name, module: 'counter', to: 'contador' } } })).result;
  assert.ok(!r.isError, r.content[0].text);
  assert.deepEqual(await SP.readFileBytes(name, 'src/top.vhd'), lat(TOP.replace('work.counter', 'work.contador')));
});

for (const [kind, make] of Object.entries(STORES)) {
  test(`#9321 ${kind}: a Latin-1 source read with its accents, saved in Latin-1; a character it does not have makes it UTF-8, every accent kept, and is told`, async () => {
    const { name, P, bytes } = await make(), was = 'x -- sele\xe7\xe3o\r\n', f = 'src/a.vhd';
    await P.writeFile(name, f, lat(was));
    assert.equal(await P.readFile(name, f), was);
    assert.equal((await P.writeFile(name, f, `${was}-- opera\xe7\xe3o\n`)).converted, undefined);
    assert.deepEqual(await bytes(f), lat(`${was}-- opera\xe7\xe3o\n`));
    const r = await P.writeFile(name, f, `${was}-- \u2713 \u20ac\n`);
    assert.equal(r.converted, '\u2713');
    assert.deepEqual(await bytes(f), Uint8Array.from(Buffer.from(`${was}-- \u2713 \u20ac\n`)));
    assert.equal(await P.readFile(name, f), `${was}-- \u2713 \u20ac\n`);
    assert.equal((await P.writeFile(name, f, was)).converted, undefined);
    assert.deepEqual(await bytes(f), Uint8Array.from(Buffer.from(was)), 'UTF-8 from then on');
    // bytes are written as they are
    await P.writeFile(name, f, PNG);
    assert.deepEqual(await bytes(f), PNG);
  });
}

test('#9321 the MCP: read_file gives the accents, write_file keeps the encoding and says when it cannot', async () => {
  const name = `L${++n}`;
  const call = async (tool, args) => (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: { project: name, ...args } } })).result.content.map(c => c.text).join('\n');
  await SP.createProject({ name });
  await SP.writeFile(name, 'src/a.vhd', lat('-- sele\xe7\xe3o\n'));
  assert.match(await call('read_file', { path: 'src/a.vhd' }), /-- sele\xe7\xe3o\n/);
  const kept = await call('write_file', { path: 'src/a.vhd', text: '-- opera\xe7\xe3o\n' });
  assert.match(kept, /Wrote src\/a\.vhd \(12 characters\)\./);
  assert.doesNotMatch(kept, /UTF-8/);
  assert.deepEqual(await SP.readFileBytes(name, 'src/a.vhd'), lat('-- opera\xe7\xe3o\n'));
  assert.ok((await call('write_file', { path: 'src/a.vhd', text: '-- opera\xe7\xe3o \u2713\n' })).includes("Wrote src/a.vhd (14 characters).\nsrc/a.vhd: saved in UTF-8 from now on: it was in Latin-1, which does not have '\u2713'; its accents are kept."));
});

test("#9326 another board: its clock written in a Latin-1 top's generic, every other byte as it was", async () => {
  const name = `L${++n}`, top = '-- rel\xf3gio\nlibrary ieee; use ieee.std_logic_1164.all;\nentity top is generic (CLK_HZ : integer := 1); port (clk : in std_logic); end top;\narchitecture rtl of top is begin end rtl;\n';
  await SP.createProject({ name });
  await SP.writeFile(name, 'src/top.vhd', lat(top));
  await SP.updateProject(name, (pj) => ({ ...pj, board: 'basys2', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }] }));
  const { genericsOfProject } = await import('../core/design-target.js');
  const { resolveBoard } = await import('../core/devices.js');
  const r = await genericsOfProject(SP, name, resolveBoard('basys2'));
  assert.equal(r.path, 'src/top.vhd');
  assert.deepEqual(await SP.readFileBytes(name, 'src/top.vhd'), lat(top.replace(':= 1)', ':= 50_000_000)')));
});

for (const [kind, make] of Object.entries(STORES)) {
  test(`#9321 ${kind}: a merge's or a restore's text over a Latin-1 file is written as it was, UTF-8; Undo and Redo of a save that made it UTF-8`, async () => {
    const { name, P, storage, bytes } = await make(), f = 'src/a.vhd', was = lat('-- sele\xe7\xe3o\n'), text = '-- opera\xe7\xe3o\n';
    await P.writeFile(name, f, was);
    await storage.write(name, f, text);
    assert.deepEqual(await bytes(f), Uint8Array.from(Buffer.from(text)));
    // Undo to Latin-1, Redo to UTF-8
    await P.writeFile(name, f, was);
    const raw = { readFile: P.readFile, readFileBytes: P.readFileBytes, writeFile: P.writeFile, project: async x => ({ ...await P.readProject(x), fileTree: await P.fileTree(x) }), saveProject: async () => ({}), deleteFile: P.deleteFile, renameFile: P.renameFile }, told = [];
    const history = createHistory(raw, { project: () => name, files: () => [f], settings: () => null, converted: (...a) => told.push(a) });
    await history.run('Edit', () => raw.writeFile(name, f, `${text}\u2713`));
    assert.deepEqual(told, [[f, '\u2713']]);
    await history.undo();
    assert.deepEqual(await bytes(f), was);
    await history.redo();
    assert.deepEqual(await bytes(f), Uint8Array.from(Buffer.from(`${text}\u2713`)));
  });
}

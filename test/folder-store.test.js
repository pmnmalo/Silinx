// The folder store on its own (web/js/folder-store.js, #405: moved out of web/js/project-store.js, which exports it still) and
// the paths both take (web/js/store-paths.js): a project written, read again from the disk by another store, a file renamed
// and removed, a path outside the project refused; hidden files and build/ not listed; an example's files as they are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDirectory, dump } from './fixtures/fs-access-fake.js';
import { folderStore, RACY_MS } from '../web/js/folder-store.js';
import * as paths from '../web/js/store-paths.js';
import * as old from '../web/js/project-store.js';
import { example } from './examples-lib.mjs';

const JSON_A = { name: 'A', files: [{ path: 'src/a.vhd', lang: 'vhdl', role: 'design' }] };

test('the folder store alone: a project written, read again by another one, its files renamed and removed', async () => {
  const root = fakeDirectory('w'), store = folderStore(root);
  assert.equal(store.kind, 'folder');
  await store.create('A', JSON_A, { 'src/a.vhd': 'one\n', 'src/b/c.vhd': 'two\n' });
  assert.equal(await store.exists('A'), true);
  await store.writeFile('A', 'src/a.vhd', 'three\n');
  await store.writeBuild('A', 'build/x.txt', 'built');
  const again = folderStore(root);
  assert.deepEqual((await again.load('A')).files, { 'src/a.vhd': 'three\n', 'src/b/c.vhd': 'two\n' });
  assert.equal(await again.readText('A', 'build/x.txt'), 'built');
  assert.deepEqual((await again.list()).map(p => p.name), ['A']);
  await again.renamePath('A', 'src/b', 'src/d');
  await again.removePath('A', 'src/a.vhd');
  assert.deepEqual((await folderStore(root).load('A')).files, { 'src/d/c.vhd': 'two\n' });
  await assert.rejects(again.writeFile('A', '../out.vhd', 'x'));
  assert.ok(!Object.keys(await dump(root)).some(k => k.endsWith('out.vhd')));
  await assert.rejects(again.load('None'), /project 'None' not found/);
});

test('#9997 a project whose silinx.json the disk does not give now is listed, with why; a folder with none is not a project', async () => {
  const root = fakeDirectory('w');
  await folderStore(root).create('A', JSON_A, {});
  await folderStore(root).create('B', { ...JSON_A, name: 'B' }, {});
  await (await root.getDirectoryHandle('Notes', { create: true })).getFileHandle('a.txt', { create: true });
  const entries = root.entries.bind(root);
  root.entries = async function* () {
    for await (const [name, h] of entries()) {
      if (name === 'A') h.getFileHandle = async () => { throw new DOMException('The file could not be read.', 'NotReadableError'); };
      yield [name, h];
    }
  };
  const list = await folderStore(root).list();
  assert.deepEqual(list.map(p => [p.name, p.damaged]), [['A', 'its silinx.json cannot be read: The file could not be read.'], ['B', undefined]]);
});

test('the folder store alone: an example\'s files read back as they were written', async () => {
  const ex = example('gates-fpga'), files = Object.fromEntries(ex.design.map(f => [f.path, f.text])), root = fakeDirectory('w');
  await folderStore(root).create('G', { ...ex.project, name: 'G' }, files);
  assert.deepEqual((await folderStore(root).load('G')).files, files);
});

test('the stores\' paths: normalised, split, spelled as the project spells them; silinx.json no file of the project', async () => {
  assert.deepEqual(['src//a.vhd', './a', '../a', '/a', 'C:\\a', 'a\\b'].map(paths.safePath), ['src/a.vhd', 'a', null, null, null, 'a/b']);
  assert.throws(() => paths.cleanPath('../a'));
  assert.deepEqual(paths.split('src/b/c.vhd'), { parts: ['src', 'b'], last: 'c.vhd' });
  assert.deepEqual([paths.under('src/a', 'src'), paths.under('src', 'src'), paths.under('srcs/a', 'src')], [true, true, false]);
  const p = { files: { 'Src/a.vhd': '', 'top.vhd': '' } };
  assert.deepEqual(paths.namesOf(p.files)(''), ['Src', 'top.vhd']);
  assert.equal(await paths.spelled(p, 'src/A.vhd'), 'Src/a.vhd');
  assert.equal(paths.isDescriptor('SILINX.JSON'), true);
  assert.throws(() => paths.notDescriptor('silinx.json'), /silinx\.json is the project's description/);
  assert.throws(() => paths.fail('no'), { message: 'no' });
});

test('project-store.js exports what moved, the same functions', () => {
  assert.equal(old.folderStore, folderStore);
  assert.equal(old.RACY_MS, RACY_MS);
  assert.equal(old.safePath, paths.safePath);
  assert.equal(old.cleanPath, paths.cleanPath);
});

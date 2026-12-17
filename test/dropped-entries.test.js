// What was dropped on Import Project…'s Project: row (#8837, web/js/dropped-entries.js): a folder's files read through
// its entries, every batch of readEntries, its subfolders' too, each with the path the folder picker gives
// (webkitRelativePath); files dropped, as they are; a folder among files taken alone; an entry's error passed on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { droppedEntries } from '../web/js/dropped-entries.js';

// a FileSystemEntry as the browser gives it: a file's file(cb), a directory's reader handing its entries `batch` at a time
const fileEntry = (name, text = name, fail = null) => ({ isFile: true, isDirectory: false, name,
  file: (ok, ko) => setTimeout(() => (fail ? ko(fail) : ok(new File([text], name)))) });
const dirEntry = (name, entries, batch = 2) => ({ isFile: false, isDirectory: true, name,
  createReader() { let at = 0; return { readEntries: (ok) => setTimeout(() => { ok(entries.slice(at, at + batch)); at += batch; }) }; } });
const paths = (files) => files.map((f) => f.webkitRelativePath).sort();

test('#8837 a dropped folder: every file, in its subfolders too, with the folder picker\'s paths', async () => {
  const dir = dirEntry('gates-folder', [fileEntry('silinx.json', '{}'), fileEntry('top.vhd'), fileEntry('top.ucf'),
    dirEntry('sim', [fileEntry('tb.vhd')]), dirEntry('empty', [])]);
  const r = await droppedEntries([dir]);
  assert.deepEqual(Object.keys(r), ['folder']);
  assert.deepEqual(paths(r.folder), ['gates-folder/silinx.json', 'gates-folder/sim/tb.vhd', 'gates-folder/top.ucf', 'gates-folder/top.vhd']);
  assert.ok(r.folder.every((f) => f instanceof File));
  assert.equal(await r.folder.find((f) => f.name === 'silinx.json').text(), '{}');
});

test('#8837 dropped files: as they are, no folder', async () => {
  const r = await droppedEntries([fileEntry('gates.zip', 'PK'), null, fileEntry('top.xise')]);
  assert.deepEqual(Object.keys(r), ['files']);
  assert.deepEqual(r.files.map((f) => f.name), ['gates.zip', 'top.xise']);
  assert.deepEqual(r.files.map((f) => f.webkitRelativePath ?? ''), ['', '']);
  assert.deepEqual(await droppedEntries([]), { files: [] });
});

test('#8837 a folder dropped with files: the folder alone', async () => {
  const r = await droppedEntries([fileEntry('notes.txt'), dirEntry('p', [fileEntry('a.v')])]);
  assert.deepEqual(paths(r.folder), ['p/a.v']);
});

test('#8837 a file the browser cannot read: its error passed on', async () => {
  await assert.rejects(droppedEntries([dirEntry('p', [fileEntry('a.v', '', new Error('NotReadableError'))])]), /NotReadableError/);
});

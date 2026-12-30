// A command that renames a folder and, in it, deletes a file or makes one (#11784, as Change… of a device: the old board's firmware, the new
// board's constraints file): its Undo and its Redo leave each side's files alone, none carried into the other's folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistory } from '../web/js/history.js';

// a project in memory; its deletions
function project(files) {
  const all = { ...files };
  const move = (a, b) => { for (const f of Object.keys(all)) if (f === a || f.startsWith(`${a}/`)) { all[b + f.slice(a.length)] = all[f]; delete all[f]; } };
  const api = {
    project: async () => ({ name: 'p', files: [], fileTree: Object.keys(all) }), saveProject: async (n, pj) => pj,
    readFile: async (n, f) => { if (!(f in all)) throw new Error(`no ${f}`); return all[f]; },
    writeFile: async (n, f, t) => { all[f] = t; }, renameFile: async (n, a, b) => { move(a, b); },
    deleteFile: async (n, f) => { if (!Object.keys(all).some(x => x === f || x.startsWith(`${f}/`))) throw new Error(`no ${f}`); for (const x of Object.keys(all)) if (x === f || x.startsWith(`${f}/`)) delete all[x]; },
  };
  const said = [], h = createHistory(api, { project: () => 'p', files: () => Object.keys(all), flush: async () => {}, restored: async () => {}, notRemoved: (...a) => said.push(a) });
  return { all, api, h, said };
}

test('#11784 a folder renamed, a file of it deleted and another made: Undo and Redo each leave their side\'s files alone', async () => {
  const was = { 'uno/main.asm': 'main', 'uno/build/a.hex': ':00', 'uno/old.ucf': 'pins' };
  const { all, api, h, said } = project(was);
  await h.run('Change Device', async () => {
    await api.renameFile('p', 'uno', 'mega');
    await api.deleteFile('p', 'mega/build/a.hex');
    await api.deleteFile('p', 'mega/old.ucf');
    await api.writeFile('p', 'mega/new.xdc', 'other pins');
  });
  const now = { 'mega/main.asm': 'main', 'mega/new.xdc': 'other pins' };
  assert.deepEqual(all, now);
  for (let i = 0; i < 2; i++) {
    await h.undo();
    assert.deepEqual({ ...all }, was, 'Undo');
    await h.redo();
    assert.deepEqual({ ...all }, now, 'Redo');
  }
  assert.deepEqual(said, []);
});

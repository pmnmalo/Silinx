// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// #9077: a project read while one of its folders is moved (a device's folder renamed as the bench is saved): its file
// tree leaves out the folder gone since its parent was listed, never a 500 (server/projects.js walk); the project's
// own folder missing still fails.
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-tree-moved-'); });
after(async () => { mock.restoreAll(); await fsp.rm(tmp, { recursive: true, force: true }); });
const P = await import('../server/projects.js');

async function project(name) {
  const dir = path.join(process.env.SILINX_WORKSPACE, name);
  await fsp.mkdir(path.join(dir, 'uno', 'src'), { recursive: true });
  await fsp.mkdir(path.join(dir, 'fpga'), { recursive: true });
  await fsp.writeFile(path.join(dir, 'silinx.json'), '{}');
  await fsp.writeFile(path.join(dir, 'uno', 'src', 'hello.asm'), '');
  await fsp.writeFile(path.join(dir, 'fpga', 'top.v'), '');
  return dir;
}

test('#9077 a folder moved after its parent was listed: left out of the tree, the rest read', async () => {
  const dir = await project('Moved');
  assert.deepEqual(await P.fileTree('Moved'), ['fpga/top.v', 'uno/src/hello.asm']);
  const readdir = fsp.readdir;
  // (uno/ renamed avr/ between the root's listing and its own: its readdir finds it gone)
  for (const code of ['ENOENT', 'ENOTDIR']) {
    const m = mock.method(fsp, 'readdir', async (p, o) => {
      if (p === path.join(dir, 'uno')) throw Object.assign(new Error(`${code}: scandir '${p}'`), { code });
      return readdir.call(fsp, p, o);
    });
    try { assert.deepEqual(await P.fileTree('Moved'), ['fpga/top.v'], code); } finally { m.mock.restore(); }
  }
});

test('#9077 the project\'s own folder missing, or a sub-folder failing otherwise: still an error', async () => {
  await assert.rejects(P.fileTree('NoSuchProject'), { code: 'ENOENT' });
  const dir = await project('Denied'), readdir = fsp.readdir;
  const m = mock.method(fsp, 'readdir', async (p, o) => {
    if (p === path.join(dir, 'uno')) throw Object.assign(new Error(`EACCES: scandir '${p}'`), { code: 'EACCES' });
    return readdir.call(fsp, p, o);
  });
  try { await assert.rejects(P.fileTree('Denied'), { code: 'EACCES' }); } finally { m.mock.restore(); }
});

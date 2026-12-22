// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project made (server/project-create.js, out of server/projects.js, #9476): the module loaded alone, its names
// server/projects.js's too; an empty project, an example's in its device's folder, a circuit, a multi-device one, an
// import's and the MCP's untrusted; what is refused; the board's constraints and generics written.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

let root, C, P;
before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'silinx-create-'));
  process.env.SILINX_WORKSPACE = path.join(root, 'ws');
  process.env.SILINX_CONFIG_DIR = path.join(root, 'config');
  await fs.mkdir(process.env.SILINX_WORKSPACE);
  // (the new module first: the two import each other, whichever is loaded first)
  C = await import('../server/project-create.js');
  P = await import('../server/projects.js');
});
after(() => fs.rm(root, { recursive: true, force: true }));
const status = (code, re) => (e) => { assert.ok(e instanceof P.HttpError); assert.equal(e.status, code); assert.match(e.message, re); return true; };

test('#9476 its names are server/projects.js\'s too, the same functions', () => {
  assert.deepEqual(Object.keys(C).sort(), ['boardConstraints', 'boardGenerics', 'createProject']);
  for (const [k, f] of Object.entries(C)) assert.equal(P[k], f, k);
});

test('#9476 an empty project, a circuit, a multi-device one: their files; trusted, but an import\'s and the MCP\'s', async () => {
  const one = await C.createProject({ name: 'One', board: 'basys2' });
  assert.equal(one.board, 'basys2');
  assert.deepEqual(await P.fileTree('One'), ['bench.circ.json']);
  assert.ok((await fs.stat(path.join(P.projectDir('One'), 'basys2'))).isDirectory(), 'its device\'s folder');
  for (const start of ['circuit', 'multi']) {
    await C.createProject({ name: start, start });
    assert.ok((await P.fileTree(start)).includes('bench.circ.json'), start);
  }
  await C.createProject({ name: 'Theirs', template: 'gates-fpga', fromOutside: true });
  await C.createProject({ name: 'Tool', madeBy: 'mcp' });
  assert.deepEqual(await Promise.all(['One', 'Theirs', 'Tool'].map(async (n) => { const p = await P.readProject(n); return [p.trusted !== false, p.madeBy ?? null]; })), [[true, null], [false, null], [false, 'mcp']]);
});

test('#9476 an example\'s copy, in its device\'s folder; on another board, its pins and its clock that board\'s', async () => {
  const pj = await C.createProject({ name: 'Blinky', template: 'blinky-fpga' });
  const files = await P.fileTree('Blinky');
  assert.ok(files.includes(pj.constraints) && pj.constraints.startsWith('basys2/'), pj.constraints);
  assert.ok(pj.files.length && pj.files.every((f) => files.includes(f.path)));
  const other = await C.createProject({ name: 'Blinky2', template: 'blinky-fpga', board: 'nexys2' });
  assert.equal(other.device.part, 'xc3s500e');
  // (the Nexys2's clock pin, B8, the Basys2's too; its LED LD0, J14, not the Basys2's M5)
  const [a, b] = await Promise.all([['Blinky', pj], ['Blinky2', other]].map(([n, p]) => P.readFile(n, p.constraints)));
  assert.match(a, /M5/);
  assert.match(b, /J14/);
  assert.doesNotMatch(b, /"?\bM5\b/);
});

test('#9476 refused: a name taken, in another case too, an unknown template, a name that is none, a constraints path hidden', async () => {
  await assert.rejects(C.createProject({ name: 'One' }), status(409, /^project 'One' already exists$/));
  await assert.rejects(C.createProject({ name: 'ONE' }), status(409, /^project 'One' already exists$/));
  await assert.rejects(C.createProject({ name: 'X', template: 'no-such' }), status(400, /^unknown template 'no-such'$/));
  await assert.rejects(C.createProject({ name: '../x' }), status(400, /./));
  assert.deepEqual((await fs.readdir(process.env.SILINX_WORKSPACE)).filter((n) => /^x$/i.test(n)), []);
  const pj = await P.readProject('Blinky');
  await assert.rejects(C.boardConstraints(P.projectDir('Blinky'), { ...pj, constraints: 'silinx.json' }), status(400, /silinx\.json, the project's description$/));
  assert.equal(await C.boardGenerics(P.projectDir('Blinky'), { ...pj, top: null }), undefined);
});

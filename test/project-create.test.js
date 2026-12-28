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

// `fn` run with each change of the disk in the workspace seen: after(file) once it is done
async function watched(after, fn) {
  const real = { mkdir: fs.mkdir, writeFile: fs.writeFile, rename: fs.rename, open: fs.open };
  let busy = false;
  const seen = async (f) => { if (busy || !String(f).startsWith(process.env.SILINX_WORKSPACE)) return; busy = true; try { await after(String(f)); } finally { busy = false; } };
  for (const [k, f] of Object.entries(real)) fs[k] = async (...a) => { const r = await f(...a); await seen(k === 'rename' ? a[1] : a[0]); return r; };
  try { return await fn(); } finally { Object.assign(fs, real); }
}

test('#9761 its silinx.json is written last: listed once it is whole, never before; the user\'s, the MCP\'s, an import\'s', async () => {
  let n = 0;
  for (const o of [{ board: 'basys2' }, { start: 'multi' }, { template: 'blinky-fpga', board: 'icebreaker' }, { template: 'traffic-circuit', start: 'circuit' }]) for (const by of [{}, { madeBy: 'mcp' }, { fromOutside: true }]) {
    const name = `Whole${++n}`, dir = P.projectDir(name), what = JSON.stringify({ ...o, ...by });
    const now = async () => { const out = {}; for (const e of await fs.readdir(dir, { recursive: true, withFileTypes: true })) if (e.isFile()) { const f = path.join(e.parentPath, e.name); out[path.relative(dir, f)] = await fs.readFile(f, 'latin1'); } return out; };
    let steps = 0, first = null;
    await watched(async () => {
      const listed = (await P.listProjects()).find((p) => p.name === name);
      if (!listed) { steps++; assert.equal(first, null, what); return; }
      first ??= await now();
      assert.equal(listed.damaged, undefined, what);
    }, () => C.createProject({ name, ...o, ...by }));
    assert.ok(steps > 0, `${what}: its folder seen before it is a project`);
    assert.deepEqual(first, await now(), `${what}: nothing written after its silinx.json`);
  }
});

test('#9761 regression: a folder of its name made by another program meanwhile: refused, that folder left as it was', async () => {
  for (const o of [{}, { template: 'blinky-fpga' }]) {
    const name = o.template ? 'Meanwhile2' : 'Meanwhile', dir = P.projectDir(name), mkdir = fs.mkdir;
    fs.mkdir = async (f, ...a) => { if (path.basename(String(f)).startsWith('.new-')) { fs.mkdir = mkdir; await mkdir(dir); await fs.writeFile(path.join(dir, 'theirs.txt'), 'theirs'); } return mkdir(f, ...a); };
    try { await assert.rejects(C.createProject({ name, ...o }), status(409, new RegExp(`^project '${name}' already exists$`))); } finally { fs.mkdir = mkdir; }
    assert.deepEqual(await fs.readdir(dir), ['theirs.txt']);
  }
});

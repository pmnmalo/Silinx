// A file or a folder renamed, and what names it (#11753, #11754): core/bench-paths.js and core/file-rename.js, alone and over the
// server's store and the MCP's rename_file. Stopped halfway: test/module-moves-noted.test.js's cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { benchFollows } from '../core/bench-paths.js';
import { renamePath } from '../core/file-rename.js';
import { readChange } from '../core/whole-change.js';

const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-file-rename-'));
process.env.SILINX_WORKSPACE = ws;
test.after(() => fs.rmSync(ws, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const { SOURCE_TOOLS } = await import('../server/mcp-sources.js');
const { programs } = await import('./fixtures/module-moves-cases.mjs');
const rename = (args) => SOURCE_TOOLS.find((t) => t.name === 'rename_file').run(args);
const BENCH = 'bench.circ.json';
const partsOf = async (n) => Object.fromEntries(JSON.parse(await P.readFile(n, BENCH)).parts.map((p) => [p.label, p]));

const bench = (...parts) => JSON.stringify({ parts });
const after = (text, files, from, to) => { const t = benchFollows(text, files, { from, to }); return t && JSON.parse(t).parts; };

test('#11753 the firmware follows its program, in build/, whatever its folder; not another file\'s rename', () => {
  const uno = { id: 'A1', label: 'uno', type: 'arduino-uno', firmware: 'uno/build/other.hex' }, files = ['uno/src/main.asm', 'uno/src/other.asm', 'uno/build/other.hex'];
  const fw = (...m) => after(bench(uno), files, ...m)?.[0].firmware ?? null;
  assert.equal(fw('uno/src/other.asm', 'uno/src/prog.asm'), 'uno/build/prog.hex');
  assert.equal(fw('uno/src/other.asm', 'uno/Prog.asm'), 'uno/build/Prog.hex');
  assert.equal(fw('uno/src/main.asm', 'uno/src/first.asm'), null, 'not its program');
  assert.equal(fw('uno/src/other.asm', 'uno/lib/other.asm'), null, 'its name kept');
  assert.equal(fw('uno/src', 'uno/code'), null, 'a folder: its name kept');
  // (no program any more, or out of its device's folder: as it was, its build says it is missing)
  assert.equal(fw('uno/src/other.asm', 'uno/src/other.txt'), null);
  assert.equal(fw('uno/src/other.asm', 'src/prog.asm'), null);
  // (two sources by that name: which is it?)
  assert.equal(after(bench(uno), [...files, 'uno/src/other.c'], 'uno/src/other.asm', 'uno/src/prog.asm'), null);
});

test('#11753 a .hex the user brought, not in build/: not its source\'s, followed when it is itself renamed', () => {
  const pic = { id: 'P', label: 'pic', type: 'explorer16', firmware: 'pic/other.hex' }, files = ['pic/other.c', 'pic/other.hex'];
  assert.equal(after(bench(pic), files, 'pic/other.c', 'pic/prog.c'), null);
  assert.equal(after(bench(pic), files, 'pic/other.hex', 'pic/prog.hex')[0].firmware, 'pic/prog.hex');
  // (not there: a project of before #7787, whose program it only names)
  assert.equal(after(bench(pic), ['pic/other.c'], 'pic/other.c', 'pic/prog.c')[0].firmware, 'pic/build/prog.hex');
});

test('#11753 a Python program by its own path; a file\'s and its folder\'s rename', () => {
  const pico = { id: 'P1', label: 'pico', type: 'pico', firmware: 'pico/src/main.py' }, files = ['pico/src/main.py', 'pico/src/util.py'];
  assert.equal(after(bench(pico), files, 'pico/src/main.py', 'pico/src/app.py')[0].firmware, 'pico/src/app.py');
  assert.equal(after(bench(pico), files, 'pico/src', 'pico/code')[0].firmware, 'pico/code/main.py');
  assert.equal(after(bench(pico), files, 'pico/src/util.py', 'pico/src/u.py'), null);
});

test('#11754 the constraints file, the PS program and its map, of the device that has them alone', () => {
  const [a, b] = ['fa', 'fb'].map((l, i) => ({ id: `F${i}`, label: l, type: 'fpga-basys2', constraints: `${l}/constraints/top.ucf`, note: 'fa/constraints/top.ucf' }));
  const got = after(bench(a, b), [], 'fa/constraints/top.ucf', 'fa/constraints/pins.ucf');
  assert.deepEqual(got, [{ ...a, constraints: 'fa/constraints/pins.ucf' }, b], 'its other fields as they were');
  const z = { id: 'Z', label: 'z', type: 'fpga-zybo', ps: 'z/ps/main.c', psMap: 'z/ps/map.json', psFn: 'z/ps/fn.c' };
  assert.deepEqual(after(bench(z), [], 'z/ps', 'z/arm')[0], { ...z, ps: 'z/arm/main.c', psMap: 'z/arm/map.json', psFn: 'z/arm/fn.c' });
  // (a folder whose name begins as another's)
  assert.equal(after(bench(a), [], 'fa/con', 'fa/x'), null);
});

test('#11753 a bench that does not read, or of no parts, left as it is', () => {
  for (const t of ['', '{', 'null', '[]', '{}', '{"parts":3}', '{"parts":[null,3]}']) assert.equal(benchFollows(t, [], { from: 'a', to: 'b' }), null, t);
});

test('#11753 rename_file: the program renamed stays the one the device runs, one noted change', async () => {
  await programs(P, 'R1');
  const r = await rename({ project: 'R1', from: 'uno/src/other.asm', to: 'uno/src/prog.asm' });
  assert.equal(r.text, 'Rename: uno/src/other.asm → uno/src/prog.asm (its device on the bench updated).');
  assert.equal((await partsOf('R1')).uno.firmware, 'uno/build/prog.hex');
  // (another of its folder: the bench not written)
  const was = await P.readFile('R1', BENCH);
  assert.equal((await rename({ project: 'R1', from: 'uno/src/main.asm', to: 'uno/src/first.asm' })).text, 'Rename: uno/src/main.asm → uno/src/first.asm.');
  assert.equal(await P.readFile('R1', BENCH), was);
});

test('#11754 rename_file: a constraints file, beside other devices and by its folder; a drawing\'s HDL file, its link', async () => {
  await programs(P, 'R2');
  await rename({ project: 'R2', from: 'two/constraints/top.ucf', to: 'two/constraints/pins.ucf' });
  let p = await partsOf('R2');
  assert.deepEqual([p.two.constraints, p.basys2.constraints], ['two/constraints/pins.ucf', 'basys2/constraints/top.ucf']);
  await rename({ project: 'R2', from: 'two/constraints', to: 'two/pins' });
  p = await partsOf('R2');
  assert.equal(p.two.constraints, 'two/pins/pins.ucf');
  const r = await rename({ project: 'R2', from: 'basys2/src/traffic.vhd', to: 'basys2/src/lights.vhd' });
  assert.deepEqual([r.data.links, JSON.parse(await P.readFile('R2', 'basys2/src/traffic.fsm.json')).generatedFile], [['basys2/src/traffic.fsm.json'], 'basys2/src/lights.vhd']);
});

test('#11753 a rename whose bench cannot be written: the file back, the bench as it was', async () => {
  await programs(P, 'R3');
  const was = await P.readFile('R3', BENCH), bad = { ...P, commitChange: undefined, writeFile: async (n, f, ...x) => { if (f === BENCH) throw new Error('disk full'); return P.writeFile(n, f, ...x); } };
  await assert.rejects(renamePath(bad, 'R3', 'uno/src/other.asm', 'uno/src/prog.asm'), /disk full/);
  const tree = await P.fileTree('R3');
  assert.deepEqual([tree.includes('uno/src/other.asm'), tree.includes('uno/src/prog.asm'), await P.readFile('R3', BENCH)], [true, false, was]);
});

test('#11753 what a file\'s rename may say in a note: that file alone moved, no file made nor removed', () => {
  const c = { op: 'file', from: 'a/x.asm', to: 'a/y.asm', moves: [['a/x.asm', 'a/y.asm']], writes: [{ path: BENCH, was: '{}', text: '{ }' }], removes: [], left: [], aside: [], roles: {}, settings: {} };
  assert.ok(readChange(c));
  for (const bad of [{ moves: [] }, { moves: [['a/z.asm', 'a/y.asm']] }, { moves: [...c.moves, ['b', 'c']] }, { removes: [{ path: 'b', was: '' }] }, { writes: [{ path: 'n', was: null, text: '' }] }, { folders: [['a', 'b']] }, { aside: ['b'] }, { from: '../x', moves: [['../x', 'a/y.asm']] }]) assert.equal(readChange({ ...c, ...bad }), null, JSON.stringify(bad));
});

test('#11715 a folder\'s rename is one noted change: its drawings\' links and the bench follow, no note left; what its note may say', async () => {
  await P.createProject({ name: 'R9', template: 'traffic-fpga' });
  const { commitChange } = await import('../server/change-note.js');
  const kinds = [], store = { ...P, commitChange: async (n, c) => { kinds.push([c.op, c.folders, c.moves.length]); return commitChange(n, c); } };
  assert.ok(await renamePath(store, 'R9', 'basys2/src', 'basys2/hdl'));
  assert.deepEqual(await renamePath(store, 'R9', 'basys2/constraints', 'basys2/pins'), { links: [], bench: true });
  assert.deepEqual(kinds, [['folder', [['basys2/src', 'basys2/hdl']], 0], ['folder', [['basys2/constraints', 'basys2/pins']], 0]]);
  assert.equal(JSON.parse(await P.readFile('R9', 'basys2/hdl/traffic.fsm.json')).generatedFile, 'basys2/hdl/traffic.vhd');
  assert.equal(JSON.parse(await P.readFile('R9', BENCH)).parts.find((p) => p.label === 'basys2').constraints, 'basys2/pins/top.ucf');
  const c = { op: 'folder', from: 'a', to: 'b', folders: [['a', 'b']], moves: [], writes: [{ path: BENCH, was: '{}', text: '{ }' }], removes: [], left: [], aside: [], roles: {}, settings: {} };
  assert.ok(readChange(c));
  const bad = [{ folders: [] }, { folders: [['a', 'c']] }, { folders: [['a', 'b'], ['c', 'd']] }, { moves: [['x', 'y']] }, { removes: [{ path: 'x', was: '' }] }, { writes: [{ path: 'n', was: null, text: '' }] },
    { to: 'a/b', folders: [['a', 'a/b']] }, { from: 'b/a', folders: [['b/a', 'b']] }, { from: '../a', folders: [['../a', 'b']] }];
  for (const b of bad) assert.equal(readChange({ ...c, ...b }), null, JSON.stringify(b));
});

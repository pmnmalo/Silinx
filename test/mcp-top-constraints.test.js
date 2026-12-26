// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's constraints file per device and top module (#8302, core/top-constraints.js), as the interface's: an FPGA
// example's copy named after its top (stopwatch-fpga's basys2/constraints/stopwatch.ucf); set_top switching a lone device's
// file to its top's (knight's made by pin_planning, top's kept and taken back untouched); a new project's file, named after
// no module, renamed after its first top; two devices sharing a Library top each with its own file, switched on its own;
// remove_from_project with files delete deleting the module's constraints files too (the maintainer's decision of
// 2026-12-13), with files keep leaving them; pin_planning of a top with no file yet starting from the board's pins; a set_top
// whose bench or settings cannot be written, its constraints file its old name again, or said (#10942).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-top-constraints-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text.replace(/\n\[End of untrusted[\s\S]*$/, ''), data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const ucfs = async (p) => (await P.fileTree(p)).filter((f) => /\.ucf$/.test(f)).sort();
const parts = async (p) => JSON.parse(await P.readFile(p, 'bench.circ.json')).parts.filter((x) => 'module' in x).map((x) => [x.label, x.module || null, x.constraints ?? null]);

test('#8302 an example\'s copy: its constraints file named after its top', async () => {
  await ok('new_project_from_example', { name: 'sw', example: 'stopwatch-fpga' });
  assert.deepEqual(await ucfs('sw'), ['basys2/constraints/stopwatch.ucf']);
  assert.deepEqual(await parts('sw'), [['basys2', 'stopwatch', 'basys2/constraints/stopwatch.ucf']]);
  assert.equal((await P.readProject('sw')).constraints, 'basys2/constraints/stopwatch.ucf');
});

test('#8302 set_top on a lone device: its top\'s file, made by pin_planning; the other kept and taken back untouched', async () => {
  await ok('new_project_from_example', { name: 'bl', example: 'blinky-fpga' });
  const before = await P.readFile('bl', 'basys2/constraints/top.ucf');
  const s = await ok('set_top', { project: 'bl', top: 'knight' });
  assert.equal(s.text, 'bl: top knight, test bench tb_top.');
  assert.equal(s.data.constraints, 'basys2/constraints/knight.ucf');
  assert.deepEqual(await parts('bl'), [['basys2', 'knight', 'basys2/constraints/knight.ucf']]);
  assert.deepEqual(await ucfs('bl'), ['basys2/constraints/top.ucf']);   // (none yet: I/O Pin Planning makes it)
  // (no auto asked: its file not there yet, the board's pins by name, as the interface's [I/O Pins], phase 2)
  const r = await ok('pin_planning', { project: 'bl' });
  assert.equal(r.text, 'I/O Pin Planning: created basys2/constraints/knight.ucf for knight: 12 of 12 net(s) on a pin of the Digilent Basys2.\nAuto-assign: 12 I/Os assigned from Digilent Basys2, 3 by direction (rst → sw<0>; step → sw<1>; mode → sw<2>).');
  assert.deepEqual(await ucfs('bl'), ['basys2/constraints/knight.ucf', 'basys2/constraints/top.ucf']);
  await ok('set_top', { project: 'bl', top: 'top' });
  assert.deepEqual(await parts('bl'), [['basys2', 'top', 'basys2/constraints/top.ucf']]);
  assert.equal(await P.readFile('bl', 'basys2/constraints/top.ucf'), before);
  // (Remove and Delete Files: knight's file with it; keep: top's left)
  const d = await ok('remove_from_project', { project: 'bl', path: 'basys2/src/knight.vhd', files: 'delete' });
  assert.equal(d.text, 'Removed basys2/src/knight.vhd from the project and deleted it (moved to the workspace\'s .trash folder).\nDeleted its constraints file basys2/constraints/knight.ucf (moved to the workspace\'s .trash folder).');
  assert.deepEqual(d.data.deleted, ['basys2/src/knight.vhd', 'basys2/constraints/knight.ucf']);
  assert.deepEqual(await ucfs('bl'), ['basys2/constraints/top.ucf']);
  const k = await ok('remove_from_project', { project: 'bl', path: 'basys2/src/counter.v', files: 'keep' });
  assert.doesNotMatch(k.text, /constraints/);
  assert.deepEqual(await ucfs('bl'), ['basys2/constraints/top.ucf']);
});

test('#8302 a new project\'s file, named after no module: renamed after its first top, said', async () => {
  await ok('new_project', { name: 'np', board: 'basys2' });
  await P.writeFile('np', 'basys2/constraints/top.ucf', 'NET "clk" LOC = "B8" ;\n');
  await P.writeFile('np', 'basys2/src/counter.vhd', 'library ieee; use ieee.std_logic_1164.all;\nentity counter is port (clk : in std_logic; led : out std_logic); end;\narchitecture a of counter is begin led <= clk; end;\n');
  await P.updateProject('np', (pj) => ({ ...pj, files: [...pj.files, { path: 'basys2/src/counter.vhd', lang: 'vhdl', role: 'design' }] }));
  const s = await ok('set_top', { project: 'np', top: 'counter' });
  assert.equal(s.text, 'np: top counter, test bench (none).\nbasys2: its constraints file basys2/constraints/top.ucf renamed basys2/constraints/counter.ucf, its top counter\'s (a constraints file per top module, #8302).');
  assert.deepEqual(await ucfs('np'), ['basys2/constraints/counter.ucf']);
  assert.equal(await P.readFile('np', 'basys2/constraints/counter.ucf'), 'NET "clk" LOC = "B8" ;\n');
});

test('#8302 two devices sharing a Library top: each its own file, switched on its own', async () => {
  await ok('new_project_from_example', { name: 'two', example: 'blinky-fpga' });
  await ok('edit_circuit', { project: 'two', path: 'bench.circ.json', operations: [{ op: 'add', type: 'fpga-basys2', at: [60, 0], label: 'fpga' }] });
  await ok('copy_module', { project: 'two', module: 'top', to: 'fpga', as: 'library', submodules: false });
  const s = await ok('set_top', { project: 'two', top: 'top', node: 'fpga' });
  assert.equal(s.text, 'two: \'top\' is now fpga\'s top module (the bench stays the project\'s top).');
  assert.equal(s.data.constraints, 'fpga/constraints/top.ucf');
  assert.deepEqual(await parts('two'), [['basys2', 'top', 'basys2/constraints/top.ucf'], ['fpga', 'top', 'fpga/constraints/top.ucf']]);
  // (basys2's top another: its own file, fpga's as it was)
  await ok('set_top', { project: 'two', top: 'knight', node: 'basys2' });
  assert.deepEqual(await parts('two'), [['basys2', 'knight', 'basys2/constraints/knight.ucf'], ['fpga', 'top', 'fpga/constraints/top.ucf']]);
  assert.deepEqual(await ucfs('two'), ['basys2/constraints/top.ucf']);
});

test('#8302 rename_module: a module\'s constraints files renamed with it, its device\'s part and the project\'s description following', async () => {
  await ok('new_project_from_example', { name: 'rn', example: 'blinky-fpga' });
  const pins = await P.readFile('rn', 'basys2/constraints/top.ucf');
  const r = await ok('rename_module', { project: 'rn', module: 'top', to: 'blinky', file: 'keep' });
  assert.match(r.text, /basys2\/constraints\/top\.ucf → basys2\/constraints\/blinky\.ucf/, r.text);
  assert.deepEqual(await ucfs('rn'), ['basys2/constraints/blinky.ucf']);
  assert.equal(await P.readFile('rn', 'basys2/constraints/blinky.ucf'), pins);
  assert.deepEqual(await parts('rn'), [['basys2', 'blinky', 'basys2/constraints/blinky.ucf']]);
  assert.equal((await P.readProject('rn')).constraints, 'basys2/constraints/blinky.ucf');
  // (a module that is not the top, with its own file: renamed with it, the top's untouched)
  await ok('set_top', { project: 'rn', top: 'knight' });
  await ok('pin_planning', { project: 'rn' });
  await ok('set_top', { project: 'rn', top: 'blinky' });
  await ok('rename_module', { project: 'rn', module: 'knight', to: 'rider', file: 'keep' });
  assert.deepEqual(await ucfs('rn'), ['basys2/constraints/blinky.ucf', 'basys2/constraints/rider.ucf']);
  assert.deepEqual(await parts('rn'), [['basys2', 'blinky', 'basys2/constraints/blinky.ucf']]);
  // (Set as Top takes its renamed file)
  await ok('set_top', { project: 'rn', top: 'rider' });
  assert.deepEqual(await parts('rn'), [['basys2', 'rider', 'basys2/constraints/rider.ucf']]);
});

// `fn` with the disk's files made by a rename onto a path that `refuse(to)` says refused, as on a full disk (`to` with /,
// on Windows too)
async function refusing(refuse, fn) {
  const real = fsp.rename;
  fsp.rename = async (a, b) => { if (refuse(String(b).replaceAll('\\', '/'))) throw Object.assign(new Error('no space left'), { code: 'ENOSPC' }); return real(a, b); };
  try { return await fn(); } finally { fsp.rename = real; }
}
const VHD = (n) => `library ieee; use ieee.std_logic_1164.all;\nentity ${n} is port (clk : in std_logic; led : out std_logic); end;\narchitecture a of ${n} is begin led <= clk; end;\n`;

test('#10942 set_top of a device whose bench cannot be written: its constraints file its old name again, said; or what could not be put back', async () => {
  await ok('new_project_from_example', { name: 'back', example: 'blinky-fpga' });
  await ok('edit_circuit', { project: 'back', path: 'bench.circ.json', operations: [{ op: 'add', type: 'fpga-basys2', at: [60, 0], label: 'fpga' }] });
  await P.writeFile('back', 'fpga/src/inv.vhd', VHD('inv'));
  await P.writeFile('back', 'fpga/constraints/pins.ucf', 'NET "clk" LOC = "B8" ;\n');
  const m = JSON.parse(await P.readFile('back', 'bench.circ.json'));
  m.parts.find((x) => x.label === 'fpga').constraints = 'fpga/constraints/pins.ucf';
  await P.writeFile('back', 'bench.circ.json', JSON.stringify(m, null, 2));
  const was = [await ucfs('back'), await parts('back')];
  const bench = (to) => to.endsWith('/bench.circ.json');
  const r = await refusing(bench, () => call('set_top', { project: 'back', top: 'inv', node: 'fpga' }));
  assert.equal(r.isError, true);
  assert.equal(r.text, 'set_top: no space left\nNothing was changed: what was done before the error was taken back.');
  assert.deepEqual([await ucfs('back'), await parts('back')], was);
  // (the rename back refused too: said, with why)
  const s = await refusing((to) => bench(to) || to.endsWith('/pins.ucf'), () => call('set_top', { project: 'back', top: 'inv', node: 'fpga' }));
  assert.equal(s.isError, true);
  assert.match(s.text, /^set_top: no space left\nWhat was done before the error could not all be taken back: fpga\/constraints\/inv\.ucf → fpga\/constraints\/pins\.ucf \(.*no space left.*\)\.$/);
  assert.deepEqual(await ucfs('back'), ['basys2/constraints/top.ucf', 'fpga/constraints/inv.ucf']);
});

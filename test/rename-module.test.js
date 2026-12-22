// Renaming a module on the server (#2674, server/rename-module.js), as the interface's Rename does: the modules of the
// project's HDL files, the file following the name, the stimuli and the test bench renamed with it, and a rename
// refused before anything is moved (a drawing's new path taken).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';


let tmp;
before(async () => { tmp = await scratchEnv('silinx-rename-module-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const P = await import('../server/projects.js');
const R = await import('../server/rename-module.js');

test('projectModules: the modules of the HDL files, with their file', async () => {
  await P.createProject({ name: 'b', template: 'blinky-fpga' });
  const mods = await R.projectModules(P, 'b');
  assert.deepEqual(mods.map(m => `${m.name}:${m.file}`).sort(), ['bcd_counter:basys2/src/bcd_counter.vhd', 'knight:basys2/src/knight.vhd', 'prescaler:basys2/src/counter.v', 'sevenseg:basys2/src/sevenseg.v', 'speed_ctrl:basys2/src/speed_ctrl.vhd', 'tb_top:basys2/sim/tb_top.vhd', 'top:basys2/src/top.vhd']);
});

test('followingFile: the file named after the module follows it, another one stays', () => {
  assert.equal(R.followingFile('src/top.vhd', 'top', 'main'), 'src/main.vhd');
  assert.equal(R.followingFile('src/TOP.vhd', 'top', 'main'), 'src/main.vhd');
  assert.equal(R.followingFile('sim/tb_top.vhd', 'top', 'main'), null);
  assert.equal(R.followingFile('top.v', 'top', 'main'), 'main.v');
});

test('renameModule: the test bench and its stimuli renamed with it', async () => {
  await P.updateProject('b', p => ({ ...p, stimuli: { tb_top: { cycles: 4 } } }));
  const r = await R.renameModule(P, 'b', 'tb_top', 'tb_blinky');
  assert.equal(r.message, 'Rename: module \'tb_top\' renamed to \'tb_blinky\' (1 file(s) updated).');
  const pj = await P.readProject('b');
  assert.deepEqual([pj.simTop, pj.stimuli], ['tb_blinky', { tb_blinky: { cycles: 4 } }]);
});

test('renameModule: refused before anything moves when a drawing\'s new path is taken', async () => {
  await P.writeFile('b', 'basys2/src/pace.asm.json', '{}');
  const before = JSON.stringify(await P.readProject('b'));
  await assert.rejects(R.renameModule(P, 'b', 'speed_ctrl', 'pace', { to: 'basys2/src/pace.vhd' }), { rename: true, message: 'basys2/src/pace.asm.json already exists.' });
  assert.equal(JSON.stringify(await P.readProject('b')), before);
  assert.ok(fs.existsSync(path.join(P.projectDir('b'), 'basys2/src/speed_ctrl.vhd')) && fs.existsSync(path.join(P.projectDir('b'), 'basys2/src/speed_ctrl.asm.json')));
  assert.match(fs.readFileSync(path.join(P.projectDir('b'), 'basys2/src/top.vhd'), 'utf8'), /speed_ctrl/);
});

// (#4731) core/rename-module.js, the interface's too: `before` called once the checks passed, with the files to change
// and to move, before any moves (the interface closes their editors); never on a refusal; a circuit's module renamed
// with its drawing; a module of the bench, which has no HDL file (#8219), its drawing alone, its name in it
test('#4731 renameModule: before() with the plan, not on a refusal; a circuit renamed with its drawing', async () => {
  const C = await import('../core/rename-module.js');
  assert.equal(C.renameModule, R.renameModule);
  // (the breadboard example's circuit, breadboard-circuit's bench, a circuit of a Circuit project's src/ and its top, #8041)
  await P.createProject({ name: 'c', template: 'breadboard-circuit' });
  const { handle } = await import('../server/mcp.js');
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
  const bench = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'examples', 'breadboard-circuit', 'bench', 'bench.circ.json'), 'utf8'));
  assert.equal((await call('write_file', { project: 'c', path: 'src/breadboard.circ.json', text: JSON.stringify({ ...bench, name: 'breadboard' }, null, 2) })).content[0].text,
    'Created src/breadboard.circ.json (15040 characters).');   // (no HDL file: a module of the bench, #8219)
  assert.equal((await call('set_top', { project: 'c', top: 'breadboard' })).content[0].text, 'c: top breadboard, test bench (none).');
  const calls = [];
  await assert.rejects(C.renameModule(P, 'c', 'breadboard', 'entity', { before: p => calls.push(p) }), { rename: true });
  assert.deepEqual(calls, []);
  // (its module the drawing's, #8219)
  const file = (await R.projectModules(P, 'c')).find(m => m.name === 'breadboard').file;
  assert.equal(file, 'src/breadboard.circ.json');
  const r = await C.renameModule(P, 'c', 'breadboard', 'board1', { to: R.followingFile(file, 'breadboard', 'board1'), before: p => calls.push(p) });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].moved, [['src/breadboard.circ.json', 'src/board1.circ.json']]);
  assert.deepEqual(calls[0].changed, ['src/breadboard.circ.json']);
  assert.equal(r.file, 'src/board1.circ.json');
  const d = JSON.parse(await P.readFile('c', r.file));
  assert.deepEqual([d.name, d.generatedFile], ['board1', undefined]);
  assert.deepEqual((await P.fileTree('c')).filter(f => /\.(vhd|v)$/.test(f)), [], 'no HDL file made');
  assert.equal((await P.readProject('c')).top, 'board1');
  assert.equal(r.message, 'Rename: module \'breadboard\' renamed to \'board1\' (1 file(s) updated); src/breadboard.circ.json → src/board1.circ.json.');
});

// #4760: a move that fails undoes the moves done; "Nothing was changed" only when they were all undone, else the files
// left under their new names said
test('#4760 renameModule: a failed move undone, "Nothing was changed"; an undo that fails too said, never "Nothing was changed"', async () => {
  await P.createProject({ name: 'u', template: 'blinky-fpga' });
  const failing = ({ undo }) => {
    let n = 0;
    return { ...P, renameFile: async (name, a, b, o) => {
      if (o?.checkName === false && undo) throw Object.assign(new Error('the disk is read-only'), { status: 500 });
      if (o?.checkName !== false && ++n === 2) throw Object.assign(new Error('the disk is full'), { status: 500 });
      return P.renameFile(name, a, b, o);
    } };
  };
  const plan = 'basys2/src/speed_ctrl.asm.json → basys2/src/pace.asm.json, basys2/src/speed_ctrl.vhd → basys2/src/pace.vhd';
  await assert.rejects(R.renameModule(failing({ undo: false }), 'u', 'speed_ctrl', 'pace', { to: 'basys2/src/pace.vhd' }),
    { rename: true, message: `could not rename ${plan}: the disk is full\nNothing was changed: what was done before the error was taken back.` });
  assert.ok(fs.existsSync(path.join(P.projectDir('u'), 'basys2/src/speed_ctrl.asm.json')) && !fs.existsSync(path.join(P.projectDir('u'), 'basys2/src/pace.asm.json')));
  await assert.rejects(R.renameModule(failing({ undo: true }), 'u', 'speed_ctrl', 'pace', { to: 'basys2/src/pace.vhd' }),
    { rename: true, message: `could not rename ${plan}: the disk is full\nWhat was done before the error could not all be taken back: basys2/src/pace.asm.json → basys2/src/speed_ctrl.asm.json (the disk is read-only).` });
  assert.ok(fs.existsSync(path.join(P.projectDir('u'), 'basys2/src/pace.asm.json')));
});

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// remove_from_project on a Library module (#7625, server/mcp-module-remove.js, as the Design pane's Remove): its use at one
// place removed (a device's listing, a chip on the bench, a device's top), the module kept; removed from the project, every
// use of it on the bench removed with it and named first; its files kept or deleted (files); the refusals.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-module-remove-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text.replace(/\n\[End of untrusted[\s\S]*$/, ''), data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, text) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, text); };
const file = (p, f) => path.join(P.projectDir(p), f);
const bench = (p) => JSON.parse(fs.readFileSync(file(p, 'bench.circ.json'), 'utf8'));
const device = (p) => bench(p).parts.find((x) => x.label === 'basys2');
// a chip of `module` put on the bench
const chip = (p, module, label) => { const b = bench(p); b.parts.push({ id: label, type: `module:${module}`, x: 0, y: 900 }); fs.writeFileSync(file(p, 'bench.circ.json'), JSON.stringify(b, null, 2)); };
const inProject = async (p, f) => (await P.readProject(p)).files.some((x) => x.path === f);

// pong-fpga with debounce (pong's four instances) and pong itself (basys2's top) in the Library, basys2 listing them
async function made(name) {
  await ok('new_project_from_example', { name, example: 'pong-fpga' });
  await ok('move_to_library', { project: name, module: 'debounce' });
  await ok('move_to_library', { project: name, module: 'pong', submodules: false });   // (its sevenseg left in basys2, #8229)
  assert.deepEqual([device(name).module, device(name).modules], ['pong', ['debounce', 'pong']]);
}

test('#7625 a Library module\'s use at one place: its listing, its chip, its device\'s top; the module stays in the project, its file too', async () => {
  await made('at');
  chip('at', 'debounce', 'U9');
  const l = await ok('remove_from_project', { project: 'at', path: 'lib/debounce.v', place: 'basys2' });
  assert.equal(l.text, 'basys2 no longer lists debounce.');
  assert.deepEqual(device('at').modules, ['pong']);
  assert.ok(await inProject('at', 'lib/debounce.v') && fs.existsSync(file('at', 'lib/debounce.v')));
  const c = await ok('remove_from_project', { project: 'at', path: 'lib/debounce.v', place: 'U9' });
  assert.equal(c.text, 'U9 (debounce) deleted from the bench.');
  assert.ok(!bench('at').parts.some((x) => x.id === 'U9'));
  // (a device's top and its listing, both at basys2: the device has no top then, the project none)
  const t = await ok('remove_from_project', { project: 'at', path: 'lib/pong.v', place: 'basys2' });
  assert.equal(t.text, 'pong is no longer basys2\'s top module: basys2 has none.\nbasys2 no longer lists pong.');
  assert.deepEqual([device('at').module, device('at').modules, (await P.readProject('at')).top], [undefined, undefined, '']);
  assert.ok(await inProject('at', 'lib/pong.v'));
  // (the refusals: no use there, files deleted at a place, a device's own module at a place, several paths)
  await fails('remove_from_project', { project: 'at', path: 'lib/debounce.v', place: 'basys2' }, 'remove_from_project: debounce is not used at basys2: neither its top, nor listed there, nor a chip of it');
  await fails('remove_from_project', { project: 'at', path: 'lib/debounce.v', place: 'U9', files: 'delete' }, 'remove_from_project: place: the module stays in the Library, its files with it: nothing deleted');
  await fails('remove_from_project', { project: 'at', path: 'basys2/src/sevenseg.v', place: 'basys2' }, "remove_from_project: place: 'basys2/src/sevenseg.v' is no Library module (lib/): a device's own module leaves the project (remove it without place)");
  await fails('remove_from_project', { project: 'at', paths: ['lib/debounce.v'], place: 'basys2' }, 'remove_from_project: place: one Library module\'s file (path), not paths');
  await fails('remove_from_project', { project: 'at', path: 'lib/debounce.v', files: 'keep', delete: true }, 'remove_from_project: delete or files, not both');
  await fails('remove_from_project', { project: 'at', path: 'lib/debounce.v', files: 'trash' }, 'remove_from_project: files: one of keep, delete');
});

test('#7625 a Library module removed from the project: every use named first, its listings and chips removed with it; its files kept, or deleted', async () => {
  await made('all');
  chip('all', 'debounce', 'U9');
  const r = await ok('remove_from_project', { project: 'all', path: 'lib/debounce.v', in_use: 'remove' });   // (asked, #8231)
  assert.equal(r.text, [
    'debounce is used 6 times: as dbR in pong, as dbL in pong, as db1 in pong, as db2 in pong, as U9 on the bench, listed in basys2.',
    'basys2 no longer lists debounce.', 'U9 (debounce) deleted from the bench.',
    'Removed lib/debounce.v from the project (the file is kept in the project folder).'].join('\n'));
  assert.deepEqual(r.data.uses, ['debounce is used 6 times: as dbR in pong, as dbL in pong, as db1 in pong, as db2 in pong, as U9 on the bench, listed in basys2.']);
  assert.deepEqual([device('all').modules, bench('all').parts.some((x) => x.id === 'U9')], [['pong'], false]);
  assert.ok(!(await inProject('all', 'lib/debounce.v')) && fs.existsSync(file('all', 'lib/debounce.v')));
  // (files delete: into the workspace's .trash; its device's top unset with it, the project none)
  const d = await ok('remove_from_project', { project: 'all', path: 'lib/pong.v', files: 'delete', in_use: 'remove' });
  assert.equal(d.text, ['pong is used 2 times: as basys2\'s top, listed in basys2.', 'pong is no longer basys2\'s top module: basys2 has none.',
    'basys2 no longer lists pong.', 'Removed lib/pong.v from the project and deleted it (moved to the workspace\'s .trash folder).',
    // (its device's constraints file with it, #8302)
    'Deleted its constraints file basys2/constraints/pong.ucf (moved to the workspace\'s .trash folder).'].join('\n'));
  assert.ok(!fs.existsSync(file('all', 'lib/pong.v')) && !fs.existsSync(file('all', 'basys2/constraints/pong.ucf')));
  assert.equal((await P.readProject('all')).top, '');
  // (a device's own module: as before, no uses removed, no warning)
  const own = await ok('remove_from_project', { project: 'all', path: 'basys2/src/sevenseg.v' });
  assert.equal(own.text, 'Removed basys2/src/sevenseg.v from the project (the file is kept in the project folder).');
  assert.deepEqual(own.data.uses, []);
});

// blinky-fpga with a second Basys2 (fpga), top and its sub-modules in the Library, top the top of both boards
async function twoBoards(name) {
  await ok('new_project_from_example', { name, example: 'blinky-fpga' });
  await ok('edit_circuit', { project: name, path: 'bench.circ.json', operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 900] }] });
  await ok('move_to_library', { project: name, module: 'top', submodules: true });
  await ok('copy_module', { project: name, module: 'top', to: 'fpga' });
  const b = bench(name);
  b.parts.find((x) => x.label === 'fpga').module = 'top';
  fs.writeFileSync(file(name, 'bench.circ.json'), JSON.stringify(b, null, 2));
}
const parts = (p) => bench(p).parts.map((x) => [x.label, x.module ?? null, x.modules ?? []]);
const SUBS = ['bcd_counter', 'sevenseg', 'knight', 'prescaler', 'speed_ctrl'];

test('#8231 a used Library module\'s Remove asked: refused without in_use, its uses named; copy, a local copy at each place first; remove, as before', async () => {
  await twoBoards('cp');
  // (before #8231: removed at once, its uses with it)
  await fails('remove_from_project', { project: 'cp', path: 'lib/top.vhd' }, 'remove_from_project: top is used 4 times: as basys2\'s top, as fpga\'s top, listed in basys2, listed in fpga. Remove top (its instances then shown as missing), or make a local copy of it in each place that uses it? (in_use remove or copy)');
  assert.ok(await inProject('cp', 'lib/top.vhd'), 'nothing removed');
  await fails('remove_from_project', { project: 'cp', path: 'lib/top.vhd', in_use: 'keep' }, 'remove_from_project: in_use: one of remove, copy');
  const r = await ok('remove_from_project', { project: 'cp', path: 'lib/top.vhd', in_use: 'copy' });
  assert.equal(r.text, [
    'Make Local Copy: top copied into basys2 as top_basys2 (basys2/src/top_basys2.vhd); basys2\'s top module is now top_basys2; basys2 no longer lists top.',
    'Make Local Copy: top copied into fpga as top_fpga (fpga/src/top_fpga.vhd); fpga\'s top module is now top_fpga; fpga no longer lists top.',
    'Removed lib/top.vhd from the project (the file is kept in the project folder).'].join('\n'));
  assert.deepEqual(r.data.copies.length, 2);
  assert.deepEqual(parts('cp'), [['basys2', 'top_basys2', SUBS], ['fpga', 'top_fpga', []]]);
  assert.ok(!(await inProject('cp', 'lib/top.vhd')) && await inProject('cp', 'fpga/src/top_fpga.vhd'));
  const syn = await ok('check_syntax', { project: 'cp', top: 'top_basys2' });
  assert.doesNotMatch(syn.text, /ERROR|WARNING/, syn.text);
  // remove: its uses removed with it, its instances in top_basys2 and top_fpga then missing
  const k = await ok('remove_from_project', { project: 'cp', path: 'lib/knight.vhd', in_use: 'remove' });
  assert.equal(k.text, ['knight is used 3 times: as u_knight in top_basys2, as u_knight in top_fpga, listed in basys2.', 'basys2 no longer lists knight.',
    'Removed lib/knight.vhd from the project (the file is kept in the project folder).'].join('\n'));
  assert.deepEqual(parts('cp')[0][2], ['bcd_counter', 'sevenseg', 'prescaler', 'speed_ctrl']);
  // (an unused Library module: not asked)
  await ok('write_file', { project: 'cp', path: 'lib/spare.vhd', text: 'entity spare is end spare;\narchitecture a of spare is begin end a;\n' });
  assert.equal((await ok('remove_from_project', { project: 'cp', path: 'lib/spare.vhd' })).text, 'Removed lib/spare.vhd from the project (the file is kept in the project folder).');
});

test('#8231 delete_file of a used Library module: asked as Remove and Delete File; copy, then deleted; remove, its uses removed with it', async () => {
  await twoBoards('dl');
  await fails('delete_file', { project: 'dl', path: 'lib/top.vhd' }, 'delete_file: top is used 4 times: as basys2\'s top, as fpga\'s top, listed in basys2, listed in fpga. Remove top (its instances then shown as missing), or make a local copy of it in each place that uses it? (in_use remove or copy)');
  assert.ok(fs.existsSync(file('dl', 'lib/top.vhd')));
  const c = await ok('delete_file', { project: 'dl', path: 'lib/top.vhd', in_use: 'copy' });
  assert.match(c.text, /^Make Local Copy: top copied into basys2 as top_basys2 \(basys2\/src\/top_basys2\.vhd\); basys2's top module is now top_basys2; basys2 no longer lists top\.\nMake Local Copy: top copied into fpga as top_fpga \(fpga\/src\/top_fpga\.vhd\); fpga's top module is now top_fpga; fpga no longer lists top\.\nlib\/top\.vhd deleted \(moved to the workspace's \.trash folder: .+\)\.$/);
  assert.ok(!fs.existsSync(file('dl', 'lib/top.vhd')));
  const d = await ok('delete_file', { project: 'dl', path: 'lib/sevenseg.v', in_use: 'remove' });
  assert.match(d.text, /^sevenseg is used 3 times: as u_display in top_basys2, as u_display in top_fpga, listed in basys2\.\nbasys2 no longer lists sevenseg\.\nlib\/sevenseg\.v deleted \(moved to the workspace's \.trash folder: .+\)\.$/);
  assert.deepEqual(parts('dl')[0][2], ['bcd_counter', 'knight', 'prescaler', 'speed_ctrl']);
});
